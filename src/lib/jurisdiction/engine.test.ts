import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getCatalogRule, listJurisdictionRules, stateFromGstin } from './catalog';
import {
  completedHalfYear,
  formatRef,
  lintForbidden,
  locationAcceptable,
  planSiteBackfill,
  resolveJurisdiction,
  resolveNextDue,
  stateChosenByServer,
  tagConforms,
  validateTypeSpec,
  formatIst,
} from './engine';
import { renderJurisdictionReport } from './render';
import type { ResolveInput, SiteFacts } from './types';

const AS_OF = '2026-12-13';

function site(partial: Partial<SiteFacts> = {}): SiteFacts {
  return {
    id: 'site-1',
    name: 'High Street Tower',
    addressLine1: 'Plot 12, Block C',
    city: 'Mumbai',
    district: 'Mumbai',
    pin: '400001',
    stateCode: 'MH',
    occupancyGroup: 'E',
    occupancySubdivision: 'E-1',
    heightM: 48,
    floors: 14,
    ownerName: 'Asha Rao',
    finalApprovalNo: 'CFO/2024/19',
    finalApprovalDate: '2024-03-01',
    provisionalApprovalNo: 'CFO/P/2023/4',
    amcOrderRef: 'AMC-19',
    amcFrom: '2026-01-01',
    amcTo: '2026-12-31',
    amcSystems: ['hydrant', 'extinguishers'],
    nocNo: 'FSC-100',
    fscNo: 'FSC-100',
    nocIssueDate: '2024-03-15',
    nocValidTo: '2027-03-14',
    nocAuthority: 'CFO',
    ...partial,
  };
}

function baseInput(partial: Partial<ResolveInput> = {}): ResolveInput {
  return {
    asOf: AS_OF,
    site: site(),
    clientLegalName: 'High Street Owners Association',
    agency: {
      legalName: 'West Coast Fire AMC',
      address: '12 Industrial Estate, Mumbai 400001',
      phone: '02240001111',
      email: 'ops@westcoast.example',
    },
    signatory: {
      name: 'R. Kulkarni',
      designation: 'Authorised signatory',
      qualification: 'Rule 12 qualified',
      dscSerial: 'DSC-1',
    },
    licence: { number: 'MFS-LA-1044', validFrom: '2026-01-01', validTo: '2026-12-31' },
    inspectionDate: '2026-12-10',
    equipmentCount: 4,
    photoCount: 2,
    seq: 7,
    ...partial,
  };
}

describe('catalog', () => {
  it('loads all 36 states and Maharashtra is group A half-yearly', () => {
    const all = listJurisdictionRules();
    assert.equal(all.length, 36);
    const mh = getCatalogRule('MH', AS_OF);
    assert.ok(mh);
    assert.equal(mh?.group, 'A');
    assert.equal(mh?.frequency, 'HALF_YEARLY');
    assert.equal(mh?.periodRule, 'FIXED_HALF_YEAR');
    assert.equal(getCatalogRule('CH', AS_OF)?.launchBlocked, true);
  });

  it('maps a GSTIN prefix to a state', () => {
    assert.equal(stateFromGstin('27AABCU9603R1ZM'), 'MH');
    assert.equal(stateFromGstin('07AAAAA0000A1Z5'), 'DL');
    assert.equal(stateFromGstin('09'), 'UP');
    assert.equal(stateFromGstin(''), null);
  });
});

describe('period', () => {
  it('uses the most recently completed half-year', () => {
    assert.deepEqual(
      { from: completedHalfYear('2027-01-10').from, to: completedHalfYear('2027-01-10').to },
      { from: '2026-07-01', to: '2026-12-31' }
    );
    assert.deepEqual(
      { from: completedHalfYear('2026-12-13').from, to: completedHalfYear('2026-12-13').to },
      { from: '2026-01-01', to: '2026-06-30' }
    );
    assert.equal(completedHalfYear('2026-07-02').from, '2026-01-01');
    assert.equal(completedHalfYear('2028-02-29').to, '2027-12-31');
  });
});

describe('next due', () => {
  it('adds the cycle to the last service date, including a leap day', () => {
    const bug = resolveNextDue({
      lastServiceDate: '2026-12-12',
      intervalMonths: 12,
      storedNextDue: '2026-12-27',
    });
    assert.equal(bug.nextDue, '2027-12-12');
    assert.equal(bug.corrected, true);
    assert.equal(bug.source, 'cycle');

    const leap = resolveNextDue({ lastServiceDate: '2024-02-29', intervalMonths: 12 });
    assert.equal(leap.nextDue, '2025-02-28');

    const manual = resolveNextDue({
      lastServiceDate: '2026-12-12',
      intervalMonths: 12,
      storedNextDue: '2027-01-05',
      overrideReason: 'Client shutdown window',
    });
    assert.equal(manual.nextDue, '2027-01-05');
    assert.equal(manual.source, 'override');
    assert.match(manual.note || '', /Client shutdown window/);
  });
});

describe('required fields and lint', () => {
  it('blocks a Maharashtra report when the PIN is missing', () => {
    const resolved = resolveJurisdiction(
      baseInput({ site: site({ pin: '', stateCode: 'MH' }) })
    );
    assert.ok(resolved);
    assert.equal(resolved?.blocked, true);
    assert.ok(resolved?.missing.some((row) => row.field === 'site.pin'));
  });

  it('blocks Chandigarh', () => {
    const resolved = resolveJurisdiction(
      baseInput({
        site: site({ stateCode: 'CH', city: 'Chandigarh', pin: '160017', district: 'Chandigarh' }),
      })
    );
    assert.equal(resolved?.blocked, true);
    assert.equal(resolved?.launchBlocked, true);
  });

  it('ignores a jurisdiction sent by the client', () => {
    assert.equal(stateChosenByServer('MH', 'DL', true), 'MH');
    const resolved = resolveJurisdiction(
      baseInput({ clientRequestedState: 'DL', site: site({ stateCode: 'MH' }) })
    );
    assert.equal(resolved?.stateCode, 'MH');
  });

  it('fails the forbidden-word lint when Form B is written into a Delhi report', () => {
    const rule = getCatalogRule('DL', AS_OF);
    assert.ok(rule);
    const bad = lintForbidden('This FORM-B certificate is issued for Delhi.', rule!.forbiddenElements);
    assert.equal(bad.ok, false);
    assert.ok(bad.hits.some((hit) => /form b/i.test(hit)));
    const clean = lintForbidden('Annual Fire Safety Maintenance Report for the premises.', rule!.forbiddenElements);
    assert.equal(clean.ok, true);
  });
});

describe('rendered reports', () => {
  it('names a Delhi report as an annual maintenance report and never Form B', () => {
    const input = baseInput({
      site: site({
        stateCode: 'DL',
        city: 'Delhi',
        district: 'New Delhi',
        pin: '110001',
        occupancySubdivision: 'D-1',
      }),
      licence: null,
    });
    const resolved = resolveJurisdiction(input);
    assert.ok(resolved);
    assert.match(resolved!.printedTitle, /Annual Fire Safety Maintenance Report/);
    assert.equal(resolved!.period.from, '2025-03-15');
    assert.equal(resolved!.period.to, '2026-03-15');
    assert.doesNotMatch(resolved!.printedTitle, /form b/i);
    const rule = getCatalogRule('DL', AS_OF)!;
    const rendered = renderJurisdictionReport(rule, resolved!, {
      agencyName: 'Shaizan Siddiqui Fire Agency',
      agencyAddress: 'Plot 4, Okhla, New Delhi 110020',
      agencyPhone: '9810011122',
      agencyEmail: 'office@shaizan.example',
      signatoryName: 'Shaizan Siddiqui',
      signatoryDesignation: 'Proprietor',
      site: input.site,
      clientLegalName: 'High Street Owners Association',
      equipment: [
        {
          assetTag: 'EXT-001',
          type: 'Fire Extinguisher',
          capacity: 'ABC 6kg',
          location: 'Block A, Ground floor lobby',
          lastServiceDate: '2026-12-12',
          nextDueDate: '2026-12-27',
          serviceIntervalMonths: 12,
        },
        {
          assetTag: 'HYD-001',
          type: 'Hydrant Valve',
          capacity: '63 mm landing valve',
          location: 'Block A, Terrace landing',
          lastServiceDate: '2026-06-01',
          serviceIntervalMonths: 12,
        },
      ],
      photos: [{ caption: 'Gauge', capturedAt: '2026-12-13T18:30:00.000Z' }],
    });
    assert.equal(rendered.lint.ok, true, rendered.lint.hits.join(','));
    assert.doesNotMatch(rendered.text, /form b/i);
    assert.doesNotMatch(rendered.text, /Integrity Hash Verified/i);
    assert.doesNotMatch(rendered.text, /Private AMC Contractor/i);
    assert.match(rendered.text, /2027-12-12|12 Dec 2027/);
    assert.match(rendered.text, /14 Dec 2026/);
    assert.match(rendered.text, /Hydrant and hose reel/);
    assert.match(rendered.text, /Owner or occupier acknowledgement/);
    assert.match(rendered.text, /Agency seal/);
    assert.match(rendered.text, /SP 7:2026/);
  });

  it('renders Maharashtra, Uttar Pradesh, Rajasthan and Karnataka without forbidden words', () => {
    const cases: Array<{ code: string; city: string; pin: string; district: string; licence: ResolveInput['licence'] }> = [
      { code: 'MH', city: 'Pune', pin: '411001', district: 'Pune', licence: { number: 'MFS-LA-9', validTo: '2027-01-01' } },
      { code: 'UP', city: 'Noida', pin: '201301', district: 'Gautam Buddha Nagar', licence: { number: 'UP-QA-22', validTo: '2027-06-01' } },
      { code: 'RJ', city: 'Jaipur', pin: '302001', district: 'Jaipur', licence: null },
      { code: 'KA', city: 'Bengaluru', pin: '560001', district: 'Bengaluru Urban', licence: null },
    ];
    for (const row of cases) {
      const input = baseInput({
        site: site({
          stateCode: row.code,
          city: row.city,
          pin: row.pin,
          district: row.district,
          riskCategory: 'MODERATE',
          fsoName: 'FSO',
          electricalAuditRef: 'EA-1',
          liftAuditRef: 'LF-1',
          mockDrillDate: '2026-11-01',
        }),
        signatory: {
          name: 'Signatory',
          designation: 'Lead',
          qualification: 'B.E. Fire',
          dscSerial: 'DSC',
          fsoCategory: 'A',
          fsoRegNo: 'FSO-1',
        },
        licence: row.licence,
      });
      const resolved = resolveJurisdiction(input);
      assert.ok(resolved, row.code);
      const rule = getCatalogRule(row.code, AS_OF)!;
      const rendered = renderJurisdictionReport(rule, resolved!, {
        agencyName: 'Sample Fire AMC',
        agencyAddress: `1 Main Road, ${row.city} ${row.pin}`,
        agencyPhone: '9800000000',
        agencyEmail: 'ops@example.com',
        licenceNumber: row.licence?.number,
        signatoryName: 'Signatory',
        signatoryDesignation: 'Lead',
        signatoryQualification: 'B.E. Fire',
        site: input.site,
        clientLegalName: 'Sample Client Pvt Ltd',
        equipment: [
          {
            assetTag: 'EXT-001',
            type: 'Fire Extinguisher',
            capacity: 'CO2 4.5kg',
            location: 'Wing B, First floor corridor',
            lastServiceDate: '2026-06-01',
            serviceIntervalMonths: 6,
          },
        ],
        photos: [],
        generatedAt: '2026-12-13T08:00:00.000Z',
      });
      assert.equal(rendered.lint.ok, true, `${row.code}: ${rendered.lint.hits.join(',')}\n${rendered.text}`);
      if (row.code === 'KA') {
        assert.doesNotMatch(rendered.text, /\bcertificate\b/i);
        assert.doesNotMatch(rendered.text, /\bstatutory\b/i);
        assert.doesNotMatch(rendered.text, /\bNOC\b/);
        assert.doesNotMatch(rendered.text, /form b/i);
        assert.match(rendered.text, /private service record/i);
      }
      if (row.code === 'MH') {
        assert.equal(resolved!.period.from, '2026-01-01');
        assert.equal(resolved!.period.to, '2026-06-30');
        assert.match(rendered.text, /Form B/);
        assert.match(rendered.text, /not included in this copy/i);
      }
      if (row.code === 'UP') {
        assert.match(rendered.text, /Form A-8/);
      }
      if (row.code === 'RJ') {
        assert.doesNotMatch(rendered.text, /\bNOC\b/);
        assert.doesNotMatch(rendered.text, /form b/i);
      }
    }
  });
});

describe('refs, equipment and backfill', () => {
  it('formats a sequential half-year reference', () => {
    const rule = getCatalogRule('MH', AS_OF)!;
    assert.equal(formatRef(rule.refFormat, { year: 2026, half: 'H1', seq: 7 }), 'VAMC/MH/FORMB/2026/H1/00007');
  });

  it('rejects a hydrant valve stored with an extinguisher spec and loose locations', () => {
    const mismatch = validateTypeSpec('Hydrant Valve', 'ABC Dry Powder 6kg');
    assert.equal(mismatch.ok, false);
    assert.equal(validateTypeSpec('Fire Extinguisher', 'ABC Dry Powder 6kg').ok, true);
    assert.equal(validateTypeSpec('Hydrant Valve', '63 mm landing valve').ok, true);
    assert.equal(tagConforms('EXT-001', 'Fire Extinguisher'), true);
    assert.equal(tagConforms('HTP-EXP-01', 'Fire Extinguisher'), false);
    assert.equal(locationAcceptable('all building').ok, false);
    assert.equal(locationAcceptable('Block A, Third floor lobby').ok, true);
  });

  it('maps Delhi, Noida and Gurgaon and flags missing PIN or district', () => {
    const plan = planSiteBackfill([
      { id: '1', jurisdictionCode: '1. Delhi', city: 'Delhi', pin: '', district: '' },
      { id: '2', jurisdictionCode: 'UP_NOIDA', city: 'Noida', pin: '201301', district: 'Gautam Buddha Nagar' },
      { id: '3', city: 'Gurgaon', state: 'Haryana', pin: '122001', district: 'Gurugram' },
      { id: '4', jurisdictionCode: 'Somewhere', pin: '000000', district: '' },
    ]);
    assert.equal(plan.updates[0].stateCode, 'DL');
    assert.equal(plan.updates[0].needsCompletion, true);
    assert.equal(plan.updates[1].stateCode, 'UP');
    assert.equal(plan.updates[1].needsCompletion, false);
    assert.equal(plan.updates[2].stateCode, 'HR');
    assert.equal(plan.counts.dl, 1);
    assert.equal(plan.counts.up, 1);
    assert.equal(plan.counts.hr, 1);
    assert.equal(plan.counts.unknown, 1);
  });

  it('prints photo time in IST, not UTC', () => {
    const stamp = formatIst('2026-12-13T18:30:00.000Z', true);
    assert.match(stamp, /14 Dec 2026/);
    assert.match(stamp, /IST/);
    assert.doesNotMatch(stamp, /18:30/);
  });
});
