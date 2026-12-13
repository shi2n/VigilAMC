/**
 * Write sample jurisdiction PDFs for MH, UP, RJ (group B) and KA (group C).
 * No database. Output: /tmp/jurisdiction-samples
 */
import { mkdirSync, writeFileSync } from 'fs';
import { getCatalogRule } from '../src/lib/jurisdiction/catalog';
import { resolveJurisdiction } from '../src/lib/jurisdiction/engine';
import { generateJurisdictionPdf } from '../src/lib/jurisdiction/pdf';
import type { ResolveInput, SiteFacts } from '../src/lib/jurisdiction/types';

const AS_OF = '2026-12-13';
const outDir = '/tmp/jurisdiction-samples';
mkdirSync(outDir, { recursive: true });

function inputFor(code: string, city: string, pin: string, district: string): ResolveInput {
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
    amcSystems: ['hydrant', 'extinguishers'],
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
    agency: { legalName: 'Sample Fire AMC', address: `1 Main Road, ${city} ${pin}`, phone: '9800000000', email: 'ops@example.com' },
    signatory: { name: 'R. Kulkarni', designation: 'Authorised signatory', qualification: 'B.E. Fire', dscSerial: 'DSC-1', fsoCategory: 'A', fsoRegNo: 'FSO-1' },
    licence: code === 'KA' || code === 'RJ' ? null : { number: `${code}-LIC-100`, validTo: '2027-06-01' },
    inspectionDate: '2026-12-10',
    equipmentCount: 2,
    photoCount: 1,
    seq: 3,
  };
}

async function main() {
  const rows = [
    ['MH', 'Pune', '411001', 'Pune'],
    ['UP', 'Noida', '201301', 'Gautam Buddha Nagar'],
    ['RJ', 'Jaipur', '302001', 'Jaipur'],
    ['KA', 'Bengaluru', '560001', 'Bengaluru Urban'],
  ] as const;
  for (const [code, city, pin, district] of rows) {
    const input = inputFor(code, city, pin, district);
    const resolution = resolveJurisdiction(input);
    const rule = getCatalogRule(code, AS_OF);
    if (!resolution || !rule) throw new Error(`No resolution for ${code}`);
    if (resolution.blocked) {
      console.log(code, 'BLOCKED', resolution.missing.map((row) => row.field).join(','));
    }
    const pdf = await generateJurisdictionPdf(rule, resolution, {
      agencyName: 'Sample Fire AMC',
      agencyAddress: `1 Main Road, ${city} ${pin}`,
      agencyPhone: '9800000000',
      agencyEmail: 'ops@example.com',
      licenceNumber: input.licence?.number || null,
      signatoryName: 'R. Kulkarni',
      signatoryDesignation: 'Authorised signatory',
      signatoryQualification: 'B.E. Fire',
      dscSerial: 'DSC-1',
      site: input.site,
      clientLegalName: 'Sample Owners Association',
      equipment: [
        { assetTag: 'EXT-001', type: 'Fire Extinguisher', capacity: 'ABC 6kg', location: 'Block A, Ground floor lobby', lastServiceDate: '2026-06-01', serviceIntervalMonths: 12 },
        { assetTag: 'HYD-001', type: 'Hydrant Valve', capacity: '63 mm landing valve', location: 'Block A, Terrace landing', lastServiceDate: '2026-06-01', serviceIntervalMonths: 12 },
      ],
      photos: [{ caption: 'Pressure gauge', capturedAt: '2026-12-13T18:30:00.000Z', latitude: 18.52, longitude: 73.85 }],
      generatedAt: '2026-12-13T08:00:00.000Z',
    });
    const file = `${outDir}/${code}.pdf`;
    writeFileSync(file, pdf);
    console.log(code, resolution.printedTitle, resolution.blocked ? 'blocked-but-rendered' : 'ok', file, pdf.length);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
