/**
 * Shared formatting helpers for Page 2 ("Fire Equipment Register & Service Findings")
 * across the Web Report (/report/[buildingId]), Report API, and Form-B PDF generator.
 */

const NON_EXTINGUISHER_TYPE_REGEX =
  /\b(hydrant|hose\s*reel|sprinkler|pump|alarm|detector|mcp|call\s*point|panel|riser|landing\s*valve|branch\s*pipe|nozzle|signage|exit\s*light|emergency\s*light|fire\s*door|hooter|strobe|panel|breeching|courtyard)\b/i;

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
  INSPECTED: 'Routine Inspection',
  VERIFIED: 'Verified OK',
  OVERHAULED: 'Overhauled',
  TESTED: 'Tested',
  COMMISSIONED: 'Commissioned',
};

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
  if (ACTION_LABELS[key]) return ACTION_LABELS[key];
  return raw
    .trim()
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function cleanRemarksText(raw: string, assetTag?: string | null): string {
  let text = raw.trim();
  // Strip internal prefixes like "[Task] "
  text = text.replace(/^\[Task\]\s*/i, '');
  // Strip trailing "• Action: REFILLED" (captured separately from actionTaken)
  text = text.replace(/\s*[•·|-]\s*Action:\s*[A-Za-z0-9_\s-]+$/i, '');
  // Strip redundant asset tag echo like " · HTP-EXP-01" or " — HTP-EXT-3"
  if (assetTag && assetTag.trim()) {
    const escapedTag = assetTag.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(`\\s*[•·—–-]\\s*${escapedTag}\\b`, 'gi'), '');
    text = text.replace(new RegExp(`\\b${escapedTag}\\s*[•·—–-]\\s*`, 'gi'), '');
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}

export function formatEquipmentWorkDone(eq: any): string {
  if (!eq) return 'Pending Field Inspection';

  // If already computed and non-empty on API payload, trust it
  if (typeof eq.workDoneSummary === 'string' && eq.workDoneSummary.trim()) {
    return eq.workDoneSummary.trim();
  }

  const latestInspection = Array.isArray(eq.inspections) ? eq.inspections[0] || null : null;
  const latestLog = Array.isArray(eq.serviceLogs) ? eq.serviceLogs[0] || null : null;
  const assetTag = eq.qrCode || null;

  if (latestInspection) {
    const checklist = parseChecklistJson(latestInspection.checklist);
    const parts: string[] = [];

    // 1. Explicit actionTaken from checklist or remarks
    let actionLabel = '';
    if (checklist?.actionTaken && typeof checklist.actionTaken === 'string') {
      actionLabel = formatActionToken(checklist.actionTaken);
    } else if (typeof latestInspection.remarks === 'string') {
      const actionMatch = latestInspection.remarks.match(/Action:\s*([A-Za-z0-9_-]+)/i);
      if (actionMatch?.[1]) {
        actionLabel = formatActionToken(actionMatch[1]);
      }
    }

    // 2. Specific parts replaced or custom checklist work notes
    const partsReplaced =
      checklist?.partsReplaced ||
      checklist?.componentsReplaced ||
      checklist?.workPerformed ||
      checklist?.serviceAction;
    if (typeof partsReplaced === 'string' && partsReplaced.trim()) {
      parts.push(partsReplaced.trim());
    } else if (Array.isArray(partsReplaced) && partsReplaced.length > 0) {
      const joined = partsReplaced.map((p: any) => String(p).trim()).filter(Boolean).join(', ');
      if (joined) parts.push(`Replaced: ${joined}`);
    }

    // 3. Cleaned technician remarks
    const cleanedRemarks =
      typeof latestInspection.remarks === 'string'
        ? cleanRemarksText(latestInspection.remarks, assetTag)
        : '';

    if (actionLabel) {
      parts.unshift(actionLabel);
    }

    if (cleanedRemarks) {
      const alreadyMentioned = parts.some(
        (p) => p.toLowerCase() === cleanedRemarks.toLowerCase()
      );
      if (!alreadyMentioned) {
        parts.push(cleanedRemarks);
      }
    }

    // 4. Fallback if inspection had neither actionTaken nor remarks
    if (parts.length === 0) {
      const rawStatus = String(latestInspection.status || '').toUpperCase();
      if (rawStatus === 'SERVICE_REQUIRED') {
        parts.push('Inspection — Service Required');
      } else if (rawStatus === 'REPLACEMENT_REQUIRED') {
        parts.push('Inspection — Replacement Required');
      } else if (rawStatus === 'FAILED') {
        parts.push('Inspection — Defect Noted');
      } else {
        const condNote =
          latestInspection.pressureGauge === 'NORMAL'
            ? 'Pressure & Condition OK'
            : 'Verified OK';
        parts.push(`Routine Inspection — ${condNote}`);
      }
    }

    const summary = parts.join(' — ');
    return summary.length > 96 ? `${summary.slice(0, 93).trim()}...` : summary;
  }

  // Fallback to latest service log when no approved field inspection record exists
  if (latestLog) {
    const rawAction = (latestLog.actionType || '')
      .replace(/\s*\(Approved\)\s*$/i, '')
      .trim();
    const rawNotes = typeof latestLog.notes === 'string' ? cleanRemarksText(latestLog.notes, assetTag) : '';

    if (rawAction && /commissioning|registration/i.test(rawAction)) {
      return 'Commissioned — Pending Inspection';
    }
    if (rawAction && rawNotes && rawNotes.toLowerCase() !== 'asset registered in database.') {
      const combined =
        rawAction.toLowerCase() === rawNotes.toLowerCase()
          ? rawAction
          : `${rawAction} — ${rawNotes}`;
      return combined.length > 96 ? `${combined.slice(0, 93).trim()}...` : combined;
    }
    if (rawAction) {
      return rawAction.length > 96 ? `${rawAction.slice(0, 93).trim()}...` : rawAction;
    }
  }

  return 'Pending Field Inspection';
}
