'use client';

import React, { useState } from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import {
  startRazorpayCheckout,
  startRazorpaySubscriptionCheckout,
} from '@/lib/razorpayClient';

export interface RazorpayCheckoutButtonProps {
  mode?: 'order' | 'subscription';
  planId: string;
  billingCycle: 'monthly' | 'yearly';
  couponCode?: string;
  expectedAmount?: number;
  label: string;
  description: string;
  prefillEmail?: string;
  prefillPhone?: string;
  prefillName?: string;
  accessToken?: string;
  className?: string;
  disabled?: boolean;
  onOpen?: () => void;
  onSuccess: (result: {
    verified: boolean;
    order_id: string;
    payment_id: string;
    subscription_id?: string;
    subscription?: any;
  }) => void;
  onError: (message: string) => void;
  onDismiss?: () => void;
}

export function RazorpayCheckoutButton({
  mode = 'order',
  planId,
  billingCycle,
  couponCode,
  expectedAmount,
  label,
  description,
  prefillEmail,
  prefillPhone,
  prefillName,
  accessToken,
  className = '',
  disabled = false,
  onOpen,
  onSuccess,
  onError,
  onDismiss,
}: RazorpayCheckoutButtonProps) {
  const [processing, setProcessing] = useState(false);

  const handleClick = async () => {
    if (processing || disabled) return;
    setProcessing(true);

    if (mode === 'subscription') {
      if (planId !== 'basic' && planId !== 'pro' && planId !== 'max' && planId !== 'advanced') {
        setProcessing(false);
        onError('Please select a valid subscription plan.');
        return;
      }
      const tier = planId;

      await startRazorpaySubscriptionCheckout({
        tier,
        billingCycle,
        couponCode,
        description,
        prefillEmail,
        prefillPhone,
        prefillName,
        accessToken,
        onOpen,
        onSuccess: (result) => {
          setProcessing(false);
          onSuccess({
            verified: result.ok,
            order_id: result.subscription_id,
            subscription_id: result.subscription_id,
            payment_id: result.payment_id,
          });
        },
        onError: (msg) => {
          setProcessing(false);
          onError(msg);
        },
        onDismiss: () => {
          setProcessing(false);
          onDismiss?.();
        },
      });
      return;
    }

    await startRazorpayCheckout({
      planId,
      billingCycle,
      couponCode,
      expectedAmount,
      description,
      prefillEmail,
      prefillName,
      accessToken,
      onOpen,
      onSuccess: (result) => {
        setProcessing(false);
        onSuccess(result);
      },
      onError: (msg) => {
        setProcessing(false);
        onError(msg);
      },
      onDismiss: () => {
        setProcessing(false);
        onDismiss?.();
      },
    });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={processing || disabled}
      className={
        className ||
        'btn-flame flex-1 min-h-[46px] py-2.5 px-4 rounded-[15px] text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60'
      }
    >
      {processing ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Opening Razorpay...</span>
        </>
      ) : (
        <>
          <CreditCard className="w-4 h-4" />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}
