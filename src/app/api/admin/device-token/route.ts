import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import { isSuperAdminApnsConfigured } from '@/lib/superAdminPush';

export const dynamic = 'force-dynamic';

const registerTokenSchema = z.object({
  apnsToken: z.string().trim().min(32).max(256),
  deviceName: z.string().trim().max(120).optional(),
  apsEnvironment: z.enum(['sandbox', 'production']).optional().default('sandbox'),
  preferences: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const body = await request.json().catch(() => null);
    const parsed = registerTokenSchema.parse(body);

    const apnsConfigured = isSuperAdminApnsConfigured();

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'REGISTER_ADMIN_PUSH_TOKEN',
      targetType: 'DEVICE',
      targetId: parsed.apnsToken.slice(0, 16),
      ipAddress,
      actionDetails: {
        apnsToken: parsed.apnsToken,
        deviceName: parsed.deviceName || 'iPhone',
        apsEnvironment: parsed.apsEnvironment,
        apnsConfigured,
        preferences: parsed.preferences || null,
      },
    });

    return NextResponse.json(
      {
        success: true,
        apnsConfigured,
        message: apnsConfigured
          ? 'Device registered for live Super Admin APNs push notifications.'
          : 'Device token saved; set APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY, and APNS_BUNDLE_ID=com.vigilamc.superadmin on Vercel to enable live push delivery.',
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to register push token.');
  }
}
