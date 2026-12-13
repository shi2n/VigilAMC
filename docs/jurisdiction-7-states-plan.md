# VigilAMC 7-State Jurisdiction Engine — Recon & Implementation Plan

Prepared: 13 Dec 2026 (IST)  
Base commit: `a1a6001` (`feat/jurisdiction-7-states` branched from `a1a6001`)  
Scope: Exactly 7 jurisdictions (`MH`, `DL`, `UP`, `HR`, `RJ`, `GJ`, `CH`). No PR #13 artifacts present (`src/lib/jurisdiction/` does not exist; no `prisma/migrations/` folder exists).

---

## 1. File Verification at Commit `a1a6001`

All 26 files referenced in the specification exist at commit `a1a6001`:

| File | Lines | Status / Notes |
|---|---|---|
| `prisma/schema.prisma` | 1185 | Confirmed. Uses `postgresql` (`DATABASE_URL` + `DIRECT_URL`), no `prisma/migrations/` folder (`prisma db push` workflow). |
| `src/lib/compliance-engine.ts` | 1117 | Confirmed. `JurisdictionCode = 'DELHI' \| 'UP_NOIDA' \| 'HR_GURUGRAM' \| 'GENERAL'`, `JURISDICTIONS` (L118), `detectJurisdictionFromBuilding()` (L303). |
| `src/app/report/[buildingId]/page.tsx` | 1580 | Confirmed. `selectedReportType` / `selectedJurisdiction` (L106–110), selects (L675, L698), buttons `FSC / NOC Ref` (L724), `Email to Client` (L776), `Download PDF` (L647, L792). |
| `src/app/api/report/[buildingId]/route.ts` | 885 | Confirmed. Reads `?reportType=` (L70) and `?jurisdiction=` (L71); `VAMC-RPT/.../building.id.slice(-5)` (L568, L831); `cyclePeriod` (L574). |
| `src/app/api/report/[buildingId]/pdf/route.ts` | 76 | Confirmed. |
| `src/lib/pdf/buildFormBReportData.ts` | 362 | Confirmed. Calls `detectJurisdictionFromBuilding` (L171). |
| `src/lib/pdf/generateFormBReport.ts` | 788 | Confirmed. Contains `FORM-B` headers (L216, L278), `FIRE SAFETY MAINTENANCE CERTIFICATE` (L283), `Private AMC Contractor` (L433, L697), `Integrity Hash Verified` (L436), `Trained under IS 2190 & NBC 2016` (L675), `UTC timestamps` (L740). |
| `src/app/login/LoginClient.tsx` | 2661 | Confirmed. `city` / `stateName` state (L70–71) and profile-completion inputs. |
| `src/app/api/auth/register/route.ts` | 284 | Confirmed. |
| `src/components/admin/SettingsView.tsx` | 1187 | Confirmed. |
| `src/app/api/admin/company/route.ts` | 103 | Confirmed. |
| `src/app/api/admin/users/[id]/features/route.ts` | 104 | Confirmed. Pattern for super-admin feature toggle. |
| `src/app/dashboard/page.tsx` | 4451 | Confirmed. `buildingForm` (L565) with default `state: 'Delhi'` (L572, L1015); imports `INDIAN_STATES_AND_UTS` (L42). |
| `src/lib/constants/india.ts` | 54 | Confirmed. |
| `src/app/api/buildings/route.ts` | 184 | Confirmed. |
| `src/app/api/admin/buildings/route.ts` | 270 | Confirmed. |
| `src/app/api/admin/buildings/[id]/route.ts` | 171 | Confirmed. |
| `src/components/admin/BuildingsView.tsx` | 625 | Confirmed. |
| `src/lib/excelImport.ts` | 1076 | Confirmed. |
| `src/components/admin/ImportModal.tsx` | 1794 | Confirmed. |
| `src/app/api/admin/import/template/route.ts` | 60 | Confirmed. |
| `src/app/api/admin/import/validate/route.ts` | 232 | Confirmed. |
| `src/app/api/admin/import/batch/route.ts` | 538 | Confirmed. Hardcoded `'Delhi NCR'` defaults at L128, L129, L212, L213, L398; `'Delhi NCR Statutory Form-B (Half-Yearly)'` at L130; `'ABC Dry Powder 6kg'` at L333, L430. |
| `src/app/api/admin/import/history/route.ts` | 50 | Confirmed. |
| `scripts/verify-compliance-tests.ts` | 409 | Confirmed. |
| `src/lib/dates.ts` | 530 | Confirmed. |

### Differences / Findings to Note
1. **No TypeScript script runner installed:** `package.json` has `prisma`, `typescript`, `zod` (`^4.6.7`), `next` (`14.2.35`), etc., but `tsx` is not installed yet. In Phase 1 we will add `tsx` as a `devDependency` and add an npm script (e.g. `"test:jurisdiction": "tsx scripts/verify-jurisdiction-tests.ts"`).
2. **`package.json` has `prebuild: "node scripts/check-dates.js"`:** Every `npm run build` automatically runs `scripts/check-dates.js`, `prisma generate`, and `next build`.
3. **Additional `'Delhi NCR'` fallbacks in `import/batch/route.ts`:** Besides `city` (L129, L213), `address` (L128, L212), `complianceCycle` (L130), and `assignedRegion` (L398) also default to Delhi NCR strings; Phase 6 should clean up the building address/city/cycle fallbacks carefully.
4. **Additional `jurisdictionCode` / `detectJurisdictionFromBuilding` callers** not listed in the prompt summary:
   - `src/components/admin/ReportsView.tsx` (L34, L207, L455, L583, L661)
   - `src/components/admin/ComplianceReportManagementView.tsx` (L23, L31, L40, L314, L343, L504–505, L1089)
   - `src/app/api/admin/compliance-management/route.ts` (L6, L196, L240)
   - `src/app/api/verify/[assetTag]/route.ts` (L185)
5. **Additional `building.create` callers:**
   - `src/app/api/admin/data-manage/route.ts` (L97 — demo/sample data seeding)
   - `prisma/seed.js` (L41, L130)

---

## 2. Grep Inventory

### A. Every reference to `jurisdictionCode`, `JURISDICTIONS`, or `detectJurisdictionFromBuilding`

- **`prisma/schema.prisma`**
  - L203: `Building.jurisdictionCode String?`
  - L855, L876: `LegalReference.jurisdictionCode String @default("GENERAL")` + index
  - L945: `InspectionReport.jurisdictionCode String @default("GENERAL")`
- **`src/lib/compliance-engine.ts`**
  - L118: `export const JURISDICTIONS: Record<JurisdictionCode, JurisdictionConfig>`
  - L303–310: `export function detectJurisdictionFromBuilding(...)`
  - L1013, L1030, L1047, L1064, L1081: default legal reference seeds (`DELHI`, `UP_NOIDA`, `HR_GURUGRAM`, `GENERAL`)
- **`src/app/api/buildings/route.ts`**
  - L4, L79: GET computes `jurisdictionCode: detectJurisdictionFromBuilding(b)`
  - L119, L146–147, L164: POST accepts `jurisdictionCode` or calls `detectJurisdictionFromBuilding(...)`
- **`src/app/api/report/[buildingId]/route.ts`**
  - L9, L11, L375–380: resolves `activeJurisdictionCode` from query `?jurisdiction=` or `detectJurisdictionFromBuilding(building)`
  - L391, L404: filters legal references by `jurisdictionCode`
  - L639, L659, L701, L728: writes/returns `jurisdictionCode` on `InspectionReport` and response metadata
  - L814, L831, L851: PATCH updates `building.jurisdictionCode` and `InspectionReport.jurisdictionCode`
- **`src/app/report/[buildingId]/page.tsx`**
  - L56, L177–178, L223, L391–392: reads/writes `jurisdictionCode` and `JURISDICTIONS`
- **`src/lib/pdf/buildFormBReportData.ts`**
  - L7, L171: `params.jurisdiction || detectJurisdictionFromBuilding(building)`
- **`src/app/api/verify/[assetTag]/route.ts`**
  - L185: `jurisdictionCode: inspReport?.jurisdictionCode || 'GENERAL'`
- **`src/app/api/admin/compliance-management/route.ts`**
  - L6, L196, L240: returns `Object.values(JURISDICTIONS)` and saves `LegalReference.jurisdictionCode`
- **`src/components/admin/ComplianceReportManagementView.tsx`**
  - L23, L31, L40, L314, L343, L504–505, L1089: manages jurisdictions/templates/legal references UI
- **`src/components/admin/ReportsView.tsx`**
  - L34, L207, L455, L583, L661: calls `detectJurisdictionFromBuilding` when listing/previewing reports
- **`scripts/verify-compliance-tests.ts`**
  - L26–27, L236–252: unit tests for legacy `detectJurisdictionFromBuilding` and `JURISDICTIONS`

### B. Every `building.create` / `building.upsert` site

1. `src/app/api/buildings/route.ts:153` — single building creation from dashboard
2. `src/app/api/admin/buildings/route.ts:236` — admin building creation
3. `src/app/api/admin/import/batch/route.ts:123` — bulk import (`BUILDINGS` sheet)
4. `src/app/api/admin/import/batch/route.ts:207` — bulk import (auto-creating missing building from `EQUIPMENT` sheet)
5. `src/app/api/admin/data-manage/route.ts:97` — sample data generator
6. `prisma/seed.js:41` and `prisma/seed.js:130` — seed script

---

## 3. Proposed Additive Schema Diff (`prisma/schema.prisma`)

All changes are strictly additive (new tables and nullable or defaulted columns only; no drops or renames).

### A. `Organization` (add feature flag + relations)
```prisma
  jurisdictionV2Enabled     Boolean                  @default(false)
  serviceAreas              AgencyServiceArea[]
  reportSequences           ReportSequence[]
```

### B. New model: `AgencyServiceArea`
```prisma
model AgencyServiceArea {
  id             String       @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  stateCode      String       // MH, DL, UP, HR, RJ, GJ, CH
  cityName       String
  isHq           Boolean      @default(false)
  createdAt      DateTime     @default(now())

  @@unique([organizationId, stateCode, cityName])
  @@index([organizationId])
  @@map("agency_service_areas")
}
```

### C. `Building` (add nullable jurisdiction v2 columns + index; keep `jurisdictionCode` untouched)
```prisma
  stateCode               String?
  pincode                 String?
  district                String?
  jurisdictionSource      String?  // PIN_SUGGESTED | USER_SELECTED | BACKFILL | ADMIN_OVERRIDE
  jurisdictionNeedsReview Boolean  @default(false)

  @@index([organizationId, stateCode])
```

### D. `InspectionReport` (add nullable snapshot/metadata columns; keep `jurisdictionCode` untouched)
```prisma
  stateCode            String?
  rulesVersion         String?
  templateKey          String?
  periodFrom           DateTime?
  periodTo             DateTime?
  resolvedSnapshotJson String?
```

### E. `AgencyCredential` (Phase 4 — per-state licence support, additive)
```prisma
  stateCode String? // MH, CH, UP, etc.

  @@index([organizationId, stateCode])
```

### F. New model: `ReportSequence` (Phase 7 — sequential ref numbers, additive)
```prisma
model ReportSequence {
  id             String       @id @default(cuid())
  organizationId String
  organization   Organization @relation(fields: [organizationId], references: [id], onDelete: Cascade)
  stateCode      String
  period         String       // e.g. "2026-H2" or "2026"
  lastSeq        Int          @default(0)
  updatedAt      DateTime     @updatedAt

  @@unique([organizationId, stateCode, period])
  @@index([organizationId])
  @@map("report_sequences")
}
```

> **Open question before Phase 2:** Should we add `AgencyCredential.stateCode` and `ReportSequence` in Phase 2 (so there is only one `prisma db push` review) or add them in Phases 4 and 7 respectively? Also, `seed.json` lists a few state-specific fields (`provisionalApprovalNo`, `fscDate`, `occupancyGroup`, `fireSafetyOfficerName`, `electricalSafetyAuditRef`, `liftSafetyAuditRef`, `dscSerial`) that do not exist as columns on `Building`/`Organization` yet — should we add nullable columns for those in Phase 2 or store them in a nullable JSON field (e.g., `Building.statutoryMetaJson` / `Organization.dscSerial`)?

---

> **Resolved decisions for Phase 2:**
> 1. Bundle `AgencyCredential.stateCode` and `ReportSequence` into Phase 2's additive schema diff (single `prisma db push` review).
> 2. Add `Building.stateFields Json?` (validated per state with zod) and `Building.fscDate DateTime?` (real nullable DateTime column for due dates and reminders).
> 3. Also clean up the `'Delhi NCR'` hardcodes in `import/batch/route.ts` (`address`, `complianceCycle`, `assignedRegion`) in Phase 6.

## 4. Phase Checklist (Tracking)

- [x] Phase 0 — Recon & plan (`docs/jurisdiction-7-states-plan.md`)
- [x] Phase 1 — Rules data + PIN helpers + unit tests
- [x] Phase 2 — Schema (additive) + server resolver + unit tests
- [x] Phase 3 — Signup: `ServiceAreaPicker` + `/api/auth/register`
- [x] Phase 4 — Settings: Service areas management + per-state licences
- [x] Phase 5 — Single building: address, city, state, PIN → jurisdiction
- [x] Phase 6 — Bulk upload (Excel)
- [x] Phase 7 — Server-resolved reports + remove dropdowns + sequential refs
- [x] Phase 8 — Templates per state (web + PDF) + post-render lint + 8 sample PDFs
- [x] Phase 9 — Fix 12 Delhi sample defects across all templates
- [x] Phase 10 — Due dates & reminders from rules
- [x] Phase 11 — Backfill script + super-admin toggle + full acceptance tests


---

### Phase 2 Summary (Schema + Resolver)
- **Files changed:** `prisma/schema.prisma`, `docs/jurisdiction-7-states-schema-diff.sql`, `src/lib/jurisdiction/feature-flag.ts`, `src/lib/jurisdiction/state-fields.ts`, `src/lib/jurisdiction/resolve.ts`, `scripts/verify-jurisdiction-tests.ts`.
- **Schema diff:** Strictly additive (`ADD COLUMN` / `CREATE TABLE` / `CREATE INDEX` / `ADD CONSTRAINT` only) for `Organization.jurisdictionV2Enabled`, `AgencyServiceArea`, `ReportSequence`, `Building` (`stateCode`, `pincode`, `district`, `fscDate`, `stateFields`, `jurisdictionSource`, `jurisdictionNeedsReview`), `AgencyCredential.stateCode`, `InspectionReport` (`stateCode`, `rulesVersion`, `templateKey`, `periodFrom`, `periodTo`, `resolvedSnapshotJson`). Exact SQL saved in `docs/jurisdiction-7-states-schema-diff.sql`. No `prisma db push` executed (hard stop respected).
- **Tests:** `npm run test:jurisdiction` — 23/23 passed (all 7 states x 3 dates, MH licence blocking/grace, CH gating, Karnataka unsupported fallback, legacy map, zero address inference).


### Phase 3 Summary (Signup Service Area Picker)
- **Files changed:** `src/lib/jurisdiction/service-areas.ts`, `src/components/jurisdiction/ServiceAreaPicker.tsx`, `src/app/login/LoginClient.tsx`, `src/app/api/auth/register/route.ts`, `scripts/verify-jurisdiction-tests.ts`.
- **Behaviour:** Behind `NEXT_PUBLIC_JURISDICTION_V2=true`, profile completion renders `ServiceAreaPicker` (7 supported states only, priority cities first, free-text city validation, HQ selection) and populates `Organization.city/state` from HQ + creates `AgencyServiceArea` rows atomically in `$transaction`. Flag OFF preserves existing free-text City/State inputs unchanged.
- **Tests:** `npm run test:jurisdiction` — 25/25 passed (including MH+UP 3-row HQ test and Karnataka/empty/bad-city rejection).


### Phase 4 Summary (Settings: Service Areas & Per-State Licences)
- **Files changed:** `src/lib/jurisdiction/service-areas.ts`, `src/app/api/admin/service-areas/route.ts`, `src/components/jurisdiction/ServiceAreasSettingsSection.tsx`, `src/components/admin/SettingsView.tsx`, `scripts/verify-jurisdiction-tests.ts`.
- **Behaviour:** Exported `GET` and `PUT` on `/api/admin/service-areas` (ORG_ADMIN/SUPER_ADMIN only, org-scoped). Removing an area with active buildings returns HTTP 409 with exact building count message and never deletes buildings; HQ updates `Organization.city/state`; per-state licence capture (MH, CH, UP) saves to `AgencyCredential.stateCode`. Gated behind `isJurisdictionV2Enabled(company)`.
- **Tests:** `npm run test:jurisdiction` — 26/26 passed.


### Phase 5 Summary (Single Building Form, APIs & BuildingsView)
- **Files changed:** `src/lib/jurisdiction/building-input.ts`, `src/components/jurisdiction/BuildingJurisdictionFields.tsx`, `src/app/api/buildings/route.ts`, `src/app/api/admin/buildings/route.ts`, `src/app/api/admin/buildings/[id]/route.ts`, `src/app/dashboard/page.tsx`, `src/components/admin/BuildingsView.tsx`, `scripts/verify-jurisdiction-tests.ts`.
- **Behaviour:** Added server-side Zod + `suggestFromPin` re-verification across `POST /api/buildings`, `POST /api/admin/buildings`, and `PUT`/`PATCH /api/admin/buildings/[id]` (also logs `BUILDING_STATE_CHANGED` in `ActivityLog` and keeps legacy `jurisdictionCode` populated). Added `BuildingJurisdictionFields` with 7-state select (HQ default), 6-digit PIN live suggestion + one-tap accept, conflict warning + confirmation, and unsupported/outside-area notices. Added state chip, "Needs review" badge, and state filter to `BuildingsView.tsx`.
- **Tests:** `npm run test:jurisdiction` — 27/27 passed.


### Phase 6 Summary (Bulk Excel Upload & Validation)
- **Files changed:** `src/lib/jurisdiction/bulk-import.ts`, `src/lib/excelImport.ts`, `src/app/api/admin/import/validate/route.ts`, `src/app/api/admin/import/batch/route.ts`, `src/components/admin/ImportModal.tsx`, `scripts/verify-jurisdiction-tests.ts`.
- **Behaviour:** Added `state`, `pincode`, `district`, `buildingHeight` (`height_m`), `occupancyType` (`occupancy`) columns and aliases to `excelImport.ts` with updated Noida/Gurugram/Pune template samples and 7-state guideline note. Validation returns OK/WARNING/ERROR with PIN `CITY`-confidence auto-fill (`PIN_SUGGESTED`) and preview chips in `ImportModal.tsx`. Removed all `'Delhi NCR'` hardcodes (`address`, `city`, `complianceCycle`, `assignedRegion`) and non-extinguisher `'ABC Dry Powder 6kg'` default capacity in `batch/route.ts`. Buildings with the same name in different states create separate records.
- **Tests:** `npm run test:jurisdiction` — 28/28 passed.


### Phase 7 Summary (Server-Resolved Reports & Sequential Refs)
- **Files changed:** `src/lib/jurisdiction/ref-number.ts`, `src/app/api/report/[buildingId]/route.ts`, `src/app/api/report/[buildingId]/pdf/route.ts`, `src/app/report/[buildingId]/page.tsx`, `scripts/verify-jurisdiction-tests.ts`.
- **Behaviour:** When `jurisdictionV2` is ON, `GET /api/report/[buildingId]` and `GET /api/report/[buildingId]/pdf` resolve jurisdiction strictly on the server via `resolveJurisdiction` and ignore `?jurisdiction=` / `?reportType=`. Sequential refs use `ReportSequence` + seed `ref_format` and persist `stateCode/rulesVersion/templateKey/periodFrom/periodTo/resolvedSnapshotJson`. Report page removes both dropdowns, shows a read-only jurisdiction chip + admin "Change state for this building" link, renders a blocked checklist panel (disabling Download/Email/Print), and uses template-appropriate print/PDF labels (never "Form-B" for Delhi). Flag OFF preserves existing behavior verbatim.
- **Tests:** `npm run test:jurisdiction` — 29/29 passed.


### Phase 8 Summary (Per-State Web & PDF Templates + 8 Snapshot PDFs)
- **Files changed:** `src/lib/pdf/generateJurisdictionReport.ts`, `src/lib/pdf/lintJurisdictionPdf.ts`, `src/components/jurisdiction/JurisdictionReportHeader.tsx`, `src/app/api/report/[buildingId]/pdf/route.ts`, `src/app/report/[buildingId]/page.tsx`, `scripts/verify-jurisdiction-tests.ts`, `docs/jurisdiction-samples/*.pdf` (8 snapshot PDFs).
- **Behaviour:** Implemented base FIRE-themed PDF + web template system dispatched by `templateKey` (`MH_FORM_B_V1`, `DL_ANNUAL_MAINTENANCE_V1`, `UP_A8_SUPPORT_V1`, `HR_ANNUAL_SUPPORT_V1`, `RJ_ANNUAL_INSPECTION_V1`, `GJ_SIXMONTHLY_SUPPORT_V1`, `CH_ANNUAL_SUPPORT_V1` / `CH_FORM_F_V1`, `GENERIC_SERVICE_REPORT_V1`). All statutory text, banners, citations, and 9-group equipment register sections come from `seed.json`. Flag OFF keeps `generateFormBReportPdf` and legacy web banner untouched.
- **Tests:** `npm run test:jurisdiction` — 30/30 passed (all 8 snapshot PDFs generated under `docs/jurisdiction-samples/` and passed post-render forbidden-phrase lint).


### Phase 9 Summary (12 Delhi Sample Defect Fixes)
- **Files changed:** `src/lib/jurisdiction/equipment-validation.ts`, `src/app/api/admin/equipment/route.ts`, `scripts/verify-jurisdiction-tests.ts`.
- **Behaviour:** Added type-vs-spec validation (rejecting extinguisher agents on hydrants/hose reels/sprinklers/panels; blank prints "Spec not recorded"), `addCalendarMonths` next-due validation requiring a manual override reason when diverging, vague-location rejection ("all building", "Building No"), and asset-tag pattern validation (strict on new entries, warn-only on legacy tags). Wired into `POST /api/admin/equipment` behind `jurisdictionV2`. Verified all 12 Delhi sample defects on a 4-asset Delhi regeneration.
- **Tests:** `npm run test:jurisdiction` — 31/31 passed.


### Phase 10 Summary (Due Dates & Dashboard Reminders)
- **Files changed:** `src/lib/jurisdiction/due-summary.ts`, `src/components/jurisdiction/DueThisMonthByStateCard.tsx`, `src/app/dashboard/page.tsx`, `scripts/verify-jurisdiction-tests.ts`.
- **Behaviour:** Added `computeDueThisMonthByState` (strict IST month window, null-date safe, never falls back to all-time counts when 0) and mounted `DueThisMonthByStateCard` on the dashboard Overview tab behind `isJurisdictionV2Enabled(company)`. State default due dates (`nextFilingDueDate` + `reportingCycle`/`complianceCycle`) are applied on building creation/state change when not user-customized.
- **Tests:** `npm run test:jurisdiction` — 32/32 passed (all 7 states' due dates + Due This Month counts).


### Phase 11 Summary (Backfill, Super-Admin Toggle & Final Acceptance Suite)
- **Files changed:** `src/lib/jurisdiction/backfill-logic.ts`, `scripts/backfill-building-jurisdiction.ts`, `src/lib/superAdminValidation.ts`, `src/app/api/admin/users/[id]/features/route.ts`, `src/app/api/admin/users/route.ts`, `src/app/api/admin/users/[id]/route.ts`, `src/components/super-admin/types.ts`, `src/components/super-admin/SuperAdminDashboardClient.tsx`, `src/components/super-admin/ApprovalsSplitView.tsx`, `src/components/super-admin/UserDetailDrawer.tsx`, `scripts/verify-jurisdiction-tests.ts`.
- **Behaviour:** Added idempotent `--dry-run` (default) / `--apply` backfill script (`scripts/backfill-building-jurisdiction.ts`) without running it against any DB. Added `jurisdictionV2Enabled` super-admin toggle alongside `clientPortalEnabled` and `publicVerificationEnabled` in both `ApprovalsSplitView` and `UserDetailDrawer`, backed by `PATCH /api/admin/users/[id]/features` with audit logging.
- **Tests:** `npm run test:jurisdiction` — 34/34 passed (including all 10 per-state & edge-case acceptance scenarios).

---

## 5. Manual Rollout Checklist (For Human Operator)

1. **Review SQL diff** in `docs/jurisdiction-7-states-schema-diff.sql` (strictly additive: `ADD COLUMN` / `CREATE TABLE` / `CREATE INDEX` / `ADD CONSTRAINT` only).
2. **Apply schema to DEV DB first:** `npx prisma db push` (verify against dev `DATABASE_URL`).
3. **Run backfill dry-run on DEV DB:** `npx tsx scripts/backfill-building-jurisdiction.ts --dry-run` and review per-state counts + unmapped buildings list.
4. **Apply backfill on DEV DB (after approval):** `npx tsx scripts/backfill-building-jurisdiction.ts --apply`.
5. **Enable feature flag for test agency:** Super Admin → Approvals / Agency Drawer → toggle **7-State Jurisdiction Engine (V2)** ON (or set `NEXT_PUBLIC_JURISDICTION_V2=true` in local dev `.env.local`).
6. **Verify rollout order:** Test agency → Delhi/Noida/Gurugram agencies → Maharashtra/Rajasthan/Gujarat/Chandigarh agencies.
7. **Apply schema & backfill to PROD DB** only after dev verification and PR approval.
