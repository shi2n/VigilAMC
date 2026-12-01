'use client';

import React, { useRef, useEffect } from 'react';

export interface OtpCodeInputProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  length?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
  testIdPrefix?: string;
}

export function OtpCodeInput({
  id = 'otp-code',
  value,
  onChange,
  length = 6,
  disabled = false,
  autoFocus = false,
  ariaLabel = '6-digit verification code',
  testIdPrefix = 'otp-digit',
}: OtpCodeInputProps) {
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);
  const cleanDigits = value.replace(/\D/g, '').slice(0, length);
  const chars = Array.from({ length }, (_, i) => cleanDigits[i] ?? '');

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputsRef.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  const focusIndex = (idx: number) => {
    const clamped = Math.max(0, Math.min(length - 1, idx));
    const target = inputsRef.current[clamped];
    if (target) {
      target.focus();
      target.select();
    }
  };

  const commitChars = (nextChars: string[]) => {
    onChange(nextChars.join('').replace(/\D/g, '').slice(0, length));
  };

  const handleChange = (index: number, raw: string) => {
    const digits = raw.replace(/\D/g, '');

    if (!digits) {
      const next = [...chars];
      next[index] = '';
      commitChars(next);
      return;
    }

    // Handle multi-digit paste or OS one-time-code autofill
    if (digits.length > 1) {
      const next = [...chars];
      const startAt = digits.length >= length ? 0 : index;
      for (let i = 0; i < digits.length && startAt + i < length; i++) {
        next[startAt + i] = digits[i];
      }
      commitChars(next);
      const nextFocus = Math.min(length - 1, startAt + digits.length - 1);
      focusIndex(nextFocus);
      return;
    }

    const next = [...chars];
    next[index] = digits;
    commitChars(next);
    if (index < length - 1) {
      focusIndex(index + 1);
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...chars];
      if (next[index]) {
        next[index] = '';
        commitChars(next);
      } else if (index > 0) {
        next[index - 1] = '';
        commitChars(next);
        focusIndex(index - 1);
      }
      return;
    }

    if (e.key === 'Delete') {
      e.preventDefault();
      const next = [...chars];
      next[index] = '';
      commitChars(next);
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (index > 0) focusIndex(index - 1);
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (index < length - 1) focusIndex(index + 1);
      return;
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    focusIndex(Math.min(length - 1, pasted.length - 1));
  };

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="rounded-2xl bg-[#000000] border border-[#27272A] p-2.5 sm:p-3 shadow-inner"
    >
      <div className="grid grid-cols-6 gap-2 sm:gap-2.5">
        {chars.map((char, index) => {
          const isFilled = Boolean(char);
          return (
            <input
              key={index}
              ref={(el) => {
                inputsRef.current[index] = el;
              }}
              id={index === 0 ? id : `${id}-${index}`}
              name={index === 0 ? 'otp' : `otp-${index}`}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              aria-label={`Digit ${index + 1} of ${length}`}
              data-testid={`${testIdPrefix}-${index}`}
              disabled={disabled}
              placeholder="•"
              value={char}
              onChange={(e) => handleChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              onPaste={handlePaste}
              onFocus={(e) => e.currentTarget.select()}
              className={`w-full h-12 sm:h-14 rounded-xl text-center font-mono text-xl sm:text-2xl font-extrabold text-white caret-[#F97316] bg-[#09090B] border transition-all duration-150 motion-reduce:transition-none focus:outline-none focus:border-[#F97316] focus:ring-2 focus:ring-[#F97316]/35 disabled:opacity-50 placeholder:text-[#52525B] ${
                isFilled
                  ? 'border-[#EA580C] shadow-[0_0_0_1px_rgba(249,115,22,0.35)]'
                  : 'border-[#27272A] hover:border-[#3F3F46]'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

export default OtpCodeInput;
