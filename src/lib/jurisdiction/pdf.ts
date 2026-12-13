import { jsPDF } from 'jspdf';
import { renderJurisdictionReport, ReportLintError, type RenderFacts } from './render';
import type { JurisdictionRule, Resolution } from './types';

export async function generateJurisdictionPdf(
  rule: JurisdictionRule,
  resolution: Resolution,
  facts: RenderFacts
): Promise<Buffer> {
  const rendered = renderJurisdictionReport(rule, resolution, facts);
  if (!rendered.lint.ok) {
    throw new ReportLintError(rendered.lint.hits);
  }

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const margin = 14;
  const width = 182;
  let y = 16;

  const ensure = (needed: number) => {
    if (y + needed > 286) {
      doc.addPage();
      y = 16;
    }
  };

  doc.setFont('times', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(28, 25, 23);
  const write = (text: string, size = 10, style: 'normal' | 'bold' = 'normal', gap = 5) => {
    doc.setFont('times', style);
    doc.setFontSize(size);
    const rows = doc.splitTextToSize(text, width) as string[];
    ensure(rows.length * gap + 1);
    doc.text(rows, margin, y);
    y += rows.length * gap;
  };

  write(rendered.title, 14, 'bold', 6);
  y += 1;
  for (const line of rendered.lines) {
    if (line === rendered.title) continue;
    const heading =
      /^(Inspected premises|Standards|System register|Defects and recommendations|Annexures to attach|Technician|Agency signatory|Agency seal|Owner or occupier acknowledgement|Photographs)$/.test(
        line
      );
    if (heading) y += 2;
    write(line, heading ? 11 : 9.5, heading ? 'bold' : 'normal', heading ? 5 : 4.2);
  }

  const bytes = doc.output('arraybuffer');
  return Buffer.from(bytes);
}
