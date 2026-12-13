/**
 * Shared formatting helpers for Page 2 ("Fire Equipment Register & Service Findings")
 * across the Web Report (/report/[buildingId]), Report API, and Form-B PDF generator.
 */

const NON_EXTINGUISHER_TYPE_REGEX =
  /\b(hydrant|hose\s*reel|sprinkler|pump|alarm|detector|mcp|call\s*point|panel|riser|landing\s*valve|branch\s*pipe|nozzle|signage|exit\s*light|emergency\s*light|fire\s*door|hooter|strobe|breeching|courtyard)\b/i;

const EXTINGUISHER_AGENT_SPEC_REGEX =
  /\b(abc|dry\s*powder|dcp|co2|carbon\s*dioxide|foam|afff|water\s*co2|clean\s*agent|halotron|fm[\s-]?200|k[\s-]?class|wet\s*chemical)\b/i;

const ACTION_LABELS: Record<string, string> = {
  REFILLED: 'Refilled',
  RECHARGED: 'Recharged',
  SERVICED: 'Serviced',
  REPLACED: 'Replaced',
  REPAIRED: 'Repaired',
  HYDRO_TESTED: 'Hydro-Tested',
  HYDROTESTED: 'Hydro-Tested',
  OVERHAULED: 'Overhauled',
  TESTED: 'Tested',
};

/**
 * Generic schedule / system boilerplate strings that should NEVER be shown
 * as if they were technician-written field notes.
 */
const GENERIC_BOILERPLATE_REGEX =
  /^(routine\s+(visual\s+)?inspection|scheduled\s+extinguisher\s+service|scheduled\s+service|preventive\s+maintenance|equipment\s+commissioning(\s*&\s*registration)?|asset\s+registered\s+in\s+database\.?|field\s+inspection\s+recorded\s+without\s+additional\s+remarks\.?|no\s+field\s+inspection\s+recorded\s+yet\.?|annual\s+refill\s*&\s*is\s*2190\s*overhaul(\s*\(approved\))?|routine\s+refill\s*&\s*pressure\s*check|task\s+completion|task\s+type:\s*.*)$/i;

export function formatEquipmentTypeAndSpec(eq: {
  type?: string | null;
  capacity?: string | null;
}): { typeLabel: string; specLabel: string | null; combined: string } {
  const typeLabel = (eq?.type || '').trim() || 'Fire Extinguisher';
  const rawSpec = (eq?.capacity || '').trim();

  if (!rawSpec) {
    return { typeLabel, specLabel: null, combined: typeLabel };
  }

  // Prevent extinguisher-only chemical agent specs (e.g. "ABC Dry Powder 6kg")
  // from displaying on non-extinguisher assets such as Hydrant Valves, Pumps, or Alarms.
  const isNonExtinguisher = NON_EXTINGUISHER_TYPE_REGEX.test(typeLabel);
  const isExtinguisherSpec = EXTINGUISHER_AGENT_SPEC_REGEX.test(rawSpec);
  if (isNonExtinguisher && isExtinguisherSpec) {
    return { typeLabel, specLabel: null, combined: typeLabel };
  }

  return {
    typeLabel,
    specLabel: rawSpec,
    combined: `${typeLabel} (${rawSpec})`,
  };
}

function parseChecklistJson(raw: unknown): Record<string, any> | null {
  if (!raw) return null;
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Record<string, any>;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      const parsed = JSON.parse(trimmed);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

function formatActionToken(raw: string): string {
  const key = raw.trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (key === 'INSPECTED' || key === 'VERIFIED' || key === 'COMMISSIONED') {
    return '';
  }
  if (ACTION_LABELS[key]) return ACTION_LABELS[key];
  return raw
    .trim()
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function stripAssetTagEcho(text: string, assetTag?: string | null): string {
  let out = text.trim();
  if (assetTag && assetTag.trim()) {
    const escapedTag = assetTag.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\s*[•·—–-]\\s*${escapedTag}\\b`, 'gi'), '');
    out = out.replace(new RegExp(`\\b${escapedTag}\\s*[•·—–-]\\s*`, 'gi'), '');
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

function isGenericSystemText(raw: string, assetTag?: string | null): boolean {
  const cleaned = stripAssetTagEcho(raw, assetTag).replace(/\.$/, '').trim();
  if (!cleaned) return true;
  if (assetTag && cleaned.toLowerCase() === assetTag.trim().toLowerCase()) return true;
  return GENERIC_BOILERPLATE_REGEX.test(cleaned);
}

/**
 * Extracts only the real technician-written notes from an inspection.remarks string.
 * When remarks was auto-assembled from a work order completion in sync/route.ts:
 *   "[Task] <title> • Action: <ACTION> • <technician notes>"
 * we strip the "[Task] <title>" and "Action: <ACTION>" segments and return ONLY
 * the actual technician notes if present.
 */
function extractRealNotesFromRemarks(raw: unknown, assetTag?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^\[Task/i.test(trimmed)) {
    const segments = trimmed
      .split(/\s*•\s*/)
      .map((s) => s.trim())
      .filter(Boolean);

    const realSegments = segments.filter((seg) => {
      if (/^\[Task/i.test(seg)) return false;
      if (/^Action:\s*/i.test(seg)) return false;
      return !isGenericSystemText(seg, assetTag);
    });

    if (realSegments.length === 0) return null;
    return realSegments.join(' — ');
  }

  if (isGenericSystemText(trimmed, assetTag)) return null;
  return trimmed;
}

function extractPartsSummary(inspection: any, checklist: Record<string, any> | null): string | null {
  const partEntries: string[] = [];

  // 1. Prisma InspectionPart[] relation (partsUsed)
  if (Array.isArray(inspection?.partsUsed) && inspection.partsUsed.length > 0) {
    for (const part of inspection.partsUsed) {
      const name = (part?.partName || '').trim();
      if (!name) continue;
      const qty = Number(part?.quantity) > 1 ? ` (x${part.quantity})` : '';
      const remark = part?.remarks && String(part.remarks).trim() ? ` - ${String(part.remarks).trim()}` : '';
      partEntries.push(`${name}${qty}${remark}`);
    }
  }

  // 2. Checklist JSON partsReplaced / componentsReplaced / workPerformed
  const fromChecklist =
    checklist?.partsReplaced ||
    checklist?.componentsReplaced ||
    checklist?.workPerformed ||
    checklist?.serviceAction;
  if (typeof fromChecklist === 'string' && fromChecklist.trim()) {
    partEntries.push(fromChecklist.trim());
  } else if (Array.isArray(fromChecklist)) {
    for (const item of fromChecklist) {
      const s = String(item || '').trim();
      if (s) partEntries.push(s);
    }
  }

  const unique = Array.from(new Set(partEntries));
  if (unique.length === 0) return null;
  return `Replaced: ${unique.join(', ')}`;
}

function extractCustomPhotoCaption(
  photos: any[] | undefined,
  assetTag?: string | null
): string | null {
  if (!Array.isArray(photos)) return null;
  for (const p of photos) {
    const cap = typeof p?.caption === 'string' ? p.caption.trim() : '';
    if (cap && !isGenericSystemText(cap, assetTag)) {
      return cap;
    }
  }
  return null;
}

export function formatEquipmentWorkDone(eq: any): string {
  if (!eq) return 'No additional remarks logged';

  if (typeof eq.workDoneSummary === 'string' && eq.workDoneSummary.trim()) {
    return eq.workDoneSummary.trim();
  }

  const latestInspection = Array.isArray(eq.inspections) ? eq.inspections[0] || null : null;
  const latestWorkOrder = Array.isArray(eq.workOrders) ? eq.workOrders[0] || null : null;
  const latestLog = Array.isArray(eq.serviceLogs) ? eq.serviceLogs[0] || null : null;
  const assetTag = eq.qrCode || null;

  const checklist = parseChecklistJson(latestInspection?.checklist);

  // 1. Collect explicit maintenance action (Refilled, Serviced, Replaced, Repaired, Hydro-Tested, etc.)
  let actionLabel = '';
  if (latestWorkOrder?.actionTaken && typeof latestWorkOrder.actionTaken === 'string') {
    actionLabel = formatActionToken(latestWorkOrder.actionTaken);
  } else if (checklist?.actionTaken && typeof checklist.actionTaken === 'string') {
    actionLabel = formatActionToken(checklist.actionTaken);
  } else if (typeof latestInspection?.remarks === 'string') {
    const match = latestInspection.remarks.match(/Action:\s*([A-Za-z0-9_-]+)/i);
    if (match?.[1]) {
      actionLabel = formatActionToken(match[1]);
    }
  }

  // 2. Collect real technician-written notes (prioritizing direct written notes/remarks first)
  const realNotesCandidates: Array<string | null> = [
    extractRealNotesFromRemarks(latestWorkOrder?.notes, assetTag),
    extractRealNotesFromRemarks(latestInspection?.remarks, assetTag),
    extractRealNotesFromRemarks(latestLog?.notes, assetTag),
    extractCustomPhotoCaption(latestInspection?.inspectionPhotos, assetTag),
    extractCustomPhotoCaption(latestWorkOrder?.photos, assetTag),
  ];
  const realNotes = realNotesCandidates.find((n): n is string => Boolean(n)) || null;

  // 3. Collect parts replaced (InspectionPart[] or checklist)
  const partsSummary = extractPartsSummary(latestInspection, checklist);

  // 4. Collect logged inspection issues if present
  const issueDescriptions = Array.isArray(latestInspection?.issues)
    ? latestInspection.issues
        .map((iss: any) => (iss?.description || '').trim())
        .filter((s: string) => Boolean(s) && !isGenericSystemText(s, assetTag))
    : [];
  const issuesSummary = issueDescriptions.length > 0 ? issueDescriptions.join('; ') : null;

  // Priority A: Real technician notes and/or parts replaced
  if (realNotes || partsSummary || issuesSummary) {
    const chunks: string[] = [];
    if (realNotes) {
      if (actionLabel && !realNotes.toLowerCase().includes(actionLabel.toLowerCase())) {
        chunks.push(`${actionLabel}: ${realNotes}`);
      } else {
        chunks.push(realNotes);
      }
    } else if (actionLabel) {
      chunks.push(actionLabel);
    }

    if (partsSummary && !chunks.some((c) => c.toLowerCase().includes(partsSummary.toLowerCase()))) {
      chunks.push(partsSummary);
    }
    if (!realNotes && issuesSummary) {
      chunks.push(issuesSummary);
    }

    const summary = chunks.join(' • ');
    return summary.length > 110 ? `${summary.slice(0, 107).trim()}...` : summary;
  }

  // Priority B: Explicit maintenance action logged (e.g. REFILLED / SERVICED) with blank remarks
  if (actionLabel) {
    const statusUpper = String(latestInspection?.status || '').toUpperCase();
    const suffix =
      statusUpper === 'FAILED' || statusUpper === 'SERVICE_REQUIRED' || statusUpper === 'REPLACEMENT_REQUIRED'
        ? 'Attention required'
        : 'Verified OK';
    return `${actionLabel} — ${suffix}`;
  }

  // Priority C: Approved inspection exists, but technician left remarks blank
  if (latestInspection) {
    const statusUpper = String(latestInspection.status || '').toUpperCase();
    if (statusUpper === 'SERVICE_REQUIRED') return 'Service required — No remarks logged';
    if (statusUpper === 'REPLACEMENT_REQUIRED') return 'Replacement required — No remarks logged';
    if (statusUpper === 'FAILED') return 'Defect noted — No remarks logged';
    return 'Verified OK — No repairs needed';
  }

  // Priority D: No technician remarks or field inspection logged yet
  return 'No additional remarks logged';
}
