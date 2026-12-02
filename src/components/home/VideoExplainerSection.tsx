'use client';

import React, { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Play,
  Pause,
  Volume2,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  CheckCircle2,
  Flame,
  RotateCcw,
} from 'lucide-react';
import { AppleReveal } from './AppleReveal';

const VIDEO_SRC = '/videos/vigilamc-explainer.mp4';
const POSTER_SRC = '/video-poster.jpg';

const TRANSCRIPT =
  'VigilAMC is built for Indian fire-safety agencies that want to replace Excel sheets and WhatsApp follow-ups with one connected system. Import your asset register and set up monthly, quarterly, and annual AMC service cycles in minutes. Field technicians use the offline mobile app to capture rear-camera photos stamped with GPS coordinates even in basements with no signal, record voice-to-text remarks in 10 Indian languages, and collect digital guard or client sign-offs. From there, generate 5-page NBC 2016 and IS 2190 statutory Form B reports with 30, 15, and 7-day due alerts, without buying extra hardware.';

export function VideoExplainerSection() {
  const ambientVideoRef = useRef<HTMLVideoElement | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [isAmbientPaused, setIsAmbientPaused] = useState(false);
  const [isFullPlayerOpen, setIsFullPlayerOpen] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const applyPreference = () => {
      setPrefersReducedMotion(mediaQuery.matches);
      if (mediaQuery.matches) {
        setIsAmbientPaused(true);
        ambientVideoRef.current?.pause();
      }
    };
    applyPreference();
    mediaQuery.addEventListener('change', applyPreference);
    return () => mediaQuery.removeEventListener('change', applyPreference);
  }, []);

  useEffect(() => {
    const video = ambientVideoRef.current;
    if (!video || isFullPlayerOpen || videoError) return;

    if (prefersReducedMotion || isAmbientPaused) {
      video.pause();
      return;
    }

    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setIsAmbientPaused(true);
        setPlaybackNotice('Autoplay was paused by your browser. Select Play preview to start.');
      });
    }
  }, [prefersReducedMotion, isAmbientPaused, isFullPlayerOpen, videoError]);

  const toggleAmbientPlayback = () => {
    const video = ambientVideoRef.current;
    setPlaybackNotice(null);
    if (!video) return;

    if (isAmbientPaused) {
      setIsAmbientPaused(false);
      video.play().catch(() => {
        setIsAmbientPaused(true);
        setPlaybackNotice('Unable to start background preview. Try Watch with sound instead.');
      });
    } else {
      video.pause();
      setIsAmbientPaused(true);
    }
  };

  return (
    <section
      id="video-explainer"
      data-testid="video-explainer-section"
      aria-labelledby="video-explainer-heading"
      className="relative overflow-hidden py-20 sm:py-28 border-t border-[#E7E5E4]"
      style={{
        background: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8F2 100%)',
      }}
    >
      {/* Subtle radial ember glow behind showcase panel */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[920px] h-[520px] rounded-full"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(234, 88, 12, 0.12) 0%, rgba(255, 140, 66, 0.05) 48%, rgba(255, 255, 255, 0) 74%)',
        }}
      />

      <div className="relative z-10 max-w-[1080px] mx-auto px-4 sm:px-6 lg:px-8">
        <AppleReveal className="text-center max-w-[700px] mx-auto mb-10 sm:mb-12">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF8F2] border border-[#FED7AA] mb-4">
            <Flame className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
            <span className="text-xs font-bold text-[#C2410C]">
              Product walkthrough
            </span>
          </div>
          <h2
            id="video-explainer-heading"
            className="font-sans font-bold text-[32px] sm:text-[42px] lg:text-[48px] leading-[1.1] tracking-[-0.03em] text-[#1C1917] text-balance"
          >
            See VigilAMC in action.
          </h2>
          <p className="mt-4 text-[17px] sm:text-[18px] text-[#44403C] max-w-[580px] mx-auto leading-relaxed">
            Watch how Indian fire-safety agencies connect field inspections, office scheduling, and Form B reports in one flow.
          </p>
        </AppleReveal>

        {/* Light FIRE Ambient Showcase / Interactive Walkthrough Frame */}
        <div className="relative mx-auto max-w-[980px] rounded-3xl overflow-hidden border border-[#FED7AA]/70 shadow-[0_24px_60px_-24px_rgba(28,25,23,0.20),0_0_60px_rgba(234,88,12,0.12)] bg-[#FFF8F2]">
          {videoError ? (
            <div className="relative aspect-video w-full flex flex-col items-center justify-center gap-3 p-6 text-center bg-[#FFF8F2]">
              <Image
                src={POSTER_SRC}
                alt="VigilAMC product walkthrough preview"
                fill
                sizes="(min-width: 1024px) 980px, 100vw"
                className="object-cover opacity-20 pointer-events-none"
              />
              <div className="relative z-10 max-w-md rounded-2xl bg-white/90 border border-[#E7E5E4] p-6 shadow-sm">
                <p className="text-sm font-semibold text-[#1C1917]">
                  Unable to load the walkthrough video right now.
                </p>
                <p className="mt-1 text-xs text-[#44403C]">
                  Check your connection or retry playback below.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setVideoError(false);
                    setPlaybackNotice(null);
                  }}
                  className="mt-4 btn-flame px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry playback</span>
                </button>
              </div>
            </div>
          ) : isFullPlayerOpen ? (
            <div className="relative aspect-video w-full bg-[#FFF8F2]">
              <video
                src={VIDEO_SRC}
                poster={POSTER_SRC}
                controls
                autoPlay
                playsInline
                preload="metadata"
                disablePictureInPicture
                controlsList="nodownload"
                onContextMenu={(e) => e.preventDefault()}
                data-testid="explainer-video-player"
                aria-label="VigilAMC Fire Safety Operations Walkthrough"
                onError={() => setVideoError(true)}
                className="w-full h-full object-contain bg-white"
              />
              <button
                type="button"
                onClick={() => setIsFullPlayerOpen(false)}
                className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-white/90 hover:bg-white text-[#1C1917] border border-[#E7E5E4] px-3.5 py-1.5 text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <span>Back to preview</span>
              </button>
            </div>
          ) : (
            <div
              data-testid="video-facade-poster"
              className="relative w-full min-h-[420px] sm:min-h-[490px] lg:min-h-[540px] flex items-center justify-center overflow-hidden bg-[#FFF8F2]"
            >
              {/* Ambient Looping Background Video */}
              <video
                ref={ambientVideoRef}
                autoPlay={!prefersReducedMotion}
                loop
                muted
                playsInline
                preload="metadata"
                disablePictureInPicture
                controlsList="nodownload noplaybackrate noremoteplayback"
                poster={POSTER_SRC}
                onContextMenu={(e) => e.preventDefault()}
                onError={() => setVideoError(true)}
                data-testid="explainer-video-player"
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none z-0"
              >
                <source src={VIDEO_SRC} type="video/mp4" />
              </video>

              {/* Soft Warm Light Veil for Consistent Contrast */}
              <div
                aria-hidden="true"
                className="absolute inset-0 z-10 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(180deg, rgba(255, 248, 242, 0.52) 0%, rgba(255, 255, 255, 0.42) 50%, rgba(255, 248, 242, 0.72) 100%)',
                }}
              />

              {/* Ambient Preview Pause / Play Control (Accessibility) */}
              <button
                type="button"
                onClick={toggleAmbientPlayback}
                aria-label={isAmbientPaused ? 'Play background video preview' : 'Pause background video preview'}
                className="absolute top-4 right-4 z-30 inline-flex items-center gap-1.5 rounded-full bg-white/85 hover:bg-white text-[#1C1917] border border-[#E7E5E4] backdrop-blur-md px-3.5 py-2 text-xs font-semibold shadow-sm transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
              >
                {isAmbientPaused ? (
                  <>
                    <Play className="w-3.5 h-3.5 text-[#EA580C] fill-[#EA580C]" aria-hidden="true" />
                    <span>Play preview</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
                    <span>Pause preview</span>
                  </>
                )}
              </button>

              {/* Foreground Lit-Glass Card */}
              <div className="relative z-20 max-w-2xl mx-4 sm:mx-6 my-12 rounded-3xl px-6 py-8 sm:px-10 sm:py-10 text-center bg-white/85 backdrop-blur-md border border-white/80 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_24px_60px_-24px_rgba(28,25,23,0.22),0_0_50px_rgba(234,88,12,0.14)]">
                <h3 className="font-sans text-2xl sm:text-4xl font-bold tracking-[-0.03em] text-[#1C1917] text-balance">
                  One dashboard for verifiable fire-safety inspections.
                </h3>
                <p className="mt-3 sm:mt-4 text-sm sm:text-base text-[#44403C] max-w-xl mx-auto leading-relaxed">
                  Fire-safety AMC tracking and Form B compliance built for Indian agencies and field technicians.
                </p>

                {playbackNotice && (
                  <p
                    role="status"
                    className="mt-3 text-xs font-medium text-[#C2410C] bg-[#FFF8F2] border border-[#FED7AA] rounded-lg px-3 py-1.5 inline-block"
                  >
                    {playbackNotice}
                  </p>
                )}

                <div className="mt-6 sm:mt-7 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                  <Link
                    href="/start-trial"
                    className="btn-flame min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl font-semibold text-sm sm:text-base shadow-[0_8px_24px_-6px_rgba(194,65,12,0.4)]"
                  >
                    <span>Get Started</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setVideoError(false);
                      setPlaybackNotice(null);
                      setIsFullPlayerOpen(true);
                    }}
                    className="min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-semibold text-sm sm:text-base bg-white border-2 border-[#EA580C] text-[#C2410C] hover:bg-[#FFF0E6] hover:border-[#C2410C] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
                  >
                    <Play className="w-4 h-4 fill-[#C2410C]" aria-hidden="true" />
                    <span>Watch with sound</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Accessible Transcript Accordion */}
        <div className="mt-6 max-w-[980px] mx-auto">
          <div className="rounded-2xl border border-[#E7E5E4] bg-white/80 overflow-hidden">
            <button
              type="button"
              onClick={() => setTranscriptOpen((prev) => !prev)}
              data-testid="video-transcript-toggle"
              className="w-full px-5 py-3.5 text-left flex items-center justify-between gap-3 text-xs sm:text-sm font-bold text-[#1C1917] hover:text-[#C2410C] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Volume2 className="w-4 h-4 text-[#C2410C]" aria-hidden="true" />
                <span>Video Transcript &amp; Highlights</span>
              </span>
              {transcriptOpen ? (
                <ChevronUp className="w-4 h-4 text-[#44403C]" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#44403C]" aria-hidden="true" />
              )}
            </button>

            {transcriptOpen && (
              <div
                data-testid="video-transcript-content"
                className="px-5 pb-5 pt-3 text-xs sm:text-sm text-[#44403C] leading-relaxed border-t border-[#E7E5E4] space-y-2 bg-white"
              >
                <p className="italic">&ldquo;{TRANSCRIPT}&rdquo;</p>
                <div className="pt-2 flex flex-wrap items-center gap-4 text-xs text-[#44403C]">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#047857]" aria-hidden="true" />
                    <span>Spoken Transcript</span>
                  </span>
                  <span>&bull;</span>
                  <span>Built for Fire-Safety Agencies Across India</span>
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="mt-10 text-center flex flex-wrap items-center justify-center gap-3.5">
          <Link
            href="/contact"
            className="btn-flame min-h-[48px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl font-bold text-sm"
          >
            <span>Book a Free Demo</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
          <Link
            href="/demo"
            className="btn-ghost-flame min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-bold text-sm bg-white"
          >
            <span>Explore Interactive Demo</span>
          </Link>
        </div>
      </div>
    </section>
  );
}

export default VideoExplainerSection;
