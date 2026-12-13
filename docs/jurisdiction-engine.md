# Jurisdiction engine

VigilAMC derives a fire-safety report from the **client site's state**. The agency does not pick a jurisdiction or a report type. The behaviour is off until an agency admin turns on `jurisdiction_engine_v2` in Settings. Until then, the existing Delhi / Noida / Gurugram report path is unchanged.

This is an operations aid. It is not legal advice. Rows marked `TODO_VERIFY` are unconfirmed. Chandigarh stays disabled (`launch_blocked_until_verified`).

## Turn it on

1. Apply the additive migration:

   ```bash
   psql "$DATABASE_URL" -f prisma/migrations/20261213_jurisdiction_engine/migration.sql
   ```

2. Seed version 1 (skips rows that already exist):

   ```bash
   npx tsx scripts/seed-jurisdiction-rules.ts
   ```

3. Backfill existing sites. Dry-run prints counts. `--apply` writes them.

   ```bash
   npx tsx scripts/backfill-site-states.ts
   npx tsx scripts/backfill-site-states.ts --apply
   ```

   Delhi maps to `DL`, Noida to `UP`, Gurgaon / Gurugram to `HR`. A site missing a 6-digit PIN or a district is flagged `needs_completion`.

4. In Settings, save the headquarters state and operating states, then enable **jurisdiction_engine_v2**.

## What the flag changes

- Signup asks for HQ state, city, district, PIN, optional GSTIN (the first two digits pre-select the state) and operating states.
- Each client can have many sites. A site stores its own state, district, PIN, occupancy, and approval references. Equipment stays on the building, which is the site.
- The report screen replaces the Jurisdiction and Report Type dropdowns with a read-only chip. Only an agency admin can override, and the reason is stored in `jurisdiction_audit_log`.
- `POST /api/sites/:id/reports` ignores any jurisdiction or report type in the body. The server resolves the rule.
- Generation is blocked, with a checklist, when required fields are missing, the state is Chandigarh, or a required licence is missing or expired. Maharashtra allows up to 3 months after licence expiry and shows a warning.
- Where the seed's statutory text is still `TODO_VERIFY` or is only a placeholder, the PDF is the maintenance record and says the gazette wording is not included. It does not invent form text.
- Group C output does not use Form B, Certificate, Statutory, or NOC.
- Each saved report stores `rule_version`, the period, and `resolved_snapshot`.
- Bulk generation (`POST /api/clients/:id/reports/bulk`) returns a ZIP plus `summary.json`.
- `GET /api/agency/filing-reminders` lists per-site filing reminders. Agency licence expiry is reminded 60 days ahead.

## Add a state or a new rule version

Do not edit a published version in place. `POST /api/admin/jurisdiction-rules` copies the active rule and inserts `version + 1`.

To load verbatim statutory text, put the gazette wording on the new version's `rules` payload (the declaration template body). Until that text is present and does not contain `TODO_VERIFY`, statutory certificates fall back to the maintenance record.

The seed file is `prisma/seeds/jurisdiction-rules.seed.json`.

## Tests

```bash
npm test
```

Covers rule resolution, half-year periods, the 12-month next-due correction, required-field blocking, the forbidden-word lint, IST timestamps, GSTIN prefix mapping, and the Delhi / Noida / Gurgaon backfill.
