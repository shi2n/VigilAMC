'use client';

import React, { useState } from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { startRazorpayCheckout } from '@/lib/razorpayClient';

export interface RazorpayCheckoutButtonProps {
  planId: string;
  billingCycle: 'monthly' | 'yearly';
  couponCode?: string;
  label: string;
  description: string;
  prefillEmail?: string;
  prefillName?: string;
  accessToken?: string;
  className?: string;
  disabled?: boolean;
  onSuccess: (result: {
    verified: boolean;
    order_id: string;
    payment_id: string;
    subscription?: any;
  }) => void;
  onError: (message: string) => void;
  onDismiss?: () => void;
}

export function RazorpayCheckoutButton({
  planId,
  billingCycle,
  couponCode,
  label,
  description,
  prefillEmail,
  prefillName,
  accessToken,
  className = '',
  disabled = false,
  onSuccess,
  onError,
  onDismiss,
}: RazorpayCheckoutButtonProps) {
  const [processing, setProcessing] = useState(false);

  const handleClick = async () => {
    if (processing || disabled) return;
    setProcessing(true);

    await startRazorpayCheckout({
      planId,
      billingCycle,
      couponCode,
      description,
      prefillEmail,
      prefillName,
      accessToken,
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
