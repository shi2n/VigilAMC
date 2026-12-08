import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const { searchParams } = new URL(request.url);
    const status = (searchParams.get('status') || 'ALL').toUpperCase();
    const search = (searchParams.get('search') || '').trim();

    const enquiryWhere: Record<string, any> = {};
    if (status && status !== 'ALL') {
      enquiryWhere.status = status;
    }
    if (search) {
      enquiryWhere.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
        { company: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { source: { contains: search, mode: 'insensitive' } },
        { message: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [
      enquiries,
      investors,
      subscribers,
      totalEnquiries,
      newEnquiries,
      contactedEnquiries,
      convertedEnquiries,
    ] = await Promise.all([
      (db as any).enquiry.findMany({
        where: enquiryWhere,
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      (db as any).investorInterest.findMany({
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      (db as any).newsletterSubscriber.findMany({
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      (db as any).enquiry.count(),
      (db as any).enquiry.count({ where: { status: 'NEW' } }),
      (db as any).enquiry.count({ where: { status: 'CONTACTED' } }),
      (db as any).enquiry.count({ where: { status: 'CONVERTED' } }),
    ]);

    return NextResponse.json(
      {
        success: true,
        enquiries,
        investors,
        subscribers,
        counts: {
          totalEnquiries,
          newEnquiries,
          contactedEnquiries,
          convertedEnquiries,
          totalInvestors: investors.length,
          totalSubscribers: subscribers.length,
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load contacts and enquiries.');
  }
}
