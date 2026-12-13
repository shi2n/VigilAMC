/**
 * VIGILAMC — 7-State Jurisdiction Engine Unit Tests (Phase 1+)
 *
 * Run with: npm run test:jurisdiction
 */

import assert from 'node:assert/strict';
import {
  RULES_VERSION,
  SUPPORTED_STATES,
  SUPPORTED_STATE_CODES,
  getJurisdictionSeed,
  getStateRule,
  isSupportedStateCode,
  listCities,
  mapLegacyJurisdictionCode,
} from '../src/lib/jurisdiction/rules';
import { isValidPin, suggestFromPin } from '../src/lib/jurisdiction/pin';

interface TestResult {
  name: string;
  passed: boolean;
  details: string;
}

const results: TestResult[] = [];

function runTest(name: string, fn: () => string) {
  try {
    const details = fn();
    results.push({ name, passed: true, details });
    console.log(`✅ ${name} — PASSED (${details})`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({ name, passed: false, details: msg });
    console.error(`❌ ${name} — FAILED: ${msg}`);
  }
}

// 1. Seed validation & 7 states
runTest('Seed validates and exports exactly 7 supported states', () => {
  const seed = getJurisdictionSeed();
  assert.equal(seed.schema_version, 2);
  assert.equal(RULES_VERSION, '7s-2026-12-13');
  assert.equal(SUPPORTED_STATES.length, 7);
  assert.deepEqual(
    [...SUPPORTED_STATE_CODES],
    ['MH', 'DL', 'UP', 'HR', 'RJ', 'GJ', 'CH']
  );
  assert.equal(isSupportedStateCode('MH'), true);
  assert.equal(isSupportedStateCode('KA'), false);
  assert.equal(getStateRule('KA'), undefined);
  assert.equal(getStateRule('MH')?.name, 'Maharashtra');
  assert.equal(mapLegacyJurisdictionCode('DELHI'), 'DL');
  assert.equal(mapLegacyJurisdictionCode('UP_NOIDA'), 'UP');
  assert.equal(mapLegacyJurisdictionCode('HR_GURUGRAM'), 'HR');
  assert.equal(mapLegacyJurisdictionCode('GENERAL'), null);
  return `RULES_VERSION=${RULES_VERSION}, states=${SUPPORTED_STATE_CODES.join(',')}`;
});

// 2. Priority cities ordering
runTest('listCities puts priority_first cities first and free_text last', () => {
  const upCities = listCities('UP');
  assert.equal(upCities[0].name, 'Noida');
  assert.equal(upCities[1].name, 'Greater Noida');
  assert.equal(upCities[upCities.length - 1].free_text, true);

  const hrCities = listCities('HR');
  assert.equal(hrCities[0].name, 'Gurugram');
  assert.equal(hrCities[hrCities.length - 1].free_text, true);
  return `UP[0..1]=${upCities[0].name},${upCities[1].name}; HR[0]=${hrCities[0].name}`;
});

// 3. Noida PIN 201301 -> UP / Noida
runTest('PIN 201301 suggests UP / Noida (CITY confidence)', () => {
  assert.equal(isValidPin('201301'), true);
  const res = suggestFromPin('201301');
  assert.equal(res.stateCode, 'UP');
  assert.equal(res.city, 'Noida');
  assert.equal(res.district, 'Gautam Buddh Nagar');
  assert.equal(res.confidence, 'CITY');
  assert.equal(res.warnings.length, 0);
  return `${res.stateCode}/${res.city} (${res.confidence})`;
});

// 4. Gurugram PIN 122002 -> HR / Gurugram
runTest('PIN 122002 suggests HR / Gurugram (CITY confidence)', () => {
  const res = suggestFromPin('122002');
  assert.equal(res.stateCode, 'HR');
  assert.equal(res.city, 'Gurugram');
  assert.equal(res.confidence, 'CITY');
  assert.equal(res.warnings.length, 0);
  return `${res.stateCode}/${res.city} (${res.confidence})`;
});

// 5. Delhi PIN 110001 -> DL
runTest('PIN 110001 suggests DL / New Delhi (CITY confidence)', () => {
  const res = suggestFromPin('110001');
  assert.equal(res.stateCode, 'DL');
  assert.equal(res.city, 'New Delhi');
  assert.equal(res.confidence, 'CITY');
  assert.equal(res.warnings.length, 0);
  return `${res.stateCode}/${res.city} (${res.confidence})`;
});

// 6. Chandigarh PIN 160017 -> CH
runTest('PIN 160017 suggests CH / Chandigarh (CITY confidence)', () => {
  const res = suggestFromPin('160017');
  assert.equal(res.stateCode, 'CH');
  assert.equal(res.city, 'Chandigarh');
  assert.equal(res.confidence, 'CITY');
  assert.equal(res.warnings.length, 0);
  return `${res.stateCode}/${res.city} (${res.confidence})`;
});

// 7. Jaipur PIN 302001 -> RJ / Jaipur
runTest('PIN 302001 suggests RJ / Jaipur (CITY confidence)', () => {
  const res = suggestFromPin('302001');
  assert.equal(res.stateCode, 'RJ');
  assert.equal(res.city, 'Jaipur');
  assert.equal(res.confidence, 'CITY');
  assert.equal(res.warnings.length, 0);
  return `${res.stateCode}/${res.city} (${res.confidence})`;
});

// 8. Ahmedabad PIN 380015 -> GJ / Ahmedabad
runTest('PIN 380015 suggests GJ / Ahmedabad (CITY confidence)', () => {
  const res = suggestFromPin('380015');
  assert.equal(res.stateCode, 'GJ');
  assert.equal(res.city, 'Ahmedabad');
  assert.equal(res.confidence, 'CITY');
  assert.equal(res.warnings.length, 0);
  return `${res.stateCode}/${res.city} (${res.confidence})`;
});

// 9. Mumbai PIN 400001 -> MH / Mumbai
runTest('PIN 400001 suggests MH / Mumbai (CITY confidence)', () => {
  const res = suggestFromPin('400001');
  assert.equal(res.stateCode, 'MH');
  assert.equal(res.city, 'Mumbai');
  assert.equal(res.confidence, 'CITY');
  assert.equal(res.warnings.length, 0);
  return `${res.stateCode}/${res.city} (${res.confidence})`;
});

// 10. Goa PIN 403001 -> no supported state + warning
runTest('PIN 403001 (Goa) returns no supported state + warning', () => {
  const res = suggestFromPin('403001');
  assert.equal(res.stateCode, undefined);
  assert.equal(res.city, undefined);
  assert.equal(res.confidence, 'NONE');
  assert.ok(
    res.warnings.some((w) => w.toLowerCase().includes('goa')),
    `Expected Goa warning, got: ${JSON.stringify(res.warnings)}`
  );
  return `confidence=${res.confidence}, warning="${res.warnings[0]}"`;
});

// 11. Uttarakhand overlap PIN 246001 -> warning mentioning Uttarakhand
runTest('PIN 246001 returns Uttarakhand overlap warning', () => {
  const res = suggestFromPin('246001');
  assert.ok(
    res.warnings.some((w) => w.toLowerCase().includes('uttarakhand')),
    `Expected Uttarakhand warning, got: ${JSON.stringify(res.warnings)}`
  );
  assert.notEqual(res.confidence, 'CITY');
  return `stateCode=${res.stateCode ?? 'none'}, confidence=${res.confidence}, warnings=${res.warnings.length}`;
});

// 12. Invalid PIN 12345
runTest('PIN 12345 is invalid', () => {
  assert.equal(isValidPin('12345'), false);
  assert.equal(isValidPin('011001'), false);
  assert.equal(isValidPin('20130A'), false);
  const res = suggestFromPin('12345');
  assert.equal(res.stateCode, undefined);
  assert.equal(res.confidence, 'NONE');
  assert.ok(res.warnings.length > 0);
  return `isValidPin('12345')=false, warnings=${res.warnings.length}`;
});

// 13. Disagreement between chosen state and PIN emits warning without mutating choice
runTest('Chosen state disagreeing with PIN returns warning', () => {
  const res = suggestFromPin('122002', 'DL');
  assert.equal(res.stateCode, 'HR');
  assert.ok(
    res.warnings.some((w) => w.includes('disagrees')),
    `Expected disagreement warning, got: ${JSON.stringify(res.warnings)}`
  );
  return `suggested=${res.stateCode}, chosen=DL, warnings=${res.warnings.length}`;
});

// 14. Dadra/Daman 396xxx advisory + Mohali 160055 advisory
runTest('396xxx (Dadra/Daman) and 160055 (Mohali) emit overlap warnings', () => {
  const res396 = suggestFromPin('396210');
  assert.ok(
    res396.warnings.some((w) => w.toLowerCase().includes('daman')),
    `Expected Daman warning for 396210, got: ${JSON.stringify(res396.warnings)}`
  );
  const resMohali = suggestFromPin('160055');
  assert.ok(
    resMohali.warnings.some((w) => w.toLowerCase().includes('mohali')),
    `Expected Mohali warning for 160055, got: ${JSON.stringify(resMohali.warnings)}`
  );
  return '396210 + 160055 advisories verified';
});

const failed = results.filter((r) => !r.passed);
console.log(
  `\nSummary: ${results.length - failed.length}/${results.length} tests passed.`
);
if (failed.length > 0) {
  process.exit(1);
}
