export function isJurisdictionV2EnvEnabled(): boolean {
  return process.env.NEXT_PUBLIC_JURISDICTION_V2 === 'true';
}

export function isJurisdictionV2Enabled(
  org?: { jurisdictionV2Enabled?: boolean | null } | null
): boolean {
  if (isJurisdictionV2EnvEnabled()) return true;
  return Boolean(org?.jurisdictionV2Enabled);
}
