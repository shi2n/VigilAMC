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
import {
  resolveJurisdiction,
  type ResolveBuildingInput,
  type ResolveOrgInput,
} from '../src/lib/jurisdiction/resolve';
import {
  checkServiceAreaRemovalImpact,
  validateServiceAreas,
} from '../src/lib/jurisdiction/service-areas';
import { normalizeBuildingJurisdictionInput } from '../src/lib/jurisdiction/building-input';
import {
  evaluateBuildingImportRow,
  makeBuildingDedupeKey,
  sanitizeEquipmentCapacityForType,
} from '../src/lib/jurisdiction/bulk-import';
import {
  formatReportRefNumber,
  getPdfFilenameForTemplate,
} from '../src/lib/jurisdiction/ref-number';
import { generateJurisdictionReportPdf } from '../src/lib/pdf/generateJurisdictionReport';
import { lintRenderedReportText } from '../src/lib/pdf/lintJurisdictionPdf';
import {
  validateAssetTagPattern,
  validateEquipmentLocation,
  validateEquipmentNextDueDate,
  validateEquipmentSpec,
} from '../src/lib/jurisdiction/equipment-validation';
import { computeDueThisMonthByState } from '../src/lib/jurisdiction/due-summary';
import {
  extractSinglePinFromAddress,
  planBuildingBackfill,
} from '../src/lib/jurisdiction/backfill-logic';
import {
  isJurisdictionV2Enabled,
  isJurisdictionV2EnvEnabled,
} from '../src/lib/jurisdiction/feature-flag';
import fs from 'node:fs';
import path from 'node:path';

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

// ============================================================
// PHASE 2 — Resolver Tests (7 states x 3 dates + gating + edge cases)
// ============================================================

const DATE_DEC_2026 = new Date('2026-12-13T10:00:00+05:30');
const DATE_JAN_2027 = new Date('2027-01-10T10:00:00+05:30');
const DATE_JUL_2027 = new Date('2027-07-05T10:00:00+05:30');

const BASE_ORG: ResolveOrgInput = {
  id: 'org_test',
  name: 'Vigil Fire Safety Pvt Ltd',
  address: 'Plot 24, Okhla Industrial Area Phase III, New Delhi 110020',
  city: 'New Delhi',
  state: 'Delhi',
  phone: '+91 98201 54321',
  email: 'ops@vigilfire.in',
  signatoryName: 'Rajesh Sharma',
  signatoryDesignation: 'Director - Fire Safety',
  agencyCredentials: [
    {
      stateCode: 'MH',
      licenseNumber: 'MFS/LA/2026/00123',
      expiryDate: new Date('2028-03-31T00:00:00+05:30'),
      verificationStatus: 'VERIFIED',
    },
  ],
};

function makeBuilding(overrides: Partial<ResolveBuildingInput>): ResolveBuildingInput {
  return {
    id: 'bld_test',
    name: 'Apex Tower',
    address: 'Plot 12, Sector 62, Industrial Area',
    city: 'Noida',
    state: 'Uttar Pradesh',
    stateCode: 'UP',
    pincode: '201301',
    occupancyType: 'Business',
    buildingHeight: '24m',
    fscNumber: 'FSC/2025/001',
    fscDate: new Date('2025-04-15T00:00:00+05:30'),
    fscValidityDate: new Date('2028-04-15T00:00:00+05:30'),
    fireNocNumber: 'NOC/2025/009',
    fireNocExpiryDate: new Date('2027-02-01T00:00:00+05:30'),
    localAuthority: 'Local Fire Dept',
    ...overrides,
  };
}

runTest('Phase 2: MH resolver across 3 dates + DRAFT wording stamp', () => {
  const b = makeBuilding({
    stateCode: 'MH',
    state: 'Maharashtra',
    city: 'Pune',
    pincode: '411001',
  });
  const dec = resolveJurisdiction(b, BASE_ORG, DATE_DEC_2026);
  const jan = resolveJurisdiction(b, BASE_ORG, DATE_JAN_2027);
  const jul = resolveJurisdiction(b, BASE_ORG, DATE_JUL_2027);

  assert.equal(jan.supported, true);
  assert.equal(jan.templateKey, 'MH_FORM_B_V1');
  assert.equal(jan.isStatutory, true);
  assert.equal(jan.blocked, false);
  assert.equal(jan.isDraft, true); // NEEDS_GAZETTE_COMPARE
  assert.equal(dec.period.label, '01 Jan 2026 – 30 Jun 2026');
  assert.equal(jan.period.label, '01 Jul 2026 – 31 Dec 2026');
  assert.equal(jul.period.label, '01 Jan 2027 – 30 Jun 2027');
  return `MH Jan=${jan.period.label}, Jul=${jul.period.label}, isDraft=${jan.isDraft}`;
});

runTest('Phase 2: MH missing licence blocks; expired <=3m warns; expired >3m blocks', () => {
  const b = makeBuilding({ stateCode: 'MH', city: 'Pune', pincode: '411001' });
  const noLic = resolveJurisdiction(
    b,
    { ...BASE_ORG, licenseNumber: null, agencyCredentials: [] },
    DATE_JAN_2027
  );
  assert.equal(noLic.blocked, true);
  assert.ok(noLic.blockReasons.some((r) => r.includes('Add MFS licence number')));

  const graceLic = resolveJurisdiction(
    b,
    {
      ...BASE_ORG,
      agencyCredentials: [
        {
          stateCode: 'MH',
          licenseNumber: 'MFS/LA/GRACE',
          expiryDate: new Date('2026-11-20T00:00:00+05:30'),
        },
      ],
    },
    DATE_JAN_2027
  );
  assert.equal(graceLic.blocked, false);
  assert.ok(graceLic.warnings.some((w) => w.includes('grace window')));

  const staleLic = resolveJurisdiction(
    b,
    {
      ...BASE_ORG,
      agencyCredentials: [
        {
          stateCode: 'MH',
          licenseNumber: 'MFS/LA/OLD',
          expiryDate: new Date('2026-08-01T00:00:00+05:30'),
        },
      ],
    },
    DATE_JAN_2027
  );
  assert.equal(staleLic.blocked, true);
  assert.ok(staleLic.blockReasons.some((r) => r.includes('more than 3 months')));
  return 'missing=block, <=3m=warn, >3m=block';
});

runTest('Phase 2: DL resolver across 3 dates (no Form B, rolling 12m to anniversary)', () => {
  const b = makeBuilding({
    stateCode: 'DL',
    state: 'Delhi',
    city: 'New Delhi',
    pincode: '110001',
    fscDate: new Date('2025-04-15T00:00:00+05:30'),
  });
  const dec = resolveJurisdiction(b, BASE_ORG, DATE_DEC_2026);
  const jan = resolveJurisdiction(b, BASE_ORG, DATE_JAN_2027);
  const jul = resolveJurisdiction(b, BASE_ORG, DATE_JUL_2027);

  assert.equal(jan.templateKey, 'DL_ANNUAL_MAINTENANCE_V1');
  assert.equal(jan.isStatutory, false);
  assert.ok(!jan.title.toLowerCase().includes('form b'));
  assert.equal(dec.period.label, '16 Apr 2026 – 15 Apr 2027');
  assert.equal(jan.period.label, '16 Apr 2026 – 15 Apr 2027');
  assert.equal(jul.period.label, '16 Apr 2027 – 15 Apr 2028');
  return `DL Jan=${jan.period.label}, Jul=${jul.period.label}`;
});

runTest('Phase 2: UP resolver across 3 dates (Jan/Jul half-year)', () => {
  const b = makeBuilding({
    stateCode: 'UP',
    state: 'Uttar Pradesh',
    city: 'Noida',
    pincode: '201301',
  });
  const dec = resolveJurisdiction(b, BASE_ORG, DATE_DEC_2026);
  const jan = resolveJurisdiction(b, BASE_ORG, DATE_JAN_2027);
  const jul = resolveJurisdiction(b, BASE_ORG, DATE_JUL_2027);

  assert.equal(jan.templateKey, 'UP_A8_SUPPORT_V1');
  assert.equal(dec.period.label, '01 Jan 2026 – 30 Jun 2026');
  assert.equal(jan.period.label, '01 Jul 2026 – 31 Dec 2026');
  assert.equal(jul.period.label, '01 Jan 2027 – 30 Jun 2027');
  return `UP Jan=${jan.period.label}, Jul=${jul.period.label}`;
});

runTest('Phase 2: HR resolver across 3 dates', () => {
  const b = makeBuilding({
    stateCode: 'HR',
    state: 'Haryana',
    city: 'Gurugram',
    pincode: '122002',
    fscDate: new Date('2025-06-01T00:00:00+05:30'),
  });
  const dec = resolveJurisdiction(b, BASE_ORG, DATE_DEC_2026);
  const jan = resolveJurisdiction(b, BASE_ORG, DATE_JAN_2027);
  const jul = resolveJurisdiction(b, BASE_ORG, DATE_JUL_2027);

  assert.equal(jan.templateKey, 'HR_ANNUAL_SUPPORT_V1');
  assert.equal(dec.period.label, '02 Jun 2026 – 01 Jun 2027');
  assert.equal(jan.period.label, '02 Jun 2026 – 01 Jun 2027');
  assert.equal(jul.period.label, '02 Jun 2027 – 01 Jun 2028');
  return `HR Jan=${jan.period.label}, Jul=${jul.period.label}`;
});

runTest('Phase 2: RJ resolver across 3 dates + NOC expiry warning', () => {
  const b = makeBuilding({
    stateCode: 'RJ',
    state: 'Rajasthan',
    city: 'Jaipur',
    pincode: '302001',
    fireNocExpiryDate: new Date('2027-02-01T00:00:00+05:30'),
  });
  const dec = resolveJurisdiction(b, BASE_ORG, DATE_DEC_2026);
  const jan = resolveJurisdiction(b, BASE_ORG, DATE_JAN_2027);
  const jul = resolveJurisdiction(b, BASE_ORG, DATE_JUL_2027);

  assert.equal(jan.templateKey, 'RJ_ANNUAL_INSPECTION_V1');
  assert.equal(dec.period.label, '14 Dec 2025 – 13 Dec 2026');
  assert.equal(jan.period.label, '11 Jan 2026 – 10 Jan 2027');
  assert.equal(jul.period.label, '06 Jul 2026 – 05 Jul 2027');
  assert.ok(jan.warnings.some((w) => w.includes('15 days before expiry')));
  return `RJ Jan=${jan.period.label}, warnings=${jan.warnings.length}`;
});

runTest('Phase 2: GJ resolver across 3 dates (rolling 6m)', () => {
  const b = makeBuilding({
    stateCode: 'GJ',
    state: 'Gujarat',
    city: 'Ahmedabad',
    pincode: '380015',
  });
  const dec = resolveJurisdiction(b, BASE_ORG, DATE_DEC_2026);
  const jan = resolveJurisdiction(b, BASE_ORG, DATE_JAN_2027);
  const jul = resolveJurisdiction(b, BASE_ORG, DATE_JUL_2027);

  assert.equal(jan.templateKey, 'GJ_SIXMONTHLY_SUPPORT_V1');
  assert.equal(dec.period.label, '14 Jun 2026 – 13 Dec 2026');
  assert.equal(jan.period.label, '11 Jul 2026 – 10 Jan 2027');
  assert.equal(jul.period.label, '06 Jan 2027 – 05 Jul 2027');
  return `GJ Jan=${jan.period.label}, Jul=${jul.period.label}`;
});

runTest('Phase 2: CH resolver gated to CH_ANNUAL_SUPPORT_V1 + last completed Jul–Jun period', () => {
  const b = makeBuilding({
    stateCode: 'CH',
    state: 'Chandigarh',
    city: 'Chandigarh',
    pincode: '160017',
  });
  const dec = resolveJurisdiction(b, BASE_ORG, DATE_DEC_2026);
  const jan = resolveJurisdiction(b, BASE_ORG, DATE_JAN_2027);
  const jul = resolveJurisdiction(b, BASE_ORG, DATE_JUL_2027);

  assert.equal(jan.templateKey, 'CH_ANNUAL_SUPPORT_V1');
  assert.equal(jan.isStatutory, false);
  assert.ok(!jan.title.includes('Form F'));
  assert.ok(jan.banner?.includes('Supports Form F; not a certificate'));
  assert.equal(dec.period.label, '01 Jul 2025 – 30 Jun 2026');
  assert.equal(dec.isDraft, false);
  assert.equal(jan.period.label, '01 Jul 2025 – 30 Jun 2026');
  assert.equal(jan.isDraft, false);
  assert.equal(jul.period.label, '01 Jul 2026 – 30 Jun 2027');
  assert.equal(jul.isDraft, false);
  return `CH Jan=${jan.period.label}, Jul=${jul.period.label}`;
});

runTest('Phase 2: Unsupported state (Karnataka) -> GENERIC_SERVICE_REPORT_V1 + warning; address never inferred', () => {
  const ka = resolveJurisdiction(
    makeBuilding({
      stateCode: null,
      jurisdictionCode: null,
      state: 'Karnataka',
      city: 'Bengaluru',
      address: 'MG Road, Mumbai Road, Bengaluru', // contains "Mumbai" — must NOT infer MH!
      pincode: '560001',
    }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(ka.supported, false);
  assert.equal(ka.stateCode, null);
  assert.equal(ka.templateKey, 'GENERIC_SERVICE_REPORT_V1');
  assert.equal(ka.isStatutory, false);
  assert.ok(ka.warnings.length > 0);

  // Legacy map fallback when stateCode is null
  const legacyDl = resolveJurisdiction(
    makeBuilding({ stateCode: null, jurisdictionCode: 'DELHI', city: 'New Delhi' }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(legacyDl.stateCode, 'DL');
  assert.equal(legacyDl.templateKey, 'DL_ANNUAL_MAINTENANCE_V1');
  return 'KA=GENERIC_SERVICE_REPORT_V1, legacy DELHI->DL';
});

// ============================================================
// PHASE 3 — Signup Service Area Validation Tests
// ============================================================

runTest('Phase 3: validateServiceAreas accepts MH (Mumbai, Pune) + UP (Noida) with HQ', () => {
  const res = validateServiceAreas([
    { stateCode: 'MH', cityName: 'Mumbai', isHq: true },
    { stateCode: 'MH', cityName: 'Pune', isHq: false },
    { stateCode: 'UP', cityName: 'Noida', isHq: false },
  ]);
  assert.equal(res.ok, true);
  if (!res.ok) throw new Error('expected ok');
  assert.equal(res.data.areas.length, 3);
  assert.equal(res.data.hq.stateCode, 'MH');
  assert.equal(res.data.hq.cityName, 'Mumbai');
  assert.equal(res.data.hqStateName, 'Maharashtra');
  assert.equal(res.data.areas.filter((a) => a.isHq).length, 1);
  return '3 rows, HQ=Mumbai/Maharashtra';
});

runTest('Phase 3: validateServiceAreas rejects Karnataka (unsupported) and empty arrays', () => {
  const ka = validateServiceAreas([
    { stateCode: 'KA', cityName: 'Bengaluru', isHq: true },
  ]);
  assert.equal(ka.ok, false);
  if (ka.ok) throw new Error('expected failure');
  assert.ok(ka.error.includes('not supported'));

  const empty = validateServiceAreas([]);
  assert.equal(empty.ok, false);

  const badCity = validateServiceAreas([
    { stateCode: 'MH', cityName: '12345!!!', isHq: true },
  ]);
  assert.equal(badCity.ok, false);
  return 'KA rejected, empty rejected, invalid free-text city rejected';
});

// ============================================================
// PHASE 4 — Service Area Removal Protection & HQ Invariant Tests
// ============================================================

runTest('Phase 4: removing HR/Gurugram blocked while Gurugram buildings exist, allowed once moved', () => {
  const current = [
    { stateCode: 'DL', cityName: 'New Delhi' },
    { stateCode: 'HR', cityName: 'Gurugram' },
    { stateCode: 'RJ', cityName: 'Jaipur' },
  ];
  const nextWithoutHr = [
    { stateCode: 'DL', cityName: 'New Delhi' },
    { stateCode: 'RJ', cityName: 'Jaipur' },
  ];

  const conflictsWithBuildings = checkServiceAreaRemovalImpact(
    current,
    nextWithoutHr,
    [
      { stateCode: 'HR', city: 'Gurugram' },
      { stateCode: 'HR', city: 'Gurugram' },
      { stateCode: 'HR', city: 'Gurugram' },
    ]
  );
  assert.equal(conflictsWithBuildings.length, 1);
  assert.equal(conflictsWithBuildings[0].buildingCount, 3);
  assert.ok(
    conflictsWithBuildings[0].message.includes(
      '3 buildings in Gurugram still use this area'
    )
  );

  // Once buildings are moved to Delhi, removal has 0 conflicts
  const conflictsAfterMove = checkServiceAreaRemovalImpact(
    current,
    nextWithoutHr,
    [{ stateCode: 'DL', city: 'New Delhi' }]
  );
  assert.equal(conflictsAfterMove.length, 0);
  return '3 Gurugram buildings blocked removal; 0 conflicts after move';
});

// ============================================================
// PHASE 5 — Single Building Input Normalization & PIN Checks
// ============================================================

runTest('Phase 5: PIN 201301 + UP normalizes cleanly; PIN 122002 + DL flags needsReview', () => {
  const noida = normalizeBuildingJurisdictionInput(
    {
      stateCode: 'UP',
      city: 'Noida',
      pincode: '201301',
      jurisdictionSource: 'PIN_SUGGESTED',
    },
    ['UP', 'MH']
  );
  assert.equal(noida.ok, true);
  if (!noida.ok) throw new Error('expected ok');
  assert.equal(noida.data.stateCode, 'UP');
  assert.equal(noida.data.district, 'Gautam Buddh Nagar');
  assert.equal(noida.data.jurisdictionCode, 'UP_NOIDA');
  assert.equal(noida.data.jurisdictionNeedsReview, false);

  const conflict = normalizeBuildingJurisdictionInput(
    {
      stateCode: 'DL',
      city: 'New Delhi',
      pincode: '122002', // Gurugram PIN
      jurisdictionSource: 'USER_SELECTED',
    },
    ['DL']
  );
  assert.equal(conflict.ok, true);
  if (!conflict.ok) throw new Error('expected ok');
  assert.equal(conflict.data.stateCode, 'DL'); // never silently overwritten
  assert.equal(conflict.data.jurisdictionNeedsReview, true);
  assert.ok(conflict.data.warnings.some((w) => w.includes('disagrees')));

  // Mixed-state client: Pune (MH) + Noida (UP) normalize independently
  const pune = normalizeBuildingJurisdictionInput(
    { stateCode: 'MH', city: 'Pune', pincode: '411001' },
    ['MH', 'UP']
  );
  assert.equal(pune.ok, true);
  if (!pune.ok) throw new Error('expected ok');
  assert.equal(pune.data.stateCode, 'MH');
  assert.equal(pune.data.jurisdictionCode, 'GENERAL');
  return 'UP/Noida clean, DL+122002 flagged needsReview, MH/Pune independent';
});

// ============================================================
// PHASE 6 — Bulk Excel Import Validation & Dedupe Tests
// ============================================================

runTest('Phase 6: 10-row sheet (7 states + 2 extra + Karnataka) -> 9 clean/supported, 1 flagged unsupported', () => {
  const rows = [
    { name: 'B1', city: 'Mumbai', state: 'Maharashtra', pincode: '400001' },
    { name: 'B2', city: 'Pune', state: 'MH', pincode: '411001' },
    { name: 'B3', city: 'New Delhi', state: 'Delhi', pincode: '110001' },
    { name: 'B4', city: 'Noida', state: 'Uttar Pradesh', pincode: '201301' },
    { name: 'B5', city: 'Greater Noida', state: '', pincode: '201308' }, // PIN auto-fill!
    { name: 'B6', city: 'Gurugram', state: 'Haryana', pincode: '122002' },
    { name: 'B7', city: 'Jaipur', state: 'Rajasthan', pincode: '302001' },
    { name: 'B8', city: 'Ahmedabad', state: 'Gujarat', pincode: '380015' },
    { name: 'B9', city: 'Chandigarh', state: 'Chandigarh', pincode: '160017' },
    { name: 'B10', city: 'Bengaluru', state: 'Karnataka', pincode: '560001' },
  ];

  const evaluated = rows.map((r) => evaluateBuildingImportRow(r, []));
  const supported = evaluated.filter((e) => e.derivedStateCode !== null && e.errors.length === 0);
  const flagged = evaluated.filter((e) => e.jurisdictionNeedsReview);
  assert.equal(supported.length, 9);
  assert.equal(flagged.length, 1);
  assert.equal(evaluated[4].derivedStateCode, 'UP');
  assert.equal(evaluated[4].jurisdictionSource, 'PIN_SUGGESTED');
  assert.equal(evaluated[9].derivedStateCode, null);
  assert.equal(evaluated[9].status, 'WARNING');

  // Same building name in different states produces different dedupe keys
  assert.notEqual(
    makeBuildingDedupeKey('Apex Tower', 'MH'),
    makeBuildingDedupeKey('Apex Tower', 'UP')
  );
  // Hydrant gets blank spec instead of 'ABC Dry Powder 6kg'
  assert.equal(sanitizeEquipmentCapacityForType('Fire Hydrant', ''), '');
  assert.equal(sanitizeEquipmentCapacityForType('Hose Reel', null), '');

  // Legacy sheet (no state, no PIN) still imports with WARNING
  const legacy = evaluateBuildingImportRow({ name: 'Old Bld', city: 'Noida' }, []);
  assert.equal(legacy.errors.length, 0);
  assert.equal(legacy.status, 'WARNING');
  return '9 supported + 1 KA flagged; PIN auto-fill + legacy sheet + hydrant blank spec verified';
});

// ============================================================
// PHASE 7 — Sequential Reference Numbers & Template Filenames
// ============================================================

runTest('Phase 7: ref_format sequential numbering and non-Form-B filenames for Delhi', () => {
  assert.equal(
    formatReportRefNumber('VAMC/MH/FORMB/{YYYY}/{H1|H2}/{SEQ:5}', '2026-H2', 7),
    'VAMC/MH/FORMB/2026/H2/00007'
  );
  assert.equal(
    formatReportRefNumber('VAMC/DL/AMR/{YYYY}/{SEQ:5}', '2027', 42),
    'VAMC/DL/AMR/2027/00042'
  );
  const dlFile = getPdfFilenameForTemplate('DL_ANNUAL_MAINTENANCE_V1', 'DL', 'Okhla Tower', '2027');
  assert.ok(!dlFile.toLowerCase().includes('form-b'));
  assert.equal(dlFile, 'Fire-Safety-Report-DL-Okhla-Tower-2027.pdf');

  const mhFile = getPdfFilenameForTemplate('MH_FORM_B_V1', 'MH', 'Pune Plaza', '2026-H2');
  assert.equal(mhFile, 'Form-B-MH-Pune-Plaza-2026-H2.pdf');
  return `MH=${mhFile}, DL=${dlFile}`;
});

// ============================================================
// PHASE 8 — Generate 8 Snapshot PDFs + Post-Render Lint
// ============================================================

runTest('Phase 8: generate all 8 jurisdiction snapshot PDFs and pass post-render lint', () => {
  const samplesDir = path.resolve(process.cwd(), 'docs/jurisdiction-samples');
  fs.mkdirSync(samplesDir, { recursive: true });

  const fixtures: Array<{
    file: string;
    building: ResolveBuildingInput;
    org: ResolveOrgInput;
    expectedTemplate: string;
  }> = [
    {
      file: 'MH_FORM_B_V1.pdf',
      expectedTemplate: 'MH_FORM_B_V1',
      building: makeBuilding({ stateCode: 'MH', state: 'Maharashtra', city: 'Pune', pincode: '411001' }),
      org: BASE_ORG,
    },
    {
      file: 'DL_ANNUAL_MAINTENANCE_V1.pdf',
      expectedTemplate: 'DL_ANNUAL_MAINTENANCE_V1',
      building: makeBuilding({ stateCode: 'DL', state: 'Delhi', city: 'New Delhi', pincode: '110001' }),
      org: BASE_ORG,
    },
    {
      file: 'UP_A8_SUPPORT_V1.pdf',
      expectedTemplate: 'UP_A8_SUPPORT_V1',
      building: makeBuilding({ stateCode: 'UP', state: 'Uttar Pradesh', city: 'Noida', pincode: '201301' }),
      org: BASE_ORG,
    },
    {
      file: 'HR_ANNUAL_SUPPORT_V1.pdf',
      expectedTemplate: 'HR_ANNUAL_SUPPORT_V1',
      building: makeBuilding({ stateCode: 'HR', state: 'Haryana', city: 'Gurugram', pincode: '122002' }),
      org: BASE_ORG,
    },
    {
      file: 'RJ_ANNUAL_INSPECTION_V1.pdf',
      expectedTemplate: 'RJ_ANNUAL_INSPECTION_V1',
      building: makeBuilding({ stateCode: 'RJ', state: 'Rajasthan', city: 'Jaipur', pincode: '302001' }),
      org: BASE_ORG,
    },
    {
      file: 'GJ_SIXMONTHLY_SUPPORT_V1.pdf',
      expectedTemplate: 'GJ_SIXMONTHLY_SUPPORT_V1',
      building: makeBuilding({ stateCode: 'GJ', state: 'Gujarat', city: 'Ahmedabad', pincode: '380015' }),
      org: BASE_ORG,
    },
    {
      file: 'CH_ANNUAL_SUPPORT_V1.pdf',
      expectedTemplate: 'CH_ANNUAL_SUPPORT_V1',
      building: makeBuilding({ stateCode: 'CH', state: 'Chandigarh', city: 'Chandigarh', pincode: '160017' }),
      org: BASE_ORG,
    },
    {
      file: 'GENERIC_SERVICE_REPORT_V1.pdf',
      expectedTemplate: 'GENERIC_SERVICE_REPORT_V1',
      building: makeBuilding({ stateCode: null, jurisdictionCode: null, state: 'Karnataka', city: 'Bengaluru', pincode: '560001' }),
      org: BASE_ORG,
    },
  ];

  for (const fx of fixtures) {
    const resolved = resolveJurisdiction(fx.building, fx.org, DATE_JAN_2027);
    assert.equal(resolved.templateKey, fx.expectedTemplate);
    const ref = formatReportRefNumber(resolved.refFormat, resolved.period.periodCode, 1);
    const { buffer, renderedText } = generateJurisdictionReportPdf({
      resolved,
      reportNumber: ref,
      generatedAt: DATE_JAN_2027,
      company: {
        name: fx.org.name,
        address: fx.org.address,
        phone: fx.org.phone,
        email: fx.org.email,
        gstin: '07AABCV1234F1Z5',
        signatoryName: fx.org.signatoryName,
        signatoryDesignation: fx.org.signatoryDesignation,
      },
      building: {
        name: fx.building.name,
        address: fx.building.address,
        city: fx.building.city,
        state: fx.building.state,
        pincode: fx.building.pincode,
        occupancyType: fx.building.occupancyType,
        buildingHeight: fx.building.buildingHeight,
        localAuthority: fx.building.localAuthority,
        fscNumber: fx.building.fscNumber,
        fscDate: fx.building.fscDate,
        fscValidityDate: fx.building.fscValidityDate,
        fireNocNumber: fx.building.fireNocNumber,
        fireNocExpiryDate: fx.building.fireNocExpiryDate,
        clientName: 'Apex Estates Pvt Ltd',
      },
      equipments: [
        {
          assetTag: 'EXT-001',
          type: 'Fire Extinguisher',
          capacity: 'ABC Dry Powder 6kg',
          location: 'Block A - Floor 1 Lift Lobby',
          lastServiceDate: new Date('2026-07-10T00:00:00+05:30'),
          nextDueDate: new Date('2027-07-10T00:00:00+05:30'),
          status: 'VERIFIED',
        },
        {
          assetTag: 'HYD-001',
          type: 'Fire Hydrant',
          capacity: '63mm Single Headed Landing Valve',
          location: 'Block A - Ground Floor Staircase',
          lastServiceDate: new Date('2026-07-10T00:00:00+05:30'),
          nextDueDate: new Date('2027-01-10T00:00:00+05:30'),
          status: 'VERIFIED',
        },
      ],
      technicians: [
        {
          fullName: 'Amit Kumar',
          qualification: 'Diploma in Fire & Safety Engineering',
          certificateNumber: 'NIFS-2024-8821',
        },
      ],
      photos: [
        {
          assetTag: 'EXT-001',
          capturedAt: DATE_JAN_2027,
          latitude: 28.6139,
          longitude: 77.209,
          technicianName: 'Amit Kumar',
        },
      ],
    });

    assert.ok(buffer.length > 1000, `${fx.file} PDF buffer too small`);
    const lint = lintRenderedReportText(resolved.templateKey, renderedText, {
      hasEmpanelmentNumber: Boolean(resolved.stateFields.empanelmentNumber),
    });
    assert.equal(
      lint.ok,
      true,
      `Post-render lint failed for ${fx.file}: ${lint.violations.join('; ')}`
    );
    fs.writeFileSync(path.join(samplesDir, fx.file), buffer);
  }

  return '8 snapshot PDFs generated under docs/jurisdiction-samples/ and passed post-render lint';
});

// ============================================================
// PHASE 9 — 12 Delhi Sample Defect Regression Tests
// ============================================================

runTest('Phase 9: all 12 Delhi sample defects fixed and verified (4-asset Delhi sample)', () => {
  // Defect #3: Hydrant with ABC Dry Powder 6kg rejected; blank spec allowed with warning
  assert.equal(validateEquipmentSpec('Fire Hydrant', 'ABC Dry Powder 6kg').ok, false);
  assert.equal(validateEquipmentSpec('Fire Hydrant', '63mm Single Headed Landing Valve').ok, true);
  assert.equal(validateEquipmentSpec('Fire Extinguisher', 'ABC Dry Powder 6kg').ok, true);
  assert.equal(validateEquipmentSpec('Fire Hydrant', '').ok, true);

  // Defect #4: Next due ~15 days after 12m service rejected unless manualReason provided
  const badDue = validateEquipmentNextDueDate('2026-12-01', 12, '2026-12-16', null);
  assert.equal(badDue.ok, false);
  assert.equal(badDue.expectedNextDueIso, '2027-12-01');
  const reasonedDue = validateEquipmentNextDueDate('2026-12-01', 12, '2026-12-16', 'Hydro-test scheduled early');
  assert.equal(reasonedDue.ok, true);
  const exactDue = validateEquipmentNextDueDate('2026-12-01', 12, '2027-12-01', null);
  assert.equal(exactDue.ok, true);

  // Defect #11: Vague locations rejected
  assert.equal(validateEquipmentLocation('all building').ok, false);
  assert.equal(validateEquipmentLocation('Building No').ok, false);
  assert.equal(validateEquipmentLocation('Block A - Floor 2 Lift Lobby').ok, true);

  // Defect #12: Tag pattern enforced for new entries, warn-only for legacy
  assert.equal(validateAssetTagPattern('Fire Extinguisher', 'HTP-EXT-01', true).ok, true);
  assert.equal(validateAssetTagPattern('Fire Extinguisher', 'HTP-EXP-3', true).ok, false);
  const legacyWarn = validateAssetTagPattern('Fire Extinguisher', 'HTP-EXP-3', false);
  assert.equal(legacyWarn.ok, true);
  assert.ok(Boolean(legacyWarn.warning));

  // Defects #1, #2, #5, #6, #7, #8, #9, #10, #11 on 4-asset Delhi sample PDF
  const dlBuilding = makeBuilding({
    stateCode: 'DL',
    state: 'Delhi',
    city: 'New Delhi',
    pincode: '110001',
    address: 'Plot 24, Okhla Industrial Area Phase III',
  });
  // Defect #6: missing agency address/phone blocks generation
  const blockedOrg = resolveJurisdiction(
    dlBuilding,
    { ...BASE_ORG, address: null, phone: null },
    DATE_JAN_2027
  );
  assert.equal(blockedOrg.blocked, true);

  const resolvedDl = resolveJurisdiction(dlBuilding, BASE_ORG, DATE_JAN_2027);
  const { renderedText } = generateJurisdictionReportPdf({
    resolved: resolvedDl,
    reportNumber: 'VAMC/DL/AMR/2027/00001',
    generatedAt: DATE_JAN_2027,
    company: {
      name: BASE_ORG.name,
      address: BASE_ORG.address,
      phone: BASE_ORG.phone,
      email: BASE_ORG.email,
      signatoryName: BASE_ORG.signatoryName,
      signatoryDesignation: BASE_ORG.signatoryDesignation,
    },
    building: {
      name: dlBuilding.name,
      address: dlBuilding.address,
      city: dlBuilding.city,
      state: dlBuilding.state,
      pincode: dlBuilding.pincode,
      occupancyType: dlBuilding.occupancyType,
      buildingHeight: dlBuilding.buildingHeight,
      fscNumber: dlBuilding.fscNumber,
      fscDate: dlBuilding.fscDate,
      fscValidityDate: dlBuilding.fscValidityDate,
      clientName: 'Delhi Commercial Estates',
    },
    equipments: [
      { assetTag: 'HTP-EXT-01', type: 'Fire Extinguisher', capacity: 'ABC Dry Powder 6kg', location: 'Ground Floor - Reception', lastServiceDate: '2026-07-10', nextDueDate: '2027-07-10', status: 'VERIFIED' },
      { assetTag: 'HTP-EXT-02', type: 'Fire Extinguisher', capacity: 'CO2 4.5kg', location: 'Floor 1 - Server Room', lastServiceDate: '2026-07-10', nextDueDate: '2027-07-10', status: 'VERIFIED' },
      { assetTag: 'HTP-HYD-01', type: 'Fire Hydrant', capacity: '', location: 'Floor 1 - Staircase', lastServiceDate: '2026-07-10', nextDueDate: '2027-01-10', status: 'VERIFIED' },
      { assetTag: 'HTP-HR-01', type: 'Hose Reel', capacity: '20mm x 30m Drum', location: 'Floor 2 - Corridor', lastServiceDate: '2026-07-10', nextDueDate: '2027-01-10', status: 'VERIFIED' },
    ],
    technicians: [{ fullName: 'Ravi Verma', qualification: 'ITI Fire Safety', certificateNumber: 'DFS-TECH-109' }],
    photos: [{ assetTag: 'HTP-EXT-01', capturedAt: DATE_JAN_2027, latitude: null, longitude: null, technicianName: 'Ravi Verma' }],
  });

  // Verify all 12 defects are absent in regenerated Delhi report
  assert.ok(!/\bform[\s-]*b\b/i.test(renderedText), 'Defect #1: Form B must not appear in Delhi report');
  assert.ok(renderedText.includes(resolvedDl.period.label), 'Defect #2: consistent period');
  assert.ok(renderedText.includes('Spec not recorded'), 'Defect #3: blank hydrant spec prints Spec not recorded');
  assert.ok(!renderedText.includes('Private AMC Contractor'), 'Defect #5: no Private AMC Contractor');
  assert.ok(renderedText.includes('Licence: not applicable in Delhi'), 'Defect #5: explicit state licence note');
  assert.ok(!renderedText.includes('UTC timestamps'), 'Defect #7: no UTC timestamps');
  assert.ok(renderedText.includes('IST'), 'Defect #7: IST timestamps shown');
  assert.ok(renderedText.includes('location not captured'), 'Defect #7: no fake GPS when null');
  assert.ok(renderedText.includes('Owner / Occupier Acknowledgement'), 'Defect #8: owner ack block');
  assert.ok(renderedText.includes('Agency Seal'), 'Defect #8: agency seal box');
  assert.ok(!renderedText.includes('Integrity Hash Verified'), 'Defect #9: no Integrity Hash Verified');
  assert.ok(renderedText.includes('Verification code VAMC/DL/AMR/2027/00001'), 'Defect #9: verification code line');
  assert.ok(renderedText.includes('SP 7:2026'), 'Defect #10: SP 7:2026 standards line');
  assert.ok(!renderedText.includes('Trained under IS 2190 & NBC 2016'), 'Defect #10: no hardcoded training string');
  assert.ok(renderedText.includes('No assets registered — not inspected'), 'Defect #11: empty system sections');
  return 'All 12 Delhi sample defects verified fixed on 4-asset regeneration';
});

// ============================================================
// PHASE 10 — Per-State Due Dates & Due This Month Summary
// ============================================================

runTest('Phase 10: due dates for all 7 states + Due This Month grouping', () => {
  // MH & UP on 10 Jan 2027 -> due 31 Jan 2027 (Jan window)
  const mhDue = resolveJurisdiction(
    makeBuilding({ stateCode: 'MH', city: 'Pune', pincode: '411001' }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(mhDue.dueDateIso, '2027-01-31');

  const upDue = resolveJurisdiction(
    makeBuilding({ stateCode: 'UP', city: 'Noida', pincode: '201301' }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(upDue.dueDateIso, '2027-01-31');

  // DL & HR: 30 days before FSC anniversary (15 Apr 2027 - 30d = 16 Mar 2027)
  const dlDue = resolveJurisdiction(
    makeBuilding({
      stateCode: 'DL',
      city: 'New Delhi',
      pincode: '110001',
      fscDate: new Date('2025-04-15T00:00:00+05:30'),
    }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(dlDue.dueDateIso, '2027-03-16');

  const hrDue = resolveJurisdiction(
    makeBuilding({
      stateCode: 'HR',
      city: 'Gurugram',
      pincode: '122002',
      fscDate: new Date('2025-04-15T00:00:00+05:30'),
    }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(hrDue.dueDateIso, '2027-03-16');

  // RJ: 30 days before NOC expiry (01 Feb 2027 - 30d = 02 Jan 2027)
  const rjDue = resolveJurisdiction(
    makeBuilding({
      stateCode: 'RJ',
      city: 'Jaipur',
      pincode: '302001',
      fireNocExpiryDate: new Date('2027-02-01T00:00:00+05:30'),
    }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(rjDue.dueDateIso, '2027-01-02');

  // GJ: 6 months from last FSO inspection (2026-07-15 + 6m = 2027-01-15)
  const gjDue = resolveJurisdiction(
    makeBuilding({
      stateCode: 'GJ',
      city: 'Ahmedabad',
      pincode: '380015',
      stateFields: { lastFsoInspectionDate: '2026-07-15' },
    }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(gjDue.dueDateIso, '2027-01-15');

  // CH: July each year (first July = 2027-07-01)
  const chDue = resolveJurisdiction(
    makeBuilding({ stateCode: 'CH', city: 'Chandigarh', pincode: '160017' }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(chDue.dueDateIso, '2027-07-01');

  // Due This Month summary on 10 Jan 2027
  const summary = computeDueThisMonthByState(
    [
      { id: 'b1', name: 'Pune One', stateCode: 'MH', city: 'Pune' },
      { id: 'b2', name: 'Noida One', stateCode: 'UP', city: 'Noida' },
      { id: 'b3', name: 'Chandigarh One', stateCode: 'CH', city: 'Chandigarh' },
    ],
    DATE_JAN_2027
  );
  assert.equal(summary.find((s) => s.stateCode === 'MH')?.dueThisMonthCount, 1);
  assert.equal(summary.find((s) => s.stateCode === 'UP')?.dueThisMonthCount, 1);
  assert.equal(summary.find((s) => s.stateCode === 'CH')?.dueThisMonthCount, 0);
  return 'All 7 state due dates + Due This Month grouping verified';
});

// ============================================================
// PHASE 11 — Backfill Logic + Full Per-State Acceptance Table
// ============================================================

runTest('Phase 11: backfill planner maps legacy/state, extracts single PIN, never overwrites existing stateCode', () => {
  const existing = planBuildingBackfill({
    id: '1', name: 'Already Set', organizationId: 'o1', address: 'Plot 1', city: 'Pune', state: 'Maharashtra',
    stateCode: 'MH', pincode: '411001', jurisdictionCode: 'GENERAL',
  });
  assert.equal(existing.skip, true);

  const legacy = planBuildingBackfill({
    id: '2', name: 'Noida Site', organizationId: 'o1', address: 'Sector 62 Noida 201301', city: 'Noida', state: null,
    stateCode: null, pincode: null, jurisdictionCode: 'UP_NOIDA',
  });
  assert.equal(legacy.skip, false);
  assert.equal(legacy.stateCode, 'UP');
  assert.equal(legacy.suggestedPinFromAddress, '201301');
  assert.equal(legacy.jurisdictionNeedsReview, true); // PIN guessed from address

  const textState = planBuildingBackfill({
    id: '3', name: 'Delhi Site', organizationId: 'o1', address: 'Okhla Phase 3', city: 'New Delhi', state: 'NCT of Delhi',
    stateCode: null, pincode: '110020', jurisdictionCode: null,
  });
  assert.equal(textState.stateCode, 'DL');
  assert.equal(textState.jurisdictionNeedsReview, false);

  const unmapped = planBuildingBackfill({
    id: '4', name: 'Bengaluru Site', organizationId: 'o1', address: 'MG Road', city: 'Bengaluru', state: 'Karnataka',
    stateCode: null, pincode: '560001', jurisdictionCode: null,
  });
  assert.equal(unmapped.stateCode, null);
  assert.equal(unmapped.jurisdictionNeedsReview, true);
  assert.equal(extractSinglePinFromAddress('110001 and 201301'), null);
  return 'Idempotent skip + legacy map + exact state map + PIN extraction + unmapped flagged';
});

runTest('FINAL ACCEPTANCE TABLE: all 10 per-state & edge-case acceptance scenarios (10 Jan 2027)', () => {
  const runPdf = (b: ResolveBuildingInput, org: ResolveOrgInput) => {
    const resolved = resolveJurisdiction(b, org, DATE_JAN_2027);
    const ref = formatReportRefNumber(resolved.refFormat, resolved.period.periodCode, 1);
    const { renderedText } = generateJurisdictionReportPdf({
      resolved,
      reportNumber: ref,
      generatedAt: DATE_JAN_2027,
      company: {
        name: org.name, address: org.address, phone: org.phone, email: org.email,
        signatoryName: org.signatoryName, signatoryDesignation: org.signatoryDesignation,
      },
      building: {
        name: b.name, address: b.address, city: b.city, state: b.state, pincode: b.pincode,
        occupancyType: b.occupancyType, buildingHeight: b.buildingHeight, localAuthority: b.localAuthority,
        fscNumber: b.fscNumber, fscDate: b.fscDate, fscValidityDate: b.fscValidityDate,
        fireNocNumber: b.fireNocNumber, fireNocExpiryDate: b.fireNocExpiryDate, clientName: 'Mixed Client Corp',
      },
      equipments: [{ assetTag: 'EXT-01', type: 'Fire Extinguisher', capacity: 'ABC 6kg', location: 'Floor 1 Lobby', lastServiceDate: '2026-07-10', nextDueDate: '2027-07-10', status: 'VERIFIED' }],
    });
    return { resolved, renderedText };
  };

  // 1. MH (Pune, PIN 411001, MFS licence set)
  const mh = runPdf(makeBuilding({ stateCode: 'MH', state: 'Maharashtra', city: 'Pune', pincode: '411001' }), BASE_ORG);
  assert.equal(mh.resolved.templateKey, 'MH_FORM_B_V1');
  assert.equal(mh.resolved.period.label, '01 Jul 2026 – 31 Dec 2026');
  assert.ok(mh.renderedText.includes('MFS/LA/2026/00123'));
  assert.ok(mh.renderedText.includes('DSC registered on the licence'));
  assert.ok(mh.renderedText.includes('OWNER / OCCUPIER COVERING LETTER (DRAFT)'));
  assert.ok(mh.renderedText.includes('Attachment Checklist'));
  assert.ok(mh.renderedText.includes("FORM 'B'"));
  assert.ok(!mh.renderedText.includes('Integrity Hash'));

  // 2. MH (missing licence) -> blocked with checklist
  const mhNoLic = resolveJurisdiction(
    makeBuilding({ stateCode: 'MH', state: 'Maharashtra', city: 'Pune', pincode: '411001' }),
    { ...BASE_ORG, licenseNumber: null, agencyCredentials: [] },
    DATE_JAN_2027
  );
  assert.equal(mhNoLic.blocked, true);
  assert.ok(mhNoLic.blockReasons.includes('Add MFS licence number'));

  // 3. DL (New Delhi, PIN 110001)
  const dl = runPdf(makeBuilding({ stateCode: 'DL', state: 'Delhi', city: 'New Delhi', pincode: '110001' }), BASE_ORG);
  assert.equal(dl.resolved.templateKey, 'DL_ANNUAL_MAINTENANCE_V1');
  assert.ok(dl.renderedText.includes('FSC/2025/001'));
  assert.ok(dl.renderedText.includes('not a Fire Safety Certificate'));
  assert.ok(!/\bform[\s-]*b\b/i.test(dl.renderedText));

  // 4. UP (Noida, PIN 201301)
  const up = runPdf(makeBuilding({ stateCode: 'UP', state: 'Uttar Pradesh', city: 'Noida', pincode: '201301' }), BASE_ORG);
  assert.equal(up.resolved.templateKey, 'UP_A8_SUPPORT_V1');
  assert.equal(up.resolved.period.label, '01 Jul 2026 – 31 Dec 2026');
  assert.ok(up.renderedText.includes('Form A-8 Particulars Sheet'));
  assert.ok(up.renderedText.toLowerCase().includes('owner files form a-8'));

  // 5. HR (Gurugram, PIN 122002)
  const hr = runPdf(makeBuilding({ stateCode: 'HR', state: 'Haryana', city: 'Gurugram', pincode: '122002' }), BASE_ORG);
  assert.equal(hr.resolved.templateKey, 'HR_ANNUAL_SUPPORT_V1');
  assert.ok(hr.renderedText.includes('Self-Declaration'));
  assert.ok(!/\bempanelled\b/i.test(hr.renderedText));

  // 6. RJ (Jaipur, PIN 302001)
  const rj = runPdf(makeBuilding({ stateCode: 'RJ', state: 'Rajasthan', city: 'Jaipur', pincode: '302001' }), BASE_ORG);
  assert.equal(rj.resolved.templateKey, 'RJ_ANNUAL_INSPECTION_V1');
  assert.ok(rj.renderedText.includes('15 days before expiry'));
  assert.ok(rj.renderedText.includes('Mock drill'));
  assert.ok(!/\bform[\s-]*b\b/i.test(rj.renderedText));

  // 7. GJ (Ahmedabad, PIN 380015)
  const gj = runPdf(makeBuilding({ stateCode: 'GJ', state: 'Gujarat', city: 'Ahmedabad', pincode: '380015' }), BASE_ORG);
  assert.equal(gj.resolved.templateKey, 'GJ_SIXMONTHLY_SUPPORT_V1');
  assert.ok(gj.renderedText.includes('Fire Safety Officer Acknowledgement'));
  assert.ok(!/\bform[\s-]*b\b(?!-\d)/i.test(gj.renderedText));

  // 8. CH (Chandigarh, PIN 160017, no Form F text / no licence)
  const ch = runPdf(makeBuilding({ stateCode: 'CH', state: 'Chandigarh', city: 'Chandigarh', pincode: '160017' }), BASE_ORG);
  assert.equal(ch.resolved.templateKey, 'CH_ANNUAL_SUPPORT_V1');
  assert.equal(ch.resolved.period.label, '01 Jul 2025 – 30 Jun 2026');
  assert.ok(ch.renderedText.toLowerCase().includes('supports form f; not a certificate'));

  // 9. Unsupported (Bengaluru, PIN 560001, Karnataka)
  const ka = runPdf(makeBuilding({ stateCode: null, jurisdictionCode: null, state: 'Karnataka', city: 'Bengaluru', pincode: '560001' }), BASE_ORG);
  assert.equal(ka.resolved.templateKey, 'GENERIC_SERVICE_REPORT_V1');
  assert.equal(ka.resolved.supported, false);
  assert.ok(lintRenderedReportText('GENERIC_SERVICE_REPORT_V1', ka.renderedText).ok);

  // 10. Mixed client (one client, Pune + Noida -> 2 different templates)
  assert.notEqual(mh.resolved.templateKey, up.resolved.templateKey);
  assert.equal(mh.resolved.stateCode, 'MH');
  assert.equal(up.resolved.stateCode, 'UP');

  return '10/10 per-state & edge-case acceptance scenarios PASSED';
});

runTest('ON-by-default flag: enabled for all orgs by default; explicit false is emergency OFF; env ignored in prod', () => {
  const prevVercel = process.env.VERCEL_ENV;
  const prevNext = process.env.NEXT_PUBLIC_JURISDICTION_V2;
  try {
    process.env.VERCEL_ENV = 'production';
    process.env.NEXT_PUBLIC_JURISDICTION_V2 = 'true';
    assert.equal(isJurisdictionV2EnvEnabled(), false);
    assert.equal(isJurisdictionV2Enabled(null), true);
    assert.equal(isJurisdictionV2Enabled({}), true);
    assert.equal(isJurisdictionV2Enabled({ jurisdictionV2Enabled: true }), true);
    assert.equal(isJurisdictionV2Enabled({ jurisdictionV2Enabled: false }), false);

    delete process.env.VERCEL_ENV;
    process.env.NEXT_PUBLIC_JURISDICTION_V2 = 'true';
    assert.equal(isJurisdictionV2EnvEnabled(), true);
    // Emergency OFF switch still disables even when env is set
    assert.equal(isJurisdictionV2Enabled({ jurisdictionV2Enabled: false }), false);
    assert.equal(isJurisdictionV2Enabled({ jurisdictionV2Enabled: true }), true);
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercel;
    if (prevNext === undefined) delete process.env.NEXT_PUBLIC_JURISDICTION_V2;
    else process.env.NEXT_PUBLIC_JURISDICTION_V2 = prevNext;
  }
  return 'ON by default, emergency OFF respected, env ignored in production';
});

runTest('Old building with no state (stateCode=null, state=null) blocks report cleanly asking for state', () => {
  const noState = resolveJurisdiction(
    makeBuilding({
      stateCode: null,
      state: null,
      jurisdictionCode: null,
      city: 'Delhi',
    }),
    BASE_ORG,
    DATE_JAN_2027
  );
  assert.equal(noState.supported, false);
  assert.equal(noState.blocked, true);
  assert.ok(
    noState.blockReasons.some((r) => r.toLowerCase().includes("add the building's state"))
  );
  return 'Missing-state building asks for state cleanly without crashing';
});

const failed = results.filter((r) => !r.passed);
console.log(
  `\nSummary: ${results.length - failed.length}/${results.length} tests passed.`
);
if (failed.length > 0) {
  process.exit(1);
}
