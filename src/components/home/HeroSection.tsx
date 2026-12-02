'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Flame, MapPin, CheckCircle2 } from 'lucide-react';
import heroTechnician from '../../../public/images/hero-technician-v2.jpg';
import { LightBrowserFrame, LightPhoneFrame } from './DeviceFrames';

const HERO_TRUTHS = [
  '10 technician languages',
  '22 admin languages',
  'Offline-first sync',
  'GPS-stamped inspections',
  '5-page Form B in minutes',
];

export function HeroSection() {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const ensurePlaying = () => {
      if (!video) return;
      video.muted = true;
      video.defaultMuted = true;
      if (video.paused) {
        video.play().catch(() => {});
      }
    };

    ensurePlaying();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        ensurePlaying();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return (
    <section
      id="hero-screen"
      aria-label="VigilAMC Fire Safety Compliance Platform Overview"
      onContextMenu={(e) => e.preventDefault()}
      className="relative overflow-hidden bg-[#1F1916] pt-8 pb-16 sm:pt-11 sm:pb-20 lg:pt-12 lg:pb-24"
    >
      {/* Background Video Layer: Static Poster Base + Unstoppable Looping HTML5 Video */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden"
        style={{ pointerEvents: 'none', userSelect: 'none' }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Instant-LCP static poster fallback underneath (zero blank flash & reduced-motion fallback) */}
        <Image
          src="/hero-poster.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />

        {/* Seamless, Unpausable Looping Background Video */}
        <video
          ref={videoRef}
          data-testid="hero-bg-video"
          src="/videos/hero-bg.mp4"
          poster="/hero-poster.jpg"
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          controlsList="nodownload noplaybackrate noremoteplayback"
          tabIndex={-1}
          aria-hidden="true"
          onContextMenu={(e) => e.preventDefault()}
          onPause={(e) => {
            e.currentTarget.play().catch(() => {});
          }}
          style={{ pointerEvents: 'none', userSelect: 'none' }}
          className="pointer-events-none select-none motion-reduce:hidden absolute inset-0 w-full h-full object-cover object-center"
        />

        {/* Warm Charcoal + Burnt Orange Readability Scrim */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(31, 25, 22, 0.78) 0%, rgba(31, 25, 22, 0.68) 48%, rgba(31, 25, 22, 0.88) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 50% at 50% 24%, rgba(217, 78, 31, 0.20) 0%, rgba(31, 25, 22, 0) 70%)',
          }}
        />
      </div>

      {/* Foreground Hero Content */}
      <div className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-[960px] mx-auto">
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[#FDF2EB] border border-[#E8D5C8] shadow-xs mb-5">
            <Flame className="w-4 h-4 text-[#D94E1F]" aria-hidden="true" />
            <span className="text-sm font-bold text-[#1F1916]">
              Built for fire-safety agencies
            </span>
          </div>

          <h1 className="font-sans font-bold tracking-[-0.03em] text-[#FDF2EB] text-[36px] sm:text-[52px] lg:text-[64px] leading-[1.06] text-balance drop-shadow-[0_2px_16px_rgba(31,25,22,0.45)]">
            Run your entire fire-safety agency from{' '}
            <span className="text-[#FF8C42]">one place.</span>
          </h1>

          <p className="mt-5 sm:mt-6 text-[17px] sm:text-[20px] text-[#FDF2EB]/92 max-w-[650px] mx-auto leading-[1.55] font-medium">
            Keep inspections, AMC schedules, Form B reports, field technicians, and clients in one connected system that works online or offline.
          </p>

          {/* Primary + Secondary CTAs */}
          <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3.5">
            <Link
              href="/contact"
              data-testid="hero-book-demo-btn"
              className="min-h-[52px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl font-bold text-base bg-[#D94E1F] hover:bg-[#B83E14] text-white shadow-[0_10px_28px_-6px_rgba(217,78,31,0.55)] motion-safe:transition-[background-color,transform] motion-safe:duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FDF2EB] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1F1916]"
            >
              <span>Book a Free Demo</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/start-trial"
              data-testid="hero-start-trial-btn"
              className="min-h-[52px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl font-bold text-base bg-[#FDF2EB] hover:bg-white text-[#1F1916] border border-[#E8D5C8] motion-safe:transition-[background-color,transform] motion-safe:duration-150 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D94E1F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#1F1916]"
            >
              <span>Start Free Trial</span>
            </Link>
          </div>

          {/* Factual Stat Strip on Charcoal Glass Pill */}
          <div
            data-testid="hero-stat-strip"
            className="mt-7 inline-flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-5 py-2.5 rounded-2xl bg-[#1F1916]/65 border border-[#FDF2EB]/15 backdrop-blur-sm text-sm font-medium text-[#FDF2EB]"
          >
            {HERO_TRUTHS.map((item) => (
              <span key={item} className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Hero Product Visual Stage: Dashboard + Phone App + Field Photo (CLS 0 fixed aspect boxes) */}
        <div className="mt-9 sm:mt-11 relative max-w-[1100px] mx-auto">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-end">
            {/* Admin Dashboard Browser Chrome */}
            <div className="lg:col-span-7">
              <LightBrowserFrame url="vigilamc.com/dashboard">
                <div className="relative aspect-[16/10] w-full bg-[#FDF2EB]">
                  <Image
                    src="/screenshots/dashboard-fire-1440x900.png"
                    alt="VigilAMC Admin Dashboard showing agency compliance summary, overdue equipment alerts, and scheduled inspections"
                    fill
                    priority
                    sizes="(min-width: 1024px) 640px, 100vw"
                    className="object-cover object-top"
                  />
                </div>
              </LightBrowserFrame>
            </div>

            {/* Right Column: Field Technician Phone + On-site Proof Photo side-by-side */}
            <div className="lg:col-span-5 grid grid-cols-2 gap-4 items-end">
              <div className="max-w-[205px] mx-auto w-full">
                <LightPhoneFrame>
                  <div className="relative aspect-[9/19] w-full bg-[#FDF2EB]">
                    <Image
                      src="/screenshots/tech-home.png"
                      alt="VigilAMC Field Android app home screen with offline sync status and daily tasks"
                      fill
                      priority
                      sizes="(min-width: 1024px) 205px, 45vw"
                      className="object-cover object-top"
                    />
                  </div>
                </LightPhoneFrame>
              </div>

              <div className="rounded-2xl bg-[#FDF2EB] p-2.5 border border-[#E8D5C8] shadow-[0_18px_40px_-20px_rgba(31,25,22,0.45)]">
                <div className="relative aspect-[3/4] w-full rounded-xl overflow-hidden bg-[#FDF2EB]">
                  <Image
                    src={heroTechnician}
                    alt="Fire safety technician inspecting an extinguisher pressure gauge on site"
                    fill
                    priority
                    sizes="(min-width: 1024px) 220px, 45vw"
                    className="object-cover object-[70%_30%]"
                  />
                </div>
                <div className="pt-2.5 px-1 flex items-center justify-between gap-2 text-xs font-bold text-[#1F1916]">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#D94E1F]" aria-hidden="true" />
                    GPS Proof
                  </span>
                  <span className="text-[#047857]">On Site</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle Warm Cream Transition Bar at Bottom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-2 bg-gradient-to-r from-[#D94E1F] via-[#FF8C42] to-[#D94E1F] opacity-90"
      />
    </section>
  );
}

export default HeroSection;
