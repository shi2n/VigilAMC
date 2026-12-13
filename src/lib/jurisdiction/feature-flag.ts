/**
 * Jurisdiction V2 Feature Flag
 *
 * The 7-state jurisdiction engine is ON by default for all agencies.
 * `Organization.jurisdictionV2Enabled` acts as an emergency OFF switch in Super Admin:
 * only an explicit `false` disables V2 for that organization.
 * `NEXT_PUBLIC_JURISDICTION_V2` is always ignored in production.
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
  if (org && org.jurisdictionV2Enabled === false) {
    return false;
  }
  return true;
}
