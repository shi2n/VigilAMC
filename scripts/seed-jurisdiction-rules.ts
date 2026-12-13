/**
 * Idempotent seed for jurisdiction_rules version 1.
 * Existing versions are left untouched. A later version is created only through the admin API.
 *
 *   npx tsx scripts/seed-jurisdiction-rules.ts
 */
import { PrismaClient } from '@prisma/client';
import { listJurisdictionRules } from '../src/lib/jurisdiction/catalog';

const prisma = new PrismaClient();

async function main() {
  const rules = listJurisdictionRules();
  let created = 0;
  let skipped = 0;
  for (const rule of rules) {
    const existing = await prisma.jurisdictionRule.findUnique({
      where: { stateCode_version: { stateCode: rule.code, version: rule.version } },
    });
    if (existing) {
      skipped += 1;
      continue;
    }
    await prisma.jurisdictionRule.create({
      data: {
        stateCode: rule.code,
        version: rule.version,
        effectiveFrom: new Date(`${rule.effectiveFrom}T00:00:00.000Z`),
        groupCode: rule.group,
        reportKind: rule.reportKind,
        reportLabel: rule.reportLabel,
        formNumber: rule.formNumber,
        rules: rule as object,
        verificationStatus: rule.verificationStatus,
        lastReviewed: new Date(`${rule.lastReviewed}T00:00:00.000Z`),
        reviewedBy: rule.reviewedBy,
      },
    });
    created += 1;
  }
  console.log(`jurisdiction rules: created ${created}, already present ${skipped}, total ${rules.length}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
