import { NextResponse } from 'next/server';
import {
  checkSuperAdminSession,
  extractClientIp,
  handleSuperAdminError,
  setSuperAdminSessionCookie,
  signSuperAdminSessionToken,
  SUPER_ADMIN_EXTENDED_TTL_SECONDS,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  NATIVE_ACCESS_TOKEN_TTL_SECONDS,
  rotateTrustedDeviceRefreshToken,
} from '@/lib/superAdminDeviceSessions';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const refreshToken =
      typeof body?.refreshToken === 'string' ? body.refreshToken.trim() : '';
    const ipAddress = extractClientIp(request);

    // 1. Native iOS Trusted-Device Refresh Flow (works even after short-lived access token expires!)
    if (refreshToken.length > 0) {
      const rotated = await rotateTrustedDeviceRefreshToken({
        refreshToken,
        ipAddress,
      });

      if (!rotated.ok) {
        return NextResponse.json(
          { error: rotated.message, code: rotated.code },
          { status: rotated.status, headers: SUPER_ADMIN_NO_STORE_HEADERS }
        );
      }

      const accessToken = signSuperAdminSessionToken(
        {
          credentialId: rotated.credentialId,
          username: rotated.username,
        },
        NATIVE_ACCESS_TOKEN_TTL_SECONDS
      );
      const accessExpiresAtIso = new Date(
        Date.now() + NATIVE_ACCESS_TOKEN_TTL_SECONDS * 1000
      ).toISOString();

      return NextResponse.json(
        {
          success: true,
          accessToken,
          accessTokenExpiresAt: accessExpiresAtIso,
          sessionToken: accessToken,
          expiresAt: accessExpiresAtIso,
          refreshToken: rotated.newRefreshToken,
          refreshTokenExpiresAt: rotated.expiresAt.toISOString(),
          deviceSessionId: rotated.sessionId,
          admin: {
            id: rotated.credentialId,
            username: rotated.username,
            fullName: rotated.displayName,
            role: 'SUPER_ADMIN',
          },
        },
        { headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // 2. Fallback: Active cookie/bearer session renewal (backward compatible)
    const check = await checkSuperAdminSession(request);
    if (!check.ok) {
      return NextResponse.json(
        { error: 'Unauthorized', code: check.reason },
        {
          status: check.reason === 'SUSPENDED' ? 403 : 401,
          headers: SUPER_ADMIN_NO_STORE_HEADERS,
        }
      );
    }

    const ttlSeconds = SUPER_ADMIN_EXTENDED_TTL_SECONDS;
    const token = signSuperAdminSessionToken(
      {
        credentialId: check.context.admin.id,
        username: check.context.admin.username,
      },
      ttlSeconds
    );
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000).toISOString();
    const isNativeIosClient =
      request.headers.get('x-vigilamc-client') === 'ios-super-admin';

    const response = NextResponse.json(
      {
        success: true,
        expiresAt,
        admin: check.context.admin,
        ...(isNativeIosClient
          ? {
              accessToken: token,
              accessTokenExpiresAt: expiresAt,
              sessionToken: token,
            }
          : {}),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
    setSuperAdminSessionCookie(response, token, ttlSeconds);
    return response;
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to refresh session.');
  }
}
