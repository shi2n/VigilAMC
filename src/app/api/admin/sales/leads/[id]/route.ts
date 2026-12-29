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
  getAdminRoleAndPermissions,
  newCrmId,
  normalizeEmail,
  normalizePhone,
  SALES_STAGES,
} from '@/lib/salesCrmDb';

export const dynamic = 'force-dynamic';

const patchLeadSchema = z.object({
  companyName: z.string().trim().min(1).max(200).optional(),
  contactName: z.string().trim().max(150).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  whatsapp: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().max(160).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  interestedPlan: z.string().trim().max(40).nullable().optional(),
  estimatedValue: z.number().int().min(0).optional(),
  stage: z.enum(SALES_STAGES).optional(),
  stageNote: z.string().trim().max(500).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  assignedToId: z.string().nullable().optional(),
  nextFollowUpAt: z.string().datetime().nullable().optional(),
  notes: z.string().max(4000).nullable().optional(),
  linkedOrganizationId: z.string().nullable().optional(),
  convertedRevenue: z.number().int().min(0).nullable().optional(),
  optOutWhatsapp: z.boolean().optional(),
  optOutEmail: z.boolean().optional(),
});

export async function GET(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    await requireSuperAdmin(request);
    await ensureSalesCrmTables();
    const leadId = context.params.id;

    const leadRows: any[] = await (db as any).$queryRawUnsafe(
      `SELECT * FROM public.sales_leads WHERE id = $1 LIMIT 1`,
      leadId
    );
    const lead = leadRows?.[0];
    if (!lead) {
      return NextResponse.json(
        { error: 'Lead not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const [stageHistory, activities, followUps, linkedOrg] = await Promise.all([
      (db as any).$queryRawUnsafe(
        `SELECT * FROM public.sales_lead_stage_history WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 40`,
        leadId
      ),
      (db as any).$queryRawUnsafe(
        `SELECT * FROM public.sales_activities WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 60`,
        leadId
      ),
      (db as any).$queryRawUnsafe(
        `SELECT * FROM public.sales_follow_ups WHERE lead_id = $1 ORDER BY due_at ASC LIMIT 30`,
        leadId
      ),
      lead.linked_organization_id
        ? (db as any).organization.findUnique({
            where: { id: lead.linked_organization_id },
            select: {
              id: true,
              name: true,
              plan: true,
              subscriptionStatus: true,
              subscriptionExpiresAt: true,
              subscription: {
                select: { plan: true, status: true, amount: true, expiresAt: true },
              },
              _count: {
                select: { buildings: true, equipments: true, inspections: true, inspectionReports: true },
              },
            },
          })
        : Promise.resolve(null),
    ]);

    return NextResponse.json(
      {
        success: true,
        lead: {
          id: lead.id,
          companyName: lead.company_name,
          contactName: lead.contact_name,
          phone: lead.phone,
          whatsapp: lead.whatsapp,
          email: lead.email,
          city: lead.city,
          state: lead.state,
          website: lead.website,
          address: lead.address,
          businessType: lead.business_type,
          technicianCount: lead.technician_count,
          estimatedClients: lead.estimated_clients,
          currentSoftware: lead.current_software,
          interestedPlan: lead.interested_plan,
          estimatedValue: Number(lead.estimated_value || 0),
          source: lead.source,
          stage: lead.stage,
          priority: lead.priority,
          assignedToId: lead.assigned_to_id,
          assignedToName: lead.assigned_to_name,
          createdById: lead.created_by_id,
          createdByName: lead.created_by_name,
          nextFollowUpAt: lead.next_follow_up_at,
          notes: lead.notes,
          linkedOrganizationId: lead.linked_organization_id,
          convertedAt: lead.converted_at,
          convertedRevenue: lead.converted_revenue,
          optOutWhatsapp: Boolean(lead.opt_out_whatsapp),
          optOutEmail: Boolean(lead.opt_out_email),
          createdAt: lead.created_at,
          updatedAt: lead.updated_at,
        },
        stageHistory: (stageHistory || []).map((h: any) => ({
          id: h.id,
          previousStage: h.previous_stage,
          newStage: h.new_stage,
          updatedByName: h.updated_by_name,
          note: h.note,
          createdAt: h.created_at,
        })),
        activities: (activities || []).map((a: any) => ({
          id: a.id,
          leadId: a.lead_id,
          adminId: a.admin_id,
          adminName: a.admin_name,
          channel: a.channel,
          outcome: a.outcome,
          notes: a.notes,
          nextFollowUpAt: a.next_follow_up_at,
          verificationSource: a.verification_source,
          createdAt: a.created_at,
        })),
        followUps: (followUps || []).map((f: any) => ({
          id: f.id,
          leadId: f.lead_id,
          assignedToId: f.assigned_to_id,
          assignedToName: f.assigned_to_name,
          kind: f.kind,
          dueAt: f.due_at,
          status: f.status,
          notes: f.notes,
          completedAt: f.completed_at,
        })),
        linkedOrganization: linkedOrg
          ? {
              id: linkedOrg.id,
              name: linkedOrg.name,
              plan: linkedOrg.subscription?.plan || linkedOrg.plan,
              status: linkedOrg.subscription?.status || linkedOrg.subscriptionStatus,
              amount: linkedOrg.subscription?.amount ?? 0,
              expiresAt: linkedOrg.subscription?.expiresAt || linkedOrg.subscriptionExpiresAt,
              buildings: linkedOrg._count.buildings,
              equipment: linkedOrg._count.equipments,
              inspections: linkedOrg._count.inspections,
              reports: linkedOrg._count.inspectionReports,
            }
          : null,
      },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to load lead profile.');
  }
}

export async function PATCH(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin } = await requireSuperAdmin(request);
    await ensureSalesCrmTables();
    const leadId = context.params.id;
    const body = await request.json().catch(() => null);
    const parsed = patchLeadSchema.parse(body);

    const existingRows: any[] = await (db as any).$queryRawUnsafe(
      `SELECT * FROM public.sales_leads WHERE id = $1 LIMIT 1`,
      leadId
    );
    const existing = existingRows?.[0];
    if (!existing) {
      return NextResponse.json(
        { error: 'Lead not found.' },
        { status: 404, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    const now = new Date();
    const nextStage = parsed.stage ?? existing.stage;
    const convertedAt =
      nextStage === 'CONVERTED' && !existing.converted_at ? now : existing.converted_at;

    let assignedName = existing.assigned_to_name;
    const assignedId = parsed.assignedToId !== undefined ? parsed.assignedToId : existing.assigned_to_id;
    if (parsed.assignedToId && parsed.assignedToId !== existing.assigned_to_id) {
      const target = await (db as any).superAdminCredential.findUnique({
        where: { id: parsed.assignedToId },
        select: { displayName: true, username: true },
      });
      if (target) assignedName = target.displayName || target.username;
    }

    const nextPhone = parsed.phone !== undefined ? parsed.phone : existing.phone;
    const nextEmail = parsed.email !== undefined ? parsed.email : existing.email;

    await (db as any).$executeRawUnsafe(
      `UPDATE public.sales_leads SET
        company_name = $2,
        contact_name = $3,
        phone = $4,
        phone_normalized = $5,
        whatsapp = $6,
        email = $7,
        email_normalized = $8,
        city = $9,
        state = $10,
        interested_plan = $11,
        estimated_value = $12,
        stage = $13,
        priority = $14,
        assigned_to_id = $15,
        assigned_to_name = $16,
        next_follow_up_at = $17,
        notes = $18,
        linked_organization_id = $19,
        converted_at = $20,
        converted_revenue = $21,
        opt_out_whatsapp = $22,
        opt_out_email = $23,
        updated_at = $24
      WHERE id = $1`,
      leadId,
      parsed.companyName ?? existing.company_name,
      parsed.contactName !== undefined ? parsed.contactName : existing.contact_name,
      nextPhone,
      normalizePhone(nextPhone),
      parsed.whatsapp !== undefined ? parsed.whatsapp : existing.whatsapp,
      nextEmail,
      normalizeEmail(nextEmail),
      parsed.city !== undefined ? parsed.city : existing.city,
      parsed.state !== undefined ? parsed.state : existing.state,
      parsed.interestedPlan !== undefined ? parsed.interestedPlan : existing.interested_plan,
      parsed.estimatedValue !== undefined ? parsed.estimatedValue : existing.estimated_value,
      nextStage,
      parsed.priority ?? existing.priority,
      assignedId,
      assignedName,
      parsed.nextFollowUpAt !== undefined
        ? parsed.nextFollowUpAt
          ? new Date(parsed.nextFollowUpAt)
          : null
        : existing.next_follow_up_at,
      parsed.notes !== undefined ? parsed.notes : existing.notes,
      parsed.linkedOrganizationId !== undefined
        ? parsed.linkedOrganizationId
        : existing.linked_organization_id,
      convertedAt,
      parsed.convertedRevenue !== undefined ? parsed.convertedRevenue : existing.converted_revenue,
      parsed.optOutWhatsapp !== undefined ? parsed.optOutWhatsapp : existing.opt_out_whatsapp,
      parsed.optOutEmail !== undefined ? parsed.optOutEmail : existing.opt_out_email,
      now
    );

    if (parsed.stage && parsed.stage !== existing.stage) {
      await (db as any).$executeRawUnsafe(
        `INSERT INTO public.sales_lead_stage_history (id, lead_id, previous_stage, new_stage, updated_by_id, updated_by_name, note, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        newCrmId('sh'),
        leadId,
        existing.stage,
        parsed.stage,
        admin.id,
        admin.fullName || admin.username,
        parsed.stageNote ?? null,
        now
      );
    }

    return NextResponse.json(
      { success: true, message: 'Lead updated.' },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to update lead.');
  }
}

export async function DELETE(
  request: Request,
  context: { params: { id: string } }
) {
  try {
    const { admin } = await requireSuperAdmin(request);
    const caller = await getAdminRoleAndPermissions(admin.id);
    if (!caller.permissions.canDeleteLeads) {
      return NextResponse.json(
        { error: 'You do not have permission to delete leads.', code: 'FORBIDDEN' },
        { status: 403, headers: SUPER_ADMIN_NO_STORE_HEADERS }
      );
    }

    await ensureSalesCrmTables();
    const leadId = context.params.id;
    await (db as any).$executeRawUnsafe(`DELETE FROM public.sales_leads WHERE id = $1`, leadId);
    return NextResponse.json(
      { success: true, message: 'Lead deleted.' },
      { headers: SUPER_ADMIN_NO_STORE_HEADERS }
    );
  } catch (error) {
    return handleSuperAdminError(error, 'Failed to delete lead.');
  }
}
