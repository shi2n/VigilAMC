import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getJurisdictionSeed } from '../jurisdiction/rules';
import {
  formatCalendarDateIndia,
  formatIstDateTime,
  getIstCalendarDate,
  type ResolvedJurisdiction,
} from '../jurisdiction/resolve';

export interface JurisdictionPdfEquipmentRow {
  assetTag: string;
  type: string;
  capacity?: string | null;
  location?: string | null;
  lastServiceDate?: Date | string | null;
  nextDueDate?: Date | string | null;
  manualDueReason?: string | null;
  status?: string | null;
  workDone?: string | null;
}

export interface JurisdictionPdfPhoto {
  assetTag?: string | null;
  capturedAt?: Date | string | null;
  latitude?: number | null;
  longitude?: number | null;
  technicianName?: string | null;
  caption?: string | null;
}

export interface JurisdictionPdfInput {
  resolved: ResolvedJurisdiction;
  reportNumber: string;
  generatedAt: Date;
  company: {
    name?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    phone?: string | null;
    email?: string | null;
    gstin?: string | null;
    signatoryName?: string | null;
    signatoryDesignation?: string | null;
    signatoryQualification?: string | null;
  };
  building: {
    name?: string | null;
    address?: string | null;
    city?: string | null;
    district?: string | null;
    state?: string | null;
    pincode?: string | null;
    occupancyType?: string | null;
    buildingHeight?: string | null;
    localAuthority?: string | null;
    fscNumber?: string | null;
    fscDate?: Date | string | null;
    fscValidityDate?: Date | string | null;
    fireNocNumber?: string | null;
    fireNocIssueDate?: Date | string | null;
    fireNocExpiryDate?: Date | string | null;
    clientName?: string | null;
  };
  equipments: JurisdictionPdfEquipmentRow[];
  findings?: Array<{ title: string; severity?: string; status?: string; action?: string }>;
  technicians?: Array<{
    fullName: string;
    qualification?: string | null;
    certificateNumber?: string | null;
  }>;
  photos?: JurisdictionPdfPhoto[];
  mockDrill?: {
    date?: string | null;
    participants?: number | null;
    notes?: string | null;
  } | null;
}

const FLAME: [number, number, number] = [234, 88, 12];
const CHARCOAL: [number, number, number] = [28, 25, 23];
const BODY_TEXT: [number, number, number] = [68, 64, 60];
const WARM_BG: [number, number, number] = [255, 248, 242];
const BORDER: [number, number, number] = [254, 215, 170];

function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return 'Not recorded';
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return 'Not recorded';
  return formatCalendarDateIndia(getIstCalendarDate(dt));
}

function classifyEquipmentSectionIndex(type: string): number {
  const t = (type || '').toLowerCase();
  if (t.includes('extinguisher') || t.includes('abc') || t.includes('co2') || t.includes('foam')) return 0;
  if (t.includes('pump') || t.includes('tank') || t.includes('water')) return 1;
  if (t.includes('hydrant') || t.includes('hose')) return 2;
  if (t.includes('sprinkler')) return 3;
  if (t.includes('alarm') || t.includes('detector') || t.includes('panel') || t.includes('pa') || t.includes('talkback') || t.includes('mcp') || t.includes('hooter')) return 4;
  if (t.includes('exit') || t.includes('signage') || t.includes('door') || t.includes('passive')) return 5;
  if (t.includes('lighting') || t.includes('dg') || t.includes('emergency light')) return 6;
  if (t.includes('lift') || t.includes('control room')) return 7;
  return 0;
}

export function generateJurisdictionReportPdf(input: JurisdictionPdfInput): {
  buffer: Buffer;
  renderedText: string;
} {
  const seed = getJurisdictionSeed();
  const { resolved, reportNumber, generatedAt, company, building } = input;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const textChunks: string[] = [];

  const emitText = (
    text: string | string[],
    x: number,
    y: number,
    options?: Record<string, unknown>
  ) => {
    const arr = Array.isArray(text) ? text : [text];
    for (const line of arr) textChunks.push(line);
    doc.text(text, x, y, options as any);
  };

  let y = 14;
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  const ensureSpace = (needed: number) => {
    if (y + needed > 276) {
      doc.addPage();
      y = 16;
    }
  };

  // Top Flame accent bar
  doc.setFillColor(...FLAME);
  doc.rect(0, 0, pageWidth, 4, 'F');

  // Header metadata row
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...FLAME);
  const headerTag = resolved.isStatutory
    ? `${resolved.stateName?.toUpperCase() || ''} STATUTORY FILING · ${resolved.templateKey}`
    : resolved.supported
      ? `${resolved.stateName?.toUpperCase() || ''} MAINTENANCE RECORD`
      : 'PRIVATE SERVICE RECORD';
  emitText(headerTag, margin, y);
  doc.setTextColor(...BODY_TEXT);
  emitText(`REF: ${reportNumber}`, pageWidth - margin, y, { align: 'right' });
  y += 6;

  // DRAFT stamp when unverified or incomplete period
  if (resolved.isDraft) {
    doc.setFillColor(254, 243, 199);
    doc.setDrawColor(217, 119, 6);
    doc.roundedRect(margin, y, contentWidth, 8, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(180, 83, 9);
    emitText(
      resolved.draftReason || 'DRAFT — wording not yet verified',
      pageWidth / 2,
      y + 5.2,
      { align: 'center' }
    );
    y += 11;
  }

  // Document Title & Subtitle (strictly from resolver/seed)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(...CHARCOAL);
  const titleLines = doc.splitTextToSize(resolved.title, contentWidth);
  emitText(titleLines, margin, y);
  y += titleLines.length * 5.8 + 1;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...BODY_TEXT);
  const subLines = doc.splitTextToSize(resolved.subtitle, contentWidth);
  emitText(subLines, margin, y);
  y += subLines.length * 4.4 + 3;

  // Non-statutory / unsupported banner
  if (resolved.banner) {
    doc.setFillColor(...WARM_BG);
    doc.setDrawColor(...BORDER);
    const bannerLines = doc.splitTextToSize(resolved.banner, contentWidth - 6);
    const bh = bannerLines.length * 4.2 + 4.5;
    doc.roundedRect(margin, y, contentWidth, bh, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...CHARCOAL);
    emitText(bannerLines, margin + 3, y + 4.8);
    y += bh + 3;
  }

  // Period & Due Date strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 12, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...CHARCOAL);
  emitText(`Reporting Period: ${resolved.period.label}`, margin + 3, y + 4.8);
  emitText(
    `Generated: ${formatIstDateTime(generatedAt)}`,
    pageWidth - margin - 3,
    y + 4.8,
    { align: 'right' }
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...BODY_TEXT);
  emitText(
    `Next Due Date: ${resolved.dueDateLabel || 'Not set'} · Rules Version: ${resolved.rulesVersion}`,
    margin + 3,
    y + 9.6
  );
  y += 15;

  // Shared Base: Agency Block + Premises Block
  const licenceRowValue = resolved.resolvedLicenceNumber
    ? resolved.resolvedLicenceNumber
    : resolved.stateCode === 'MH' || resolved.stateCode === 'CH' || resolved.stateCode === 'UP'
      ? 'Licence: not provided'
      : resolved.stateName
        ? `Licence: not applicable in ${resolved.stateName}`
        : 'Licence: not applicable';

  const premisesAddr = [
    building.address,
    building.city,
    building.district ? `Dist. ${building.district}` : null,
    building.state || resolved.stateName,
    building.pincode ? `PIN ${building.pincode}` : null,
  ]
    .filter(Boolean)
    .join(', ');

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: CHARCOAL, textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 8, textColor: CHARCOAL },
    head: [['Servicing Agency Details', 'Building / Premises Details']],
    body: [
      [
        [
          `Agency: ${company.name || 'Not provided'}`,
          `Address: ${company.address || 'Not provided'}`,
          `Phone: ${company.phone || 'Not provided'} | Email: ${company.email || 'Not provided'}`,
          `GSTIN: ${company.gstin || 'Not provided'}`,
          `${licenceRowValue}`,
        ].join('\n'),
        [
          `Premises: ${building.name || 'Not provided'}`,
          `Address: ${premisesAddr || 'Not provided'}`,
          `Owner / Client: ${resolved.stateFields.ownerName || building.clientName || 'Not provided'}`,
          `Occupancy: ${building.occupancyType || 'Not recorded'}${resolved.stateFields.occupancyGroup ? ` (${resolved.stateFields.occupancyGroup})` : ''} | Height: ${building.buildingHeight || 'Not recorded'}`,
          `Authority: ${building.localAuthority || 'Not recorded'}`,
        ].join('\n'),
      ],
    ],
  });
  textChunks.push(
    company.name || '',
    company.address || '',
    licenceRowValue,
    building.name || '',
    premisesAddr
  );
  y = (doc as any).lastAutoTable.finalY + 4;

  // Statutory / Reference Details (only when supported — never print NOC/FSC words on GENERIC_SERVICE_REPORT_V1)
  if (resolved.supported) {
    ensureSpace(22);
    const refRows: string[][] = [
      ['FSC / Approval Reference', building.fscNumber || building.fireNocNumber || 'Not recorded'],
      ['Issue Date', fmtDate(building.fscDate || building.fireNocIssueDate)],
      ['Valid Until', fmtDate(building.fscValidityDate || building.fireNocExpiryDate)],
    ];
    if (resolved.stateCode === 'MH' && resolved.stateFields.provisionalApprovalNo) {
      refRows.push(['Provisional Approval Ref', resolved.stateFields.provisionalApprovalNo]);
    }
    if (resolved.stateCode === 'HR' && resolved.stateFields.empanelmentNumber) {
      refRows.push(['State Empanelment No.', resolved.stateFields.empanelmentNumber]);
    }

    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: FLAME, textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: CHARCOAL },
      head: [['Reference Field', 'Recorded Value']],
      body: refRows,
    });
    for (const r of refRows) textChunks.push(r.join(' '));
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // =========================================================================
  // PER-TEMPLATE PARTIALS (strictly driven by templateKey + seed data)
  // =========================================================================

  if (resolved.templateKey === 'MH_FORM_B_V1' && resolved.statutoryText) {
    ensureSpace(55);
    doc.setFillColor(...WARM_BG);
    doc.setDrawColor(...FLAME);
    doc.roundedRect(margin, y, contentWidth, 4, 1, 1, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...CHARCOAL);
    y += 8;
    if (resolved.statutoryText.heading) {
      emitText(resolved.statutoryText.heading, margin, y);
      y += 5;
    }
    if (resolved.statutoryText.subheading) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      const subL = doc.splitTextToSize(resolved.statutoryText.subheading, contentWidth);
      emitText(subL, margin, y);
      y += subL.length * 4.2 + 2;
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    for (const para of resolved.statutoryText.body || []) {
      ensureSpace(14);
      const pLines = doc.splitTextToSize(para, contentWidth);
      emitText(pLines, margin, y);
      y += pLines.length * 4.2 + 2;
    }

    // MH specific notes: DSC placeholder, one-agency-per-system-group, separate doc, optional Form B-1
    ensureSpace(26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...BODY_TEXT);
    const mhNotes = [
      `MFS Licence No.: ${resolved.resolvedLicenceNumber || 'NOT PROVIDED'} | Signatory Qualification (Rule 12): ${company.signatoryQualification || 'To be verified'}`,
      'Digital Signature: To be digitally signed with the DSC registered on the licence.',
      'Compliance Note: One licensed agency per system group (water-based; detection/alarm/suppression; passive). Separate document per building.',
      ...(resolved.stateFields.iotFormB1Enabled
        ? ['IoT Automated Continuous Monitoring System: Form B-1 (Rule 4(5)) enabled for this building.']
        : []),
    ];
    for (const note of mhNotes) {
      const lines = doc.splitTextToSize(note, contentWidth);
      emitText(lines, margin, y);
      y += lines.length * 4 + 1;
    }

    // Attachment checklist (explicitly without AMC price)
    ensureSpace(32);
    autoTable(doc, {
      startY: y + 1,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: CHARCOAL, textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: CHARCOAL },
      head: [['Maharashtra Form B Attachment Checklist']],
      body: resolved.annexures.map((a) => [`[ ] ${a}`]),
    });
    textChunks.push('Maharashtra Form B Attachment Checklist');
    for (const a of resolved.annexures) textChunks.push(a);
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  if (resolved.templateKey === 'DL_ANNUAL_MAINTENANCE_V1') {
    if (resolved.stateFields.agencyIsEmpanelledAuditor) {
      ensureSpace(14);
      doc.setFillColor(254, 226, 226);
      doc.setDrawColor(220, 38, 38);
      doc.roundedRect(margin, y, contentWidth, 10, 1.5, 1.5, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(185, 28, 28);
      emitText(
        'CONFLICT WARNING: An AMC servicing agency cannot act as the empanelled auditor for a building it maintains.',
        margin + 3,
        y + 6
      );
      y += 13;
    }
  }

  if (resolved.templateKey === 'UP_A8_SUPPORT_V1') {
    ensureSpace(46);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...CHARCOAL);
    emitText(
      'Form A-8 Particulars Sheet (Owner files Form A-8 on the UP Fire Portal)',
      margin,
      y
    );
    y += 4;
    const upRows = [
      ['FSC / Approval No. & Date', `${building.fscNumber || 'Not recorded'} (${fmtDate(building.fscDate)})`],
      ['FSC Validity', fmtDate(building.fscValidityDate)],
      ['Occupancy Group', resolved.stateFields.occupancyGroup || building.occupancyType || 'Not recorded'],
      ['Agency Licence (UP Qualified Agency)', resolved.resolvedLicenceNumber || 'Not provided'],
      ['Maintenance Period', resolved.period.label],
      ['Electrical Safety Audit Ref', resolved.stateFields.electricalSafetyAuditRef || 'Not recorded'],
      ['Lift Safety Audit Ref', resolved.stateFields.liftSafetyAuditRef || 'Not recorded'],
      ['Fire Safety Officer', resolved.stateFields.fireSafetyOfficerName || 'Not recorded'],
      ['Filing Note', 'Owner/occupier files Form A-8 on the UP fire portal. No pre-signed owner declaration is included.'],
    ];
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: CHARCOAL, textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: CHARCOAL },
      head: [['Form A-8 Particular', 'Recorded Detail']],
      body: upRows,
    });
    for (const r of upRows) textChunks.push(r.join(' '));
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  if (resolved.templateKey === 'HR_ANNUAL_SUPPORT_V1') {
    ensureSpace(24);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...CHARCOAL);
    emitText('Particulars for Owner Annual Self-Declaration (Haryana)', margin, y);
    y += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...BODY_TEXT);
    const hrNote =
      'This maintenance record summarizes equipment servicing for the owner/occupier annual self-declaration under the Haryana Fire and Emergency Services Act, 2022. Keep dated photographs and maintenance logs for random inspection verification.';
    const hrLines = doc.splitTextToSize(hrNote, contentWidth);
    emitText(hrLines, margin, y);
    y += hrLines.length * 4 + 4;
  }

  if (resolved.templateKey === 'RJ_ANNUAL_INSPECTION_V1') {
    ensureSpace(26);
    doc.setFillColor(...WARM_BG);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(margin, y, contentWidth, 12, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...CHARCOAL);
    emitText(
      'Rajasthan Fire Renewal Reminder: Apply online at least 15 days before expiry (SSO ID > LSG Online Services). Late-renewal penalty Rs 5,000 per public notice.',
      margin + 3,
      y + 5.5
    );
    y += 15;
  }

  if (resolved.templateKey === 'GJ_SIXMONTHLY_SUPPORT_V1') {
    ensureSpace(26);
    const fsoRows = [
      ['Fire Safety Officer Name', resolved.stateFields.fireSafetyOfficerName || 'Optional / Not recorded'],
      ['FSO Category (G / A / S)', resolved.stateFields.fsoCategory || 'Not recorded'],
      ['FSO Registration No.', resolved.stateFields.fsoRegistrationNo || 'Not recorded'],
      ['FSO Acknowledgement Signature & Date', '____________________________________   Date: ____________'],
    ];
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: CHARCOAL, textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 8, textColor: CHARCOAL },
      head: [['Gujarat Fire Safety Officer Acknowledgement (Optional)', 'Details']],
      body: fsoRows,
    });
    textChunks.push('Gujarat Fire Safety Officer Acknowledgement (Optional)');
    for (const r of fsoRows) textChunks.push(r.join(' '));
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  if (
    resolved.templateKey === 'CH_ANNUAL_SUPPORT_V1' ||
    resolved.templateKey === 'CH_FORM_F_V1'
  ) {
    ensureSpace(14);
    doc.setFillColor(...WARM_BG);
    doc.setDrawColor(...BORDER);
    doc.roundedRect(margin, y, contentWidth, 11, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...CHARCOAL);
    emitText(
      'The annual compliance certificate does not amount to the grant, renewal or continuation of a Fire Safety Certificate.',
      margin + 3,
      y + 6.2
    );
    y += 14;
  }

  // =========================================================================
  // SYSTEM-WISE EQUIPMENT REGISTER (all 9 groups from seed.global.system_sections)
  // =========================================================================
  ensureSpace(24);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...CHARCOAL);
  emitText('System-Wise Fire Safety Equipment Register', margin, y);
  y += 4;

  const grouped: JurisdictionPdfEquipmentRow[][] = seed.global.system_sections.map(() => []);
  for (const eq of input.equipments) {
    const idx = classifyEquipmentSectionIndex(eq.type);
    grouped[idx].push(eq);
  }

  const registerBody: string[][] = [];
  seed.global.system_sections.forEach((sectionTitle, idx) => {
    registerBody.push([sectionTitle, '', '', '', '', '']);
    if (idx === 8) {
      // Mock drill section
      if (input.mockDrill?.date) {
        registerBody.push([
          'MOCK-DRILL',
          'Evacuation & Fire Drill',
          `${input.mockDrill.participants ?? 'N/A'} participants`,
          input.mockDrill.notes || 'Conducted on premises',
          input.mockDrill.date,
          'RECORDED',
        ]);
      } else {
        registerBody.push([
          '—',
          'Mock drill',
          'No mock drill recorded in period',
          '—',
          '—',
          'NOT CONDUCTED',
        ]);
      }
      return;
    }

    const items = grouped[idx];
    if (items.length === 0) {
      registerBody.push([
        '—',
        'No assets registered — not inspected',
        '—',
        '—',
        '—',
        'NOT INSPECTED',
      ]);
    } else {
      for (const eq of items) {
        const cap = eq.capacity && eq.capacity.trim() ? eq.capacity.trim() : 'Spec not recorded';
        const dueText = eq.nextDueDate
          ? `${fmtDate(eq.nextDueDate)}${eq.manualDueReason ? ` (${eq.manualDueReason})` : ''}`
          : 'No due date set';
        registerBody.push([
          eq.assetTag,
          eq.type,
          cap,
          eq.location || 'Location not recorded',
          `Last: ${fmtDate(eq.lastServiceDate)}\nDue: ${dueText}`,
          eq.status || 'VERIFIED',
        ]);
      }
    }
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: CHARCOAL, textColor: [255, 255, 255], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.2, textColor: CHARCOAL },
    head: [['Asset Tag', 'System / Type', 'Specification', 'Location', 'Service Dates', 'Status']],
    body: registerBody,
  });
  for (const row of registerBody) textChunks.push(row.join(' '));
  y = (doc as any).lastAutoTable.finalY + 5;

  // Findings & Corrective Actions
  if (input.findings && input.findings.length > 0) {
    ensureSpace(22);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: FLAME, textColor: [255, 255, 255], fontSize: 8 },
      bodyStyles: { fontSize: 7.5, textColor: CHARCOAL },
      head: [['Finding', 'Severity', 'Status', 'Corrective Action']],
      body: input.findings.map((f) => [
        f.title,
        f.severity || 'MEDIUM',
        f.status || 'OPEN',
        f.action || 'Scheduled',
      ]),
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // Technician Credentials (replaces hardcoded "Trained under IS 2190 & NBC 2016")
  if (input.technicians && input.technicians.length > 0) {
    ensureSpace(20);
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: CHARCOAL, textColor: [255, 255, 255], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.5, textColor: CHARCOAL },
      head: [['Inspecting Technician', 'Qualification', 'Certificate Ref']],
      body: input.technicians.map((t) => [
        t.fullName,
        t.qualification || 'Qualification not recorded',
        t.certificateNumber || 'Not recorded',
      ]),
    });
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // Photo Appendix (IST timestamps; only claim GPS when lat/lng captured)
  if (input.photos && input.photos.length > 0) {
    ensureSpace(24);
    const photoBody = input.photos.map((p) => {
      const hasGps =
        typeof p.latitude === 'number' && typeof p.longitude === 'number';
      const captured = p.capturedAt
        ? formatIstDateTime(p.capturedAt instanceof Date ? p.capturedAt : new Date(p.capturedAt))
        : 'Timestamp not recorded';
      return [
        p.assetTag || 'General',
        captured,
        hasGps
          ? `GPS: ${p.latitude!.toFixed(5)}, ${p.longitude!.toFixed(5)}`
          : 'location not captured',
        [p.technicianName, p.caption].filter(Boolean).join(' — ') || '—',
      ];
    });
    autoTable(doc, {
      startY: y,
      margin: { left: margin, right: margin },
      theme: 'grid',
      headStyles: { fillColor: CHARCOAL, textColor: [255, 255, 255], fontSize: 7.5 },
      bodyStyles: { fontSize: 7.5, textColor: CHARCOAL },
      head: [['Asset Tag', 'Captured (IST)', 'Location Capture', 'Technician / Caption']],
      body: photoBody,
    });
    for (const r of photoBody) textChunks.push(r.join(' '));
    y = (doc as any).lastAutoTable.finalY + 5;
  }

  // Owner / Occupier Acknowledgement + Agency Signatory & Seal Box (on every template)
  ensureSpace(34);
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: CHARCOAL, textColor: [255, 255, 255], fontSize: 8 },
    bodyStyles: { fontSize: 7.8, textColor: CHARCOAL, minCellHeight: 22 },
    head: [['Agency Authorized Signatory & Seal', 'Owner / Occupier Acknowledgement']],
    body: [
      [
        [
          `Name: ${company.signatoryName || 'Not recorded'}`,
          `Designation: ${company.signatoryDesignation || 'Authorized Signatory'}`,
          `Agency Seal: [   STAMP / SEAL   ]`,
          `Date: ${formatCalendarDateIndia(getIstCalendarDate(generatedAt))}`,
        ].join('\n'),
        [
          `Name: ${resolved.stateFields.ownerName || building.clientName || '____________________'}`,
          `Designation: ____________________`,
          `Signature: ______________________`,
          `Date: ___________________________`,
        ].join('\n'),
      ],
    ],
  });
  textChunks.push(
    company.signatoryName || '',
    company.signatoryDesignation || '',
    'Owner / Occupier Acknowledgement',
    'Agency Seal'
  );
  y = (doc as any).lastAutoTable.finalY + 5;

  // Maharashtra Owner Covering Letter DRAFT Page
  if (resolved.templateKey === 'MH_FORM_B_V1') {
    doc.addPage();
    y = 18;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...CHARCOAL);
    emitText('OWNER / OCCUPIER COVERING LETTER (DRAFT)', margin, y);
    y += 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    const coverLines = [
      'To,',
      'The Director, Maharashtra Fire & Emergency Services / Chief Fire Officer,',
      `${building.localAuthority || `${building.city || ''} Municipal Fire Brigade`}`,
      '',
      `Date: ${formatCalendarDateIndia(getIstCalendarDate(generatedAt))}`,
      `Subject: Submission of Six-Monthly Form B for ${building.name || 'Building'} (${resolved.period.label})`,
      '',
      'Sir / Madam,',
      `Please find enclosed Form B issued by Licensed Agency ${company.name || '[Agency Name]'} (MFS Licence No.: ${resolved.resolvedLicenceNumber || '[Licence No.]'}) for the premises located at ${premisesAddr || '[Address]'}.`,
      'The AMC order copy (without price), test-day service reports signed by both parties, site inspection report, agency licence copy, and dated test photographs are enclosed.',
      '',
      'Yours faithfully,',
      '(To be printed on Owner / Occupier letterhead and signed by Owner / Occupier)',
    ];
    for (const line of coverLines) {
      const wrapped = doc.splitTextToSize(line, contentWidth);
      emitText(wrapped, margin, y);
      y += wrapped.length * 4.5 + 1.5;
    }
  }

  // Standards Line + Legal Citations + Verification Code Footer
  ensureSpace(24);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...BODY_TEXT);
  const stdLines = doc.splitTextToSize(
    `Standards: ${seed.global.standards_line}`,
    contentWidth
  );
  emitText(stdLines, margin, y);
  y += stdLines.length * 3.8 + 2;

  if (resolved.citations.length > 0) {
    const safeCitations =
      resolved.templateKey === 'HR_ANNUAL_SUPPORT_V1' &&
      !resolved.stateFields.empanelmentNumber
        ? resolved.citations.filter((c) => !/empanelled/i.test(c))
        : resolved.citations;
    if (safeCitations.length > 0) {
      const citLines = doc.splitTextToSize(
        `References: ${safeCitations.join(' | ')}`,
        contentWidth
      );
      emitText(citLines, margin, y);
      y += citLines.length * 3.6 + 2;
    }
  }

  const safeDisclaimer =
    resolved.templateKey === 'HR_ANNUAL_SUPPORT_V1' &&
    !resolved.stateFields.empanelmentNumber
      ? 'Maintenance report by the servicing agency; not a Fire Safety Certificate or statutory audit report.'
      : resolved.disclaimer;
  const discLines = doc.splitTextToSize(safeDisclaimer, contentWidth);
  emitText(discLines, margin, y);
  y += discLines.length * 3.6 + 2;

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...CHARCOAL);
  emitText(
    `Verification code ${reportNumber} — verify at vigilamc.com/verify/${encodeURIComponent(reportNumber)}`,
    margin,
    y
  );

  const arrayBuffer = doc.output('arraybuffer');
  const buffer = Buffer.from(arrayBuffer);

  return {
    buffer,
    renderedText: textChunks.join('\n'),
  };
}
