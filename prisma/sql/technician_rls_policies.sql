-- ============================================================================
-- VigilAMC Technician Site-Isolation Row Level Security (RLS) Policies
-- ============================================================================
-- Matches exact Prisma/Supabase PostgreSQL schema tables:
--   - public."TechnicianBuildingAssignment" (mapping table: technicianId <-> buildingId)
--   - public."Building"                     (facilities / sites)
--   - public."Equipment"                    (assets / extinguishers)
--   - public."WorkOrder"                    (tasks / work orders)
--   - public."Job"                          (scheduled jobs)
--   - public."Inspection"                   (field inspections)
--
-- Guarantee:
--   A user with role = 'TECHNICIAN' can ONLY SELECT records belonging to
--   buildings explicitly assigned to them in "TechnicianBuildingAssignment"
--   (or work orders / jobs / inspections directly assigned to auth.uid()).
--   Agency admins (ORG_ADMIN / SUPER_ADMIN) retain org-scoped access.
--   Idempotent: safe to re-run multiple times.
-- ============================================================================

-- 1. Enable RLS on all core operational tables
ALTER TABLE public."TechnicianBuildingAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Building" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Equipment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."WorkOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Job" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Inspection" ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. public."TechnicianBuildingAssignment"
-- ============================================================================
DROP POLICY IF EXISTS tba_technician_select ON public."TechnicianBuildingAssignment";
DROP POLICY IF EXISTS tba_admin_all ON public."TechnicianBuildingAssignment";

CREATE POLICY tba_technician_select
  ON public."TechnicianBuildingAssignment"
  FOR SELECT
  TO authenticated
  USING ("technicianId" = auth.uid()::text);

CREATE POLICY tba_admin_all
  ON public."TechnicianBuildingAssignment"
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      JOIN public."Building" b ON b.id = "TechnicianBuildingAssignment"."buildingId"
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = b."organizationId")
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      JOIN public."Building" b ON b.id = "TechnicianBuildingAssignment"."buildingId"
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = b."organizationId")
    )
  );

-- ============================================================================
-- 3. public."Building" (Facilities)
-- ============================================================================
DROP POLICY IF EXISTS building_technician_select ON public."Building";
DROP POLICY IF EXISTS building_admin_all ON public."Building";

CREATE POLICY building_technician_select
  ON public."Building"
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role = 'TECHNICIAN'
        AND up."organizationId" = "Building"."organizationId"
    )
    AND EXISTS (
      SELECT 1
      FROM public."TechnicianBuildingAssignment" tba
      WHERE tba."buildingId" = "Building".id
        AND tba."technicianId" = auth.uid()::text
    )
  );

CREATE POLICY building_admin_all
  ON public."Building"
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "Building"."organizationId")
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "Building"."organizationId")
    )
  );

-- ============================================================================
-- 4. public."Equipment" (Assets / Fire Extinguishers)
-- ============================================================================
DROP POLICY IF EXISTS equipment_technician_select ON public."Equipment";
DROP POLICY IF EXISTS equipment_admin_all ON public."Equipment";

CREATE POLICY equipment_technician_select
  ON public."Equipment"
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role = 'TECHNICIAN'
        AND up."organizationId" = "Equipment"."organizationId"
    )
    AND EXISTS (
      SELECT 1
      FROM public."TechnicianBuildingAssignment" tba
      WHERE tba."buildingId" = "Equipment"."buildingId"
        AND tba."technicianId" = auth.uid()::text
    )
  );

CREATE POLICY equipment_admin_all
  ON public."Equipment"
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "Equipment"."organizationId")
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "Equipment"."organizationId")
    )
  );

-- ============================================================================
-- 5. public."WorkOrder" (Tasks)
-- ============================================================================
DROP POLICY IF EXISTS workorder_technician_select ON public."WorkOrder";
DROP POLICY IF EXISTS workorder_technician_update ON public."WorkOrder";
DROP POLICY IF EXISTS workorder_admin_all ON public."WorkOrder";

CREATE POLICY workorder_technician_select
  ON public."WorkOrder"
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role = 'TECHNICIAN'
        AND up."organizationId" = "WorkOrder"."organizationId"
    )
    AND (
      "WorkOrder"."assignedToId" = auth.uid()::text
      OR (
        "WorkOrder"."assignedToId" IS NULL
        AND EXISTS (
          SELECT 1
          FROM public."TechnicianBuildingAssignment" tba
          WHERE tba."buildingId" = "WorkOrder"."buildingId"
            AND tba."technicianId" = auth.uid()::text
        )
      )
    )
  );

CREATE POLICY workorder_technician_update
  ON public."WorkOrder"
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role = 'TECHNICIAN'
        AND up."organizationId" = "WorkOrder"."organizationId"
    )
    AND (
      "WorkOrder"."assignedToId" = auth.uid()::text
      OR (
        "WorkOrder"."assignedToId" IS NULL
        AND EXISTS (
          SELECT 1
          FROM public."TechnicianBuildingAssignment" tba
          WHERE tba."buildingId" = "WorkOrder"."buildingId"
            AND tba."technicianId" = auth.uid()::text
        )
      )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role = 'TECHNICIAN'
        AND up."organizationId" = "WorkOrder"."organizationId"
    )
    AND (
      "WorkOrder"."assignedToId" = auth.uid()::text
      OR (
        "WorkOrder"."assignedToId" IS NULL
        AND EXISTS (
          SELECT 1
          FROM public."TechnicianBuildingAssignment" tba
          WHERE tba."buildingId" = "WorkOrder"."buildingId"
            AND tba."technicianId" = auth.uid()::text
        )
      )
    )
  );

CREATE POLICY workorder_admin_all
  ON public."WorkOrder"
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "WorkOrder"."organizationId")
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "WorkOrder"."organizationId")
    )
  );

-- ============================================================================
-- 6. public."Job"
-- ============================================================================
DROP POLICY IF EXISTS job_technician_select ON public."Job";
DROP POLICY IF EXISTS job_admin_all ON public."Job";

CREATE POLICY job_technician_select
  ON public."Job"
  FOR SELECT
  TO authenticated
  USING (
    "Job"."technicianId" = auth.uid()::text
    AND EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role = 'TECHNICIAN'
        AND up."organizationId" = "Job"."organizationId"
    )
  );

CREATE POLICY job_admin_all
  ON public."Job"
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "Job"."organizationId")
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "Job"."organizationId")
    )
  );

-- ============================================================================
-- 7. public."Inspection"
-- ============================================================================
DROP POLICY IF EXISTS inspection_technician_select ON public."Inspection";
DROP POLICY IF EXISTS inspection_technician_insert ON public."Inspection";
DROP POLICY IF EXISTS inspection_admin_all ON public."Inspection";

CREATE POLICY inspection_technician_select
  ON public."Inspection"
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role = 'TECHNICIAN'
        AND up."organizationId" = "Inspection"."organizationId"
    )
    AND (
      "Inspection"."technicianId" = auth.uid()::text
      OR EXISTS (
        SELECT 1
        FROM public."TechnicianBuildingAssignment" tba
        WHERE tba."buildingId" = "Inspection"."buildingId"
          AND tba."technicianId" = auth.uid()::text
      )
    )
  );

CREATE POLICY inspection_technician_insert
  ON public."Inspection"
  FOR INSERT
  TO authenticated
  WITH CHECK (
    "Inspection"."technicianId" = auth.uid()::text
    AND EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role = 'TECHNICIAN'
        AND up."organizationId" = "Inspection"."organizationId"
    )
    AND EXISTS (
      SELECT 1
      FROM public."TechnicianBuildingAssignment" tba
      WHERE tba."buildingId" = "Inspection"."buildingId"
        AND tba."technicianId" = auth.uid()::text
    )
  );

CREATE POLICY inspection_admin_all
  ON public."Inspection"
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "Inspection"."organizationId")
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public."UserProfile" up
      WHERE up.id = auth.uid()::text
        AND up.status = 'ACTIVE'
        AND up.role IN ('ORG_ADMIN', 'SUPER_ADMIN')
        AND (up.role = 'SUPER_ADMIN' OR up."organizationId" = "Inspection"."organizationId")
    )
  );
