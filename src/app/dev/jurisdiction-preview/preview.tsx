'use client';

import React, { useMemo, useState } from 'react';
import { AgencyJurisdictionFields, type AgencyJurisdictionValue } from '@/components/jurisdiction/AgencyJurisdictionFields';
import { SiteJurisdictionFields } from '@/components/jurisdiction/SiteJurisdictionFields';
import { JurisdictionEngineBar } from '@/components/jurisdiction/JurisdictionEngineBar';
import { getCatalogRule } from '@/lib/jurisdiction/catalog';
import { resolveJurisdiction } from '@/lib/jurisdiction/engine';
import { renderJurisdictionReport } from '@/lib/jurisdiction/render';
import type { ResolveInput, SiteFacts } from '@/lib/jurisdiction/types';

const AS_OF = '2026-12-13';

function facts(code: string, city: string, pin: string, district: string): ResolveInput {
  const site: SiteFacts = {
    id: `site-${code}`,
    name: `${city} Tower`,
    addressLine1: 'Plot 12, Block C',
    city,
    district,
    pin,
    stateCode: code,
    occupancyGroup: 'E',
    occupancySubdivision: 'E-1',
    heightM: 42,
    floors: 12,
    ownerName: 'Asha Rao',
    finalApprovalNo: 'CFO/2024/19',
    finalApprovalDate: '2024-03-01',
    provisionalApprovalNo: 'CFO/P/2023/4',
    amcOrderRef: 'AMC-19',
    amcFrom: '2026-01-01',
    amcTo: '2026-12-31',
    amcSystems: ['hydrant'],
    fscNo: 'FSC-100',
    nocNo: 'FSC-100',
    nocIssueDate: '2024-03-15',
    nocValidTo: '2027-03-14',
    nocAuthority: 'Local fire authority',
    fsoName: 'FSO',
    electricalAuditRef: 'EA-1',
    liftAuditRef: 'LF-1',
  };
  return {
    asOf: AS_OF,
    site,
    clientLegalName: 'Sample Owners Association',
    agency: { legalName: 'Sample Fire AMC', address: `1 Main Road, ${city}`, phone: '9800000000', email: 'ops@example.com' },
    signatory: { name: 'R. Kulkarni', designation: 'Authorised signatory', qualification: 'B.E. Fire', dscSerial: 'DSC-1', fsoCategory: 'A', fsoRegNo: 'FSO-1' },
    licence: code === 'KA' || code === 'RJ' ? null : { number: `${code}-LIC-100`, validTo: '2027-06-01' },
    inspectionDate: '2026-12-10',
    equipmentCount: 2,
    photoCount: 1,
    seq: 1,
  };
}

export function JurisdictionPreview({ part = 'all' }: { part?: string }) {
  const [hq, setHq] = useState<AgencyJurisdictionValue>({
    hqStateCode: 'MH',
    city: 'Pune',
    hqDistrict: 'Pune',
    hqPin: '411001',
    gstin: '27AAAAA0000A1Z5',
    operatingStates: ['MH', 'UP', 'RJ', 'KA'],
  });
  const [site, setSite] = useState<Record<string, any>>({
    address: 'Plot 12, Block C',
    city: 'Pune',
    district: 'Pune',
    pin: '411001',
    stateCode: 'MH',
    state: 'Maharashtra',
    occupancyGroup: 'E',
    heightM: '42',
    floors: '12',
    ownerName: 'Asha Rao',
  });

  const samples = useMemo(() => {
    return [
      ['MH', 'Pune', '411001', 'Pune'],
      ['UP', 'Noida', '201301', 'Gautam Buddha Nagar'],
      ['RJ', 'Jaipur', '302001', 'Jaipur'],
      ['KA', 'Bengaluru', '560001', 'Bengaluru Urban'],
    ].map(([code, city, pin, district]) => {
      const input = facts(code, city, pin, district);
      const resolution = resolveJurisdiction(input);
      const rule = getCatalogRule(code, AS_OF);
      const rendered = resolution && rule ? renderJurisdictionReport(rule, resolution, {
        agencyName: 'Sample Fire AMC',
        agencyAddress: `1 Main Road, ${city} ${pin}`,
        agencyPhone: '9800000000',
        agencyEmail: 'ops@example.com',
        licenceNumber: input.licence?.number,
        signatoryName: 'R. Kulkarni',
        signatoryDesignation: 'Authorised signatory',
        signatoryQualification: 'B.E. Fire',
        site: input.site,
        clientLegalName: 'Sample Owners Association',
        equipment: [
          { assetTag: 'EXT-001', type: 'Fire Extinguisher', capacity: 'ABC 6kg', location: 'Block A, Ground floor lobby', lastServiceDate: '2026-06-01', serviceIntervalMonths: 12 },
        ],
        photos: [{ caption: 'Gauge', capturedAt: '2026-12-13T18:30:00.000Z' }],
        generatedAt: '2026-12-13T08:00:00.000Z',
      }) : null;
      return { code, resolution, rendered };
    });
  }, []);

  const chipEngine = samples[0]?.resolution
    ? {
        enabled: true,
        chipLabel: samples[0].resolution.chipLabel,
        blocked: false,
        missing: [],
        statutoryTextOmitted: samples[0].resolution.statutoryTextOmitted,
        launchBlocked: false,
        group: samples[0].resolution.group,
      }
    : null;

  const show = (name: string) => part === 'all' || part === name;
  return (
    <main className="min-h-screen bg-[#FFF8F2] text-[#1C1917] p-6 space-y-8">
      {show('signup') && (
      <section data-testid="preview-signup" className="max-w-xl mx-auto bg-white rounded-2xl border border-[#FED7AA] p-4">
        <h1 className="font-bold mb-3">Agency signup — headquarters</h1>
        <AgencyJurisdictionFields value={hq} onChange={setHq} />
      </section>
      )}
      {show('site') && (
      <section data-testid="preview-site" className="max-w-3xl mx-auto bg-white rounded-2xl border border-[#FED7AA] p-4">
        <h1 className="font-bold mb-3">Client site</h1>
        <SiteJurisdictionFields value={site} onChange={setSite} />
      </section>
      )}
      {show('chip') && (
      <section data-testid="preview-chip" className="max-w-3xl mx-auto bg-white rounded-2xl border border-[#FED7AA] p-4">
        <h1 className="font-bold mb-3">Report jurisdiction</h1>
        {chipEngine && (
          <JurisdictionEngineBar
            engine={chipEngine}
            isAdmin
            siteId="site-mh"
            clientId="client-1"
            onChanged={() => undefined}
            onNotify={() => undefined}
          />
        )}
      </section>
      )}
      {samples.filter((sample) => show('reports') || show(sample.code.toLowerCase())).map((sample) => (
        <section key={sample.code} id={`report-${sample.code}`} className="max-w-3xl mx-auto bg-white rounded-2xl border border-[#FED7AA] p-4">
          <h2 className="font-bold">{sample.code}</h2>
          <pre className="whitespace-pre-wrap text-xs mt-2">{sample.rendered?.text}</pre>
        </section>
      ))}
    </main>
  );
}
