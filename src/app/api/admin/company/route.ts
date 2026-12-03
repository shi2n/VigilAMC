import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { sanitizeProfile } from '@/lib/techSession';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized: Valid authentication required' : 'Forbidden' }, { status });
    }

    return NextResponse.json({ company: auth.organization, profile: sanitizeProfile(auth.profile) });
  } catch (error: any) {
    console.error('Error fetching company:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized: Valid authentication required' : 'Forbidden' }, { status });
    }

    const body = await request.json();
    const {
      name,
      licenseNumber,
      phone,
      email,
      address,
      city,
      state,
      gstin,
      fullName,
      autoSchedulingEnabled,
      brandLogoUrl,
      signatoryName,
      signatoryDesignation,
      signatorySignatureUrl,
      reportFooterText,
      clientPortalEnabled,
      publicVerificationEnabled,
    } = body;

    const cleanNullable = (val: any, fallback: any) => {
      if (val === undefined) return fallback;
      if (val === null) return null;
      const trimmed = String(val).trim();
      return trimmed ? trimmed : null;
    };

    const company = await (db as any).organization.update({
      where: { id: auth.organization.id },
      data: {
        name: name !== undefined ? name.trim() : auth.organization.name,
        licenseNumber: licenseNumber !== undefined ? licenseNumber.trim() : auth.organization.licenseNumber,
        phone: phone !== undefined ? phone.trim() : auth.organization.phone,
        email: email !== undefined ? email.trim() : auth.organization.email,
        address: address !== undefined ? address.trim() : auth.organization.address,
        city: city !== undefined ? city.trim() : auth.organization.city,
        state: state !== undefined ? state.trim() : auth.organization.state,
        gstin: gstin !== undefined ? gstin.trim() : auth.organization.gstin,
        ...(typeof autoSchedulingEnabled === 'boolean' ? { autoSchedulingEnabled } : {}),
        ...(typeof clientPortalEnabled === 'boolean' ? { clientPortalEnabled } : {}),
        ...(typeof publicVerificationEnabled === 'boolean' ? { publicVerificationEnabled } : {}),
        brandLogoUrl: cleanNullable(brandLogoUrl, auth.organization.brandLogoUrl),
        signatoryName: cleanNullable(signatoryName, auth.organization.signatoryName),
        signatoryDesignation: cleanNullable(signatoryDesignation, auth.organization.signatoryDesignation),
        signatorySignatureUrl: cleanNullable(signatorySignatureUrl, auth.organization.signatorySignatureUrl),
        reportFooterText: cleanNullable(reportFooterText, auth.organization.reportFooterText),
        ...(fullName !== undefined && fullName.trim() ? { contactPerson: fullName.trim() } : {}),
      },
    });

    let updatedProfile = auth.profile;
    const profileId = auth.profile?.id || auth.user?.id;
    if (fullName !== undefined && fullName.trim() && profileId) {
      updatedProfile = await (db as any).userProfile.update({
        where: { id: profileId },
        data: { fullName: fullName.trim() },
      });
    }

    return NextResponse.json({ success: true, company, profile: sanitizeProfile(updatedProfile) });
  } catch (error: any) {
    console.error('Error updating company:', error);
    return NextResponse.json({ error: 'Failed to update company' }, { status: 500 });
  }
}

export const PATCH = PUT;

