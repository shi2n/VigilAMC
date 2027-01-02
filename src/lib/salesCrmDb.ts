import crypto from 'crypto';
import { db } from '@/lib/db';

export type AdminRoleType = 'FOUNDER' | 'CO_FOUNDER' | 'SALES_ADMIN';

export interface AdminPermissions {
  canManageTeam: boolean;
  canViewRevenue: boolean;
  canManageAgencies: boolean;
  canManageTargets: boolean;
  canManageSecurity: boolean;
  canManageLeads: boolean;
  canDeleteLeads: boolean;
  canExportData: boolean;
  canManageTemplates: boolean;
}

export const FOUNDER_DEFAULT_PERMISSIONS: AdminPermissions = {
  canManageTeam: true,
  canViewRevenue: true,
  canManageAgencies: true,
  canManageTargets: true,
  canManageSecurity: true,
  canManageLeads: true,
  canDeleteLeads: true,
  canExportData: true,
  canManageTemplates: true,
};

export const CO_FOUNDER_DEFAULT_PERMISSIONS: AdminPermissions = {
  canManageTeam: false,
  canViewRevenue: false,
  canManageAgencies: false,
  canManageTargets: false,
  canManageSecurity: false,
  canManageLeads: true,
  canDeleteLeads: false,
  canExportData: false,
  canManageTemplates: true,
};

export const SALES_STAGES = [
  'NEW_LEAD',
  'CONTACTED',
  'WAITING_FOR_REPLY',
  'INTERESTED',
  'DEMO_SCHEDULED',
  'DEMO_COMPLETED',
  'FREE_TRIAL_STARTED',
  'FOLLOW_UP_REQUIRED',
  'NEGOTIATION',
  'PAYMENT_PENDING',
  'CONVERTED',
  'NOT_INTERESTED',
  'LOST',
] as const;

export type SalesStage = (typeof SALES_STAGES)[number];

let crmTablesEnsured = false;

export async function ensureSalesCrmTables(): Promise<void> {
  if (crmTablesEnsured) return;

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.admin_team_permissions (
      credential_id TEXT PRIMARY KEY,
      role_type TEXT NOT NULL DEFAULT 'FOUNDER',
      permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
      invited_by_id TEXT,
      daily_summary_hour_ist INT NOT NULL DEFAULT 21,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.sales_leads (
      id TEXT PRIMARY KEY,
      company_name TEXT NOT NULL,
      contact_name TEXT,
      phone TEXT,
      phone_normalized TEXT,
      whatsapp TEXT,
      email TEXT,
      email_normalized TEXT,
      city TEXT,
      state TEXT,
      website TEXT,
      address TEXT,
      business_type TEXT,
      technician_count INT,
      estimated_clients INT,
      current_software TEXT,
      interested_plan TEXT,
      estimated_value INT NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'OTHER',
      stage TEXT NOT NULL DEFAULT 'NEW_LEAD',
      priority TEXT NOT NULL DEFAULT 'MEDIUM',
      assigned_to_id TEXT,
      assigned_to_name TEXT,
      created_by_id TEXT NOT NULL,
      created_by_name TEXT NOT NULL,
      next_follow_up_at TIMESTAMPTZ,
      notes TEXT,
      linked_organization_id TEXT,
      converted_at TIMESTAMPTZ,
      converted_revenue INT,
      opt_out_whatsapp BOOLEAN NOT NULL DEFAULT FALSE,
      opt_out_email BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sales_leads_stage ON public.sales_leads (stage);
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sales_leads_assigned ON public.sales_leads (assigned_to_id);
  `);
  await (db as any).$executeRawUnsafe(`
    ALTER TABLE public.sales_leads ADD COLUMN IF NOT EXISTS source_sheet_id TEXT;
  `);
  await (db as any).$executeRawUnsafe(`
    ALTER TABLE public.sales_leads ADD COLUMN IF NOT EXISTS source_sheet_tab TEXT;
  `);
  await (db as any).$executeRawUnsafe(`
    ALTER TABLE public.sales_leads ADD COLUMN IF NOT EXISTS source_sheet_row INT;
  `);
  await (db as any).$executeRawUnsafe(`
    ALTER TABLE public.sales_leads ADD COLUMN IF NOT EXISTS source_sheet_status_col TEXT;
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sales_leads_phone_norm ON public.sales_leads (phone_normalized);
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sales_leads_email_norm ON public.sales_leads (email_normalized);
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.sales_lead_stage_history (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      previous_stage TEXT,
      new_stage TEXT NOT NULL,
      updated_by_id TEXT NOT NULL,
      updated_by_name TEXT NOT NULL,
      note TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sales_stage_hist_lead ON public.sales_lead_stage_history (lead_id, created_at DESC);
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.sales_activities (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      admin_id TEXT NOT NULL,
      admin_name TEXT NOT NULL,
      channel TEXT NOT NULL,
      outcome TEXT NOT NULL,
      notes TEXT,
      next_follow_up_at TIMESTAMPTZ,
      verification_source TEXT NOT NULL DEFAULT 'MANUAL_CONFIRMED',
      dedupe_key TEXT UNIQUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sales_activities_admin_time ON public.sales_activities (admin_id, created_at DESC);
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sales_activities_lead ON public.sales_activities (lead_id, created_at DESC);
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.sales_follow_ups (
      id TEXT PRIMARY KEY,
      lead_id TEXT NOT NULL,
      assigned_to_id TEXT NOT NULL,
      assigned_to_name TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'CALL',
      due_at TIMESTAMPTZ NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      notes TEXT,
      completed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await (db as any).$executeRawUnsafe(`
    CREATE INDEX IF NOT EXISTS idx_sales_follow_ups_due ON public.sales_follow_ups (status, due_at ASC);
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.sales_targets (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      period TEXT NOT NULL DEFAULT 'DAILY',
      new_leads_target INT NOT NULL DEFAULT 50,
      whatsapp_target INT NOT NULL DEFAULT 30,
      emails_target INT NOT NULL DEFAULT 20,
      calls_target INT NOT NULL DEFAULT 15,
      interested_target INT NOT NULL DEFAULT 5,
      demos_target INT NOT NULL DEFAULT 3,
      trials_target INT NOT NULL DEFAULT 2,
      updated_by_id TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (admin_id, period)
    );
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.sales_templates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'EN',
      channel TEXT NOT NULL DEFAULT 'WHATSAPP',
      subject TEXT,
      body TEXT NOT NULL,
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      created_by_id TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await (db as any).$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS public.sales_import_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      admin_name TEXT NOT NULL,
      file_name TEXT NOT NULL,
      total_rows INT NOT NULL DEFAULT 0,
      imported_count INT NOT NULL DEFAULT 0,
      duplicate_count INT NOT NULL DEFAULT 0,
      failed_count INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await seedDefaultSalesTemplatesIfEmpty();
  crmTablesEnsured = true;
}

export function normalizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const clean = email.trim().toLowerCase();
  return clean.includes('@') ? clean : null;
}

export function newCrmId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`;
}

export async function getAdminRoleAndPermissions(credentialId: string): Promise<{
  roleType: AdminRoleType;
  permissions: AdminPermissions;
}> {
  await ensureSalesCrmTables();
  const rows: any[] = await (db as any).$queryRawUnsafe(
    `SELECT role_type, permissions FROM public.admin_team_permissions WHERE credential_id = $1 LIMIT 1`,
    credentialId
  );

  if (!rows || rows.length === 0) {
    // SECURITY: Never default arbitrary/unrecognised accounts to FOUNDER.
    // Only the single original primary super_admin_credentials record (when no FOUNDER row exists yet)
    // is bootstrapped as FOUNDER; all other unmapped credentials receive least-privilege SALES_ADMIN.
    const existingFounders: any[] = await (db as any).$queryRawUnsafe(
      `SELECT credential_id FROM public.admin_team_permissions WHERE role_type = 'FOUNDER' LIMIT 1`
    );
    if (!existingFounders || existingFounders.length === 0) {
      const primaryCred = await (db as any).superAdminCredential.findFirst({
        where: { isActive: true },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (primaryCred && primaryCred.id === credentialId) {
        await (db as any).$executeRawUnsafe(
          `INSERT INTO public.admin_team_permissions (credential_id, role_type, permissions)
           VALUES ($1, 'FOUNDER', $2::jsonb)
           ON CONFLICT (credential_id) DO NOTHING`,
          credentialId,
          JSON.stringify(FOUNDER_DEFAULT_PERMISSIONS)
        );
        return {
          roleType: 'FOUNDER',
          permissions: { ...FOUNDER_DEFAULT_PERMISSIONS },
        };
      }
    }

    return {
      roleType: 'SALES_ADMIN',
      permissions: { ...CO_FOUNDER_DEFAULT_PERMISSIONS },
    };
  }

  const row = rows[0];
  const roleType = (row.role_type as AdminRoleType) || 'SALES_ADMIN';
  const defaults =
    roleType === 'FOUNDER'
      ? FOUNDER_DEFAULT_PERMISSIONS
      : CO_FOUNDER_DEFAULT_PERMISSIONS;
  const stored = (row.permissions || {}) as Partial<AdminPermissions>;

  return {
    roleType,
    permissions: {
      ...defaults,
      ...stored,
    },
  };
}

async function seedDefaultSalesTemplatesIfEmpty() {
  const countRows: any[] = await (db as any).$queryRawUnsafe(
    `SELECT COUNT(*)::int AS cnt FROM public.sales_templates`
  );
  if ((countRows?.[0]?.cnt ?? 0) > 0) return;

  const defaults = [
    {
      id: 'tpl_wa_intro_en',
      name: 'First WhatsApp Introduction',
      category: 'INTRO',
      language: 'EN',
      channel: 'WHATSAPP',
      subject: null,
      body: 'Hi {{customer_name}}, I am {{salesperson_name}} from VigilAMC. We help fire safety AMC agencies like {{company_name}} automate Form-B reports, technician GPS photo proof, and renewal alerts. Can we share a quick 10-min walkthrough? {{website_link}}',
    },
    {
      id: 'tpl_wa_intro_hinglish',
      name: 'First WhatsApp Intro (Hinglish)',
      category: 'INTRO',
      language: 'HINGLISH',
      channel: 'WHATSAPP',
      subject: null,
      body: 'Namaste {{customer_name}} ji, main {{salesperson_name}} bol raha hoon VigilAMC se. {{company_name}} ke fire safety AMC inspections, GPS photo proof aur Form-B reports ab 2 minute me ready ho sakte hain. Kya kal 10 min ka quick demo schedule karein? {{website_link}}',
    },
    {
      id: 'tpl_wa_intro_hi',
      name: 'पहला व्हाट्सएप परिचय (Hindi)',
      category: 'INTRO',
      language: 'HI',
      channel: 'WHATSAPP',
      subject: null,
      body: 'नमस्ते {{customer_name}} जी, मैं VigilAMC से {{salesperson_name}} हूँ। हम {{company_name}} जैसी फायर सेफ्टी AMC एजेंसियों को डिजिटल निरीक्षण रिपोर्ट और रिमाइंडर में मदद करते हैं। क्या हम एक छोटा डेमो रख सकते हैं? {{website_link}}',
    },
    {
      id: 'tpl_email_cold_en',
      name: 'First Cold Email',
      category: 'COLD_EMAIL',
      language: 'EN',
      channel: 'EMAIL',
      subject: 'Automate Fire Safety AMC Inspections for {{company_name}}',
      body: 'Hi {{customer_name}},\n\nI noticed {{company_name}} manages fire safety compliance and AMC services. VigilAMC helps agencies replace Excel sheets with GPS-verified technician photo proof, automatic renewal reminders, and instant A4 Form-B PDF reports.\n\nBook a 10-minute demo here: {{demo_link}}\n\nBest regards,\n{{salesperson_name}}\nVigilAMC ({{website_link}})',
    },
    {
      id: 'tpl_followup_no_reply',
      name: 'Follow-up After No Response',
      category: 'FOLLOW_UP',
      language: 'HINGLISH',
      channel: 'WHATSAPP',
      subject: null,
      body: 'Hi {{customer_name}} ji, {{salesperson_name}} here from VigilAMC. Just checking in on my earlier message for {{company_name}}. Would a quick 5-min call today or tomorrow work?',
    },
    {
      id: 'tpl_demo_invite',
      name: 'Product Demo Invitation',
      category: 'DEMO_INVITE',
      language: 'EN',
      channel: 'WHATSAPP',
      subject: null,
      body: 'Hi {{customer_name}}, looking forward to showing you how VigilAMC works for {{company_name}}. Here is our demo link: {{demo_link}} — {{salesperson_name}}',
    },
    {
      id: 'tpl_trial_invite',
      name: 'Free Trial Invitation',
      category: 'TRIAL_INVITE',
      language: 'EN',
      channel: 'WHATSAPP',
      subject: null,
      body: 'Hi {{customer_name}}, we have unlocked a free VigilAMC trial for {{company_name}} until {{trial_end_date}}. Start here: {{website_link}} — {{salesperson_name}}',
    },
    {
      id: 'tpl_trial_expiry',
      name: 'Trial Expiry Reminder',
      category: 'TRIAL_EXPIRY',
      language: 'EN',
      channel: 'WHATSAPP',
      subject: null,
      body: 'Hi {{customer_name}}, your VigilAMC trial for {{company_name}} ends on {{trial_end_date}}. Activate your plan to keep all buildings, assets, and technician reports active without interruption: {{website_link}}/pricing',
    },
    {
      id: 'tpl_payment_followup',
      name: 'Payment & Thank-You Follow-up',
      category: 'PAYMENT_FOLLOWUP',
      language: 'EN',
      channel: 'WHATSAPP',
      subject: null,
      body: 'Hi {{customer_name}}, sharing the quick checkout link for {{company_name}}: {{website_link}}/pricing. Let me know once completed so I can assist with onboarding! — {{salesperson_name}}',
    },
  ];

  for (const t of defaults) {
    await (db as any).$executeRawUnsafe(
      `INSERT INTO public.sales_templates (id, name, category, language, channel, subject, body, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      t.id,
      t.name,
      t.category,
      t.language,
      t.channel,
      t.subject,
      t.body
    );
  }
}
