-- =============================================================================
-- VigilAMC Isolated Super Admin Credentials & 2FA OTP Challenges (Idempotent)
-- =============================================================================
-- Defense-in-depth RLS lockdown: NO access for PUBLIC, anon, or authenticated.
-- Only server-side Prisma (PostgreSQL owner) / service_role can access.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.super_admin_credentials (
  id text PRIMARY KEY,
  username text NOT NULL UNIQUE,
  display_name text NOT NULL DEFAULT 'Super Admin',
  password_hash text NOT NULL,
  otp_email text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  failed_attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.super_admin_otp_challenges (
  id text PRIMARY KEY,
  credential_id text NOT NULL REFERENCES public.super_admin_credentials(id) ON DELETE CASCADE,
  otp_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed_at timestamptz,
  ip_address text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_super_admin_otp_credential_id
  ON public.super_admin_otp_challenges (credential_id);

CREATE INDEX IF NOT EXISTS idx_super_admin_otp_expires_at
  ON public.super_admin_otp_challenges (expires_at);

ALTER TABLE public.super_admin_credentials ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.super_admin_credentials FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.super_admin_credentials TO service_role;

ALTER TABLE public.super_admin_otp_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.super_admin_otp_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.super_admin_otp_challenges TO service_role;
