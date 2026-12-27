import { db } from '@/lib/db';
import {
  toDbDate,
  addCalendarMonths,
  todayCalendarDateString,
} from '@/lib/dates';

export type CanonicalPlanId = 'FREE' | 'BASIC' | 'PRO' | 'ADVANCED' | 'ENTERPRISE';

export interface PlanPermissions {
  messagingIncluded: boolean;
  clientPortalIncluded: boolean;
  emailReportsPerMonth: number;
  whatsappReportsPerMonth: number;
  bulkExcelImport: boolean;
  customBranding: boolean;
}

export interface PlanConfig {
  id: CanonicalPlanId;
  name: string;
  tagline: string;
  maxTechnicians: number;
  maxTowers: number;
  maxAssets: number;
  priceMonthly: number;
  priceAnnualMonthly: number;
  currency: string;
  permissions: PlanPermissions;
  features: string[];
}

export const PLAN_CONFIGS: Record<string, PlanConfig> = {
  FREE: {
    id: 'FREE',
    name: 'Free Starter',
    tagline: 'Evaluation workspace with core compliance tracking',
    maxTechnicians: 1,
    maxTowers: 3,
    maxAssets: 25,
    priceMonthly: 0,
    priceAnnualMonthly: 0,
    currency: 'INR',
    permissions: {
      messagingIncluded: false,
      clientPortalIncluded: false,
      emailReportsPerMonth: 5,
      whatsappReportsPerMonth: 0,
      bulkExcelImport: false,
      customBranding: false,
    },
    features: [
      'Up to 3 Buildings',
      'Up to 25 Fire Safety Assets',
      '1 Technician Account',
      '5 Email Reports / month',
      'GPS + Asset Tag ID & Photo Proof',
    ],
  },
  BASIC: {
    id: 'BASIC',
    name: 'Basic',
    tagline: 'Ideal for small teams getting started',
    maxTechnicians: 2,
    maxTowers: 10,
    maxAssets: 100,
    priceMonthly: 1400,
    priceAnnualMonthly: 1200,
    currency: 'INR',
    permissions: {
      messagingIncluded: false,
      clientPortalIncluded: false,
      emailReportsPerMonth: 20,
      whatsappReportsPerMonth: 0,
      bulkExcelImport: true,
      customBranding: true,
    },
    features: [
      'Up to 10 Buildings',
      'Up to 100 Fire Safety Assets',
      '2 Technician Accounts',
      '20 Email Reports / month',
      'GPS + Asset Tag ID & Photo Proof',
      'A4 Inspection Report & GST Quote Generator',
    ],
  },
  PRO: {
    id: 'PRO',
    name: 'Pro',
    tagline: 'For growing AMC operations',
    maxTechnicians: 10,
    maxTowers: 50,
    maxAssets: 500,
    priceMonthly: 2500,
    priceAnnualMonthly: 2200,
    currency: 'INR',
    permissions: {
      messagingIncluded: true,
      clientPortalIncluded: true,
      emailReportsPerMonth: 50,
      whatsappReportsPerMonth: 10,
      bulkExcelImport: true,
      customBranding: true,
    },
    features: [
      'Up to 50 Buildings',
      'Up to 500 Fire Safety Assets',
      '10 Technician Accounts',
      '50 Email Reports / month',
      '10 WhatsApp Reports / month',
      'In-App Messaging & Client Portal Included',
    ],
  },
  ADVANCED: {
    id: 'ADVANCED',
    name: 'Max',
    tagline: 'For large portfolios and multi-city agencies',
    maxTechnicians: 999999,
    maxTowers: 999999,
    maxAssets: 999999,
    priceMonthly: 4000,
    priceAnnualMonthly: 3799,
    currency: 'INR',
    permissions: {
      messagingIncluded: true,
      clientPortalIncluded: true,
      emailReportsPerMonth: 300,
      whatsappReportsPerMonth: 100,
      bulkExcelImport: true,
      customBranding: true,
    },
    features: [
      'Unlimited Buildings',
      'Unlimited Fire Safety Assets',
      'Unlimited Technician Accounts',
      '300 Email Reports / month',
      '100 WhatsApp Reports / month',
      'In-App Messaging & Client Portal Included',
    ],
  },
  ENTERPRISE: {
    id: 'ENTERPRISE',
    name: 'Enterprise Fleet',
    tagline: 'For commercial safety enterprises, campuses, and high-volume operations',
    maxTechnicians: 999999,
    maxTowers: 999999,
    maxAssets: 999999,
    priceMonthly: 19999,
    priceAnnualMonthly: 15999,
    currency: 'INR',
    permissions: {
      messagingIncluded: true,
      clientPortalIncluded: true,
      emailReportsPerMonth: 1000,
      whatsappReportsPerMonth: 500,
      bulkExcelImport: true,
      customBranding: true,
    },
    features: [
      'Unlimited / Custom Technician Accounts',
      'Unlimited Buildings / Towers / Facilities',
      'Unlimited Fire Safety Equipment Assets',
      'Dedicated Account & Compliance Lead',
      'Custom Form-B & Municipal Formats',
      'Enterprise SLA & 99.9% Uptime Commitment',
    ],
  },
};

const LEGACY_PLAN_ALIASES: Record<string, CanonicalPlanId> = {
  FREE: 'FREE',
  TRIAL: 'FREE',
  BASIC: 'BASIC',
  STARTER: 'BASIC',
  PRO: 'PRO',
  FOUNDING_MONTHLY: 'PRO',
  FOUNDING_ANNUAL: 'PRO',
  MAX: 'ADVANCED',
  ADVANCED: 'ADVANCED',
  BIG_AGENCY: 'ADVANCED',
  ENTERPRISE: 'ENTERPRISE',
  CUSTOM: 'ENTERPRISE',
};

const INACTIVE_SUBSCRIPTION_STATUSES = new Set([
  'CANCELLED',
  'EXPIRED',
  'HALTED',
  'PAST_DUE',
  'PENDING',
  'INACTIVE',
]);

export function normalizePlanId(planId?: string | null): CanonicalPlanId {
  const key = (planId || 'BASIC').trim().toUpperCase();
  return LEGACY_PLAN_ALIASES[key] || 'BASIC';
}

export function getPlanConfig(planId?: string | null): PlanConfig {
  const canonical = normalizePlanId(planId);
  return PLAN_CONFIGS[canonical] || PLAN_CONFIGS.BASIC;
}

export function isSubscriptionActive(subscription?: {
  status?: string | null;
  expiresAt?: Date | string | null;
} | null): { active: boolean; effectiveStatus: string; expiredByDate: boolean } {
  if (!subscription) {
    return { active: true, effectiveStatus: 'ACTIVE', expiredByDate: false };
  }

  const rawStatus = String(subscription.status || 'ACTIVE').toUpperCase();
  if (INACTIVE_SUBSCRIPTION_STATUSES.has(rawStatus)) {
    return { active: false, effectiveStatus: rawStatus, expiredByDate: false };
  }

  if (subscription.expiresAt) {
    const expMs = new Date(subscription.expiresAt).getTime();
    if (Number.isFinite(expMs) && expMs < Date.now()) {
      return { active: false, effectiveStatus: 'EXPIRED', expiredByDate: true };
    }
  }

  return { active: true, effectiveStatus: rawStatus, expiredByDate: false };
}

export async function getOrCreateAgencySubscription(organizationId: string) {
  let subscription = await (db as any).subscription.findUnique({
    where: { organizationId },
  });

  if (!subscription) {
    const org = await (db as any).organization
      .findUnique({
        where: { id: organizationId },
        select: { plan: true, subscriptionStatus: true, monthlyPrice: true },
      })
      .catch(() => null);

    const orgStatus = String(org?.subscriptionStatus || '').trim().toUpperCase();
    const isExistingActive = orgStatus === 'ACTIVE' || orgStatus === 'TRIAL';
    const todayStr = todayCalendarDateString();
    const renewalStr = addCalendarMonths(todayStr, 1);

    subscription = await (db as any).subscription.create({
      data: {
        organizationId,
        plan: isExistingActive ? normalizePlanId(org?.plan) : 'FREE',
        status: isExistingActive ? orgStatus : 'INACTIVE',
        billingCycle: 'MONTHLY',
        startedAt: toDbDate(todayStr),
        renewalDate: isExistingActive ? toDbDate(renewalStr) : null,
        amount: isExistingActive ? Number(org?.monthlyPrice || 0) : 0,
        currency: 'INR',
      },
    });
  }

  return subscription;
}

export async function getAgencySubscriptionAndUsage(organizationId: string) {
  const subscription = await getOrCreateAgencySubscription(organizationId);
  const planConfig = getPlanConfig(subscription.plan);
  const subCheck = isSubscriptionActive(subscription);

  // Active technicians count towards seat limit. Inactive/suspended technicians do NOT count.
  const [activeTechniciansCount, inactiveTechniciansCount, towersCount, assetsCount] = await Promise.all([
    (db as any).userProfile.count({
      where: {
        organizationId,
        role: 'TECHNICIAN',
        status: { in: ['ACTIVE', 'APPROVED'] },
      },
    }),
    (db as any).userProfile.count({
      where: {
        organizationId,
        role: 'TECHNICIAN',
        status: { in: ['INACTIVE', 'SUSPENDED'] },
      },
    }),
    (db as any).building.count({
      where: { organizationId },
    }),
    (db as any).equipment.count({
      where: { organizationId },
    }),
  ]);

  const maxTechnicians = subscription.customTechnicians || planConfig.maxTechnicians;
  const maxTowers = subscription.customTowers || planConfig.maxTowers;
  const maxAssets = subscription.customAssets || planConfig.maxAssets;

  const isUnlimitedTechs = maxTechnicians >= 999999;
  const isUnlimitedTowers = maxTowers >= 999999;
  const isUnlimitedAssets = maxAssets >= 999999;

  const technicianUsage = {
    active: activeTechniciansCount,
    inactive: inactiveTechniciansCount,
    total: activeTechniciansCount + inactiveTechniciansCount,
    max: isUnlimitedTechs ? 'Unlimited' : maxTechnicians,
    maxNumeric: maxTechnicians,
    available: isUnlimitedTechs ? 'Unlimited' : Math.max(0, maxTechnicians - activeTechniciansCount),
    availableNumeric: isUnlimitedTechs ? 999999 : Math.max(0, maxTechnicians - activeTechniciansCount),
    percentUsed: isUnlimitedTechs ? 0 : Math.min(100, Math.round((activeTechniciansCount / maxTechnicians) * 100)),
    isAtLimit: isUnlimitedTechs ? false : activeTechniciansCount >= maxTechnicians,
  };

  const towerUsage = {
    used: towersCount,
    max: isUnlimitedTowers ? 'Unlimited' : maxTowers,
    maxNumeric: maxTowers,
    available: isUnlimitedTowers ? 'Unlimited' : Math.max(0, maxTowers - towersCount),
    percentUsed: isUnlimitedTowers ? 0 : Math.min(100, Math.round((towersCount / maxTowers) * 100)),
    isAtLimit: isUnlimitedTowers ? false : towersCount >= maxTowers,
  };

  const assetUsage = {
    used: assetsCount,
    max: isUnlimitedAssets ? 'Unlimited' : maxAssets,
    maxNumeric: maxAssets,
    available: isUnlimitedAssets ? 'Unlimited' : Math.max(0, maxAssets - assetsCount),
    percentUsed: isUnlimitedAssets ? 0 : Math.min(100, Math.round((assetsCount / maxAssets) * 100)),
    isAtLimit: isUnlimitedAssets ? false : assetsCount >= maxAssets,
  };

  const effectivePermissions: PlanPermissions = subCheck.active
    ? planConfig.permissions
    : {
        messagingIncluded: false,
        clientPortalIncluded: false,
        emailReportsPerMonth: 0,
        whatsappReportsPerMonth: 0,
        bulkExcelImport: false,
        customBranding: false,
      };

  return {
    subscription: {
      ...subscription,
      effectiveStatus: subCheck.effectiveStatus,
      isActive: subCheck.active,
      expiredByDate: subCheck.expiredByDate,
    },
    plan: planConfig,
    permissions: effectivePermissions,
    usage: {
      technicians: technicianUsage,
      towers: towerUsage,
      assets: assetUsage,
    },
  };
}

export async function checkPlanFeatureAccess(
  organizationId: string,
  feature: keyof PlanPermissions
): Promise<{
  allowed: boolean;
  message?: string;
  code?: 'SUBSCRIPTION_INACTIVE' | 'PLAN_FEATURE_LOCKED';
  effectiveStatus?: string;
  planName: string;
}> {
  const { subscription, plan, permissions } = await getAgencySubscriptionAndUsage(organizationId);
  if (!subscription.isActive) {
    const statusLabel = subscription.effectiveStatus.toLowerCase().replace(/_/g, ' ');
    return {
      allowed: false,
      code: 'SUBSCRIPTION_INACTIVE',
      effectiveStatus: subscription.effectiveStatus,
      message: `Your subscription is ${statusLabel}. Renew or reactivate your plan to access this feature.`,
      planName: plan.name,
    };
  }
  const value = permissions[feature];
  const allowed = typeof value === 'boolean' ? value : value > 0;
  if (!allowed) {
    const featureLabelMap: Record<keyof PlanPermissions, string> = {
      messagingIncluded: 'In-App Messaging',
      clientPortalIncluded: 'Client Portal',
      emailReportsPerMonth: 'Email Reports',
      whatsappReportsPerMonth: 'WhatsApp Reports',
      bulkExcelImport: 'Bulk Excel Import',
      customBranding: 'Custom Branding',
    };
    return {
      allowed: false,
      code: 'PLAN_FEATURE_LOCKED',
      effectiveStatus: subscription.effectiveStatus,
      message: `${featureLabelMap[feature]} is not included in your ${plan.name} plan. Upgrade to Pro or Max to unlock it.`,
      planName: plan.name,
    };
  }
  return { allowed: true, effectiveStatus: subscription.effectiveStatus, planName: plan.name };
}

export async function checkActiveSubscriptionForWrite(
  organizationId: string,
  actionLabel = 'perform this action'
): Promise<{
  allowed: boolean;
  message?: string;
  code?: 'SUBSCRIPTION_INACTIVE';
  effectiveStatus: string;
  planName: string;
}> {
  const { subscription, plan } = await getAgencySubscriptionAndUsage(organizationId);
  if (!subscription.isActive) {
    const statusLabel = subscription.effectiveStatus.toLowerCase().replace(/_/g, ' ');
    return {
      allowed: false,
      code: 'SUBSCRIPTION_INACTIVE',
      effectiveStatus: subscription.effectiveStatus,
      planName: plan.name,
      message: `Your subscription is ${statusLabel}. Renew or reactivate your plan to ${actionLabel}.`,
    };
  }
  return {
    allowed: true,
    effectiveStatus: subscription.effectiveStatus,
    planName: plan.name,
  };
}

export async function checkMonthlyReportQuota(
  organizationId: string,
  channel: 'email' | 'whatsapp'
): Promise<{
  allowed: boolean;
  code?: 'SUBSCRIPTION_INACTIVE' | 'PLAN_FEATURE_LOCKED' | 'PLAN_QUOTA_EXCEEDED';
  message?: string;
  used: number;
  max: number;
  planName: string;
  effectiveStatus: string;
}> {
  const { subscription, plan, permissions } = await getAgencySubscriptionAndUsage(organizationId);
  if (!subscription.isActive) {
    const statusLabel = subscription.effectiveStatus.toLowerCase().replace(/_/g, ' ');
    return {
      allowed: false,
      code: 'SUBSCRIPTION_INACTIVE',
      message: `Your subscription is ${statusLabel}. Renew or reactivate your plan to send ${channel === 'whatsapp' ? 'WhatsApp' : 'email'} reports.`,
      used: 0,
      max: 0,
      planName: plan.name,
      effectiveStatus: subscription.effectiveStatus,
    };
  }

  const max =
    channel === 'whatsapp'
      ? permissions.whatsappReportsPerMonth
      : permissions.emailReportsPerMonth;

  if (max <= 0) {
    return {
      allowed: false,
      code: 'PLAN_FEATURE_LOCKED',
      message:
        channel === 'whatsapp'
          ? `WhatsApp report sharing is not included in the ${plan.name} plan. Upgrade to Pro (10/month) or Max (100/month) to unlock it.`
          : `Email reports are not included in your ${plan.name} plan. Upgrade to unlock email reports.`,
      used: 0,
      max: 0,
      planName: plan.name,
      effectiveStatus: subscription.effectiveStatus,
    };
  }

  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));

  const used =
    channel === 'whatsapp'
      ? await (db as any).activityLog
          .count({
            where: {
              organizationId,
              action: 'REPORT_WHATSAPP_SHARED',
              createdAt: { gte: monthStart },
            },
          })
          .catch(() => 0)
      : await (db as any).emailLog
          .count({
            where: {
              organizationId,
              sentAt: { gte: monthStart },
            },
          })
          .catch(() => 0);

  if (used >= max) {
    const nextTierHint =
      plan.id === 'BASIC'
        ? 'Upgrade to Pro or Max for higher monthly limits.'
        : plan.id === 'PRO'
        ? 'Upgrade to Max for higher monthly limits.'
        : 'Contact support to increase your monthly quota.';
    return {
      allowed: false,
      code: 'PLAN_QUOTA_EXCEEDED',
      message: `Monthly ${channel === 'whatsapp' ? 'WhatsApp' : 'email'} report limit reached (${used}/${max} on ${plan.name}). ${nextTierHint}`,
      used,
      max,
      planName: plan.name,
      effectiveStatus: subscription.effectiveStatus,
    };
  }

  return {
    allowed: true,
    used,
    max,
    planName: plan.name,
    effectiveStatus: subscription.effectiveStatus,
  };
}

export async function checkPlanLimit(
  organizationId: string,
  resource: 'technicians' | 'towers' | 'assets',
  additionalCount = 1
): Promise<{ allowed: boolean; message?: string; current: number; max: number | string; planName: string }> {
  const { subscription, plan, usage } = await getAgencySubscriptionAndUsage(organizationId);

  if (!subscription.isActive) {
    return {
      allowed: false,
      message: `Your subscription is ${subscription.effectiveStatus.toLowerCase()}. Renew or upgrade your plan to add new ${resource}.`,
      current: 0,
      max: 0,
      planName: plan.name,
    };
  }

  if (resource === 'technicians') {
    const current = usage.technicians.active;
    const max = usage.technicians.maxNumeric;
    if (max < 999999 && current + additionalCount > max) {
      return {
        allowed: false,
        message: `Technician limit reached. Your ${plan.name} plan includes ${max} active technician account${max === 1 ? '' : 's'}. Upgrade your plan to add more technicians.`,
        current,
        max,
        planName: plan.name,
      };
    }
    return { allowed: true, current, max, planName: plan.name };
  }

  if (resource === 'towers') {
    const current = usage.towers.used;
    const max = usage.towers.maxNumeric;
    if (max < 999999 && current + additionalCount > max) {
      return {
        allowed: false,
        message: `Building limit reached. Your ${plan.name} plan allows up to ${max} building${max === 1 ? '' : 's'}. Upgrade your plan to add more buildings.`,
        current,
        max,
        planName: plan.name,
      };
    }
    return { allowed: true, current, max, planName: plan.name };
  }

  if (resource === 'assets') {
    const current = usage.assets.used;
    const max = usage.assets.maxNumeric;
    if (max < 999999 && current + additionalCount > max) {
      return {
        allowed: false,
        message: `Asset limit reached. Your ${plan.name} plan allows up to ${max} fire safety assets. Upgrade your plan to add more assets.`,
        current,
        max,
        planName: plan.name,
      };
    }
    return { allowed: true, current, max, planName: plan.name };
  }

  return { allowed: true, current: 0, max: 0, planName: plan.name };
}
