import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { normalizePlanId } from '@/lib/plans';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get('q') || '').trim();
    if (q.length < 2) {
      return NextResponse.json(
        { success: true, query: q, agencies: [], users: [], enquiries: [], coupons: [] },
        { headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const [agencies, users, enquiries, coupons] = await Promise.all([
      (db as any).organization.findMany({
        where: {
          OR: [
            { id: { contains: q, mode: 'insensitive' } },
            { name: { contains: q, mode: 'insensitive' } },
            { city: { contains: q, mode: 'insensitive' } },
            { state: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, name: true, city: true, state: true, plan: true, subscriptionStatus: true },
        take: 15,
      }),
      (db as any).userProfile.findMany({
        where: {
          role: { not: 'SUPER_ADMIN' },
          OR: [
            { fullName: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, fullName: true, email: true, role: true, status: true, organizationId: true },
        take: 15,
      }),
      (db as any).enquiry.findMany({
        where: {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { company: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q, mode: 'insensitive' } },
          ],
        },
        select: { id: true, name: true, company: true, email: true, type: true, status: true, createdAt: true },
        take: 10,
      }),
      (db as any).coupon.findMany({
        where: { code: { contains: q, mode: 'insensitive' } },
        select: { id: true, code: true, discountType: true, discountValue: true, isActive: true },
        take: 10,
      }),
    ]);

    return NextResponse.json(
      {
        success: true,
        query: q,
        agencies: agencies.map((a: any) => ({
          ...a,
          plan: normalizePlanId(a.plan),
        })),
        users,
        enquiries,
        coupons: coupons.map((c: any) => ({
          ...c,
          discountValue: Number(c.discountValue),
        })),
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Global search failed.');
  }
}
