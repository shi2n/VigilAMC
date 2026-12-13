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

function isCommissioningLog(log: any): boolean {
  if (!log) return true;
  const action = String(log.actionType || '').trim();
  const notes = String(log.notes || '').trim();
  if (/commissioning|registration/i.test(action)) return true;
  if (!action && /asset registered in database/i.test(notes)) return true;
  return false;
}

/**
 * Extracts only the real technician-written notes from an inspection.remarks / log.notes string.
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

  if (Array.isArray(inspection?.partsUsed) && inspection.partsUsed.length > 0) {
    for (const part of inspection.partsUsed) {
      const name = (part?.partName || '').trim();
      if (!name) continue;
      const qty = Number(part?.quantity) > 1 ? ` (x${part.quantity})` : '';
      const remark = part?.remarks && String(part.remarks).trim() ? ` - ${String(part.remarks).trim()}` : '';
      partEntries.push(`${name}${qty}${remark}`);
    }
  }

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

function matchesEquipmentRecord(
  record: any,
  eqId: string | null,
  eqTagLower: string | null
): boolean {
  if (!record) return false;
  if (eqId && (record.equipmentId === eqId || record.equipment?.id === eqId)) {
    return true;
  }
  if (!eqTagLower) return false;
  const recTag = String(record.equipment?.qrCode || '').trim().toLowerCase();
  if (recTag && recTag === eqTagLower) return true;

  // Fallback: match case-insensitive asset tag in title/remarks/notes if equipmentId wasn't linked
  if (!record.equipmentId) {
    const hay = [record.title, record.remarks, record.notes]
      .filter((v) => typeof v === 'string')
      .join(' ')
      .toLowerCase();
    if (hay) {
      const escaped = eqTagLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(hay)) {
        return true;
      }
    }
  }
  return false;
}

function toTimestamp(val: any): number {
  if (!val) return 0;
  const t = new Date(val).getTime();
  return Number.isNaN(t) ? 0 : t;
}

export interface WorkDoneLookupContext {
  buildingInspections?: any[];
  buildingWorkOrders?: any[];
}

/**
 * Formats the "Work Done / Action" cell for an equipment unit.
 * - Returns "" (empty string) for unvisited assets (no technician inspection, completed work order,
 *   inspected job asset, or non-commissioning service log).
 * - Prioritizes real technician notes/remarks and replaced parts over generic labels.
 */
export function formatEquipmentWorkDone(eq: any, context?: WorkDoneLookupContext): string {
  if (!eq) return '';

  // Respect pre-computed value on API payload (including explicit "" for unvisited assets)
  if (typeof eq.workDoneSummary === 'string') {
    return eq.workDoneSummary.trim();
  }

  const eqId: string | null = eq.id || null;
  const assetTag: string | null = eq.qrCode || null;
  const eqTagLower = assetTag ? assetTag.trim().toLowerCase() : null;

  // Merge asset-linked inspections + building-level inspections (including PENDING / unlinked tag matches), newest first
  const seenInspIds = new Set<string>();
  const allInspections: any[] = [];
  const pushInsp = (insp: any) => {
    if (!insp) return;
    if (String(insp.approvalStatus || '').toUpperCase() === 'REJECTED') return;
    if (insp.id && seenInspIds.has(insp.id)) return;
    if (insp.id) seenInspIds.add(insp.id);
    allInspections.push(insp);
  };
  if (Array.isArray(eq.inspections)) {
    eq.inspections.forEach(pushInsp);
  }
  if (Array.isArray(context?.buildingInspections)) {
    for (const insp of context.buildingInspections) {
      if (matchesEquipmentRecord(insp, eqId, eqTagLower)) {
        pushInsp(insp);
      }
    }
  }
  allInspections.sort(
    (a, b) =>
      Math.max(toTimestamp(b.date), toTimestamp(b.createdAt)) -
      Math.max(toTimestamp(a.date), toTimestamp(a.createdAt))
  );

  // Merge asset-linked completed work orders + building-level completed work orders, newest first
  const seenWoIds = new Set<string>();
  const allWorkOrders: any[] = [];
  const pushWo = (wo: any) => {
    if (!wo) return;
    if (wo.id && seenWoIds.has(wo.id)) return;
    if (wo.id) seenWoIds.add(wo.id);
    allWorkOrders.push(wo);
  };
  if (Array.isArray(eq.workOrders)) {
    eq.workOrders.forEach(pushWo);
  }
  if (Array.isArray(context?.buildingWorkOrders)) {
    for (const wo of context.buildingWorkOrders) {
      if (matchesEquipmentRecord(wo, eqId, eqTagLower)) {
        pushWo(wo);
      }
    }
  }
  allWorkOrders.sort(
    (a, b) =>
      Math.max(toTimestamp(b.completedAt), toTimestamp(b.updatedAt), toTimestamp(b.createdAt)) -
      Math.max(toTimestamp(a.completedAt), toTimestamp(a.updatedAt), toTimestamp(a.createdAt))
  );

  // Non-commissioning service logs, newest first
  const realServiceLogs = (Array.isArray(eq.serviceLogs) ? eq.serviceLogs : [])
    .filter((log: any) => !isCommissioningLog(log))
    .sort((a: any, b: any) => toTimestamp(b.servicedAt) - toTimestamp(a.servicedAt));

  // Inspected job assets, newest first
  const inspectedJobAssets = (Array.isArray(eq.jobAssets) ? eq.jobAssets : [])
    .filter((ja: any) => String(ja?.status || '').toUpperCase() === 'INSPECTED')
    .sort((a: any, b: any) => toTimestamp(b.inspectedAt || b.createdAt) - toTimestamp(a.inspectedAt || a.createdAt));

  const latestInspection = allInspections[0] || null;
  const latestLog = realServiceLogs[0] || null;
  const latestJobAsset = inspectedJobAssets[0] || null;

  // If the technician has NEVER visited/inspected this asset -> leave cell completely blank!
  const hasAnyTechnicianVisit = Boolean(
    allInspections.length > 0 ||
      allWorkOrders.length > 0 ||
      realServiceLogs.length > 0 ||
      inspectedJobAssets.length > 0
  );
  if (!hasAnyTechnicianVisit) {
    return '';
  }

  // 1. Collect explicit maintenance action from newest work order / inspection with an actionTaken
  let actionLabel = '';
  for (const wo of allWorkOrders) {
    if (wo?.actionTaken && typeof wo.actionTaken === 'string') {
      actionLabel = formatActionToken(wo.actionTaken);
      if (actionLabel) break;
    }
  }
  if (!actionLabel) {
    for (const insp of allInspections) {
      const cl = parseChecklistJson(insp?.checklist);
      if (cl?.actionTaken && typeof cl.actionTaken === 'string') {
        actionLabel = formatActionToken(cl.actionTaken);
        if (actionLabel) break;
      }
      if (typeof insp?.remarks === 'string') {
        const match = insp.remarks.match(/Action:\s*([A-Za-z0-9_-]+)/i);
        if (match?.[1]) {
          actionLabel = formatActionToken(match[1]);
          if (actionLabel) break;
        }
      }
    }
  }

  // 2. Collect real technician-written notes across all visit sources (newest first)
  const realNotesCandidates: Array<string | null> = [];
  for (const wo of allWorkOrders) {
    realNotesCandidates.push(extractRealNotesFromRemarks(wo?.notes, assetTag));
  }
  for (const insp of allInspections) {
    realNotesCandidates.push(extractRealNotesFromRemarks(insp?.remarks, assetTag));
  }
  if (latestJobAsset?.notes) {
    realNotesCandidates.push(extractRealNotesFromRemarks(latestJobAsset.notes, assetTag));
  }
  for (const log of realServiceLogs) {
    realNotesCandidates.push(extractRealNotesFromRemarks(log?.notes, assetTag));
  }
  for (const insp of allInspections) {
    realNotesCandidates.push(extractCustomPhotoCaption(insp?.inspectionPhotos, assetTag));
  }
  for (const wo of allWorkOrders) {
    realNotesCandidates.push(extractCustomPhotoCaption(wo?.photos, assetTag));
  }
  const realNotes = realNotesCandidates.find((n): n is string => Boolean(n)) || null;

  // 3. Collect parts replaced across latest inspection
  const latestChecklist = parseChecklistJson(latestInspection?.checklist);
  const partsSummary = extractPartsSummary(latestInspection, latestChecklist);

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

  // Priority C: Real serviceLog actionType if non-generic
  if (latestLog?.actionType && !isGenericSystemText(latestLog.actionType, assetTag)) {
    return String(latestLog.actionType).replace(/\s*\(Approved\)\s*$/i, '').trim();
  }

  // Priority D: Visited/inspected by technician, remarks left blank
  if (latestInspection) {
    const statusUpper = String(latestInspection.status || '').toUpperCase();
    if (statusUpper === 'SERVICE_REQUIRED') return 'Service required';
    if (statusUpper === 'REPLACEMENT_REQUIRED') return 'Replacement required';
    if (statusUpper === 'FAILED') return 'Defect noted';
    return 'Verified OK';
  }

  return 'Verified OK';
}
