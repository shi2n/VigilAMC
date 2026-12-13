/**
 * VIGILAMC — Phase 11 Backfill Script
 *
 * Usage:
 *   npx tsx scripts/backfill-building-jurisdiction.ts           # --dry-run (default)
 *   npx tsx scripts/backfill-building-jurisdiction.ts --dry-run
 *   npx tsx scripts/backfill-building-jurisdiction.ts --apply   # requires explicit flag
 *
 * Idempotent: never overwrites a non-null Building.stateCode.
 */

import { PrismaClient } from '@prisma/client';
import { planBuildingBackfill } from '../src/lib/jurisdiction/backfill-logic';
import { resolveStateNameToCode } from '../src/lib/jurisdiction/building-input';
import { listCities } from '../src/lib/jurisdiction/rules';

const prisma = new PrismaClient();

async function main() {
  const args = process.argv.slice(2);
  const isApply = args.includes('--apply');
  const mode = isApply ? 'APPLY' : 'DRY-RUN';

  console.log(`\n=== VigilAMC 7-State Jurisdiction Backfill (${mode}) ===\n`);

  const buildings = await (prisma as any).building.findMany({
    select: {
      id: true,
      name: true,
      organizationId: true,
      address: true,
      city: true,
      state: true,
      stateCode: true,
      pincode: true,
      jurisdictionCode: true,
    },
  });

  const countsByState: Record<string, number> = {
    MH: 0,
    DL: 0,
    UP: 0,
    HR: 0,
    RJ: 0,
    GJ: 0,
    CH: 0,
    UNMAPPED: 0,
    SKIPPED_EXISTING: 0,
  };
  const unmappedList: Array<{ id: string; name: string; state: string | null; city: string | null }> = [];
  let pinsSuggestedCount = 0;

  for (const b of buildings) {
    const plan = planBuildingBackfill(b);
    if (plan.skip) {
      countsByState.SKIPPED_EXISTING++;
      continue;
    }

    if (plan.stateCode) {
      countsByState[plan.stateCode] = (countsByState[plan.stateCode] || 0) + 1;
    } else {
      countsByState.UNMAPPED++;
      unmappedList.push({ id: b.id, name: b.name, state: b.state, city: b.city });
    }
    if (plan.suggestedPinFromAddress) {
      pinsSuggestedCount++;
    }

    if (isApply) {
      await (prisma as any).building.update({
        where: { id: b.id },
        data: {
          stateCode: plan.stateCode,
          ...(plan.state ? { state: plan.state } : {}),
          ...(plan.suggestedPinFromAddress ? { pincode: plan.suggestedPinFromAddress } : {}),
          jurisdictionSource: 'BACKFILL',
          jurisdictionNeedsReview: plan.jurisdictionNeedsReview,
        },
      });
    }
  }

  // Also create AgencyServiceArea rows from Organization.city/state when they match a supported state
  const orgs = await (prisma as any).organization.findMany({
    select: { id: true, name: true, city: true, state: true },
  });

  let serviceAreasToCreate = 0;
  for (const org of orgs) {
    const code = resolveStateNameToCode(org.state);
    if (!code) continue;
    const existingCount = await (prisma as any).agencyServiceArea.count({
      where: { organizationId: org.id },
    });
    if (existingCount > 0) continue;

    const fallbackCity =
      (org.city && org.city.trim()) ||
      listCities(code).find((c) => !c.free_text)?.name ||
      null;
    if (!fallbackCity) continue;

    serviceAreasToCreate++;
    if (isApply) {
      await (prisma as any).agencyServiceArea.upsert({
        where: {
          organizationId_stateCode_cityName: {
            organizationId: org.id,
            stateCode: code,
            cityName: fallbackCity,
          },
        },
        create: {
          organizationId: org.id,
          stateCode: code,
          cityName: fallbackCity,
          isHq: true,
        },
        update: {},
      });
    }
  }

  console.log('Building counts by state:');
  console.table(countsByState);
  console.log(`PINs extracted from address (flagged for review): ${pinsSuggestedCount}`);
  console.log(`AgencyServiceArea HQ rows ${isApply ? 'created' : 'to create'}: ${serviceAreasToCreate}`);

  if (unmappedList.length > 0) {
    console.log('\nUnmapped buildings (jurisdictionNeedsReview = true):');
    console.table(unmappedList);
  } else {
    console.log('\nUnmapped buildings: 0');
  }

  if (!isApply) {
    console.log('\nDry-run complete. Re-run with --apply to write changes.');
  } else {
    console.log('\nBackfill applied successfully.');
  }
}

main()
  .catch((err) => {
    console.error('Backfill error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
