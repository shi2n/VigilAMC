/**
 * Sets Organization.jurisdictionV2Enabled = true for ALL organizations.
 * Prints counts before and after.
 *
 * Usage: npx tsx scripts/enable-jurisdiction-v2-all-orgs.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const totalBefore = await (prisma as any).organization.count();
  const enabledBefore = await (prisma as any).organization.count({
    where: { jurisdictionV2Enabled: true },
  });
  const disabledBefore = totalBefore - enabledBefore;

  console.log('BEFORE:', {
    total: totalBefore,
    enabled: enabledBefore,
    disabled: disabledBefore,
  });

  const updated = await (prisma as any).organization.updateMany({
    where: { jurisdictionV2Enabled: false },
    data: { jurisdictionV2Enabled: true },
  });

  const enabledAfter = await (prisma as any).organization.count({
    where: { jurisdictionV2Enabled: true },
  });
  const disabledAfter = totalBefore - enabledAfter;

  console.log('UPDATED_COUNT:', updated.count);
  console.log('AFTER:', {
    total: totalBefore,
    enabled: enabledAfter,
    disabled: disabledAfter,
  });
}

main()
  .catch((err) => {
    console.error('Error enabling jurisdictionV2Enabled:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
