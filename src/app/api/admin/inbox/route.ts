import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import { writeAdminAuditLog } from '@/lib/superAdminAudit';

export const dynamic = 'force-dynamic';

const updateInboxItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['ENQUIRY', 'INVESTOR', 'DELETION_REQUEST']),
  status: z.string().min(1).max(40),
});

export async function GET(request: Request) {
  try {
    await requireSuperAdmin(request);

    const { searchParams } = new URL(request.url);
    const category = (searchParams.get('category') || 'all').toLowerCase();

    const [enquiries, feedback, deletionRequests, investors, failedSyncs] =
      await Promise.all([
        (db as any).enquiry.findMany({
          orderBy: { createdAt: 'desc' },
          take: 150,
        }),
        (db as any).feedback.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
        }),
        (db as any).accountDeletionRequest.findMany({
          where: { status: 'PENDING' },
          include: {
            userProfile: { select: { fullName: true, email: true, phone: true } },
            organization: { select: { name: true } },
          },
          orderBy: { requestedAt: 'desc' },
          take: 50,
        }),
        (db as any).investorInterest.findMany({
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        (db as any).syncQueue.findMany({
          where: { status: 'FAILED' },
          include: {
            technician: {
              select: {
                fullName: true,
                email: true,
                organization: { select: { name: true } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
      ]);

    const items = [
      ...enquiries.map((e: any) => ({
        id: e.id,
        kind: 'ENQUIRY',
        category: e.type === 'DEMO' ? 'demo' : 'contact',
        title: e.company || e.name || e.email,
        subtitle: e.name && e.company ? `${e.name} · ${e.city || e.source || 'Website'}` : (e.city || e.source || 'Website'),
        body: e.message || (e.facilityType ? `${e.facilityType} (${e.assetCount || 'Assets N/A'})` : null),
        email: e.email,
        phone: e.phone || null,
        source: e.source || 'Website',
        status: e.status || 'NEW',
        priority: e.type === 'DEMO' && e.status === 'NEW' ? 'HIGH' : 'NORMAL',
        createdAt: e.createdAt,
        updatedAt: e.updatedAt,
      })),
      ...feedback.map((f: any) => ({
        id: f.id,
        kind: 'FEEDBACK',
        category: 'support',
        title: f.userEmail || 'Product Feedback',
        subtitle: f.rating ? `Rating: ${f.rating}/5` : 'Agency Feedback',
        body: [f.confusingText, f.missingFeatures, f.fairPrice].filter(Boolean).join('\n') || null,
        email: f.userEmail || null,
        phone: null,
        source: 'In-App Feedback',
        status: 'OPEN',
        priority: f.rating && f.rating <= 2 ? 'HIGH' : 'NORMAL',
        createdAt: f.createdAt,
        updatedAt: f.createdAt,
      })),
      ...deletionRequests.map((d: any) => ({
        id: d.id,
        kind: 'DELETION_REQUEST',
        category: 'support',
        title: `Account Deletion: ${d.userProfile?.fullName || d.userProfile?.email || 'User'}`,
        subtitle: d.organization?.name || 'Agency Account',
        body: d.reason || 'User requested account deletion.',
        email: d.userProfile?.email || null,
        phone: d.userProfile?.phone || null,
        source: 'Account Compliance',
        status: d.status,
        priority: 'HIGH',
        createdAt: d.requestedAt,
        updatedAt: d.updatedAt,
      })),
      ...investors.map((inv: any) => ({
        id: inv.id,
        kind: 'INVESTOR',
        category: 'contact',
        title: `Investor: ${inv.fullName}`,
        subtitle: [inv.organization, inv.investmentRange].filter(Boolean).join(' · ') || inv.investorType,
        body: inv.interestMessage || null,
        email: inv.email,
        phone: inv.phone || null,
        source: 'Investor Portal',
        status: inv.status,
        priority: inv.status === 'NEW' ? 'HIGH' : 'NORMAL',
        createdAt: inv.createdAt,
        updatedAt: inv.updatedAt,
      })),
      ...failedSyncs.map((s: any) => ({
        id: s.id,
        kind: 'SYSTEM_ALERT',
        category: 'alerts',
        title: `Sync Failed: ${s.actionType}`,
        subtitle: `${s.technician?.organization?.name || 'Agency'} · ${s.technician?.fullName || 'Technician'}`,
        body: s.errorMessage || 'Offline sync item failed to process.',
        email: s.technician?.email || null,
        phone: null,
        source: 'Field Sync Queue',
        status: 'ALERT',
        priority: 'HIGH',
        createdAt: s.createdAt,
        updatedAt: s.createdAt,
      })),
    ].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const filtered =
      category === 'all'
        ? items
        : items.filter((item) => item.category === category);

    return NextResponse.json(
      {
        success: true,
        items: filtered,
        counts: {
          all: items.length,
          demo: items.filter((i) => i.category === 'demo').length,
          support: items.filter((i) => i.category === 'support').length,
          contact: items.filter((i) => i.category === 'contact').length,
          alerts: items.filter((i) => i.category === 'alerts').length,
          unread: items.filter((i) => i.status === 'NEW' || i.status === 'PENDING' || i.status === 'ALERT').length,
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load inbox.');
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin, ipAddress } = await requireSuperAdmin(request);
    const body = await request.json().catch(() => null);
    const parsed = updateInboxItemSchema.parse(body);

    if (parsed.kind === 'ENQUIRY') {
      await (db as any).enquiry.update({
        where: { id: parsed.id },
        data: { status: parsed.status },
      });
    } else if (parsed.kind === 'INVESTOR') {
      await (db as any).investorInterest.update({
        where: { id: parsed.id },
        data: { status: parsed.status },
      });
    } else if (parsed.kind === 'DELETION_REQUEST') {
      await (db as any).accountDeletionRequest.update({
        where: { id: parsed.id },
        data: {
          status: parsed.status,
          processedAt: parsed.status === 'PROCESSED' ? new Date() : null,
          processedBy: admin.username,
        },
      });
    }

    await writeAdminAuditLog({
      adminId: admin.id,
      adminEmail: admin.username,
      action: `UPDATE_${parsed.kind}_STATUS`,
      targetType: parsed.kind,
      targetId: parsed.id,
      ipAddress,
      actionDetails: { status: parsed.status },
    });

    return NextResponse.json(
      { success: true, message: `Status updated to ${parsed.status}.` },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update inbox item.');
  }
}
