-- Additive jurisdiction engine. Safe to re-run.
-- Apply before deploying code that reads these columns:
--   psql "$DATABASE_URL" -f prisma/migrations/20261213_jurisdiction_engine/migration.sql
-- Existing report rows and /verify/<ref> URLs are unchanged.

ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "hq_state_code" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "hq_city" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "hq_district" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "hq_pin" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "jurisdiction_engine_v2" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "jurisdiction_onboarding_dismissed_at" TIMESTAMP(3);

ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "address_line2" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "locality" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "district" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "pin" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "state_code" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "occupancy_group" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "occupancy_subdivision" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "height_m" DOUBLE PRECISION;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "floors" INTEGER;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "basements" INTEGER;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "built_up_area_sqm" DOUBLE PRECISION;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "risk_category" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "noc_authority" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "provisional_approval_no" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "provisional_approval_date" TIMESTAMP(3);
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "final_approval_no" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "final_approval_date" TIMESTAMP(3);
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "owner_name" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "owner_phone" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "owner_email" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "fso_name" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "electrical_audit_ref" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "lift_audit_ref" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "mock_drill_date" TIMESTAMP(3);
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "amc_order_ref" TEXT;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "amc_from" TIMESTAMP(3);
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "amc_to" TIMESTAMP(3);
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "amc_systems" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "jurisdiction_override" JSONB;
ALTER TABLE "Building" ADD COLUMN IF NOT EXISTS "needs_completion" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "Building_state_code_idx" ON "Building"("state_code");

ALTER TABLE "Equipment" ADD COLUMN IF NOT EXISTS "next_due_override_reason" TEXT;

ALTER TABLE "inspection_reports" ADD COLUMN IF NOT EXISTS "state_code" TEXT;
ALTER TABLE "inspection_reports" ADD COLUMN IF NOT EXISTS "rule_version" INTEGER;
ALTER TABLE "inspection_reports" ADD COLUMN IF NOT EXISTS "report_kind" TEXT;
ALTER TABLE "inspection_reports" ADD COLUMN IF NOT EXISTS "period_from" TIMESTAMP(3);
ALTER TABLE "inspection_reports" ADD COLUMN IF NOT EXISTS "period_to" TIMESTAMP(3);
ALTER TABLE "inspection_reports" ADD COLUMN IF NOT EXISTS "resolved_snapshot" JSONB;

CREATE TABLE IF NOT EXISTS "jurisdiction_rules" (
  "id" TEXT NOT NULL,
  "state_code" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "effective_from" TIMESTAMP(3) NOT NULL,
  "effective_to" TIMESTAMP(3),
  "group_code" TEXT NOT NULL,
  "report_kind" TEXT NOT NULL,
  "report_label" TEXT NOT NULL,
  "form_number" TEXT,
  "rules" JSONB NOT NULL,
  "verification_status" TEXT NOT NULL,
  "last_reviewed" TIMESTAMP(3),
  "reviewed_by" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "jurisdiction_rules_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "jurisdiction_rules_state_code_version_key" ON "jurisdiction_rules"("state_code", "version");
CREATE INDEX IF NOT EXISTS "jurisdiction_rules_state_code_idx" ON "jurisdiction_rules"("state_code");

CREATE TABLE IF NOT EXISTS "agency_operating_states" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "state_code" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agency_operating_states_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "agency_operating_states_organizationId_state_code_key" ON "agency_operating_states"("organizationId", "state_code");
CREATE INDEX IF NOT EXISTS "agency_operating_states_organizationId_idx" ON "agency_operating_states"("organizationId");

CREATE TABLE IF NOT EXISTS "agency_state_licences" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "state_code" TEXT NOT NULL,
  "licence_no" TEXT NOT NULL,
  "licence_class" TEXT,
  "issuing_authority" TEXT,
  "valid_from" TIMESTAMP(3),
  "valid_to" TIMESTAMP(3),
  "document_url" TEXT,
  "dsc_serial" TEXT,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agency_state_licences_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "agency_state_licences_organizationId_state_code_idx" ON "agency_state_licences"("organizationId", "state_code");

CREATE TABLE IF NOT EXISTS "agency_signatories" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "designation" TEXT,
  "qualification" TEXT,
  "experience_years" INTEGER,
  "dsc_serial" TEXT,
  "fso_category" TEXT,
  "fso_reg_no" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agency_signatories_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "agency_signatories_organizationId_idx" ON "agency_signatories"("organizationId");

CREATE TABLE IF NOT EXISTS "jurisdiction_audit_log" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "actor_id" TEXT,
  "entity" TEXT NOT NULL,
  "entity_id" TEXT,
  "action" TEXT NOT NULL,
  "before" JSONB,
  "after" JSONB,
  "reason" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "jurisdiction_audit_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "jurisdiction_audit_log_organizationId_created_at_idx" ON "jurisdiction_audit_log"("organizationId", "created_at");
CREATE INDEX IF NOT EXISTS "jurisdiction_audit_log_entity_entity_id_idx" ON "jurisdiction_audit_log"("entity", "entity_id");

DO $$ BEGIN
  ALTER TABLE "agency_operating_states" ADD CONSTRAINT "agency_operating_states_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "agency_state_licences" ADD CONSTRAINT "agency_state_licences_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "agency_signatories" ADD CONSTRAINT "agency_signatories_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "jurisdiction_audit_log" ADD CONSTRAINT "jurisdiction_audit_log_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
