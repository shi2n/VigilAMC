-- =============================================================================
-- VigilAMC Defense-in-Depth RLS Lockdown for Prisma-Managed Public Tables
-- =============================================================================
-- All Next.js API routes connect via Prisma (direct PostgreSQL role) or
-- Supabase service_role. Browser clients using the public anon/publishable key
-- should NEVER be able to read or mutate Prisma-managed tables via PostgREST.
-- Apply this idempotent script in Supabase SQL Editor.
-- =============================================================================

DO $$
DECLARE
  tbl text;
  prisma_tables text[] := ARRAY[
    'Organization',
    'UserProfile',
    'PortalUser',
    'DeviceToken',
    'Client',
    'Building',
    'Equipment',
    'Inspection',
    'InspectionPhoto',
    'InspectionIssue',
    'Defect',
    'WorkOrder',
    'WorkOrderPhoto',
    'Job',
    'ServiceLog',
    'EquipmentHistory',
    'ComplianceReport',
    'InspectionReport',
    'ReportVersion',
    'ReportVerificationLog',
    'ReportAck',
    'AgencyCredential',
    'TechnicianCredential',
    'JurisdictionTemplate',
    'LegalReference',
    'CorrectiveAction',
    'CycleRule',
    'FloorPlan',
    'FloorPlanPin',
    'ActivityLog',
    'EmailLog',
    'Notification',
    'Subscription',
    'SyncQueue',
    'DeletionRequest',
    'Enquiry',
    'InvestorInterest',
    'Feedback',
    'NewsletterSubscriber',
    'TechnicianBuildingAssignment'
  ];
BEGIN
  FOREACH tbl IN ARRAY prisma_tables LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated;', tbl);
    END IF;
  END LOOP;
END $$;
