'use client';

import React, { useRef, useEffect } from 'react';
import { KeyRound } from 'lucide-react';

export interface OtpCodeInputProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  minLength?: number;
  maxLength?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
  testIdPrefix?: string;
}

export function OtpCodeInput({
  id = 'otp-code',
  value,
  onChange,
  minLength = 6,
  maxLength = 8,
  disabled = false,
  autoFocus = false,
  ariaLabel = 'Email verification code (6 to 8 digits)',
  testIdPrefix = 'otp-digit',
}: OtpCodeInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const cleanDigits = value.replace(/\D/g, '').slice(0, maxLength);
  const isReady = cleanDigits.length >= minLength && cleanDigits.length <= maxLength;

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRef.current?.focus();
    }
  }, [autoFocus, disabled]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, maxLength);
    onChange(digits);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, maxLength);
    if (!pasted) return;
    onChange(pasted);
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`rounded-2xl bg-[#000000] border p-2.5 sm:p-3 shadow-inner transition-colors duration-150 motion-reduce:transition-none ${
        isReady
          ? 'border-[#EA580C] shadow-[0_0_0_1px_rgba(249,115,22,0.35)]'
          : 'border-[#27272A]'
      }`}
    >
      <div className="relative">
        <KeyRound className="w-4 h-4 text-[#F97316] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={inputRef}
          id={id}
          name="otp"
          type="text"
          inputMode="numeric"
          pattern={`[0-9]{${minLength},${maxLength}}`}
          maxLength={maxLength}
          autoComplete="one-time-code"
          aria-label={ariaLabel}
          data-testid={`${testIdPrefix}-input`}
          disabled={disabled}
          placeholder="Enter 6–8 digit code"
          value={cleanDigits}
          onChange={handleChange}
          onPaste={handlePaste}
          className="w-full min-h-[52px] pl-10 pr-4 py-2.5 rounded-xl text-center font-mono text-xl sm:text-2xl font-extrabold tracking-[0.35em] text-white caret-[#F97316] bg-[#09090B] border border-[#27272A] transition-all duration-150 motion-reduce:transition-none focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/35 disabled:opacity-50 placeholder:text-[#71717A] placeholder:text-sm placeholder:font-sans placeholder:font-medium placeholder:tracking-normal"
        />
      </div>

      {/* Live digit progress strip for 6 to 8 digit codes */}
      <div className="mt-2.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {Array.from({ length: maxLength }, (_, idx) => {
            const filled = idx < cleanDigits.length;
            const isOptionalSlot = idx >= minLength;
            return (
              <span
                key={idx}
                className={`h-1.5 rounded-full transition-all duration-150 motion-reduce:transition-none ${
                  filled
                    ? 'w-5 bg-[#F97316]'
                    : isOptionalSlot
                      ? 'w-2.5 bg-[#27272A]/70'
                      : 'w-3.5 bg-[#3F3F46]'
                }`}
              />
            );
          })}
        </div>
        <span
          className={`text-[11px] font-mono font-bold ${
            isReady ? 'text-[#F97316]' : 'text-[#A1A1AA]'
          }`}
        >
          {cleanDigits.length} {cleanDigits.length === 1 ? 'digit' : 'digits'}
        </span>
      </div>
    </div>
  );
}

export default OtpCodeInput;
