import React from 'react';

/**
 * Signature Fire-Safety City Skyline Strip (Alive Edition)
 * Handcrafted flat-vector silhouette representing a city protected 24/7 by VigilAMC fire safety.
 *
 * Three depth layers in VIGILAMC FIRE palette:
 * - Back (#FF8C42): distant urban silhouette, communication mast with blinking safety beacon.
 * - Middle (#EA580C): row-houses, Fire Station with observation tower beacon, 3 residential
 *   society towers with warm living window lights, office tower with zigzag fire escape,
 *   industrial warehouse, water tower, and school.
 * - Front (#C2410C): city road with lane dashes, glowing streetlamp halos, hydrants, trees,
 *   and an animated Fire Safety Truck driving smoothly along the road with headlights,
 *   flashing emergency siren lightbar, suspension rhythm, and spinning wheels.
 *
 * Performance & Accessibility:
 * - GPU-composited transform & opacity animations only (zero CLS).
 * - Strictly pauses all motion under prefers-reduced-motion: reduce.
 */
export function SkylineStrip({ className = '' }: { className?: string }) {
  return (
    <div
      data-testid="vigil-skyline-strip"
      aria-hidden="true"
      className={`relative w-full h-[140px] sm:h-[160px] md:h-[180px] overflow-hidden select-none pointer-events-none ${className}`}
    >
      <style>{`
        @keyframes fireStationBeaconPulse {
          0%, 100% {
            opacity: 0.4;
            transform: scale(0.86);
          }
          50% {
            opacity: 1;
            transform: scale(1.22);
          }
        }
        @keyframes towerAviationBlink {
          0%, 42%, 100% {
            opacity: 0.25;
          }
          55%, 72% {
            opacity: 1;
          }
        }
        @keyframes windowLightAliveA {
          0%, 100% { opacity: 0.95; }
          45% { opacity: 0.32; }
          55% { opacity: 0.32; }
          70% { opacity: 1; }
        }
        @keyframes windowLightAliveB {
          0%, 28%, 100% { opacity: 0.42; }
          48%, 76% { opacity: 1; }
        }
        @keyframes windowLightAliveC {
          0%, 100% { opacity: 0.85; }
          35% { opacity: 1; }
          65% { opacity: 0.48; }
        }
        @keyframes streetLampGlow {
          0%, 100% { opacity: 0.72; }
          50% { opacity: 1; }
        }
        @keyframes fireTruckRoadPatrol {
          0% {
            transform: translate3d(700px, 0, 0);
          }
          100% {
            transform: translate3d(-1010px, 0, 0);
          }
        }
        @keyframes fireTruckSuspension {
          0%, 100% {
            transform: translate3d(0, 0, 0);
          }
          50% {
            transform: translate3d(0, -1px, 0);
          }
        }
        @keyframes wheelSpinCCW {
          0% {
            transform: rotate(0deg);
          }
          100% {
            transform: rotate(-360deg);
          }
        }
        @keyframes sirenFlashRed {
          0%, 48% { opacity: 1; }
          50%, 98% { opacity: 0.18; }
          100% { opacity: 1; }
        }
        @keyframes sirenFlashAmber {
          0%, 48% { opacity: 0.18; }
          50%, 98% { opacity: 1; }
          100% { opacity: 0.18; }
        }

        .animate-beacon-pulse {
          transform-origin: 315px 44px;
          animation: fireStationBeaconPulse 2.4s ease-in-out infinite;
        }
        .animate-tower-blink {
          animation: towerAviationBlink 2.8s ease-in-out infinite;
        }
        .animate-tower-blink-slow {
          animation: towerAviationBlink 3.4s ease-in-out 1.1s infinite;
        }
        .win-glow-a {
          animation: windowLightAliveA 5.8s ease-in-out infinite;
        }
        .win-glow-b {
          animation: windowLightAliveB 6.6s ease-in-out 1.2s infinite;
        }
        .win-glow-c {
          animation: windowLightAliveC 4.9s ease-in-out 0.6s infinite;
        }
        .win-glow-d {
          animation: windowLightAliveA 7.4s ease-in-out 2.4s infinite;
        }
        .lamp-halo {
          animation: streetLampGlow 3.6s ease-in-out infinite;
        }
        .animate-fire-truck-drive {
          animation: fireTruckRoadPatrol 21s linear -7.5s infinite;
          will-change: transform;
        }
        .animate-truck-chassis {
          animation: fireTruckSuspension 0.55s ease-in-out infinite;
        }
        .animate-wheel-spin {
          transform-box: fill-box;
          transform-origin: center;
          animation: wheelSpinCCW 0.85s linear infinite;
        }
        .siren-red {
          animation: sirenFlashRed 0.62s ease-in-out infinite;
        }
        .siren-amber {
          animation: sirenFlashAmber 0.62s ease-in-out infinite;
        }

        @media (prefers-reduced-motion: reduce) {
          .animate-beacon-pulse,
          .animate-tower-blink,
          .animate-tower-blink-slow,
          .win-glow-a,
          .win-glow-b,
          .win-glow-c,
          .win-glow-d,
          .lamp-halo,
          .animate-fire-truck-drive,
          .animate-truck-chassis,
          .animate-wheel-spin,
          .siren-red,
          .siren-amber {
            animation: none !important;
            transform: none !important;
            opacity: 0.92 !important;
          }
        }
      `}</style>

      <svg
        viewBox="0 0 1440 180"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        preserveAspectRatio="xMidYMax slice"
        className="w-full h-full block"
        role="img"
      >
        <defs>
          {/* Subtle depth gradients for layers */}
          <linearGradient id="backLayerGrad" x1="0" y1="50" x2="0" y2="165" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF8C42" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#FF8C42" stopOpacity="0.65" />
          </linearGradient>
          <linearGradient id="midLayerGrad" x1="0" y1="20" x2="0" y2="165" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EA580C" />
            <stop offset="100%" stopColor="#D94E07" />
          </linearGradient>
          <linearGradient id="frontLayerGrad" x1="0" y1="120" x2="0" y2="180" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C2410C" />
            <stop offset="100%" stopColor="#9A3412" />
          </linearGradient>

          {/* Warm glowing light gradients for streetlamps, headlights & sirens */}
          <radialGradient id="lampHaloGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.95" />
            <stop offset="45%" stopColor="#FBBF24" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="headlightBeamGrad" x1="100%" y1="50%" x2="0%" y2="50%">
            <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.82" />
            <stop offset="55%" stopColor="#FDE047" stopOpacity="0.30" />
            <stop offset="100%" stopColor="#FEF08A" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="sirenRedGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#EF4444" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#EF4444" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#EF4444" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="sirenAmberGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FEF08A" stopOpacity="0.98" />
            <stop offset="50%" stopColor="#F59E0B" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* ══════════════════════════════════════════════════════
            LAYER 1: BACK LAYER (#FF8C42, opacity ~0.75)
            Distant cityscape blocks, backdrop towers, antennas
        ══════════════════════════════════════════════════════ */}
        <g fill="url(#backLayerGrad)">
          {/* Left distant low blocks */}
          <rect x="0" y="132" width="70" height="33" />
          <rect x="60" y="122" width="55" height="43" />
          <polygon points="60,122 87,108 115,122" />

          {/* Behind Fire Station: distant mid-rise buildings */}
          <rect x="155" y="92" width="50" height="73" />
          <rect x="195" y="80" width="42" height="85" />
          <rect x="230" y="98" width="55" height="67" />
          <rect x="270" y="88" width="38" height="77" />

          {/* Distant telecom mast */}
          <line x1="216" y1="58" x2="216" y2="80" stroke="#FF8C42" strokeWidth="2" strokeOpacity="0.8" />
          <line x1="210" y1="64" x2="222" y2="64" stroke="#FF8C42" strokeWidth="1.5" strokeOpacity="0.8" />
          <line x1="212" y1="70" x2="220" y2="70" stroke="#FF8C42" strokeWidth="1.5" strokeOpacity="0.8" />
          <circle cx="216" cy="57" r="3" fill="#EF4444" className="animate-tower-blink-slow" />

          {/* Behind Residential Towers: High-rise silhouettes */}
          <rect x="360" y="70" width="55" height="95" />
          <polygon points="360,70 387,55 415,70" />
          <rect x="500" y="60" width="40" height="105" />
          <rect x="630" y="55" width="45" height="110" />
          <rect x="735" y="68" width="48" height="97" />

          {/* Behind Office Tower: angled skyline silhouettes */}
          <rect x="850" y="48" width="42" height="117" />
          <polygon points="850,48 892,60 892,165 850,165" />
          <rect x="915" y="75" width="45" height="90" />
          <rect x="950" y="65" width="40" height="100" />

          {/* Behind Warehouse & Industrial Area */}
          <rect x="1065" y="85" width="52" height="80" />
          <rect x="1150" y="78" width="48" height="87" />
          <polygon points="1150,78 1174,62 1198,78" />

          {/* Right edge distant skyline */}
          <rect x="1275" y="88" width="46" height="77" />
          <rect x="1360" y="70" width="50" height="95" />
          <rect x="1400" y="95" width="40" height="70" />
        </g>

        {/* Soft distant lighted windows on backdrop towers */}
        <g fill="#FEF08A">
          <rect x="166" y="102" width="6" height="4" rx="0.5" className="win-glow-c" />
          <rect x="204" y="90" width="6" height="4" rx="0.5" className="win-glow-b" />
          <rect x="218" y="90" width="6" height="4" rx="0.5" className="win-glow-a" />
          <rect x="374" y="82" width="8" height="5" rx="0.5" className="win-glow-d" />
          <rect x="390" y="94" width="8" height="5" rx="0.5" className="win-glow-b" />
          <rect x="926" y="88" width="7" height="5" rx="0.5" className="win-glow-a" />
          <rect x="962" y="78" width="7" height="5" rx="0.5" className="win-glow-c" />
          <rect x="1374" y="84" width="8" height="5" rx="0.5" className="win-glow-b" />
        </g>

        {/* ══════════════════════════════════════════════════════
            LAYER 2: MIDDLE LAYER (#EA580C)
            Main buildings with glowing animated apartment/office lights
        ══════════════════════════════════════════════════════ */}
        <g fill="url(#midLayerGrad)">
          {/* 1. Low row-houses cluster (x: 20 to 125) */}
          <g id="row-houses">
            <rect x="22" y="128" width="44" height="37" />
            <polygon points="18,128 44,112 70,128" />
            <rect x="52" y="104" width="7" height="14" />
            <rect x="66" y="122" width="54" height="43" />
            <rect x="62" y="119" width="62" height="4" rx="1" />
            {/* Warm glowing windows on row-houses */}
            <rect x="30" y="136" width="10" height="12" rx="1" fill="#FEF08A" className="win-glow-a" />
            <rect x="46" y="136" width="10" height="12" rx="1" fill="#FDE047" className="win-glow-c" />
            <rect x="76" y="128" width="12" height="14" rx="1" fill="#FEF08A" className="win-glow-b" />
            <rect x="98" y="128" width="12" height="14" rx="1" fill="#FDE047" className="win-glow-d" />
            <rect x="88" y="148" width="10" height="17" rx="1" fill="#C2410C" />
          </g>

          {/* 2. FIRE STATION (Hero of the strip, x: 125 to 350) */}
          <g id="fire-station">
            <rect x="125" y="106" width="160" height="59" />
            <rect x="120" y="102" width="170" height="5" rx="1" />
            <rect x="175" y="96" width="60" height="7" rx="1" />

            {/* Bay 1 */}
            <rect x="140" y="118" width="58" height="47" rx="3" fill="#FFF8F2" fillOpacity="0.9" />
            <rect x="144" y="122" width="50" height="43" rx="2" fill="#C2410C" />
            <line x1="144" y1="130" x2="194" y2="130" stroke="#FFF8F2" strokeWidth="1.5" strokeOpacity="0.5" />
            <line x1="144" y1="138" x2="194" y2="138" stroke="#FFF8F2" strokeWidth="1.5" strokeOpacity="0.5" />
            <line x1="144" y1="146" x2="194" y2="146" stroke="#FFF8F2" strokeWidth="1.5" strokeOpacity="0.5" />
            <line x1="144" y1="154" x2="194" y2="154" stroke="#FFF8F2" strokeWidth="1.5" strokeOpacity="0.5" />
            <rect x="148" y="124" width="42" height="4" rx="1" fill="#FEF08A" className="win-glow-c" />

            {/* Bay 2 */}
            <rect x="212" y="118" width="58" height="47" rx="3" fill="#FFF8F2" fillOpacity="0.9" />
            <rect x="216" y="122" width="50" height="43" rx="2" fill="#C2410C" />
            <line x1="216" y1="130" x2="266" y2="130" stroke="#FFF8F2" strokeWidth="1.5" strokeOpacity="0.5" />
            <line x1="216" y1="138" x2="266" y2="138" stroke="#FFF8F2" strokeWidth="1.5" strokeOpacity="0.5" />
            <line x1="216" y1="146" x2="266" y2="146" stroke="#FFF8F2" strokeWidth="1.5" strokeOpacity="0.5" />
            <line x1="216" y1="154" x2="266" y2="154" stroke="#FFF8F2" strokeWidth="1.5" strokeOpacity="0.5" />
            <rect x="220" y="124" width="42" height="4" rx="1" fill="#FEF08A" className="win-glow-a" />

            {/* Upper station control-room windows */}
            <rect x="150" y="110" width="38" height="4" rx="1" fill="#FEF08A" className="win-glow-b" />
            <rect x="222" y="110" width="38" height="4" rx="1" fill="#FEF08A" className="win-glow-c" />

            {/* Hose / Observation Tower */}
            <rect x="294" y="80" width="42" height="85" />
            <rect x="312" y="92" width="6" height="14" rx="1" fill="#FEF08A" className="win-glow-c" />
            <rect x="312" y="116" width="6" height="14" rx="1" fill="#FEF08A" className="win-glow-a" />
            <rect x="312" y="140" width="6" height="14" rx="1" fill="#FEF08A" className="win-glow-b" />

            {/* Flared Observation Deck */}
            <polygon points="294,80 285,68 345,68 336,80" />
            <rect x="282" y="66" width="66" height="4" rx="1" fill="#C2410C" />
            <rect x="288" y="70" width="54" height="7" rx="1" fill="#FEF08A" className="win-glow-c" />
            <line x1="298" y1="70" x2="298" y2="77" stroke="#EA580C" strokeWidth="1.5" />
            <line x1="308" y1="70" x2="308" y2="77" stroke="#EA580C" strokeWidth="1.5" />
            <line x1="318" y1="70" x2="318" y2="77" stroke="#EA580C" strokeWidth="1.5" />
            <line x1="328" y1="70" x2="328" y2="77" stroke="#EA580C" strokeWidth="1.5" />

            <polygon points="280,66 315,50 350,66" />
            <rect x="311" y="46" width="8" height="5" rx="1" fill="#C2410C" />

            {/* AMBER BEACON PULSE */}
            <g className="animate-beacon-pulse">
              <circle cx="315" cy="44" r="11" fill="#F59E0B" fillOpacity="0.34" />
              <circle cx="315" cy="44" r="6" fill="#FBBF24" fillOpacity="0.65" />
              <circle cx="315" cy="44" r="3.5" fill="#FFF" />
              <line x1="315" y1="32" x2="315" y2="37" stroke="#FBBF24" strokeWidth="2" strokeLinecap="round" />
              <line x1="324" y1="36" x2="320" y2="39" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="306" y1="36" x2="310" y2="39" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="327" y1="44" x2="322" y2="44" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" />
              <line x1="303" y1="44" x2="308" y2="44" stroke="#FBBF24" strokeWidth="1.8" strokeLinecap="round" />
            </g>
          </g>

          {/* 3. THREE RESIDENTIAL SOCIETY TOWERS (with staggered glowing apartment lights!) */}
          <g id="residential-society-towers">
            {/* Residential Tower 1 */}
            <g>
              <rect x="412" y="48" width="96" height="117" rx="1" />
              <rect x="408" y="44" width="104" height="4" rx="1" />
              <rect x="438" y="34" width="44" height="10" rx="1" />
              {[60, 80, 100, 120, 140].map((yTier, idx) => {
                const leftCls = idx % 2 === 0 ? 'win-glow-a' : 'win-glow-b';
                const rightCls = idx % 3 === 0 ? 'win-glow-d' : 'win-glow-c';
                return (
                  <g key={`t1-${yTier}`}>
                    <rect x="418" y={yTier} width="38" height="12" rx="1" fill="#FFF8F2" fillOpacity="0.9" />
                    <rect x="419" y={yTier + 1} width="36" height="4" fill="#C2410C" />
                    <line x1="424" y1={yTier + 5} x2="424" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="431" y1={yTier + 5} x2="431" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="438" y1={yTier + 5} x2="438" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="445" y1={yTier + 5} x2="445" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <rect x="424" y={yTier - 6} width="26" height="6" rx="0.5" fill="#FEF08A" className={leftCls} />

                    <rect x="464" y={yTier} width="38" height="12" rx="1" fill="#FFF8F2" fillOpacity="0.9" />
                    <rect x="465" y={yTier + 1} width="36" height="4" fill="#C2410C" />
                    <line x1="470" y1={yTier + 5} x2="470" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="477" y1={yTier + 5} x2="477" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="484" y1={yTier + 5} x2="484" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="491" y1={yTier + 5} x2="491" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <rect x="470" y={yTier - 6} width="26" height="6" rx="0.5" fill="#FDE047" className={rightCls} />
                  </g>
                );
              })}
              <rect x="446" y="152" width="28" height="13" rx="1" fill="#C2410C" />
              <rect x="452" y="155" width="16" height="10" rx="1" fill="#FEF08A" className="win-glow-c" />
            </g>

            {/* Residential Tower 2 (Tallest Central Society Tower) */}
            <g>
              <rect x="528" y="24" width="114" height="141" rx="1" />
              <rect x="555" y="14" width="60" height="10" rx="1" />
              <rect x="572" y="8" width="26" height="6" rx="1" fill="#C2410C" />
              {/* Rooftop aviation safety beacon */}
              <circle cx="585" cy="6" r="5" fill="url(#sirenRedGlow)" className="animate-tower-blink" />
              <circle cx="585" cy="6" r="2" fill="#EF4444" className="animate-tower-blink" />

              <rect x="522" y="22" width="126" height="4" rx="1" />
              <rect x="582" y="26" width="6" height="139" fill="#C2410C" />

              {[38, 58, 78, 98, 118, 138].map((yTier, idx) => {
                const leftCls = idx % 3 === 0 ? 'win-glow-b' : idx % 2 === 0 ? 'win-glow-c' : 'win-glow-d';
                const rightCls = idx % 2 === 0 ? 'win-glow-a' : 'win-glow-b';
                return (
                  <g key={`t2-${yTier}`}>
                    <rect x="534" y={yTier} width="44" height="12" rx="1" fill="#FFF8F2" fillOpacity="0.9" />
                    <rect x="535" y={yTier + 1} width="42" height="3" fill="#C2410C" />
                    <line x1="540" y1={yTier + 4} x2="540" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="548" y1={yTier + 4} x2="548" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="556" y1={yTier + 4} x2="556" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="564" y1={yTier + 4} x2="564" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <rect x="538" y={yTier - 5} width="36" height="5" rx="0.5" fill="#FEF08A" className={leftCls} />

                    <rect x="592" y={yTier} width="44" height="12" rx="1" fill="#FFF8F2" fillOpacity="0.9" />
                    <rect x="593" y={yTier + 1} width="42" height="3" fill="#C2410C" />
                    <line x1="598" y1={yTier + 4} x2="598" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="606" y1={yTier + 4} x2="606" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="614" y1={yTier + 4} x2="614" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <line x1="622" y1={yTier + 4} x2="622" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                    <rect x="596" y={yTier - 5} width="36" height="5" rx="0.5" fill="#FDE047" className={rightCls} />
                  </g>
                );
              })}
              {/* Illuminated Grand Society Entrance Lobby */}
              <rect x="568" y="150" width="34" height="15" rx="2" fill="#C2410C" />
              <rect x="573" y="153" width="24" height="12" rx="1" fill="#FEF08A" className="win-glow-c" />
            </g>

            {/* Residential Tower 3 */}
            <g>
              <rect x="660" y="52" width="94" height="113" rx="1" />
              <rect x="656" y="48" width="102" height="4" rx="1" />
              <rect x="690" y="38" width="34" height="10" rx="1" fill="#C2410C" />
              <line x1="707" y1="26" x2="707" y2="38" stroke="#EA580C" strokeWidth="2" />
              {/* Antenna tip safety beacon */}
              <circle cx="707" cy="24" r="4.5" fill="url(#sirenRedGlow)" className="animate-tower-blink-slow" />
              <circle cx="707" cy="24" r="1.8" fill="#EF4444" className="animate-tower-blink-slow" />

              {[64, 84, 104, 124, 144].map((yTier, idx) => (
                <g key={`t3-${yTier}`}>
                  <rect x="668" y={yTier} width="78" height="12" rx="1" fill="#FFF8F2" fillOpacity="0.9" />
                  <rect x="670" y={yTier + 1} width="74" height="3" fill="#C2410C" />
                  <line x1="678" y1={yTier + 4} x2="678" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                  <line x1="688" y1={yTier + 4} x2="688" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                  <line x1="698" y1={yTier + 4} x2="698" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                  <line x1="708" y1={yTier + 4} x2="708" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                  <line x1="718" y1={yTier + 4} x2="718" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                  <line x1="728" y1={yTier + 4} x2="728" y2={yTier + 12} stroke="#C2410C" strokeWidth="1" />
                  <rect
                    x="676"
                    y={yTier - 6}
                    width="62"
                    height="6"
                    rx="0.5"
                    fill="#FEF08A"
                    className={idx % 2 === 0 ? 'win-glow-d' : 'win-glow-a'}
                  />
                </g>
              ))}
            </g>
          </g>

          {/* 4. MODERN OFFICE TOWER WITH EXTERNAL ZIG-ZAG FIRE ESCAPE */}
          <g id="office-tower-with-fire-escape">
            <polygon points="775,30 875,52 875,165 775,165" />
            <polygon points="772,28 878,51 876,55 770,32" fill="#C2410C" />

            {/* Illuminated Vertical Glass Facade Stripes */}
            {[788, 804, 820, 836, 852].map((xStripe, idx) => (
              <rect
                key={`mullion-${xStripe}`}
                x={xStripe}
                y="58"
                width="8"
                height="102"
                fill="#FEF08A"
                className={idx % 2 === 0 ? 'win-glow-c' : 'win-glow-b'}
              />
            ))}

            {/* External Zig-Zag Fire Escape */}
            <rect x="878" y="55" width="3" height="110" fill="#C2410C" />
            <rect x="918" y="55" width="3" height="110" fill="#C2410C" />
            <rect x="876" y="65" width="46" height="3" fill="#C2410C" />
            <line x1="878" y1="65" x2="918" y2="85" stroke="#C2410C" strokeWidth="3" strokeLinecap="round" />
            <rect x="876" y="85" width="46" height="3" fill="#C2410C" />
            <line x1="918" y1="85" x2="878" y2="105" stroke="#C2410C" strokeWidth="3" strokeLinecap="round" />
            <rect x="876" y="105" width="46" height="3" fill="#C2410C" />
            <line x1="878" y1="105" x2="918" y2="125" stroke="#C2410C" strokeWidth="3" strokeLinecap="round" />
            <rect x="876" y="125" width="46" height="3" fill="#C2410C" />
            <line x1="918" y1="125" x2="878" y2="145" stroke="#C2410C" strokeWidth="3" strokeLinecap="round" />
            <rect x="876" y="145" width="46" height="3" fill="#C2410C" />
            <line x1="878" y1="145" x2="912" y2="165" stroke="#C2410C" strokeWidth="3" strokeLinecap="round" />

            {[60, 80, 100, 120, 140].map((yDoor) => (
              <rect key={`exit-${yDoor}`} x="868" y={yDoor} width="7" height="12" rx="0.5" fill="#FFF8F2" fillOpacity="0.9" />
            ))}
          </g>

          {/* 5. INDUSTRIAL WAREHOUSE + CHIMNEY */}
          <g id="industrial-warehouse">
            <polygon points="996,56 1014,56 1018,165 992,165" />
            <rect x="993" y="52" width="24" height="4" rx="1" fill="#C2410C" />
            <polygon points="
              1025,165 1025,124 1070,110 1070,124 1115,110 1115,124 1160,110 1175,124 1175,165
            " />
            <rect x="1066" y="112" width="4" height="12" fill="#FEF08A" className="win-glow-c" />
            <rect x="1111" y="112" width="4" height="12" fill="#FEF08A" className="win-glow-a" />
            <rect x="1156" y="112" width="4" height="12" fill="#FEF08A" className="win-glow-b" />

            <rect x="1038" y="132" width="54" height="33" rx="2" fill="#C2410C" />
            <rect x="1042" y="136" width="46" height="29" fill="#FFF8F2" fillOpacity="0.85" />
            <line x1="1042" y1="144" x2="1088" y2="144" stroke="#C2410C" strokeWidth="1" />
            <line x1="1042" y1="152" x2="1088" y2="152" stroke="#C2410C" strokeWidth="1" />
            <line x1="1042" y1="160" x2="1088" y2="160" stroke="#C2410C" strokeWidth="1" />

            <rect x="1108" y="136" width="14" height="10" rx="1" fill="#FEF08A" className="win-glow-d" />
            <rect x="1132" y="136" width="14" height="10" rx="1" fill="#FEF08A" className="win-glow-a" />
          </g>

          {/* 6. ELEVATED WATER TOWER */}
          <g id="water-tower">
            <polygon points="1215,62 1245,46 1275,62" />
            <rect x="1212" y="62" width="66" height="26" rx="2" />
            <rect x="1208" y="86" width="74" height="5" rx="1" fill="#C2410C" />
            <circle cx="1245" cy="74" r="5" fill="#FEF08A" className="win-glow-c" />
            <line x1="1218" y1="90" x2="1206" y2="165" stroke="#C2410C" strokeWidth="3" />
            <line x1="1232" y1="90" x2="1226" y2="165" stroke="#C2410C" strokeWidth="2.5" />
            <line x1="1258" y1="90" x2="1264" y2="165" stroke="#C2410C" strokeWidth="2.5" />
            <line x1="1272" y1="90" x2="1284" y2="165" stroke="#C2410C" strokeWidth="3" />
            <rect x="1242" y="90" width="6" height="75" fill="#EA580C" />
            <line x1="1214" y1="115" x2="1276" y2="115" stroke="#C2410C" strokeWidth="2" />
            <line x1="1210" y1="140" x2="1280" y2="140" stroke="#C2410C" strokeWidth="2" />
            <line x1="1218" y1="90" x2="1276" y2="115" stroke="#C2410C" strokeWidth="1.2" strokeOpacity="0.85" />
            <line x1="1272" y1="90" x2="1214" y2="115" stroke="#C2410C" strokeWidth="1.2" strokeOpacity="0.85" />
            <line x1="1214" y1="115" x2="1280" y2="140" stroke="#C2410C" strokeWidth="1.2" strokeOpacity="0.85" />
            <line x1="1276" y1="115" x2="1210" y2="140" stroke="#C2410C" strokeWidth="1.2" strokeOpacity="0.85" />
            <line x1="1210" y1="140" x2="1284" y2="165" stroke="#C2410C" strokeWidth="1.2" strokeOpacity="0.85" />
            <line x1="1280" y1="140" x2="1206" y2="165" stroke="#C2410C" strokeWidth="1.2" strokeOpacity="0.85" />
            <rect x="1202" y="161" width="8" height="4" rx="0.5" fill="#9A3412" />
            <rect x="1280" y="161" width="8" height="4" rx="0.5" fill="#9A3412" />
          </g>

          {/* 7. SCHOOL BLOCK WITH BELL-TOWER / CUPOLA */}
          <g id="school-block">
            <rect x="1312" y="108" width="108" height="57" rx="1" />
            <rect x="1308" y="104" width="116" height="4" rx="1" fill="#C2410C" />
            {[1320, 1338, 1380, 1398].map((xWin, idx) => (
              <g key={`sch-win-${xWin}`}>
                <rect
                  x={xWin}
                  y="118"
                  width="12"
                  height="16"
                  rx="2"
                  fill="#FEF08A"
                  className={idx % 2 === 0 ? 'win-glow-b' : 'win-glow-c'}
                />
                <path d={`M${xWin},124 A6,6 0 0,1 ${xWin + 12},124 Z`} fill="#EA580C" />
              </g>
            ))}
            <rect x="1352" y="146" width="24" height="19" rx="1" fill="#C2410C" />
            <rect x="1356" y="150" width="16" height="15" rx="1" fill="#FEF08A" className="win-glow-a" />
            <rect x="1352" y="86" width="24" height="18" fill="#EA580C" />
            <polygon points="1348,86 1364,72 1380,86" fill="#C2410C" />
            <rect x="1358" y="90" width="12" height="12" rx="4" fill="#FFF8F2" fillOpacity="0.9" />
            <path d="M1362,96 C1362,93 1366,93 1366,96 L1368,100 L1360,100 Z" fill="#C2410C" />
          </g>
        </g>

        {/* ══════════════════════════════════════════════════════
            LAYER 3: FRONT LAYER (#C2410C)
            City road, glowing street lamps, hydrants, trees,
            and driving Fire Safety Truck patrolling the road
        ══════════════════════════════════════════════════════ */}
        <g fill="url(#frontLayerGrad)">
          {/* City Road Strip across bottom with warm dashed road lane markings */}
          <rect x="0" y="165" width="1440" height="15" />
          <line x1="0" y1="165" x2="1440" y2="165" stroke="#9A3412" strokeWidth="1" />
          <line
            x1="0"
            y1="173"
            x2="1440"
            y2="173"
            stroke="#FED7AA"
            strokeOpacity="0.45"
            strokeWidth="1.5"
            strokeDasharray="18 22"
          />

          {/* FIRE HYDRANTS */}
          {[
            { x: 108, key: 'hydrant-1' },
            { x: 388, key: 'hydrant-2' },
            { x: 766, key: 'hydrant-3' },
            { x: 1294, key: 'hydrant-4' },
          ].map(({ x, key }) => (
            <g key={key} id={key}>
              <rect x={x - 6} y="162" width="12" height="3" rx="0.5" fill="#9A3412" />
              <rect x={x - 4} y="151" width="8" height="11" rx="1" fill="#C2410C" />
              <path d={`M${x - 4},151 A4,4 0 0,1 ${x + 4},151 Z`} fill="#C2410C" />
              <rect x={x - 2} y="145" width="4" height="3" rx="0.5" fill="#FEF08A" />
              <rect x={x - 7} y="153" width="3" height="4" rx="0.5" fill="#FEF08A" />
              <rect x={x + 4} y="153" width="3" height="4" rx="0.5" fill="#FEF08A" />
            </g>
          ))}

          {/* GLOWING STREET LAMPS */}
          {[
            { x: 366, key: 'lamp-1' },
            { x: 518, key: 'lamp-2' },
            { x: 650, key: 'lamp-3' },
            { x: 965, key: 'lamp-4' },
            { x: 1192, key: 'lamp-5' },
            { x: 1422, key: 'lamp-6' },
          ].map(({ x, key }) => (
            <g key={key} id={key}>
              {/* Warm ambient lantern halos */}
              <circle cx={x - 8} cy="130" r="11" fill="url(#lampHaloGrad)" className="lamp-halo" />
              <circle cx={x + 8} cy="130" r="11" fill="url(#lampHaloGrad)" className="lamp-halo" />
              <rect x={x - 1} y="130" width="2" height="35" fill="#C2410C" />
              <rect x={x - 3} y="162" width="6" height="3" rx="1" fill="#9A3412" />
              <path d={`M${x},130 Q${x - 5},124 ${x - 8},128`} fill="none" stroke="#C2410C" strokeWidth="1.5" />
              <circle cx={x - 8} cy="130" r="2.6" fill="#FEF08A" />
              <path d={`M${x},130 Q${x + 5},124 ${x + 8},128`} fill="none" stroke="#C2410C" strokeWidth="1.5" />
              <circle cx={x + 8} cy="130" r="2.6" fill="#FEF08A" />
            </g>
          ))}

          {/* ROUND URBAN TREES & SHRUBS */}
          {[
            { x: 12, r: 8, key: 'tree-1' },
            { x: 118, r: 7, key: 'tree-2' },
            { x: 378, r: 6.5, key: 'tree-3' },
            { x: 754, r: 7.5, key: 'tree-4' },
            { x: 978, r: 8, key: 'tree-5' },
            { x: 1298, r: 7, key: 'tree-6' },
            { x: 1432, r: 8.5, key: 'tree-7' },
          ].map(({ x, r, key }) => (
            <g key={key} id={key}>
              <rect x={x - 1.5} y={165 - r * 1.4} width="3" height={r * 1.4} fill="#9A3412" />
              <circle cx={x} cy={165 - r * 1.5} r={r} fill="#C2410C" />
              <circle cx={x - r * 0.3} cy={165 - r * 1.7} r={r * 0.5} fill="#EA580C" fillOpacity="0.8" />
            </g>
          ))}

          {/* DRIVING FIRE SAFETY TRUCK PATROLLING ALONG THE ROAD */}
          <g id="fire-truck" data-testid="animated-fire-truck" className="animate-fire-truck-drive">
            <g className="animate-truck-chassis">
              {/* Glowing Headlight Beam projecting along the road ahead */}
              <polygon points="794,149 718,140 718,165 794,157" fill="url(#headlightBeamGrad)" />
              <circle cx="794" cy="153" r="2.5" fill="#FEF08A" />

              {/* Rear Equipment Body */}
              <rect x="838" y="132" width="102" height="26" rx="2" fill="#C2410C" />
              {/* Front Driver Cab */}
              <path d="M802,138 L814,132 L838,132 L838,158 L794,158 L794,146 Z" fill="#C2410C" />
              <rect x="792" y="152" width="6" height="6" rx="1" fill="#9A3412" />

              {/* Rear Taillight Glow */}
              <rect x="938" y="148" width="3" height="5" rx="1" fill="#EF4444" className="siren-red" />

              {/* Cab Windshield & Side Window */}
              <polygon points="804,139 815,134 825,134 825,144 802,144" fill="#FEF08A" fillOpacity="0.95" />
              <rect x="828" y="134" width="8" height="10" rx="1" fill="#FEF08A" fillOpacity="0.95" />

              {/* Flashing Emergency Siren Lightbar on Cab Roof */}
              <circle cx="817" cy="129" r="12" fill="url(#sirenRedGlow)" className="siren-red" />
              <circle cx="823" cy="129" r="12" fill="url(#sirenAmberGlow)" className="siren-amber" />
              <rect x="814" y="128" width="12" height="4" rx="1.5" fill="#DC2626" />
              <circle cx="817" cy="130" r="1.8" fill="#FEE2E2" className="siren-red" />
              <circle cx="823" cy="130" r="1.8" fill="#FEF08A" className="siren-amber" />

              {/* Equipment Body Shutter Compartments (3 roll-up bays) */}
              <rect x="842" y="135" width="28" height="21" rx="1" fill="#FFF8F2" fillOpacity="0.88" />
              <line x1="842" y1="140" x2="870" y2="140" stroke="#C2410C" strokeWidth="1" />
              <line x1="842" y1="145" x2="870" y2="145" stroke="#C2410C" strokeWidth="1" />
              <line x1="842" y1="150" x2="870" y2="150" stroke="#C2410C" strokeWidth="1" />

              <rect x="874" y="135" width="28" height="21" rx="1" fill="#FFF8F2" fillOpacity="0.88" />
              <line x1="874" y1="140" x2="902" y2="140" stroke="#C2410C" strokeWidth="1" />
              <line x1="874" y1="145" x2="902" y2="145" stroke="#C2410C" strokeWidth="1" />
              <line x1="874" y1="150" x2="902" y2="150" stroke="#C2410C" strokeWidth="1" />

              <rect x="906" y="135" width="30" height="21" rx="1" fill="#FFF8F2" fillOpacity="0.88" />
              <line x1="906" y1="140" x2="936" y2="140" stroke="#C2410C" strokeWidth="1" />
              <line x1="906" y1="145" x2="936" y2="145" stroke="#C2410C" strokeWidth="1" />
              <line x1="906" y1="150" x2="936" y2="150" stroke="#C2410C" strokeWidth="1" />

              {/* Overhead Mounted Extension Ladder */}
              <rect x="844" y="127" width="88" height="4" rx="1" fill="#9A3412" />
              <line x1="844" y1="127" x2="932" y2="127" stroke="#FFF8F2" strokeWidth="1" strokeOpacity="0.9" />
              <line x1="844" y1="131" x2="932" y2="131" stroke="#FFF8F2" strokeWidth="1" strokeOpacity="0.9" />
              {[852, 862, 872, 882, 892, 902, 912, 922].map((xRung) => (
                <line key={`ladder-rung-${xRung}`} x1={xRung} y1="127" x2={xRung} y2="131" stroke="#FFF8F2" strokeWidth="1" />
              ))}
            </g>

            {/* Spinning Wheels with Visible Hub Spokes */}
            {[814, 894, 920].map((cxWheel) => (
              <g key={`wheel-${cxWheel}`} className="animate-wheel-spin">
                <circle cx={cxWheel} cy="158" r="9" fill="#1C1917" />
                <circle cx={cxWheel} cy="158" r="5" fill="#FFF8F2" />
                <line x1={cxWheel - 4.5} y1="158" x2={cxWheel + 4.5} y2="158" stroke="#C2410C" strokeWidth="1.2" />
                <line x1={cxWheel} y1="153.5" x2={cxWheel} y2="162.5" stroke="#C2410C" strokeWidth="1.2" />
                <circle cx={cxWheel} cy="158" r="2.2" fill="#EA580C" />
              </g>
            ))}
          </g>
        </g>
      </svg>
    </div>
  );
}
