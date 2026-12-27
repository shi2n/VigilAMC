import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { requireAdmin } from '@/lib/auth';
import { checkPlanFeatureAccess } from '@/lib/plans';
import { generateMagicToken } from '@/lib/portalSession';
import { isEmailConfigured, sendMagicLinkEmail } from '@/lib/email';
import { SITE_CONFIG, getBaseUrl } from '@/lib/siteConfig';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function sanitizePortalUser<T extends Record<string, any> | null | undefined>(u: T): T {
  if (!u || typeof u !== 'object') return u;
  const { magicTokenHash: _removed, ...safe } = u;
  return safe as T;
}

export async function GET(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const featureAccess = await checkPlanFeatureAccess(auth.organization.id, 'clientPortalIncluded');
    if (!featureAccess.allowed) {
      return NextResponse.json(
        {
          error: featureAccess.message,
          code: featureAccess.code || 'PLAN_FEATURE_LOCKED',
          planName: featureAccess.planName,
          requiredPlan: 'PRO',
        },
        { status: 403 }
      );
    }

    const portalUsers = await (db as any).portalUser.findMany({
      where: {
        organizationId: auth.organization.id,
      },
      select: {
        id: true,
        organizationId: true,
        clientOrgId: true,
        email: true,
        name: true,
        invitedByUserId: true,
        lastLoginAt: true,
        revokedAt: true,
        createdAt: true,
        client: {
          select: {
            id: true,
            name: true,
            contactPerson: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return NextResponse.json({ portalUsers });
  } catch (error: any) {
    console.error('[Admin Portal Users GET Error]:', error);
    return NextResponse.json({ error: 'Failed to fetch portal users' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const featureAccess = await checkPlanFeatureAccess(auth.organization.id, 'clientPortalIncluded');
    if (!featureAccess.allowed) {
      return NextResponse.json(
        {
          error: featureAccess.message,
          code: featureAccess.code || 'PLAN_FEATURE_LOCKED',
          planName: featureAccess.planName,
          requiredPlan: 'PRO',
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const clientOrgId = (body.clientOrgId || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const name = (body.name || '').trim();

    if (!clientOrgId || !email || !name) {
      return NextResponse.json(
        { error: 'Client organization, contact name, and email are required.' },
        { status: 400 }
      );
    }

    // Verify client belongs to this organization
    const client = await (db as any).client.findFirst({
      where: {
        id: clientOrgId,
        organizationId: auth.organization.id,
      },
    });

    if (!client) {
      return NextResponse.json({ error: 'Selected client does not exist' }, { status: 404 });
    }

    const { rawToken, tokenHash, expiresAt } = generateMagicToken();

    // Create or update PortalUser
    const portalUser = await (db as any).portalUser.upsert({
      where: {
        organizationId_email: {
          organizationId: auth.organization.id,
          email,
        },
      },
      create: {
        organizationId: auth.organization.id,
        clientOrgId,
        email,
        name,
        invitedByUserId: auth.user.id,
        magicTokenHash: tokenHash,
        magicTokenExpiresAt: expiresAt,
        revokedAt: null,
      },
      update: {
        clientOrgId,
        name,
        magicTokenHash: tokenHash,
        magicTokenExpiresAt: expiresAt,
        revokedAt: null, // Re-inviting resets revocation
      },
    });

    const origin = getBaseUrl(request);
    const magicLink = `${origin}/portal/verify?token=${rawToken}`;

    // Log invite activity
    await (db as any).activityLog.create({
      data: {
        organizationId: auth.organization.id,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: 'PORTAL_USER_INVITED',
        entityType: 'PortalUser',
        entityId: portalUser.id,
        details: `Invited client user ${name} (${email}) for client ${client.name}`,
      },
    });

    if (isEmailConfigured()) {
      const emailRes = await sendMagicLinkEmail({
        to: email,
        name,
        agencyName: auth.organization.name,
        magicLink,
        expiresMinutes: 30,
      });

      if (emailRes.success) {
        return NextResponse.json({
          success: true,
          mode: 'EMAIL',
          message: `Invitation email sent successfully to ${email}.`,
          portalUser: sanitizePortalUser(portalUser),
        });
      }
    }

    // FALLBACK B2: Return copyable invite link (authenticated ORG_ADMIN only)
    return NextResponse.json({
      success: true,
      mode: 'LINK',
      inviteLink: magicLink,
      message: 'Email delivery (RESEND_API_KEY) is not configured in this environment. Copy the magic invite link below to share with your client.',
      portalUser: sanitizePortalUser(portalUser),
    });
  } catch (error: any) {
    console.error('[Admin Portal Users POST Error]:', error);
    return NextResponse.json({ error: 'Failed to invite portal user' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    let auth;
    try {
      auth = await requireAdmin(request);
    } catch (e: any) {
      const status = e.message?.startsWith('UNAUTHORIZED') ? 401 : 403;
      return NextResponse.json({ error: status === 401 ? 'Unauthorized' : 'Forbidden' }, { status });
    }

    const featureAccess = await checkPlanFeatureAccess(auth.organization.id, 'clientPortalIncluded');
    if (!featureAccess.allowed) {
      return NextResponse.json(
        {
          error: featureAccess.message,
          code: featureAccess.code || 'PLAN_FEATURE_LOCKED',
          planName: featureAccess.planName,
          requiredPlan: 'PRO',
        },
        { status: 403 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const { portalUserId, action } = body;

    if (!portalUserId || !['REVOKE', 'RESTORE'].includes(action)) {
      return NextResponse.json({ error: 'portalUserId and valid action are required' }, { status: 400 });
    }

    const portalUser = await (db as any).portalUser.findFirst({
      where: {
        id: portalUserId,
        organizationId: auth.organization.id,
      },
    });

    if (!portalUser) {
      return NextResponse.json({ error: 'Portal user not found' }, { status: 404 });
    }

    const updated = await (db as any).portalUser.update({
      where: { id: portalUserId },
      data: {
        revokedAt: action === 'REVOKE' ? new Date() : null,
      },
    });

    await (db as any).activityLog.create({
      data: {
        organizationId: auth.organization.id,
        userId: auth.user.id,
        userEmail: auth.user.email,
        action: action === 'REVOKE' ? 'PORTAL_USER_REVOKED' : 'PORTAL_USER_RESTORED',
        entityType: 'PortalUser',
        entityId: portalUserId,
        details: `${action === 'REVOKE' ? 'Revoked' : 'Restored'} portal access for ${portalUser.email}`,
      },
    });

    return NextResponse.json({ success: true, portalUser: sanitizePortalUser(updated) });
  } catch (error: any) {
    console.error('[Admin Portal Users PATCH Error]:', error);
    return NextResponse.json({ error: 'Failed to update portal user' }, { status: 500 });
  }
}
