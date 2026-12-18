'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  CheckCircle2,
  Flame,
  AlertCircle,
} from 'lucide-react';
import { AppleReveal } from './AppleReveal';

export function VideoExplainerSection() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [transcriptOpen, setTranscriptOpen] = useState(false);

  const videoSrc = '/videos/vigilamc-explainer.mp4';

  const transcript =
    'Still chasing Excel sheets and WhatsApp messages for fire safety AMCs? VigilAMC is built for Indian fire-safety agencies. Import your Excel asset register and set up monthly, quarterly, and annual AMC service cycles in minutes. Field technicians use the offline mobile app to take rear-camera photos stamped with GPS coordinates even in basements with no signal, record voice-to-text remarks in 10 Indian languages, and collect digital guard or client sign-offs. From there, prepare NBC 2016 and IS 2190 inspection reports with GPS photos, GST repair quotes, and 30, 15, and 7-day due alerts, with no extra hardware to buy.';

  const handleTogglePlay = async () => {
    const video = videoRef.current;
    if (!video) return;

    setVideoError(null);

    try {
      if (video.paused || video.ended) {
        if (video.ended) {
          video.currentTime = 0;
        }
        await video.play();
        setHasStarted(true);
        setIsPlaying(true);
      } else {
        video.pause();
        setIsPlaying(false);
      }
    } catch {
      setIsPlaying(false);
      setVideoError('Playback could not start. Check your audio/autoplay setting and try again.');
    }
  };

  const handleToggleMute = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setIsMuted(nextMuted);
  };

  const handleRetry = () => {
    setVideoError(null);
    const video = videoRef.current;
    if (video) {
      video.load();
    }
    void handleTogglePlay();
  };

  return (
    <section
      id="video-explainer"
      data-testid="video-explainer-section"
      aria-labelledby="video-explainer-heading"
      className="py-20 sm:py-28 bg-white border-t border-[#E7E5E4]"
    >
      <div className="max-w-[1000px] mx-auto px-4 sm:px-6 lg:px-8">
        <AppleReveal className="text-center max-w-[740px] mx-auto mb-8 sm:mb-10">
          <div className="lg-pill inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF8F2] border border-[#FED7AA] mb-4">
            <Flame className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
            <span className="text-xs font-bold text-[#C2410C]">
              Quick product walkthrough
            </span>
          </div>
          <h2
            id="video-explainer-heading"
            className="font-sans font-bold text-[32px] sm:text-[42px] lg:text-[48px] leading-[1.1] tracking-[-0.03em] text-[#1C1917]"
          >
            See VigilAMC in action.
          </h2>
          <p className="mt-4 text-[17px] sm:text-[18px] text-[#44403C] max-w-[580px] mx-auto leading-relaxed">
            Watch how Indian fire-safety agencies connect field inspections, office scheduling, and Form B reports in one flow.
          </p>

          {/* Primary CTA + Frosted Secondary CTA + Tertiary Sample Report Link */}
          <div
            data-testid="video-above-fold-ctas"
            className="mt-6 sm:mt-7 flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3.5"
          >
            <Link
              href="/contact"
              data-testid="video-cta-book-demo"
              className="btn-flame w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-[15px] font-bold text-[15px] shadow-[0_10px_28px_-8px_rgba(194,65,12,0.45)]"
            >
              <span>Book a 15-min walkthrough</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              href="/login?mode=signup"
              data-testid="video-cta-start-trial"
              className="btn-liquid-secondary w-full sm:w-auto min-h-[50px] inline-flex items-center justify-center px-6 py-3.5 rounded-[15px] font-semibold text-[15px] text-[#C2410C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
            >
              <span>Start free testing</span>
            </Link>
            <Link
              href="/sample-report"
              className="min-h-[44px] inline-flex items-center justify-center px-2 py-2 font-semibold text-sm text-[#44403C] hover:text-[#1C1917] underline underline-offset-4 transition-colors duration-300"
            >
              <span>Open the sample report</span>
            </Link>
          </div>
        </AppleReveal>

        {/* Clean HTML5 Video Frame: Locked 16:9 Aspect Ratio, Overflow Hidden, Play/Pause/Mute Only */}
        <div
          data-testid="video-player-container"
          className="lg-device-frame relative mx-auto max-w-[900px] rounded-3xl overflow-hidden border border-[#FED7AA] shadow-[0_24px_60px_-24px_rgba(28,25,23,0.22)] bg-[#1C1917]"
        >
          <div className="relative aspect-video w-full overflow-hidden bg-[#1C1917]">
            <video
              ref={videoRef}
              src={videoSrc}
              poster="/video-poster.jpg"
              playsInline
              preload="metadata"
              muted={isMuted}
              disablePictureInPicture
              disableRemotePlayback
              controlsList="nodownload nofullscreen noremoteplayback"
              data-testid="explainer-video-player"
              aria-label="VigilAMC Fire Safety Operations Walkthrough"
              onClick={handleTogglePlay}
              onContextMenu={(e) => e.preventDefault()}
              onPlay={() => {
                setHasStarted(true);
                setIsPlaying(true);
                setVideoError(null);
              }}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onError={() => {
                setIsPlaying(false);
                setVideoError('Unable to load the walkthrough video right now.');
              }}
              className="w-full h-full object-cover cursor-pointer select-none"
            />

            {/* Poster Overlay Play Trigger (before first play or while paused) */}
            {!isPlaying && !videoError && (
              <div
                data-testid="video-paused-overlay"
                onClick={handleTogglePlay}
                className="absolute inset-0 bg-gradient-to-t from-[#1C1917]/70 via-[#1C1917]/25 to-transparent flex items-center justify-center cursor-pointer"
              >
                <div className="flex flex-col items-center gap-3">
                  <button
                    type="button"
                    aria-label={hasStarted ? 'Resume walkthrough video' : 'Play walkthrough video'}
                    data-testid="video-center-play-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleTogglePlay();
                    }}
                    className="btn-flame-circle w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-[#C2410C] hover:bg-[#9A3412] text-white flex items-center justify-center shadow-[0_14px_32px_rgba(194,65,12,0.5)] cursor-pointer"
                  >
                    <Play className="w-7 h-7 sm:w-9 sm:h-9 fill-white translate-x-0.5" aria-hidden="true" />
                  </button>
                  <span className="text-white text-xs sm:text-sm font-bold px-4 py-1.5 rounded-full bg-[#1C1917]/75 backdrop-blur-md border border-white/25">
                    {hasStarted ? 'Resume walkthrough' : 'Play walkthrough'}
                  </span>
                </div>
              </div>
            )}

            {/* Visible Error Recovery State */}
            {videoError && (
              <div
                role="alert"
                data-testid="video-error-banner"
                className="absolute inset-0 bg-[#FFF8F2] flex flex-col items-center justify-center gap-3 p-6 text-center"
              >
                <AlertCircle className="w-8 h-8 text-[#DC2626]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[#1C1917] max-w-md">
                  {videoError}
                </p>
                <button
                  type="button"
                  onClick={handleRetry}
                  className="btn-flame px-5 py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Retry playback
                </button>
              </div>
            )}

            {/* Minimal Restricted Controls Bar: Strictly Play/Pause + Mute Only (No scrubber, no share, no branding) */}
            {!videoError && (
              <div
                data-testid="video-minimal-controls"
                className="absolute top-3 right-3 sm:top-4 sm:right-4 z-20 flex items-center justify-end pointer-events-none"
              >
                <div className="pointer-events-auto inline-flex items-center gap-2 p-1.5 rounded-2xl bg-[#1C1917]/85 backdrop-blur-md border border-white/15 shadow-lg">
                  <button
                    type="button"
                    data-testid="video-play-pause-btn"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying ? 'Pause video' : 'Play video'}
                    aria-pressed={isPlaying}
                    className="min-h-[40px] min-w-[40px] px-3.5 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-4 h-4 fill-white" aria-hidden="true" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-4 h-4 fill-white" aria-hidden="true" />
                        <span>Play</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    data-testid="video-mute-btn"
                    onClick={handleToggleMute}
                    aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                    aria-pressed={isMuted}
                    className="min-h-[40px] min-w-[40px] px-3 rounded-xl bg-white/12 hover:bg-white/22 text-white font-bold text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {isMuted ? (
                      <>
                        <VolumeX className="w-4 h-4" aria-hidden="true" />
                        <span>Unmute</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-4 h-4" aria-hidden="true" />
                        <span>Mute</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Accessible Transcript Accordion */}
        <div className="mt-6 max-w-[900px] mx-auto">
          <div className="lg-card rounded-2xl border border-[#E7E5E4] bg-[#FFF8F2]/60 overflow-hidden">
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
                <p className="italic">&ldquo;{transcript}&rdquo;</p>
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
      </div>
    </section>
  );
}

export default VideoExplainerSection;
