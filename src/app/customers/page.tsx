'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  ArrowRight,
  Flame,
  Gauge,
  Activity,
  BellRing,
  Info,
} from 'lucide-react';
import { ImageLightbox, LightboxImage } from '@/components/ImageLightbox';

export default function CustomersPage() {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const galleryImages: LightboxImage[] = [
    {
      id: 'extinguishers',
      title: 'Portable Fire Extinguishers (IS 2190)',
      category: 'IS 2190 Walkthrough',
      specs: '6kg ABC Powder / 4.5kg CO2 / 9L Water Mist',
      building: 'Sample Walkthrough: Multi-Tenant Office Building',
      auditDate: 'Quarterly Physical Inspection + Annual Refill Log',
      reading: '14.5 Bar [PASS]',
      description:
        'Extinguishers tracked by permanent Asset Tag ID with green-zone gauge checks, CO2 gross/net weight logs, and refilling due dates.',
    },
    {
      id: 'hydrants',
      title: 'Wet Riser & Hydrant Landing Valves',
      category: 'NBC Part 4 Walkthrough',
      specs: '63mm Single/Double Landing Valve & 30m Hose Reel',
      building: 'Sample Walkthrough: High-Rise Commercial Site',
      auditDate: 'Monthly Hydraulic Flow & Pressure Check',
      reading: 'Static 7.0 Bar / Dyn 3.5 Bar',
      description:
        'Logs landing valve condition, rubber washer leaks, and static/dynamic pressure readings with GPS-stamped photos.',
    },
    {
      id: 'pumps',
      title: 'Basement Fire Pump House (Offline Outbox)',
      category: 'Pump Room Walkthrough',
      specs: 'Main Electrical, Diesel Standby & Jockey Pumps',
      building: 'Sample Walkthrough: Industrial Warehouse & Factory',
      auditDate: 'Weekly Auto-Cut In/Out Operational Check',
      reading: 'Cut-In 5.5 Bar / Cut-Out 7.0 Bar',
      description:
        'Checklists and photos save locally on the phone in zero-signal basements and sync to the agency office once connectivity returns.',
    },
    {
      id: 'alarms',
      title: 'Addressable & Conventional Fire Alarm Panels',
      category: 'IS 2189 Walkthrough',
      specs: '4-8 Loop Panels · Smoke/Heat Detectors · MCPs & Sounders',
      building: 'Sample Walkthrough: Multi-Tower Housing Society (RWA)',
      auditDate: 'Monthly Loop Walkthrough & Standby Power Check',
      reading: 'Loops Normal · 27.2V Standby',
      description:
        'Tracks panel health, battery voltage, and open floor faults so agency supervisors can schedule repairs before Form B windows.',
    },
  ];

  const handleOpenLightbox = (index: number) => {
    setActiveImageIndex(index);
    setLightboxOpen(true);
  };

  const walkthroughScenarios = [
    {
      title: 'Multi-Site Fire-Safety AMC Agency (10 to 30 Technicians)',
      type: 'Product Walkthrough · Agency Operations',
      portfolio: 'Societies, Offices & Factories',
      challenge:
        'Agencies running on WhatsApp groups and Excel sheets lose track of overdue cylinders, cannot prove a technician visited a basement pump room, and spend weekends assembling inspection reports.',
      solution:
        'Technicians log floor checklists and GPS-stamped photos offline in VigilAMC Field. Completed visits sync to the office dashboard, trigger repair quotes for flagged defects, and compile A4 inspection reports on your letterhead.',
      workflowSteps: [
        'Import existing building and extinguisher Excel sheets into one register',
        'Capture offline basement checklists with GPS coordinates and Asset Tag IDs',
        'Flag underweight CO2 cylinders or leaking valves straight onto a GST repair quote',
        'Track 30-, 15-, and 7-day refilling, HPT, and AMC renewal due dates on one desk',
      ],
    },
    {
      title: 'State Licensed Fire Agency Preparing January & July Form B Filings',
      type: 'Product Walkthrough · Biannual Compliance Prep',
      portfolio: 'Multi-Tower RWA & Commercial Portfolios',
      challenge:
        'Discovering dead diesel pump batteries, expired hydro-tests, or missing floor checks in the final week before January or July Form B filings stalls client sign-off and delays AMC billing.',
      solution:
        'Monthly rounds stay tied to each Asset Tag ID across the six-month cycle. Your operations manager exports the inspection file from GPS visits, and your licensed representative signs and stamps the filing.',
      workflowSteps: [
        'Spot overdue and due-soon assets per building before filing month arrives',
        'Keep every defect photo, voice remark, and repair closure in one unit timeline',
        'Share live building status and timestamped delivery receipts via the Client Portal (Pro and Advanced)',
        'Prepare clean A4 inspection schedules ready for licensed agency signature and stamp',
      ],
    },
  ];

  return (
    <div className="w-full bg-white text-[#1C1917]">
      {/* Page Header */}
      <section className="bg-gradient-to-b from-[#FFF8F2] to-white py-16 sm:py-20 px-4 sm:px-6 lg:px-8 border-b border-[#FED7AA]/60">
        <div className="max-w-4xl mx-auto text-center">
          <span className="inline-flex items-center gap-1.5 text-xs uppercase font-extrabold tracking-widest text-[#C2410C] bg-white px-3.5 py-1.5 rounded-full border border-[#FED7AA] shadow-xs">
            Product Walkthroughs · Not Customer Case Studies
          </span>
          <h1 className="text-3xl sm:text-5xl font-black text-[#1C1917] tracking-tight mt-4 text-balance">
            How fire-safety agencies run inspections in VigilAMC
          </h1>
          <p className="mt-4 text-base sm:text-lg text-[#44403C] leading-relaxed max-w-2xl mx-auto">
            These are product walkthroughs built around real Indian fire-safety AMC workflows, not named customer case studies or a client list.
          </p>

          <div className="mt-6 max-w-2xl mx-auto p-3.5 rounded-2xl bg-[#FFF0E6] border border-[#FED7AA] text-xs text-[#44403C] flex items-start gap-2.5 text-left">
            <Info className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <strong className="text-[#1C1917]">Transparency note:</strong> The scenarios below illustrate standard IS 2190, IS 2189, and NBC 2016 Part 4 workflows inside VigilAMC. Want to test it on your own Excel register? Book a 15-minute walkthrough.
            </span>
          </div>
        </div>
      </section>

      {/* Inspection Protocol Walkthrough Cards (FIRE Light Brand) */}
      <section className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {galleryImages.map((img, idx) => (
            <button
              key={img.id}
              type="button"
              onClick={() => handleOpenLightbox(idx)}
              className="text-left rounded-2xl overflow-hidden group cursor-pointer bg-white transition-all hover:-translate-y-1 border border-[#FED7AA] shadow-sm hover:shadow-md flex flex-col justify-between focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#EA580C]"
            >
              <div className="p-5 bg-[#FFF8F2] border-b border-[#FED7AA]/70">
                <div className="flex items-center justify-between text-[10px] font-mono text-[#9A3412] pb-2 border-b border-[#FED7AA]/70 gap-2">
                  <span className="truncate font-bold">{img.category}</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] font-bold shrink-0">
                    {img.reading}
                  </span>
                </div>

                <div className="pt-3.5 pb-2">
                  <div className="w-10 h-10 rounded-xl bg-white border border-[#FED7AA] flex items-center justify-center mb-3 shadow-2xs group-hover:scale-105 transition-transform">
                    {idx === 0 && <Flame className="w-5 h-5 text-[#EA580C]" />}
                    {idx === 1 && <Gauge className="w-5 h-5 text-[#C2410C]" />}
                    {idx === 2 && <Activity className="w-5 h-5 text-[#059669]" />}
                    {idx === 3 && <BellRing className="w-5 h-5 text-[#D97706]" />}
                  </div>
                  <h2 className="font-bold text-sm text-[#1C1917] group-hover:text-[#C2410C] transition-colors">
                    {img.title}
                  </h2>
                  <p className="text-[11px] text-[#57534E] font-mono mt-1 line-clamp-2">
                    {img.specs}
                  </p>
                </div>

                <div className="flex items-center justify-between text-[10px] text-[#57534E] pt-2 border-t border-[#FED7AA]/60 font-mono">
                  <span>GPS · Time · Photo</span>
                  <span className="text-[#C2410C] font-bold group-hover:underline">Inspect &rarr;</span>
                </div>
              </div>

              <div className="p-5 flex-1 flex flex-col justify-between bg-white">
                <p className="text-xs text-[#44403C] leading-relaxed">{img.description}</p>
                <div className="mt-4 pt-3 border-t border-[#E7E5E4] flex items-center justify-between text-[11px] gap-2">
                  <span className="text-[#047857] font-bold flex items-center gap-1 shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Walkthrough
                  </span>
                  <span className="text-[#57534E] truncate">{img.auditDate}</span>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Agency Workflow Walkthroughs */}
      <section className="py-16 sm:py-20 px-4 sm:px-6 lg:px-8 bg-[#FFF8F2] border-t border-[#FED7AA]/60">
        <div className="max-w-5xl mx-auto space-y-10">
          <div className="text-center max-w-2xl mx-auto">
            <span className="text-xs uppercase font-extrabold tracking-widest text-[#C2410C] bg-white px-3.5 py-1.5 rounded-full border border-[#FED7AA]">
              Agency Walkthrough Scenarios
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1C1917] mt-3">
              Example agency workflows from Excel to signed report
            </h2>
            <p className="text-sm text-[#44403C] mt-2">
              Each walkthrough shows how VigilAMC connects field technicians, the office desk, and the building manager.
            </p>
          </div>

          {walkthroughScenarios.map((item) => (
            <div
              key={item.title}
              className="p-7 sm:p-10 bg-white border border-[#FED7AA] rounded-3xl shadow-sm"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-[#E7E5E4] gap-3">
                <div>
                  <span className="text-xs uppercase font-extrabold tracking-wider text-[#C2410C]">
                    {item.type}
                  </span>
                  <h3 className="text-xl sm:text-2xl font-black text-[#1C1917] mt-1">
                    {item.title}
                  </h3>
                </div>
                <span className="px-3.5 py-1.5 rounded-full bg-[#FFF8F2] text-[#C2410C] text-xs font-bold border border-[#FED7AA] self-start sm:self-auto shrink-0">
                  {item.portfolio}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 my-6 text-sm">
                <div className="space-y-1.5">
                  <h4 className="font-bold text-[#1C1917] uppercase tracking-wider text-xs">
                    Typical Bottleneck
                  </h4>
                  <p className="text-[#44403C] leading-relaxed">{item.challenge}</p>
                </div>
                <div className="space-y-1.5">
                  <h4 className="font-bold text-[#1C1917] uppercase tracking-wider text-xs">
                    How VigilAMC Handles It
                  </h4>
                  <p className="text-[#44403C] leading-relaxed">{item.solution}</p>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-[#FFF8F2] border border-[#FED7AA]/80">
                <h4 className="font-bold text-[#1C1917] uppercase tracking-wider text-xs mb-3">
                  Steps in this walkthrough
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm text-[#1C1917]">
                  {item.workflowSteps.map((step) => (
                    <div key={step} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                      <span>{step}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}

          {/* Bottom CTA */}
          <div className="rounded-3xl bg-white border border-[#FED7AA] p-7 sm:p-10 text-center space-y-4 shadow-sm">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1C1917]">
              See the walkthrough on your own building register.
            </h2>
            <p className="text-sm sm:text-base text-[#44403C] max-w-xl mx-auto">
              Bring one building&apos;s Excel sheet to a 15-minute call. We map the columns live and show you the A4 inspection report.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-4">
              <Link
                href="/contact"
                className="btn-flame min-h-[48px] px-7 py-3 rounded-xl text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-md"
              >
                <span>Book a 15-min walkthrough</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                href="/sample-report"
                className="text-sm font-semibold text-[#C2410C] hover:text-[#9A3412] underline underline-offset-4"
              >
                Open the sample report
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Lightbox Component */}
      <ImageLightbox
        images={galleryImages}
        initialIndex={activeImageIndex}
        isOpen={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
      />
    </div>
  );
}
