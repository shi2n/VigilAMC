/**
 * Post-render PDF text linter for all 8 jurisdiction templates.
 * Fails if any forbidden phrase for the resolved template appears in the rendered output.
 */

export interface LintResult {
  ok: boolean;
  violations: string[];
}

const GLOBAL_BANNED_PHRASES = [
  'Integrity Hash Verified',
  'Certified AMC Record',
  'FIRE SAFETY MAINTENANCE CERTIFICATE',
  'Private AMC Contractor',
  'UTC timestamps',
  'Trained under IS 2190 & NBC 2016',
  'Address Not Provided',
];

export function lintRenderedReportText(
  templateKey: string,
  renderedText: string,
  options?: {
    hasEmpanelmentNumber?: boolean;
  }
): LintResult {
  const violations: string[] = [];
  const lower = renderedText.toLowerCase();

  for (const phrase of GLOBAL_BANNED_PHRASES) {
    if (lower.includes(phrase.toLowerCase())) {
      violations.push(`Global banned phrase found: "${phrase}"`);
    }
  }

  if (templateKey === 'MH_FORM_B_V1') {
    if (lower.includes('maharashtra fire service logo')) {
      violations.push('MH_FORM_B_V1 must not contain Maharashtra Fire Service logo');
    }
    if (/₹\s*\d|rs\.?\s*\d[\d,]*(?:\s*\/\s*year|\s*amc)/i.test(renderedText)) {
      violations.push('MH_FORM_B_V1 must not contain AMC price or amount');
    }
  }

  if (templateKey === 'DL_ANNUAL_MAINTENANCE_V1') {
    if (/\bform[\s-]*b\b/i.test(renderedText)) {
      violations.push('DL_ANNUAL_MAINTENANCE_V1 must not contain "Form B"');
    }
    // Check document title lines (first 3 lines: headerTag, REF, title) do not use Form H or Certificate as title
    const titleSection = renderedText.split('\n').slice(0, 3).join(' ');
    if (/\bform[\s-]*h\b/i.test(titleSection)) {
      violations.push('DL_ANNUAL_MAINTENANCE_V1 must not use "Form H" as its title');
    }
    if (/\bcertificate\b/i.test(titleSection)) {
      violations.push('DL_ANNUAL_MAINTENANCE_V1 must not use "Certificate" as its title');
    }
  }

  if (templateKey === 'UP_A8_SUPPORT_V1') {
    if (/\bform[\s-]*b\b/i.test(renderedText)) {
      violations.push('UP_A8_SUPPORT_V1 must not contain "Form B"');
    }
    if (lower.includes('pre-signed owner declaration confirmed')) {
      violations.push('UP_A8_SUPPORT_V1 must not include a pre-signed owner declaration');
    }
  }

  if (templateKey === 'HR_ANNUAL_SUPPORT_V1') {
    if (/\bform[\s-]*b\b/i.test(renderedText)) {
      violations.push('HR_ANNUAL_SUPPORT_V1 must not contain "Form B"');
    }
    if (!options?.hasEmpanelmentNumber && /\bempanelled\b/i.test(renderedText)) {
      violations.push(
        'HR_ANNUAL_SUPPORT_V1 must not claim "empanelled" unless an empanelment number is stored'
      );
    }
  }

  if (templateKey === 'RJ_ANNUAL_INSPECTION_V1') {
    if (/\bform[\s-]*b\b/i.test(renderedText)) {
      violations.push('RJ_ANNUAL_INSPECTION_V1 must not contain "Form B"');
    }
  }

  if (templateKey === 'GJ_SIXMONTHLY_SUPPORT_V1') {
    if (/\bform[\s-]*b\b(?!-\d)/i.test(renderedText)) {
      violations.push('GJ_SIXMONTHLY_SUPPORT_V1 must not contain standalone "Form B"');
    }
  }

  if (templateKey === 'CH_ANNUAL_SUPPORT_V1') {
    // Check header + title lines (exclude subtitle/banner which intentionally say "Supports Form F; not a certificate")
    const titleLines = renderedText
      .split('\n')
      .slice(0, 4)
      .filter((l) => !/supports\s+form\s*f|supporting\s+form\s*f/i.test(l))
      .join(' ');
    if (/\bform\s*f\b/i.test(titleLines)) {
      violations.push('CH_ANNUAL_SUPPORT_V1 must not use "Form F" as the document title');
    }
  }

  if (templateKey === 'GENERIC_SERVICE_REPORT_V1') {
    for (const forbidden of ['Form B', 'Certificate', 'NOC', 'Statutory']) {
      const re = new RegExp(`\\b${forbidden}\\b`, 'i');
      // Exclude the seed's own generic_banner sentence ("not a statutory form") from flagging "statutory"
      const withoutBanner = renderedText.replace(
        /This building's state is outside VigilAMC's supported states\. This is a private service record, not a statutory form\./gi,
        ''
      );
      if (re.test(withoutBanner)) {
        violations.push(
          `GENERIC_SERVICE_REPORT_V1 must not contain forbidden word "${forbidden}"`
        );
      }
    }
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}
