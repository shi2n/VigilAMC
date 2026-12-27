'use client';

import React from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowRight, CreditCard, Lock, Sparkles } from 'lucide-react';

interface PlanFeatureGateProps {
  featureName: string;
  description: string;
  requiredTierLabel?: string;
  currentPlanName?: string;
  subscriptionStatus?: string;
  isSubscriptionInactive?: boolean;
  onManageSubscription?: () => void;
}

export function PlanFeatureGate({
  featureName,
  description,
  requiredTierLabel = 'Pro or Max',
  currentPlanName = 'Basic',
  subscriptionStatus = 'ACTIVE',
  isSubscriptionInactive = false,
  onManageSubscription,
}: PlanFeatureGateProps) {
  const statusLabel = subscriptionStatus.replace(/_/g, ' ');

  return (
    <div
      data-testid={`plan-feature-gate-${featureName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
      className="glass-panel-dense rounded-3xl p-6 sm:p-10 max-w-2xl mx-auto my-6 text-center space-y-5 border border-[#FED7AA]"
    >
      <div className="mx-auto w-14 h-14 rounded-2xl bg-[#FFF0E6] border border-[#FED7AA] flex items-center justify-center text-[#EA580C]">
        {isSubscriptionInactive ? (
          <AlertTriangle className="w-7 h-7 text-[#DC2626]" aria-hidden="true" />
        ) : (
          <Lock className="w-7 h-7 text-[#EA580C]" aria-hidden="true" />
        )}
      </div>

      <div className="space-y-2">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold uppercase tracking-wider border ${
            isSubscriptionInactive
              ? 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]'
              : 'bg-[#FFF0E6] text-[#C2410C] border-[#FED7AA]'
          }`}
        >
          <Sparkles className="w-3 h-3" aria-hidden="true" />
          <span>
            {isSubscriptionInactive
              ? `Subscription ${statusLabel}`
              : `Included in ${requiredTierLabel}`}
          </span>
        </span>

        <h2 className="font-display text-xl sm:text-2xl font-black text-[#1C1917] tracking-tight">
          {isSubscriptionInactive
            ? `Renew your plan to use ${featureName}`
            : `Upgrade to unlock ${featureName}`}
        </h2>

        <p className="text-xs sm:text-sm text-[#44403C] max-w-lg mx-auto leading-relaxed">
          {isSubscriptionInactive
            ? `Your agency subscription is currently ${statusLabel.toLowerCase()}. Existing records remain readable, and paid features will unlock automatically once you renew.`
            : `${description} Your workspace is currently on the ${currentPlanName} plan.`}
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
        <Link
          href="/pricing"
          data-testid="plan-gate-upgrade-link"
          className="btn-flame inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-bold shadow-sm w-full sm:w-auto"
        >
          <CreditCard className="w-4 h-4" aria-hidden="true" />
          <span>{isSubscriptionInactive ? 'Renew / Reactivate Plan' : `Upgrade to ${requiredTierLabel}`}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>

        {onManageSubscription && (
          <button
            type="button"
            onClick={onManageSubscription}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white hover:bg-[#FFF0E6] text-[#1C1917] border border-[#FED7AA] text-xs sm:text-sm font-bold transition-colors w-full sm:w-auto cursor-pointer"
          >
            <span>Open Billing Settings</span>
          </button>
        )}
      </div>
    </div>
  );
}

interface SubscriptionStatusBannerProps {
  effectiveStatus: string;
  planName?: string;
  onManageSubscription?: () => void;
}

export function SubscriptionStatusBanner({
  effectiveStatus,
  planName = 'Agency',
  onManageSubscription,
}: SubscriptionStatusBannerProps) {
  const upper = String(effectiveStatus || '').toUpperCase();
  const statusCopy: Record<string, { title: string; detail: string }> = {
    HALTED: {
      title: 'Subscription Halted',
      detail:
        'Recurring payment retries failed and your subscription is halted. Adding buildings, assets, technicians, work orders, reports, messaging, and portal invites are paused until you reactivate.',
    },
    CANCELLED: {
      title: 'Subscription Cancelled',
      detail:
        'Your subscription has been cancelled. Existing compliance records remain readable, while creating new records and paid workspace actions are locked until you subscribe again.',
    },
    PAST_DUE: {
      title: 'Subscription Payment Pending',
      detail:
        'Your latest recurring charge is pending. Complete payment or renew your plan to restore full workspace actions.',
    },
    PENDING: {
      title: 'Subscription Payment Pending',
      detail:
        'Your subscription payment is pending confirmation. Complete payment or renew your plan to restore full workspace actions.',
    },
    EXPIRED: {
      title: 'Subscription Expired',
      detail:
        'Your subscription period has ended. Existing records remain safe, and paid actions will resume as soon as you renew.',
    },
  };

  const info = statusCopy[upper] || {
    title: `Subscription ${upper.replace(/_/g, ' ')}`,
    detail:
      'Your subscription is inactive. Renew or reactivate your plan to resume creating records, sending reports, and using paid features.',
  };

  return (
    <div
      role="alert"
      data-testid="subscription-inactive-banner"
      data-subscription-status={upper}
      className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs"
    >
      <div className="flex items-start gap-3 min-w-0">
        <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs sm:text-sm font-extrabold text-[#991B1B]">
              {info.title} ({planName} Plan)
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white border border-[#FECACA] text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626]">
              {upper}
            </span>
          </div>
          <p className="text-xs text-[#7F1D1D] leading-relaxed">{info.detail}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Link
          href="/pricing"
          data-testid="subscription-banner-renew-link"
          className="btn-flame inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold whitespace-nowrap"
        >
          <span>Renew / Reactivate</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
        {onManageSubscription && (
          <button
            type="button"
            onClick={onManageSubscription}
            className="px-3 py-2 rounded-xl bg-white hover:bg-[#FFF0E6] text-[#991B1B] border border-[#FECACA] text-xs font-bold whitespace-nowrap cursor-pointer"
          >
            Billing
          </button>
        )}
      </div>
    </div>
  );
}
