/**
 * Map existing buildings onto state codes.
 * Delhi → DL, Noida → UP, Gurgaon → HR.
 * Dry-run is the default. Pass --apply to write.
 *
 *   npx tsx scripts/backfill-site-states.ts
 *   npx tsx scripts/backfill-site-states.ts --apply
 */
import { PrismaClient } from '@prisma/client';
import { planSiteBackfill } from '../src/lib/jurisdiction/engine';

const prisma = new PrismaClient();
const apply = process.argv.includes('--apply');

async function main() {
  const rows = await prisma.building.findMany({
    select: {
      id: true,
      jurisdictionCode: true,
      city: true,
      state: true,
      address: true,
      pin: true,
      district: true,
    },
  });
  const plan = planSiteBackfill(rows);
  console.log(JSON.stringify({ dryRun: !apply, buildings: rows.length, counts: plan.counts }, null, 2));
  if (!apply) {
    console.log('Dry run only. Re-run with --apply to write state_code and needs_completion.');
    return;
  }
  for (const update of plan.updates) {
    await prisma.building.update({
      where: { id: update.id },
      data: {
        stateCode: update.stateCode,
        needsCompletion: update.needsCompletion,
      },
    });
  }
  console.log(`Updated ${plan.updates.length} buildings.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
