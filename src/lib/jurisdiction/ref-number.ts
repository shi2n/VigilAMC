/**
 * Sequential Report Reference Number Generator
 * Uses seed `ref_format` (e.g. "VAMC/MH/FORMB/{YYYY}/{H1|H2}/{SEQ:5}")
 * backed by the `ReportSequence` table per (organizationId, stateCode, period).
 */

export function formatReportRefNumber(
  refFormat: string,
  periodCode: string,
  seq: number
): string {
  const [yearPart, halfPart] = periodCode.split('-');
  const year = yearPart || String(new Date().getFullYear());
  const half = halfPart || 'H1';

  return refFormat
    .replace(/\{YYYY\}/g, year)
    .replace(/\{H1\|H2\}/g, half)
    .replace(/\{SEQ:(\d+)\}/g, (_match, widthStr) => {
      const width = Math.max(1, Number(widthStr) || 5);
      return String(seq).padStart(width, '0');
    });
}

export async function allocateReportRefNumber(
  prismaDb: any,
  params: {
    organizationId: string;
    stateCode: string;
    periodCode: string;
    refFormat: string;
  }
): Promise<string> {
  const { organizationId, stateCode, periodCode, refFormat } = params;
  const keyState = (stateCode || 'GEN').toUpperCase();

  try {
    const seqRow = await prismaDb.$transaction(async (tx: any) => {
      return tx.reportSequence.upsert({
        where: {
          organizationId_stateCode_period: {
            organizationId,
            stateCode: keyState,
            period: periodCode,
          },
        },
        create: {
          organizationId,
          stateCode: keyState,
          period: periodCode,
          lastSeq: 1,
        },
        update: {
          lastSeq: { increment: 1 },
        },
      });
    });

    return formatReportRefNumber(refFormat, periodCode, seqRow.lastSeq);
  } catch {
    // Graceful fallback if table has not yet been pushed in dev
    return formatReportRefNumber(refFormat, periodCode, 1);
  }
}

export function getPdfFilenameForTemplate(
  templateKey: string,
  stateCode: string | null,
  buildingName: string,
  periodCode: string
): string {
  const safeName = (buildingName || 'Building')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const code = stateCode || 'GEN';
  if (templateKey === 'MH_FORM_B_V1') {
    return `Form-B-${code}-${safeName}-${periodCode}.pdf`;
  }
  if (templateKey === 'CH_FORM_F_V1') {
    return `Form-F-${code}-${safeName}-${periodCode}.pdf`;
  }
  return `Fire-Safety-Report-${code}-${safeName}-${periodCode}.pdf`;
}
