import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { hashPin } from '@/lib/techSession';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';
import {
  CO_FOUNDER_DEFAULT_PERMISSIONS,
  ensureSalesCrmTables,
  FOUNDER_DEFAULT_PERMISSIONS,
  getAdminRoleAndPermissions,
} from '@/lib/salesCrmDb';
import { revokeTrustedDeviceSession } from '@/lib/superAdminDeviceSessions';
import { sendEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

const inviteMemberSchema = z.object({
  username: z.string().trim().min(3).max(60).regex(/^[a-zA-Z0-9._-]+$/),
  displayName: z.string().trim().min(2).max(120),
  password: z.string().min(8).max(128),
  otpEmail: z.string().trim().email(),
  roleType: z.enum(['FOUNDER', 'CO_FOUNDER', 'SALES_ADMIN']).default('CO_FOUNDER'),
  permissions: z.record(z.string(), z.boolean()).optional(),
});

const updateMemberSchema = z.object({
  credentialId: z.string().min(1),
  roleType: z.enum(['FOUNDER', 'CO_FOUNDER', 'SALES_ADMIN']).optional(),
  isActive: z.boolean().optional(),
  revokeSessions: z.boolean().optional(),
  permissions: z.record(z.string(), z.boolean()).optional(),
});

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const [credentials, permRows, callerPerm] = await Promise.all([
      (db as any).superAdminCredential.findMany({
        select: {
          id: true,
          username: true,
          displayName: true,
          isActive: true,
          lastLoginAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      (db as any).$queryRawUnsafe(
        `SELECT credential_id, role_type, permissions, daily_summary_hour_ist FROM public.admin_team_permissions`
      ),
      getAdminRoleAndPermissions(admin.id),
    ]);

    const permMap = new Map<string, any>();
    for (const row of permRows || []) {
      permMap.set(row.credential_id, row);
    }

    const members = credentials.map((c: any) => {
      const p = permMap.get(c.id);
      const roleType = p?.role_type || 'FOUNDER';
      const defaults =
        roleType === 'FOUNDER'
          ? FOUNDER_DEFAULT_PERMISSIONS
          : CO_FOUNDER_DEFAULT_PERMISSIONS;
      return {
        id: c.id,
        username: c.username,
        displayName: c.displayName || c.username,
        roleType,
        isActive: Boolean(c.isActive),
        permissions: { ...defaults, ...(p?.permissions || {}) },
        lastLoginAt: c.lastLoginAt,
        createdAt: c.createdAt,
      };
    });

    return NextResponse.json(
      {
        success: true,
        currentAdmin: {
          id: admin.id,
          username: admin.username,
          fullName: admin.fullName,
          roleType: callerPerm.roleType,
          permissions: callerPerm.permissions,
        },
        members,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load team members.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const caller = await getAdminRoleAndPermissions(admin.id);
    if (!caller.permissions.canManageTeam) {
      return NextResponse.json(
        { error: 'Only Founders with team management permission can invite administrators.', code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = inviteMemberSchema.parse(body);

    const existing = await (db as any).superAdminCredential.findUnique({
      where: { username: parsed.username },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Username "${parsed.username}" is already taken.`, code: 'CONFLICT' },
        { status: 409, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const created = await (db as any).superAdminCredential.create({
      data: {
        username: parsed.username,
        displayName: parsed.displayName,
        passwordHash: hashPin(parsed.password),
        otpEmail: parsed.otpEmail,
        isActive: true,
      },
      select: { id: true, username: true, displayName: true, isActive: true, createdAt: true },
    });

    const defaults =
      parsed.roleType === 'FOUNDER'
        ? FOUNDER_DEFAULT_PERMISSIONS
        : CO_FOUNDER_DEFAULT_PERMISSIONS;
    const mergedPermissions = { ...defaults, ...(parsed.permissions || {}) };

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.admin_team_permissions (credential_id, role_type, permissions, invited_by_id)
       VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (credential_id) DO UPDATE SET role_type = EXCLUDED.role_type, permissions = EXCLUDED.permissions, updated_at = NOW()`,
      created.id,
      parsed.roleType,
      JSON.stringify(mergedPermissions),
      admin.id
    );

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'CREATE_USER',
      targetType: 'USER',
      targetId: created.id,
      ipAddress,
      actionDetails: {
        invitedUsername: created.username,
        roleType: parsed.roleType,
      },
    });

    // Send secure onboarding invitation email (never includes plaintext password)
    sendEmail({
      to: parsed.otpEmail,
      subject: 'You are invited to VigilAMC Admin',
      text: `Hi ${created.displayName},\n\nYou have been invited to VigilAMC Admin as ${parsed.roleType.replace('_', ' ')}.\n\nUsername: ${created.username}\nSign in using the VigilAMC Admin iPhone app with your username, password, and email OTP.\n\n— VigilAMC Founder Team`,
    }).catch(() => {});

    return NextResponse.json(
      {
        success: true,
        message: `${created.displayName} (@${created.username}) invited as ${parsed.roleType.replace('_', ' ')}.`,
        member: {
          ...created,
          roleType: parsed.roleType,
          permissions: mergedPermissions,
        },
      },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to invite team member.');
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const caller = await getAdminRoleAndPermissions(admin.id);
    if (!caller.permissions.canManageTeam) {
      return NextResponse.json(
        { error: 'Only Founders can modify team permissions.', code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = updateMemberSchema.parse(body);

    if (parsed.credentialId === admin.id && parsed.isActive === false) {
      return NextResponse.json(
        { error: 'You cannot disable your own Founder account.' },
        { status: 400, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    if (parsed.isActive !== undefined) {
      await (db as any).superAdminCredential.update({
        where: { id: parsed.credentialId },
        data: { isActive: parsed.isActive },
      });
      if (parsed.isActive === false) {
        await revokeTrustedDeviceSession({
          credentialId: parsed.credentialId,
          revokeAll: true,
          reason: 'ACCOUNT_SUSPENDED_BY_FOUNDER',
        }).catch(() => {});
      }
    }

    if (parsed.revokeSessions) {
      await revokeTrustedDeviceSession({
        credentialId: parsed.credentialId,
        revokeAll: true,
        reason: 'SESSIONS_REVOKED_BY_FOUNDER',
      });
    }

    const current = await getAdminRoleAndPermissions(parsed.credentialId);
    const nextRole = parsed.roleType || current.roleType;
    const nextPermissions = { ...current.permissions, ...(parsed.permissions || {}) };

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.admin_team_permissions (credential_id, role_type, permissions, updated_at)
       VALUES ($1, $2, $3::jsonb, NOW())
       ON CONFLICT (credential_id) DO UPDATE SET role_type = EXCLUDED.role_type, permissions = EXCLUDED.permissions, updated_at = NOW()`,
      parsed.credentialId,
      nextRole,
      JSON.stringify(nextPermissions)
    );

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: 'UPDATE_USER_ROLE',
      targetType: 'USER',
      targetId: parsed.credentialId,
      ipAddress,
      actionDetails: { roleType: nextRole, isActive: parsed.isActive, permissions: nextPermissions },
    });

    return NextResponse.json(
      { success: true, message: 'Team member permissions updated.' },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update team member.');
  }
}
