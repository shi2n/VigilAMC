'use client';

import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, Loader2, UserPlus, X } from 'lucide-react';
import { toast } from 'sonner';

interface CreateUserModalProps {
  open: boolean;
  getAuthHeaders: () => Promise<Record<string, string>>;
  onClose: () => void;
  onCreated: () => Promise<void> | void;
}

export function CreateUserModal({
  open,
  getAuthHeaders,
  onClose,
  onCreated,
}: CreateUserModalProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [phone, setPhone] = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [gstin, setGstin] = useState('');
  const [role, setRole] = useState<'ORG_ADMIN' | 'USER' | 'TECHNICIAN' | 'CLIENT'>('ORG_ADMIN');
  const [status, setStatus] = useState<'APPROVED' | 'PENDING'>('APPROVED');
  const [plan, setPlan] = useState<'FREE' | 'BASIC' | 'PRO' | 'ADVANCED' | 'ENTERPRISE'>('FREE');
  const [expiresAt, setExpiresAt] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
    }
  }, [open]);

  if (!open) return null;

  const resetForm = () => {
    setFullName('');
    setEmail('');
    setPassword('');
    setPhone('');
    setAgencyName('');
    setCity('');
    setStateName('');
    setLicenseNumber('');
    setGstin('');
    setRole('ORG_ADMIN');
    setStatus('APPROVED');
    setPlan('FREE');
    setExpiresAt('');
    setShowPassword(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (fullName.trim().length < 2) {
      const msg = 'Enter the user full name.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    if (!email.trim().includes('@')) {
      const msg = 'Enter a valid email address.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    if (password.length < 6) {
      const msg = 'Password must be at least 6 characters long.';
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          phone: phone.trim() || null,
          agencyName: agencyName.trim() || null,
          city: city.trim() || null,
          state: stateName.trim() || null,
          licenseNumber: licenseNumber.trim() || null,
          gstin: gstin.trim() || null,
          role,
          status,
          plan,
          expiresAt: expiresAt
            ? new Date(`${expiresAt}T23:59:59.000Z`).toISOString()
            : null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to create user account.');
      }

      toast.success(json.message || `User ${email.trim().toLowerCase()} created.`);
      resetForm();
      await Promise.resolve(onCreated());
      onClose();
    } catch (err: any) {
      const msg = err?.message || 'Could not create user account.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18181B]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-user-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl bg-white border border-[#E4DDD4] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#FAF7F2] border-b border-[#E4DDD4] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#C84B11] text-white flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="create-user-modal-title"
                className="text-base font-bold text-[#18181B]"
              >
                Add New User &amp; Agency
              </h2>
              <p className="text-xs text-[#52525B]">
                Creates the login in Supabase Auth, agency workspace, and subscription immediately.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#52525B] hover:bg-white hover:text-[#18181B]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Vikram Deshmukh"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@agency.in"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Initial Password * (min 6 chars)
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Set temporary password"
                  className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] pl-3 pr-10 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#52525B] hover:text-[#18181B]"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Agency / Company Name
              </label>
              <input
                type="text"
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder="ShieldGuard Fire Safety Pvt. Ltd."
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                City
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="New Delhi"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                State
              </label>
              <input
                type="text"
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                placeholder="Delhi"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Fire License Number (optional)
              </label>
              <input
                type="text"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                placeholder="DL/FIRE/LIC/2026"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm font-mono text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                GSTIN (optional)
              </label>
              <input
                type="text"
                value={gstin}
                onChange={(e) => setGstin(e.target.value.toUpperCase())}
                placeholder="07AABCS1429B1Z5"
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-3 py-2 text-sm font-mono uppercase text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#E4DDD4]">
            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as any)}
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-2.5 py-2 text-xs font-semibold text-[#18181B] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              >
                <option value="ORG_ADMIN">ORG_ADMIN</option>
                <option value="USER">USER</option>
                <option value="TECHNICIAN">TECHNICIAN</option>
                <option value="CLIENT">CLIENT</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Account Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as any)}
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-2.5 py-2 text-xs font-semibold text-[#18181B] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              >
                <option value="APPROVED">APPROVED (Immediate)</option>
                <option value="PENDING">PENDING (Queue)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Plan Tier
              </label>
              <select
                value={plan}
                onChange={(e) => setPlan(e.target.value as any)}
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-2.5 py-2 text-xs font-semibold text-[#18181B] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              >
                <option value="FREE">FREE</option>
                <option value="BASIC">BASIC</option>
                <option value="PRO">PRO</option>
                <option value="ADVANCED">ADVANCED</option>
                <option value="ENTERPRISE">ENTERPRISE</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#18181B] mb-1">
                Expiry Date
              </label>
              <input
                type="date"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full rounded-lg border border-[#E4DDD4] bg-[#FAF7F2] px-2.5 py-2 text-xs text-[#18181B] focus:outline-none focus:border-[#C84B11] focus:bg-white"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-[#FFDAD6] px-3.5 py-2.5 text-xs font-semibold text-[#93000A]">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E4DDD4]">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-white border border-[#E4DDD4] text-xs font-semibold text-[#18181B] hover:bg-[#FAF7F2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C84B11] hover:bg-[#9F390A] text-white text-xs font-semibold transition-colors disabled:opacity-60"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Create Account
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
