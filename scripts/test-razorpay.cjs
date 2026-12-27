// Run with node --import tsx --test scripts/test-razorpay.cjs
// Replace external boundaries before loading the route modules. No network or live keys.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac, randomUUID } = require('node:crypto');

const userId = randomUUID();
const actor = { user: { id: userId }, organization: { id: 'agency' } };
let account, remote, plan, agency, orgMirror, writes, authorized = true;
const fakeDb = {
  razorpaySubscription: {
    findUnique: async ({ where }) =>
      account && Object.entries(where).every(([k, v]) => account[k] === v) ? account : null,
    create: async ({ data }) => (account = { ...data, id: randomUUID(), updatedAt: new Date() }),
    update: async ({ data }) => {
      Object.assign(account, data, { updatedAt: new Date() });
      return account;
    },
    updateMany: async ({ where, data }) => {
      if (account && Object.entries(where).every(([k, v]) => account[k] === v)) {
        Object.assign(account, data, { updatedAt: new Date() });
        return { count: 1 };
      }
      return { count: 0 };
    },
  },
  $transaction: (fn) => fn(fakeDb),
  $queryRaw: async () => [{ id: 'agency' }],
  subscription: {
    upsert: async ({ create, update }) => {
      agency = agency ? { ...agency, ...update } : { ...create };
      writes++;
      return agency;
    },
  },
  organization: {
    update: async ({ data }) => {
      orgMirror = { ...(orgMirror || {}), ...data };
      return orgMirror;
    },
  },
  userProfile: {
    findUnique: async ({ where }) =>
      where.id === userId ? { id: userId, organizationId: 'agency' } : null,
  },
};
function stub(path, exports) {
  const id = require.resolve(path);
  require.cache[id] = { id, loaded: true, exports };
}
stub('../src/lib/db.ts', { db: fakeDb });
stub('../src/lib/auth.ts', { requireAdmin: async () => (authorized ? actor : null) });
let subSeq = 0;
stub(
  'razorpay',
  class {
    plans = { fetch: async () => plan };
    subscriptions = {
      create: async (data) =>
        (remote = { ...data, id: `sub_fixture${++subSeq}`, status: 'created' }),
      fetch: async () => remote,
    };
  }
);
const { POST: create } = require('../src/app/api/razorpay/create-subscription/route.ts');
const { POST: verify } = require('../src/app/api/razorpay/verify/route.ts');
const { POST: webhook } = require('../src/app/api/webhooks/razorpay/route.ts');
const { getRazorpayPlanIdForTier, resolveRazorpayPlanId } = require('../src/lib/razorpay.ts');
const { SUBSCRIPTION_PLANS } = require('../src/lib/pricing.ts');
const { isSubscriptionActive, getPlanConfig, normalizePlanId } = require('../src/lib/plans.ts');
const secret = randomUUID(),
  apiSecret = randomUUID();
Object.assign(process.env, {
  RAZORPAY_WEBHOOK_SECRET: secret,
  RAZORPAY_KEY_SECRET: apiSecret,
  RAZORPAY_KEY_ID: 'fixture',
  NEXT_PUBLIC_RAZORPAY_KEY_ID: 'fixture',
});
const hmac = (value, key = secret) => createHmac('sha256', key).update(value).digest('hex');
const post = (body, signature) =>
  new Request('https://example.invalid/', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: signature ? { 'X-Razorpay-Signature': signature } : {},
  });
const prices = { basic: [1400, 14400], pro: [2500, 26400], max: [4000, 45588] };
for (const [tier, amounts] of Object.entries(prices)) {
  for (const [i, billingCycle] of ['monthly', 'yearly'].entries()) {
    const key = 'RAZORPAY_PLAN_' + tier.toUpperCase() + (i ? '_YEARLY' : '');
    const id = (process.env[key] = 'plan_' + randomUUID().replace(/-/g, '').slice(0, 14));
    test(tier + ' ' + billingCycle, async () => {
      account = remote = agency = orgMirror = null;
      assert.equal(getRazorpayPlanIdForTier(tier, billingCycle), id);
      const resolved = resolveRazorpayPlanId(id);
      assert.equal(resolved.tier, tier);
      assert.equal(resolved.billingCycle, billingCycle);
      const card = SUBSCRIPTION_PLANS.find((p) => p.name.toLowerCase() === tier);
      assert.equal(i ? card.yearlyTotalPrice : card.monthlyPrice, amounts[i]);
      plan = {
        id,
        item: { currency: 'INR', amount: amounts[i] * 100 + 1 },
        period: billingCycle,
        interval: 1,
      };
      const args = { tier: card.id, billingCycle };
      assert.equal((await create(post(args))).status, 503);
      assert.equal(remote, null);
      plan.item.amount--;
      const res = await create(post(args));
      assert.equal(res.status, 200);
      const json = await res.json();
      assert.equal(json.subscriptionId, remote.id);
      assert.equal(json.subscription_id, remote.id);
      assert.equal(json.plan_id, id);
      assert.equal(remote.plan_id, id);
      assert.equal(remote.total_count, i ? 10 : 120);
      assert.equal(account.status, 'inactive');
      assert.equal(agency, null);
    });
  }
}

test('switching plans after dismissing an unpaid created checkout succeeds', async () => {
  account = remote = agency = orgMirror = null;
  const basicId = process.env.RAZORPAY_PLAN_BASIC;
  const proYearlyId = process.env.RAZORPAY_PLAN_PRO_YEARLY;
  plan = { id: basicId, item: { currency: 'INR', amount: 140000 }, period: 'monthly', interval: 1 };
  const r1 = await create(post({ tier: 'basic', billingCycle: 'monthly' }));
  assert.equal(r1.status, 200);
  const j1 = await r1.json();
  assert.equal(j1.plan_id, basicId);

  // User dismisses Razorpay modal and picks Pro Yearly right away
  plan = { id: proYearlyId, item: { currency: 'INR', amount: 2640000 }, period: 'yearly', interval: 1 };
  const r2 = await create(post({ tier: 'pro', billingCycle: 'yearly' }));
  assert.equal(r2.status, 200);
  const j2 = await r2.json();
  assert.equal(j2.plan_id, proYearlyId);
  assert.notEqual(j2.subscription_id, j1.subscription_id);
});

test('checkout binds the stored ID, actor, signature and provider state', async () => {
  account = remote = agency = orgMirror = null;
  const maxYearlyId = process.env.RAZORPAY_PLAN_MAX_YEARLY;
  plan = { id: maxYearlyId, item: { currency: 'INR', amount: 4558800 }, period: 'yearly', interval: 1 };
  assert.equal((await create(post({ tier: 'max', billingCycle: 'yearly' }))).status, 200);

  const args = {
    razorpay_payment_id: 'pay_fixture',
    razorpay_subscription_id: remote.id,
    razorpay_signature: hmac('pay_fixture|' + remote.id, apiSecret),
  };
  authorized = false;
  assert.equal((await create(post({ tier: 'basic' }))).status, 401);
  assert.equal((await verify(post(args))).status, 401);
  authorized = true;
  assert.equal((await create(post({ tier: 'basic', couponCode: 'discount' }))).status, 400);
  assert.equal((await verify(post({ ...args, razorpay_subscription_id: 'sub_other' }))).status, 400);
  assert.equal((await verify(post({ ...args, razorpay_signature: 'invalid' }))).status, 400);
  assert.equal((await verify(post(args))).status, 202);
  assert.equal(agency, null);
  remote.status = 'active';
  remote.current_end = 1900000000;
  assert.equal((await verify(post(args))).status, 200);
  assert.equal(agency.organizationId, 'agency');
  assert.equal(agency.plan, 'ADVANCED');
  assert.equal(agency.billingCycle, 'ANNUAL');
  assert.equal(agency.amount, 45588);
  assert.equal(orgMirror.plan, 'ADVANCED');
  assert.equal(orgMirror.subscriptionStatus, 'ACTIVE');
});

test('five raw signed events, duplicate and out-of-order deliveries, and plan_id mapping', async () => {
  writes = 0;
  let charged;
  for (const [event, status, expected, agencyStatus] of [
    ['activated', 'active', 'active', 'ACTIVE'],
    ['charged', 'active', 'active', 'ACTIVE'],
    ['pending', 'pending', 'past_due', 'PAST_DUE'],
    ['halted', 'halted', 'halted', 'HALTED'],
    ['cancelled', 'cancelled', 'cancelled', 'CANCELLED'],
  ]) {
    remote.status = status;
    if (event === 'charged') remote.current_end += 365 * 86400;
    const body = JSON.stringify(
      { event: 'subscription.' + event, payload: { subscription: { entity: remote } } },
      null,
      2
    );
    if (event === 'charged') charged = body;
    const before = writes;
    for (const req of [
      post(body),
      post(body, hmac(body, apiSecret)),
      post(body + ' ', hmac(body)),
    ]) {
      assert.equal((await webhook(req)).status, 400);
    }
    assert.equal(writes, before);
    const response = await webhook(post(body, hmac(body)));
    assert.equal(response.status, 200);
    const json = await response.json();
    assert.equal(json.status, expected);
    assert.equal(json.tier, 'max');
    assert.equal(json.billingCycle, 'yearly');
    assert.equal(account.status, expected);
    assert.equal(agency.status, agencyStatus);
    assert.equal(orgMirror.subscriptionStatus, agencyStatus);
    const saved = writes;
    assert.equal((await webhook(post(body, hmac(body)))).status, 200);
    assert.equal(writes, saved);
  }
  await webhook(post(charged, hmac(charged)));
  assert.equal(agency.status, 'CANCELLED');
  assert.equal(writes, 4);
  assert.equal((await webhook(post('{', hmac('{')))).status, 400);
});

test('plan config aliases and inactive subscription statuses', () => {
  assert.equal(normalizePlanId('max'), 'ADVANCED');
  assert.equal(getPlanConfig('MAX').name, 'Max');
  assert.equal(getPlanConfig('BASIC').permissions.messagingIncluded, false);
  assert.equal(getPlanConfig('BASIC').permissions.clientPortalIncluded, false);
  assert.equal(getPlanConfig('BASIC').permissions.whatsappReportsPerMonth, 0);
  assert.equal(getPlanConfig('PRO').permissions.messagingIncluded, true);
  assert.equal(getPlanConfig('PRO').permissions.clientPortalIncluded, true);
  assert.equal(getPlanConfig('PRO').permissions.whatsappReportsPerMonth, 10);
  assert.equal(getPlanConfig('MAX').permissions.whatsappReportsPerMonth, 100);
  assert.equal(getPlanConfig('MAX').maxTowers, 999999);

  assert.equal(isSubscriptionActive({ status: 'ACTIVE' }).active, true);
  assert.equal(isSubscriptionActive({ status: 'HALTED' }).active, false);
  assert.equal(isSubscriptionActive({ status: 'CANCELLED' }).active, false);
  assert.equal(isSubscriptionActive({ status: 'PAST_DUE' }).active, false);
  assert.equal(isSubscriptionActive({ status: 'PENDING' }).active, false);
  assert.equal(isSubscriptionActive({ status: 'EXPIRED' }).active, false);
  assert.equal(isSubscriptionActive({ status: 'INACTIVE' }).active, false);
});
