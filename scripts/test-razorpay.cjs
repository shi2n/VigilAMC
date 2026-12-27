// Run with node --import tsx --test scripts/test-razorpay.cjs
// Replace external boundaries before loading the route modules. No network or live keys.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, randomUUID } = require('node:crypto');

const userId = randomUUID();
const actor = { user: { id: userId }, organization: { id: 'agency' } };
let account, remote, plan, agency, writes, authorized = true;
const fakeDb = {
  razorpaySubscription: {
    findUnique: async ({ where }) => account && Object.entries(where).every(([k,v]) => account[k] === v) ? account : null,
    create: async ({data}) => account = { ...data, id: randomUUID(), updatedAt: new Date() },
    update: async ({data}) => { Object.assign(account, data); },
  },
  $transaction: fn => fn(fakeDb),
  $queryRaw: async () => [{ id: 'agency' }],
  subscription: { upsert: async ({create}) => { agency = create; writes++; } },
};
function stub(path, exports) {
  const id = require.resolve(path);
  require.cache[id] = { id, loaded: true, exports };
}
stub('../src/lib/db.ts', {db: fakeDb});
stub('../src/lib/auth.ts', {requireAdmin: async () => authorized ? actor : null});
stub('razorpay', class {
  plans = { fetch: async () => plan };
  subscriptions = {
    create: async data => remote = { ...data, id: 'sub_fixture', status: 'created' },
    fetch: async () => remote,
  };
});
const { POST: create } = require('../src/app/api/razorpay/create-subscription/route.ts');
const { POST: verify } = require('../src/app/api/razorpay/verify/route.ts');
const { POST: webhook } = require('../src/app/api/webhooks/razorpay/route.ts');
const { getRazorpayPlanIdForTier } = require('../src/lib/razorpay.ts');
const { SUBSCRIPTION_PLANS } = require('../src/lib/pricing.ts');
const secret = randomUUID(), apiSecret = randomUUID();
Object.assign(process.env, {RAZORPAY_WEBHOOK_SECRET: secret, RAZORPAY_KEY_SECRET: apiSecret,
  RAZORPAY_KEY_ID: 'fixture', NEXT_PUBLIC_RAZORPAY_KEY_ID: 'fixture'});
const hmac = (value, key = secret) => createHmac('sha256', key).update(value).digest('hex');
const post = (body, signature) => new Request('https://example.invalid/', {
  method:'POST', body: typeof body === 'string' ? body : JSON.stringify(body),
  headers: signature ? {'X-Razorpay-Signature': signature} : {},
});
const prices = { basic: [1400,14400], pro: [2500,26400], max: [4000,45588] };
for (const [tier, amounts] of Object.entries(prices)) {
  for (const [i, billingCycle] of ['monthly','yearly'].entries()) {
    const key = 'RAZORPAY_PLAN_' + tier.toUpperCase() + (i ? '_YEARLY' : '');
    const id = process.env[key] = randomUUID();
    test(tier + ' ' + billingCycle, async () => {
      account = remote = agency = null;
      assert.equal(getRazorpayPlanIdForTier(tier,billingCycle), id);
      const card = SUBSCRIPTION_PLANS.find(p => p.name.toLowerCase() === tier);
      assert.equal(i ? card.yearlyTotalPrice : card.monthlyPrice, amounts[i]);
      plan = { id, item: { currency:'INR', amount: amounts[i] * 100 + 1 }, period: billingCycle, interval:1 };
      const args = {tier:card.id, billingCycle};
      assert.equal((await create(post(args))).status,503);
      assert.equal(remote,null);
      plan.item.amount--;
      assert.equal((await create(post(args))).status,200);
      assert.equal(remote.plan_id,id);
      assert.equal(remote.total_count,i ? 10 : 120);
      assert.equal(account.status,'inactive');
      assert.equal(agency,null);
    });
  }
}

test('checkout binds the stored ID, actor, signature and provider state', async () => {
  const args = {razorpay_payment_id:'pay_fixture', razorpay_subscription_id:remote.id,
    razorpay_signature:hmac('pay_fixture|' + remote.id,apiSecret)};
  authorized = false;
  assert.equal((await create(post({tier:'basic'}))).status,401);
  assert.equal((await verify(post(args))).status,401);
  authorized = true;
  assert.equal((await create(post({tier:'basic',couponCode:'discount'}))).status,400);
  assert.equal((await verify(post({...args,razorpay_subscription_id:'sub_other'}))).status,400);
  assert.equal((await verify(post({...args,razorpay_signature:'invalid'}))).status,400);
  assert.equal((await verify(post(args))).status,202);
  assert.equal(agency,null);
  remote.status='active';
  remote.current_end=1900000000;
  assert.equal((await verify(post(args))).status,200);
  assert.equal(agency.organizationId,'agency');
  assert.equal(agency.plan,'ADVANCED');
  assert.equal(agency.billingCycle,'ANNUAL');
  assert.equal(agency.amount,45588);
});

test('five raw signed events, duplicate and out-of-order deliveries', async () => {
  writes=0;
  let charged;
  for (const [event,status,expected,agencyStatus] of [
    ['activated','active','active','ACTIVE'], ['charged','active','active','ACTIVE'],
    ['pending','pending','past_due','PAST_DUE'], ['halted','halted','halted','EXPIRED'],
    ['cancelled','cancelled','cancelled','CANCELLED'],
  ]) {
    remote.status=status;
    if(event==='charged') remote.current_end += 365*86400;
    const body=JSON.stringify({event:'subscription.'+event,payload:{subscription:{entity:remote}}},null,2);
    if(event==='charged') charged=body;
    const before=writes;
    for (const req of [post(body),post(body,hmac(body,apiSecret)),post(body+' ',hmac(body))]) {
      assert.equal((await webhook(req)).status,400);
    }
    assert.equal(writes,before);
    const response=await webhook(post(body,hmac(body)));
    assert.equal(response.status,200);
    assert.equal((await response.json()).status,expected);
    assert.equal(account.status,expected);
    assert.equal(agency.status,agencyStatus);
    const saved=writes;
    assert.equal((await webhook(post(body,hmac(body)))).status,200);
    assert.equal(writes,saved);
  }
  await webhook(post(charged,hmac(charged)));
  assert.equal(agency.status,'CANCELLED');
  assert.equal(writes,4);
  assert.equal((await webhook(post('{',hmac('{')))).status,400);
});
