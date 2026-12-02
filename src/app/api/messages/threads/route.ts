import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { NO_STORE_HEADERS, resolveMessagingActor } from '@/lib/messaging';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { actor, forbiddenReason } = await resolveMessagingActor(request);
    if (!actor) {
      if (forbiddenReason) {
        return NextResponse.json({ error: forbiddenReason }, { status: 403, headers: NO_STORE_HEADERS });
      }
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
    }

    const organizationName = actor.organizationName || 'Agency Office';

    if (actor.kind === 'TECHNICIAN') {
      const unreadCount = await (db as any).message.count({
        where: {
          organizationId: actor.organizationId,
          recipientRole: 'TECHNICIAN',
          recipientId: actor.userId,
          readAt: null,
        },
      });
      return NextResponse.json(
        {
          organizationId: actor.organizationId,
          organizationName,
          technicianId: actor.userId,
          unreadCount,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // Agency view: single-round-trip SQL CTE for all technicians + unread counts + latest OFFICE message
    // PRIVACY: strictly scoped to office__* threads — tech<->tech DMs are never exposed to agency
    const rows: Array<{
      technician_id: string;
      full_name: string | null;
      email: string | null;
      employee_id: string | null;
      status: string | null;
      unread_count: number | bigint | null;
      last_msg_id: string | null;
      last_msg_sender_role: string | null;
      last_msg_body: string | null;
      last_msg_attachment_kind: string | null;
      last_msg_read_at: Date | string | null;
      last_msg_created_at: Date | string | null;
    }> = await (db as any).$queryRaw`
      WITH unread_counts AS (
        SELECT technician_id, COUNT(*)::int AS unread_count
        FROM public.messages
        WHERE organization_id = ${actor.organizationId}
          AND sender_role = 'TECHNICIAN'
          AND recipient_role = 'AGENCY'
          AND dm_key LIKE 'office__%'
          AND read_at IS NULL
        GROUP BY technician_id
      ),
      last_msgs AS (
        SELECT DISTINCT ON (technician_id)
          id::text AS id,
          technician_id,
          sender_role,
          body,
          attachment_kind,
          read_at,
          created_at
        FROM public.messages
        WHERE organization_id = ${actor.organizationId}
          AND dm_key LIKE 'office__%'
        ORDER BY technician_id, created_at DESC
      )
      SELECT
        u."id" AS technician_id,
        u."fullName" AS full_name,
        u."email" AS email,
        u."employeeId" AS employee_id,
        u."status" AS status,
        COALESCE(uc.unread_count, 0)::int AS unread_count,
        lm.id AS last_msg_id,
        lm.sender_role AS last_msg_sender_role,
        lm.body AS last_msg_body,
        lm.attachment_kind AS last_msg_attachment_kind,
        lm.read_at AS last_msg_read_at,
        lm.created_at AS last_msg_created_at
      FROM "UserProfile" u
      LEFT JOIN unread_counts uc ON uc.technician_id = u."id"
      LEFT JOIN last_msgs lm ON lm.technician_id = u."id"
      WHERE u."organizationId" = ${actor.organizationId}
        AND u."role" = 'TECHNICIAN'
      ORDER BY lm.created_at DESC NULLS LAST, u."fullName" ASC NULLS LAST
    `;

    let totalUnread = 0;
    let activeTechnicianCount = 0;

    const threads = rows.map((row) => {
      const unreadCount = Number(row.unread_count || 0);
      totalUnread += unreadCount;
      const status = row.status || 'ACTIVE';
      if (status === 'ACTIVE') activeTechnicianCount += 1;

      return {
        technicianId: row.technician_id,
        fullName: row.full_name?.trim() || row.email?.split('@')[0] || 'Technician',
        employeeId: row.employee_id || null,
        status,
        unreadCount,
        lastMessage:
          row.last_msg_id && row.last_msg_created_at
            ? {
                id: row.last_msg_id,
                senderRole: row.last_msg_sender_role as 'AGENCY' | 'TECHNICIAN',
                body: row.last_msg_body ?? null,
                attachmentKind: (row.last_msg_attachment_kind as 'IMAGE' | null) ?? null,
                readAt: row.last_msg_read_at ? new Date(row.last_msg_read_at).toISOString() : null,
                createdAt: new Date(row.last_msg_created_at).toISOString(),
              }
            : null,
      };
    });

    return NextResponse.json(
      {
        organizationId: actor.organizationId,
        organizationName,
        totalUnread,
        activeTechnicianCount,
        threads,
        profile: {
          id: actor.userId,
          fullName: actor.displayName,
          email: actor.email,
          role: actor.role,
          preferredLanguage: actor.preferredLanguage,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: any) {
    console.error('[GET /api/messages/threads] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to load message threads' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
