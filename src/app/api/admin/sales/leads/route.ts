import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  requireSuperAdmin,
  handleSuperAdminError,
  SUPER_ADMIN_NO_STORE_HEADERS,
} from '@/lib/superAdminAuth';
import {
  ensureSalesCrmTables,
  newCrmId,
  normalizeEmail,
  normalizePhone,
  SALES_STAGES,
} from '@/lib/salesCrmDb';
import { sendSuperAdminPushEvent } from '@/lib/superAdminPush';

export const dynamic = 'force-dynamic';

const createLeadSchema = z.object({
  companyName: z.string().trim().min(1).max(200),
  contactName: z.string().trim().max(150).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  whatsapp: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().max(160).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  website: z.string().trim().max(250).nullable().optional(),
  address: z.string().trim().max(400).nullable().optional(),
  businessType: z.string().trim().max(120).nullable().optional(),
  technicianCount: z.number().int().min(0).max(10000).nullable().optional(),
  estimatedClients: z.number().int().min(0).max(100000).nullable().optional(),
  currentSoftware: z.string().trim().max(120).nullable().optional(),
  interestedPlan: z.string().trim().max(40).nullable().optional(),
  estimatedValue: z.number().int().min(0).max(100000000).optional().default(0),
  source: z.string().trim().max(60).optional().default('OTHER'),
  stage: z.enum(SALES_STAGES).optional().default('NEW_LEAD'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional().default('MEDIUM'),
  assignedToId: z.string().nullable().optional(),
  nextFollowUpAt: z.string().datetime().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  forceCreateDuplicate: z.boolean().optional().default(false),
});

function serializeLead(row: any) {
  return {
    id: row.id,
    companyName: row.company_name,
    contactName: row.contact_name,
    phone: row.phone,
    whatsapp: row.whatsapp,
    email: row.email,
    city: row.city,
    state: row.state,
    website: row.website,
    address: row.address,
    businessType: row.business_type,
    technicianCount: row.technician_count,
    estimatedClients: row.estimated_clients,
    currentSoftware: row.current_software,
    interestedPlan: row.interested_plan,
    estimatedValue: Number(row.estimated_value || 0),
    source: row.source,
    stage: row.stage,
    priority: row.priority,
    assignedToId: row.assigned_to_id,
    assignedToName: row.assigned_to_name,
    createdById: row.created_by_id,
    createdByName: row.created_by_name,
    nextFollowUpAt: row.next_follow_up_at,
    notes: row.notes,
    linkedOrganizationId: row.linked_organization_id,
    convertedAt: row.converted_at,
    convertedRevenue: row.converted_revenue,
    optOutWhatsapp: Boolean(row.opt_out_whatsapp),
    optOutEmail: Boolean(row.opt_out_email),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function GET(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const { searchParams } = new URL(request.url);
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const stage = (searchParams.get('stage') || 'ALL').toUpperCase();
    const source = (searchParams.get('source') || 'ALL').toUpperCase();
    const assignedTo = searchParams.get('assignedTo') || 'ALL';
    const page = Math.max(1, Number(searchParams.get('page') || 1));
    const pageSize = Math.min(100, Math.max(10, Number(searchParams.get('pageSize') || 40)));

    const rows: any[] = await (db as any).$queryRawUnsafe(
      `SELECT * FROM public.sales_leads ORDER BY updated_at DESC LIMIT 500`
    );

    const filtered = (rows || []).filter((r: any) => {
      if (stage !== 'ALL' && r.stage !== stage) return false;
      if (source !== 'ALL' && String(r.source || '').toUpperCase() !== source) return false;
      if (assignedTo === 'ME' && r.assigned_to_id !== admin.id) return false;
      if (assignedTo !== 'ALL' && assignedTo !== 'ME' && r.assigned_to_id !== assignedTo) return false;
      if (search) {
        const hay = [r.company_name, r.contact_name, r.phone, r.whatsapp, r.email, r.city, r.state]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const total = filtered.length;
    const offset = (page - 1) * pageSize;
    const leads = filtered.slice(offset, offset + pageSize).map(serializeLead);

    return NextResponse.json(
      {
        success: true,
        leads,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.max(1, Math.ceil(total / pageSize)),
          hasMore: offset + leads.length < total,
        },
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to fetch sales leads.');
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();

    const body = await request.json().catch(() => null);
    const parsed = createLeadSchema.parse(body);

    const phoneNorm = normalizePhone(parsed.phone || parsed.whatsapp);
    const emailNorm = normalizeEmail(parsed.email);
    const companyLower = parsed.companyName.toLowerCase();

    // Duplicate detection across normalized phone, email, and company name
    const existingDuplicates: any[] = await (db as any).$queryRawUnsafe(
      `SELECT id, company_name, contact_name, phone, email, assigned_to_name, stage, created_at
       FROM public.sales_leads
       WHERE ($1::text IS NOT NULL AND phone_normalized = $1)
          OR ($2::text IS NOT NULL AND email_normalized = $2)
          OR LOWER(company_name) = $3
       LIMIT 5`,
      phoneNorm,
      emailNorm,
      companyLower
    );

    if (existingDuplicates.length > 0 && !parsed.forceCreateDuplicate) {
      const dup = existingDuplicates[0];
      return NextResponse.json(
        {
          success: false,
          duplicateDetected: true,
          error: `Possible duplicate: "${dup.company_name}" is already in the CRM (assigned to ${dup.assigned_to_name || 'team'}, stage: ${dup.stage}).`,
          duplicates: existingDuplicates.map((d) => ({
            id: d.id,
            companyName: d.company_name,
            contactName: d.contact_name,
            phone: d.phone,
            assignedToName: d.assigned_to_name,
            stage: d.stage,
          })),
        },
        { status: 409, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    // Resolve assignee display name
    const assignedId = parsed.assignedToId || admin.id;
    let assignedName = admin.fullName || admin.username;
    if (assignedId !== admin.id) {
      const target = await (db as any).superAdminCredential.findUnique({
        where: { id: assignedId },
        select: { displayName: true, username: true },
      });
      if (target) assignedName = target.displayName || target.username;
    }

    // Auto-match existing registered VigilAMC Organization if reliable phone/email match exists
    let linkedOrgId: string | null = null;
    if (emailNorm || phoneNorm) {
      const matchedOrg = await (db as any).organization.findFirst({
        where: {
          OR: [
            ...(emailNorm ? [{ email: { equals: emailNorm, mode: 'insensitive' } }] : []),
            ...(phoneNorm ? [{ phone: { contains: phoneNorm } }] : []),
          ],
        },
        select: { id: true },
      });
      if (matchedOrg) linkedOrgId = matchedOrg.id;
    }

    const leadId = newCrmId('lead');
    const now = new Date();
    const followUpDate = parsed.nextFollowUpAt ? new Date(parsed.nextFollowUpAt) : null;

    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.sales_leads (
        id, company_name, contact_name, phone, phone_normalized, whatsapp, email, email_normalized,
        city, state, website, address, business_type, technician_count, estimated_clients,
        current_software, interested_plan, estimated_value, source, stage, priority,
        assigned_to_id, assigned_to_name, created_by_id, created_by_name, next_follow_up_at,
        notes, linked_organization_id, created_at, updated_at
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$29
      )`,
      leadId,
      parsed.companyName,
      parsed.contactName ?? null,
      parsed.phone ?? null,
      phoneNorm,
      parsed.whatsapp ?? parsed.phone ?? null,
      parsed.email ?? null,
      emailNorm,
      parsed.city ?? null,
      parsed.state ?? null,
      parsed.website ?? null,
      parsed.address ?? null,
      parsed.businessType ?? null,
      parsed.technicianCount ?? null,
      parsed.estimatedClients ?? null,
      parsed.currentSoftware ?? null,
      parsed.interestedPlan ?? null,
      parsed.estimatedValue ?? 0,
      parsed.source,
      parsed.stage,
      parsed.priority,
      assignedId,
      assignedName,
      admin.id,
      admin.fullName || admin.username,
      followUpDate,
      parsed.notes ?? null,
      linkedOrgId,
      now
    );

    // Record initial stage history
    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.sales_lead_stage_history (id, lead_id, previous_stage, new_stage, updated_by_id, updated_by_name, note, created_at)
       VALUES ($1, $2, NULL, $3, $4, $5, $6, $7)`,
      newCrmId('sh'),
      leadId,
      parsed.stage,
      admin.id,
      admin.fullName || admin.username,
      'Lead created',
      now
    );

    // Create follow-up task if scheduled
    if (followUpDate) {
      await (db as any).$executeRawUnsafe(
        `INSERT INTO public.sales_follow_ups (id, lead_id, assigned_to_id, assigned_to_name, kind, due_at, status, notes, created_at)
         VALUES ($1, $2, $3, $4, 'CALL', $5, 'PENDING', $6, $7)`,
        newCrmId('fup'),
        leadId,
        assignedId,
        assignedName,
        followUpDate,
        parsed.notes ?? 'Initial follow-up',
        now
      );
    }

    // Fire-and-forget notification when assigned to another team member
    if (assignedId !== admin.id) {
      sendSuperAdminPushEvent({
        eventType: 'NEW_WEBSITE_ENQUIRY',
        title: '🎯 New Lead Assigned',
        body: `${admin.fullName || admin.username} assigned ${parsed.companyName} to ${assignedName}.`,
        route: 'inbox',
        entityId: leadId,
        dedupeKey: `lead-assign-${leadId}`,
      }).catch(() => {});
    }

    const createdRows: any[] = await (db as any).$queryRawUnsafe(
      `SELECT * FROM public.sales_leads WHERE id = $1 LIMIT 1`,
      leadId
    );

    return NextResponse.json(
      {
        success: true,
        message: `${parsed.companyName} added to Sales CRM.`,
        lead: serializeLead(createdRows[0]),
      },
      { status: 201, headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to create sales lead.');
  }
}
