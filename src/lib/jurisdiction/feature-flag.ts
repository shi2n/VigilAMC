/**
 * Jurisdiction V2 Feature Flag
 *
 * Production ALWAYS decides V2 strictly from the per-agency database toggle
 * (`Organization.jurisdictionV2Enabled`). `NEXT_PUBLIC_JURISDICTION_V2=true`
 * is strictly a local/non-production override and can NEVER enable V2 in production.
 */
export function isJurisdictionV2EnvEnabled(): boolean {
  if (process.env.VERCEL_ENV === 'production') {
    return false;
  }
  return process.env.NEXT_PUBLIC_JURISDICTION_V2 === 'true';
}

export function isJurisdictionV2Enabled(
  org?: { jurisdictionV2Enabled?: boolean | null } | null
): boolean {
  if (Boolean(org?.jurisdictionV2Enabled)) {
    return true;
  }
  return isJurisdictionV2EnvEnabled();
}
