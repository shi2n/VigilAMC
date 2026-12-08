-- =============================================================================
-- VigilAMC Super Admin Dashboard Schema Migration (Idempotent)
-- =============================================================================
-- 1. Adds approval/suspension audit metadata columns to "UserProfile"
--    and sets new-row default status to 'PENDING' (existing ACTIVE rows remain untouched).
-- 2. Creates public.admin_audit_logs for immutable Super Admin audit trail.
-- 3. Enables defense-in-depth RLS lockdown on public.admin_audit_logs.
-- =============================================================================

ALTER TABLE public."UserProfile"
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS approved_by_id text,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspension_reason text;

ALTER TABLE public."UserProfile"
  ALTER COLUMN status SET DEFAULT 'PENDING';

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id text PRIMARY KEY,
  admin_id text NOT NULL,
  admin_email text,
  action text NOT NULL,
  target_type text NOT NULL DEFAULT 'USER',
  target_id text NOT NULL,
  action_details jsonb,
  ip_address text,
  "timestamp" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_admin_id
  ON public.admin_audit_logs (admin_id);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_action
  ON public.admin_audit_logs (action);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target_id
  ON public.admin_audit_logs (target_id);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_timestamp
  ON public.admin_audit_logs ("timestamp" DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_audit_logs FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.admin_audit_logs TO service_role;
