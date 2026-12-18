'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck, Database, KeyRound, Lock, Server, Users2, RefreshCw } from 'lucide-react';
import { StatusBadge } from '@/components/StatusBadge';
import { SITE_CONFIG } from '@/lib/siteConfig';

export default function SecurityPage() {
  const securityLayers = [
    {
      icon: KeyRound,
      title: 'Authentication & Session Security',
      status: 'LIVE' as const,
      description:
        'User authentication is powered by Supabase Auth with industry-standard JSON Web Tokens (JWT). All authenticated requests to internal APIs require cryptographically verified bearer tokens with automatic session expiration.',
    },
    {
      icon: Database,
      title: 'Database Architecture & Multi-Tenant Isolation',
      status: 'LIVE' as const,
      description:
        'All application data is hosted in dedicated PostgreSQL databases on Supabase cloud infrastructure. Records are separated by Organization ID, so each AMC agency and contractor can only access its own client rosters and service records.',
    },
    {
      icon: Lock,
      title: 'Transport Encryption & API Security',
      status: 'LIVE' as const,
      description:
        'Strict HTTPS (TLS 1.3) is enforced on all connections via Vercel Edge networks. Queries are executed via Prisma ORM using parameterized queries to protect against SQL injection vulnerabilities.',
    },
    {
      icon: Users2,
      title: 'Role-Based Access Control (RBAC)',
      status: 'LIVE' as const,
      description:
        'Granular permissions divide users into defined tiers: Organization Admins (full management), Field Technicians (restricted to recording asset details, floor notes, GPS position, and photos), and Clients (read-only certificate and asset viewing).',
    },
    {
      icon: Server,
      title: 'Data Storage & Evidence Retention',
      status: 'LIVE' as const,
      description:
        'Inspection records, service timestamps, defect photographs, and Form-B generation history are stored with tamper-evident creation timestamps to support statutory audit trails.',
    },
    {
      icon: RefreshCw,
      title: 'Backups & Disaster Recovery',
      status: 'LIVE' as const,
      description:
        'The underlying database benefits from automated daily snapshots and point-in-time recovery capabilities managed directly on Supabase cloud infrastructure.',
    },
  ];

  return (
    <div className="w-full bg-white text-[#1C1917]">
      {/* Unified Liquid Glass Header Band */}
      <section
        className="py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-b border-[#FED7AA]/60"
        style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8F2 100%)' }}
      >
        <div className="max-w-4xl mx-auto space-y-5">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#44403C] hover:text-[#C2410C] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="lg-pill inline-flex text-xs uppercase font-extrabold tracking-widest text-[#C2410C] px-3.5 py-1.5 rounded-full">
                Technical Architecture &amp; Privacy
              </span>
              <StatusBadge status="LIVE" />
            </div>
            <h1 className="font-sans text-3xl sm:text-5xl font-bold text-[#1C1917] tracking-[-0.03em] leading-[1.08]">
              Security &amp; Data Lock Guarantee
            </h1>
            <p className="text-sm sm:text-base text-[#44403C] max-w-2xl leading-relaxed">
              A transparent overview of how VigilAMC protects your facility rosters, inspection records, and organization credentials.
            </p>
          </div>
        </div>
      </section>

      <div className="max-w-4xl mx-auto py-12 sm:py-16 px-4 sm:px-6 lg:px-8 space-y-10">
        {/* Explicit Partner Non-Compete & Client Data Lock Trust Banner (FIRE Brand) */}
        <div className="p-6 sm:p-7 rounded-3xl bg-gradient-to-br from-[#C2410C] to-[#9A3412] text-white border border-white/20 shadow-[0_20px_48px_-20px_rgba(194,65,12,0.42)] space-y-3">
          <div className="flex items-center gap-2 text-white font-bold text-sm sm:text-base">
            <Lock className="w-5 h-5 shrink-0 text-orange-100" />
            <span>Software Only for AMC Contractors. We Never Compete With You.</span>
          </div>
          <p className="text-xs sm:text-sm text-orange-50 leading-relaxed">
            VigilAMC is pure software. We do NOT provide physical fire AMC services, sell refills, or pitch buildings directly. Your client building list, pricing, and contract expiry dates belong strictly to your agency and are never shared or contacted by us.
          </p>
        </div>

        {/* What We Promise vs Avoid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="lg-card p-6 rounded-3xl text-xs sm:text-sm space-y-2.5">
            <h3 className="font-bold text-[#1C1917] text-sm sm:text-base flex items-center gap-2">
              <span className="lg-icon-well w-8 h-8 rounded-xl inline-flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-[#059669]" />
              </span>
              What We Do
            </h3>
            <ul className="space-y-1.5 text-[#44403C] list-disc pl-5 leading-relaxed">
              <li>Enforce TLS/HTTPS encryption on 100% of network traffic.</li>
              <li>Isolate data by tenant Organization ID in PostgreSQL.</li>
              <li>Validate JWT signatures server-side on every protected API call.</li>
              <li>Employ parameterized queries via Prisma ORM against injection attacks.</li>
              <li>Maintain immutable creation timestamps on all inspection evidence.</li>
              <li>Allow full 1-click export of your complete asset registers anytime.</li>
            </ul>
          </div>

          <div className="lg-card-warm p-6 rounded-3xl text-xs sm:text-sm space-y-2.5">
            <h3 className="font-bold text-[#1C1917] text-sm sm:text-base flex items-center gap-2">
              <span className="lg-icon-well w-8 h-8 rounded-xl inline-flex items-center justify-center">
                <Lock className="w-4 h-4 text-[#C2410C]" />
              </span>
              Transparent Disclaimers
            </h3>
            <p className="text-[#44403C] leading-relaxed">
              We do not use exaggerated marketing phrases like &ldquo;bank-grade&rdquo; or &ldquo;military-grade&rdquo;. Security is an ongoing operational commitment. We maintain modern, documented engineering practices and encourage customers to report any potential security inquiries directly to our engineering team.
            </p>
          </div>
        </div>

        {/* Security Layers Grid */}
        <div className="space-y-6">
          <h2 className="font-sans text-xl sm:text-2xl font-bold text-[#1C1917] tracking-[-0.02em]">
            Core Technical Implementations
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {securityLayers.map((layer, idx) => (
              <div key={idx} className="lg-card lg-card-interactive p-6 rounded-3xl space-y-3">
                <div className="flex items-center justify-between">
                  <div className="lg-icon-well w-10 h-10 rounded-xl text-[#C2410C] flex items-center justify-center">
                    <layer.icon className="w-5 h-5" />
                  </div>
                  <StatusBadge status={layer.status} />
                </div>
                <h3 className="text-base font-bold text-[#1C1917]">{layer.title}</h3>
                <p className="text-xs sm:text-sm text-[#44403C] leading-relaxed">{layer.description}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Verification & Questions */}
        <div className="lg-card-warm p-6 rounded-3xl text-xs sm:text-sm space-y-2.5">
          <h3 className="font-bold text-[#1C1917] text-sm sm:text-base">Security Inquiries &amp; Vulnerability Reporting</h3>
          <p className="text-[#44403C] leading-relaxed">
            If you have technical questions regarding data handling or wish to report a security inquiry, please contact our engineering team directly at <a href={`mailto:${SITE_CONFIG.SUPPORT_EMAIL}`} className="text-[#C2410C] font-bold underline underline-offset-4">{SITE_CONFIG.SUPPORT_EMAIL}</a>. We acknowledge and address inquiries promptly.
          </p>
        </div>
      </div>
    </div>
  );
}
