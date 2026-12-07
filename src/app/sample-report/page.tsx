'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import EmberLine from '@/components/home/EmberLine';
import {
  Printer,
  ArrowLeft,
  ShieldCheck,
  AlertCircle,
  Camera,
  MapPin,
  AlertTriangle,
  Receipt,
  Gauge,
  FileText,
} from 'lucide-react';

export default function SampleReportPage() {
  const [downloading, setDownloading] = useState(false);

  const handlePrint = () => {
    setDownloading(true);
    setTimeout(() => {
      window.print();
      setDownloading(false);
    }, 150);
  };

  const sampleEquipments = [
    {
      id: 'eq-1',
      assetTag: 'VIGIL-DP-0101',
      type: 'ABC Dry Powder',
      capacity: '6 KG (Stored Pressure)',
      location: 'Ground Floor Reception Lobby',
      gps: '28.4595° N, 77.0266° E',
      time: '15 Jan 2026, 10:15 AM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: '14 Jan 2027',
      hydroDueDate: 'Nov 2028',
      result: 'PASS',
      pressureBar: '14.2 Bar (Green Zone)',
      defectNote: null,
    },
    {
      id: 'eq-2',
      assetTag: 'VIGIL-CO-0102',
      type: 'Carbon Dioxide (CO2)',
      capacity: '4.5 KG High-Pressure',
      location: 'Ground Floor Server & UPS Room',
      gps: '28.4594° N, 77.0268° E',
      time: '15 Jan 2026, 10:28 AM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: 'IMMEDIATE',
      hydroDueDate: 'Dec 2027',
      result: 'DEFECT',
      pressureBar: 'Tare 10.20kg / Full 14.70kg / Measured 14.00kg',
      defectNote:
        'Net Gas: 3.80kg vs 4.50kg. Loss: -0.70kg (-15.5% > 10% IS 2190 limit). Refill quoted.',
    },
    {
      id: 'eq-3',
      assetTag: 'VIGIL-HY-0103',
      type: 'Single Landing Valve Hydrant',
      capacity: '63mm Gunmetal IS 5290',
      location: '1st Floor North Staircase Riser',
      gps: '28.4596° N, 77.0265° E',
      time: '15 Jan 2026, 10:45 AM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: 'IMMEDIATE',
      hydroDueDate: 'Annually Tested',
      result: 'DEFECT',
      pressureBar: 'Static 7.0 Bar / Leak @ 5.2 Bar',
      defectNote:
        'Gland rubber flange washer leaking under pressure. Replacement washer quoted.',
    },
    {
      id: 'eq-4',
      assetTag: 'VIGIL-HR-0104',
      type: 'First-Aid Hose Reel Drum',
      capacity: '30m x 20mm Braided Hose',
      location: '1st Floor Passenger Lift Corridor',
      gps: '28.4595° N, 77.0267° E',
      time: '15 Jan 2026, 10:52 AM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: '14 Jul 2026',
      hydroDueDate: 'Operational',
      result: 'PASS',
      pressureBar: 'Jet Flow & Shut-Off Verified',
      defectNote: null,
    },
    {
      id: 'eq-5',
      assetTag: 'VIGIL-DP-0105',
      type: 'ABC Dry Powder',
      capacity: '6 KG (Stored Pressure)',
      location: '2nd Floor Open Office Workstations',
      gps: '28.4597° N, 77.0266° E',
      time: '15 Jan 2026, 11:05 AM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: '14 Jan 2027',
      hydroDueDate: 'Nov 2028',
      result: 'PASS',
      pressureBar: '14.0 Bar (Green Zone)',
      defectNote: null,
    },
    {
      id: 'eq-6',
      assetTag: 'VIGIL-WM-0106',
      type: 'Water Mist / Clean Agent',
      capacity: '9 Litre Stainless Steel',
      location: '2nd Floor Executive Boardroom',
      gps: '28.4596° N, 77.0268° E',
      time: '15 Jan 2026, 11:18 AM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: '14 Jan 2027',
      hydroDueDate: 'Oct 2029',
      result: 'PASS',
      pressureBar: '13.8 Bar Normal',
      defectNote: null,
    },
    {
      id: 'eq-7',
      assetTag: 'VIGIL-CA-0107',
      type: 'Clean Agent FE-36',
      capacity: '4 KG Ceiling/Wall Mounted',
      location: '3rd Floor Core Network Switch Room',
      gps: '28.4598° N, 77.0265° E',
      time: '15 Jan 2026, 11:30 AM',
      lastServiceDate: '12 Feb 2025',
      nextDueDate: '12 Feb 2026',
      hydroDueDate: 'Feb 2028',
      result: 'DUE_SOON',
      pressureBar: '13.5 Bar (Refill Due <30d)',
      defectNote:
        'Annual refilling due within 28 days. Included on batch refill quote.',
    },
    {
      id: 'eq-8',
      assetTag: 'VIGIL-AP-0108',
      type: 'Addressable Fire Alarm Panel',
      capacity: '4 Loop / 508 Address Points',
      location: 'Ground Security Control Desk',
      gps: '28.4594° N, 77.0264° E',
      time: '15 Jan 2026, 11:45 AM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: '14 Apr 2026',
      hydroDueDate: 'Quarterly Loop Test',
      result: 'PASS',
      pressureBar: 'Loop 1-4 Normal · Float 27.2V',
      defectNote: null,
    },
    {
      id: 'eq-9',
      assetTag: 'VIGIL-PM-0109',
      type: 'Main Electric Fire Pump',
      capacity: '2280 LPM @ 7.0 Bar Head',
      location: 'Basement Sub-Level 2 Pump House',
      gps: '28.4592° N, 77.0262° E',
      time: '15 Jan 2026, 12:10 PM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: '14 Feb 2026',
      hydroDueDate: 'Monthly Auto-Start Run',
      result: 'PASS',
      pressureBar: 'Cut-Out 7.0 Bar / Cut-In 5.5 Bar',
      defectNote: null,
    },
    {
      id: 'eq-10',
      assetTag: 'VIGIL-PD-0110',
      type: 'Diesel Standby Fire Pump',
      capacity: '2280 LPM @ 7.0 Bar Head',
      location: 'Basement Sub-Level 2 Pump House',
      gps: '28.4592° N, 77.0263° E',
      time: '15 Jan 2026, 12:25 PM',
      lastServiceDate: '15 Jan 2026',
      nextDueDate: '14 Feb 2026',
      hydroDueDate: 'Monthly Auto-Start Run',
      result: 'PASS',
      pressureBar: 'Battery 25.4V · Diesel Tank 88%',
      defectNote: null,
    },
  ];

  return (
    <div className="relative min-h-screen bg-[#FFF8F2] py-6 sm:py-8 px-4 sm:px-6 lg:px-8 text-[#1C1917] print:bg-white print:p-0">
      <div className="no-print">
        <EmberLine />
      </div>

      {/* Top Action Bar (Hidden when printing) */}
      <div className="max-w-4xl mx-auto mb-6 no-print space-y-4">
        <div
          data-testid="sample-report-glass-bar"
          className="glass-panel-dense flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl"
        >
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#44403C] hover:text-[#C2410C] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to VigilAMC Home</span>
          </Link>

          {/* Unified Format Badge matching the PDF title */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FFF8F2] border border-[#FED7AA] text-xs font-bold text-[#9A3412]">
            <FileText className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
            <span>NBC 2016 Part 4 &amp; IS 2190:2024 Sample Report</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              disabled={downloading}
              data-testid="sample-report-print-btn"
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#C2410C] hover:bg-[#9A3412] text-white text-xs font-bold shadow-md transition-all active:scale-[0.98] cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>{downloading ? 'Preparing PDF...' : 'Download / Save as A4 PDF'}</span>
            </button>
          </div>
        </div>

        {/* Honest Transparency Banner (no "official client certificates" claim) */}
        <div className="p-4 rounded-xl bg-[#FFF0E6] border border-[#FED7AA] text-[#1C1917] text-xs flex items-start gap-3 leading-relaxed">
          <AlertCircle className="w-5 h-5 text-[#C2410C] shrink-0 mt-0.5" />
          <div>
            <strong className="font-bold">Sample Inspection Deliverable:</strong>
            <p className="mt-0.5 text-[#44403C] text-[12px]">
              This sample shows how VigilAMC compiles GPS readings, timestamped field photos, IS 2190 defect flags, and an itemized GST repair quote from an inspection visit. Click &ldquo;Download / Save as A4 PDF&rdquo; above to save or print a clean A4 copy. VigilAMC prepares the file from your inspection records. It is not a fire NOC. Your licensed agency signs and stamps it.
            </p>
          </div>
        </div>
      </div>

      {/* Printable A4 Compliance Document Layout */}
      <div className="sample-report-doc max-w-4xl mx-auto bg-white border border-slate-300 rounded-2xl shadow-xl p-6 sm:p-10 text-slate-900">
        {/* AMC Company Letterhead Header */}
        <div className="border-b-2 border-slate-900 pb-4 mb-4 print-avoid-break">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <div className="text-lg sm:text-2xl font-black tracking-tight text-slate-900">
                Apex Fire Protection &amp; Safety Engineers Pvt. Ltd.
              </div>
              <p className="text-xs font-semibold text-slate-700 mt-0.5">
                Fire Protection &amp; AMC Maintenance Agency &bull; License:{' '}
                <strong className="font-mono">DL/FIRE/LIC/SAMPLE</strong> (Sample License)
              </p>
              <p className="text-[11px] text-slate-600 mt-1 max-w-lg">
                Plot 18, Commercial Tech Zone, Okhla Phase III, New Delhi 110020 &bull; Sample Contact: +91 98100 00000 &bull; service@apexfireengineers.example
              </p>
            </div>

            <div className="text-left sm:text-right shrink-0">
              <span className="font-mono text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-1 rounded border border-slate-200 inline-block">
                Ref: VIGIL-SAMPLE/2026/042
              </span>
              <div className="text-[11px] text-slate-600 mt-1">
                Inspection Date: <strong>15 Jan 2026</strong>
              </div>
              <div className="text-[11px] text-slate-600">
                Filing Cycle: <strong>Jan 2026 to Jun 2026 (Biannual Period 01)</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Unified Document Title (matches on-screen badge and PDF print title) */}
        <div className="text-center py-2 mb-4 print-avoid-break">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500 block mb-0.5">
            [ Pan-India Model · National Building Code of India 2016 Part 4 &amp; IS 2190:2024 ]
          </span>
          <h1 className="text-lg sm:text-xl font-black uppercase tracking-tight text-slate-900">
            FIRE SAFETY INSPECTION &amp; COMPLIANCE REPORT
          </h1>
          <p className="text-xs text-slate-600 font-medium uppercase mt-0.5">
            Equipment Inspection Schedule, GPS Photo Annexure &amp; GST Defect Quote (Sample Document)
          </p>
        </div>

        {/* Building & Client Meta Details */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 mb-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs print-avoid-break">
          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Client Facility / Premise:
            </span>
            <div className="font-bold text-sm text-slate-900">Apex Business Towers (Tower B)</div>
            <div className="text-slate-600">
              Plot 14, Commercial Tech Park, Sector 24, Sample City, India 110001
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Occupancy: Group E (Business / IT Complex, B2+G+14 Floors)
            </div>
          </div>

          <div>
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Client Authorized Representative:
            </span>
            <div className="font-semibold text-slate-800">
              Apex Tech Park Facility Management Services
            </div>
            <div className="text-slate-600">Mr. R. K. Sharma (Head of Facility Operations)</div>
            <div className="text-[11px] text-slate-500 mt-1">
              facilities@apextechpark.example &bull; Sample Contact: +91 98200 00000
            </div>
          </div>
        </div>

        {/* Audit KPI Status Bar */}
        <div className="p-3.5 rounded-xl border mb-5 flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-50 border-slate-300 print-avoid-break">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg flex items-center justify-center font-black text-white shrink-0 bg-[#9A3412]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs sm:text-sm font-black uppercase tracking-wide text-slate-900">
                Physical Inspection &amp; Pressure Verification Summary
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                10 units verified on site with GPS coordinates, pressure/weight readings, and defect quote.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 text-[11px]">
            <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 font-bold">
              7 Pass
            </span>
            <span className="px-2.5 py-1 rounded bg-amber-100 text-amber-800 font-bold">
              1 Due Soon
            </span>
            <span className="px-2.5 py-1 rounded bg-red-100 text-red-800 font-bold">
              2 Defects Quoted
            </span>
          </div>
        </div>

        {/* Equipment Schedule Table (10 items — fixed print widths, no row splitting, no Result clipping) */}
        <div className="space-y-2 mb-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-black uppercase tracking-wider text-slate-800">
              Schedule of Fire Safety Equipment &amp; Inspection Dates
            </h2>
            <span className="text-[11px] text-slate-500 font-medium">
              IS 2190:2024 &amp; NBC 2016 Part 4
            </span>
          </div>

          <div className="sample-report-table-wrap border border-slate-300 rounded-lg overflow-x-auto">
            <table className="sample-report-table w-full text-left text-xs border-collapse">
              <colgroup>
                <col className="w-[5%]" />
                <col className="w-[14%]" />
                <col className="w-[17%]" />
                <col className="w-[20%]" />
                <col className="w-[24%]" />
                <col className="w-[10%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead className="bg-slate-100 text-slate-700 uppercase text-[10px] font-bold border-b border-slate-300">
                <tr>
                  <th className="py-2 px-2 border-r border-slate-300 text-center">#</th>
                  <th className="py-2 px-2 border-r border-slate-300">Asset Tag</th>
                  <th className="py-2 px-2 border-r border-slate-300">Equipment Type</th>
                  <th className="py-2 px-2 border-r border-slate-300">Floor &amp; GPS</th>
                  <th className="py-2 px-2 border-r border-slate-300">Test Reading</th>
                  <th className="py-2 px-2 border-r border-slate-300">Next Due</th>
                  <th className="py-2 px-2 text-center">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {sampleEquipments.map((eq, index) => (
                  <tr key={eq.id} className="hover:bg-slate-50 text-[11px] print-avoid-break">
                    <td className="py-2 px-2 text-slate-500 border-r border-slate-200 text-center font-mono">
                      {index + 1}
                    </td>
                    <td className="py-2 px-2 font-mono font-bold text-slate-900 border-r border-slate-200">
                      {eq.assetTag}
                    </td>
                    <td className="py-2 px-2 font-semibold text-slate-800 border-r border-slate-200">
                      <div>{eq.type}</div>
                      <div className="text-[10px] text-slate-500 font-normal">{eq.capacity}</div>
                    </td>
                    <td className="py-2 px-2 text-slate-600 border-r border-slate-200">
                      <div className="font-medium text-slate-800">{eq.location}</div>
                      <div className="text-[10px] text-slate-600 font-mono flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-[#C2410C] shrink-0" />
                        <span>{eq.gps}</span>
                      </div>
                    </td>
                    <td className="py-2 px-2 text-slate-700 border-r border-slate-200">
                      <div className="font-mono text-[10px] font-semibold">{eq.pressureBar}</div>
                      {eq.defectNote && (
                        <div className="text-[10px] text-red-700 font-sans mt-0.5 leading-snug">
                          {eq.defectNote}
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-2 text-slate-700 border-r border-slate-200 font-mono text-[10px]">
                      {eq.nextDueDate}
                    </td>
                    <td className="py-2 px-2 text-center">
                      {eq.result === 'PASS' && (
                        <span className="inline-block font-bold text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                          PASS
                        </span>
                      )}
                      {eq.result === 'DUE_SOON' && (
                        <span className="inline-block font-bold text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300">
                          DUE &lt;30d
                        </span>
                      )}
                      {eq.result === 'DEFECT' && (
                        <span className="inline-block font-bold text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-300">
                          DEFECT
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Visual Photo Evidence Annexure Section */}
        <div className="mb-6 pt-4 border-t border-slate-200 print-avoid-break">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <Camera className="w-4 h-4 text-[#C2410C]" />
              <span>Annexure 1: Field Photographic Evidence &amp; GPS Time-Stamps</span>
            </h3>
            <span className="text-[11px] text-slate-500 font-mono">3 Sample Captures</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Card 1: CO2 Underweight Defect */}
            <div className="border border-red-300 rounded-xl bg-red-50/40 p-3 space-y-2 print-avoid-break">
              <div className="flex items-center justify-between text-[10px] font-mono border-b border-red-200 pb-1.5">
                <span className="font-bold text-red-700">VIGIL-CO-0102</span>
                <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-bold">DEFECT</span>
              </div>
              <div className="min-h-[96px] rounded-lg bg-[#FFF8F2] text-[#1C1917] flex flex-col items-center justify-center p-2.5 text-center border border-[#FED7AA]">
                <Gauge className="w-5 h-5 text-[#DC2626] mb-1" />
                <span className="text-[9px] font-mono font-bold text-[#9A3412]">
                  DIGITAL SCALE CHECK
                </span>
                <span className="text-xs font-black font-mono text-[#DC2626] mt-0.5">
                  14.00 KG GROSS
                </span>
                <span className="text-[9px] text-[#44403C]">
                  Tare 10.20kg · Net 3.80kg (-15.5%)
                </span>
                <span className="text-[8px] font-mono text-[#57534E] mt-1">
                  15/01/26 · 10:28 AM
                </span>
              </div>
              <div className="text-[10px] text-slate-700 space-y-0.5">
                <p>
                  <strong>Location:</strong> Server Room (GF)
                </p>
                <p className="font-mono text-[9px] text-slate-500">
                  GPS: 28.4594° N, 77.0268° E
                </p>
                <p className="text-red-700 font-semibold text-[10px]">
                  Loss -15.5% (&gt;10% IS 2190) · Refill Required
                </p>
              </div>
            </div>

            {/* Card 2: Hydrant Landing Valve Washer Leak */}
            <div className="border border-red-300 rounded-xl bg-red-50/40 p-3 space-y-2 print-avoid-break">
              <div className="flex items-center justify-between text-[10px] font-mono border-b border-red-200 pb-1.5">
                <span className="font-bold text-red-700">VIGIL-HY-0103</span>
                <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-800 font-bold">DEFECT</span>
              </div>
              <div className="min-h-[96px] rounded-lg bg-[#FFF8F2] text-[#1C1917] flex flex-col items-center justify-center p-2.5 text-center border border-[#FED7AA]">
                <AlertTriangle className="w-5 h-5 text-[#D97706] mb-1" />
                <span className="text-[9px] font-mono font-bold text-[#9A3412]">
                  HYDRANT LEAKAGE CHECK
                </span>
                <span className="text-xs font-black font-mono text-[#B45309] mt-0.5">
                  5.2 BAR PRESSURE
                </span>
                <span className="text-[9px] text-[#44403C]">
                  Flange Washer Seepage Detected
                </span>
                <span className="text-[8px] font-mono text-[#57534E] mt-1">
                  15/01/26 · 10:45 AM
                </span>
              </div>
              <div className="text-[10px] text-slate-700 space-y-0.5">
                <p>
                  <strong>Location:</strong> 1st Floor North Staircase
                </p>
                <p className="font-mono text-[9px] text-slate-500">
                  GPS: 28.4596° N, 77.0265° E
                </p>
                <p className="text-red-700 font-semibold text-[10px]">
                  Washer Worn · Replacement Quoted
                </p>
              </div>
            </div>

            {/* Card 3: Main Fire Pump Cut-Out Check */}
            <div className="border border-emerald-300 rounded-xl bg-emerald-50/40 p-3 space-y-2 print-avoid-break">
              <div className="flex items-center justify-between text-[10px] font-mono border-b border-emerald-200 pb-1.5">
                <span className="font-bold text-emerald-800">VIGIL-PM-0109</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                  PASS
                </span>
              </div>
              <div className="min-h-[96px] rounded-lg bg-[#ECFDF5] text-[#1C1917] flex flex-col items-center justify-center p-2.5 text-center border border-emerald-200">
                <Gauge className="w-5 h-5 text-[#059669] mb-1" />
                <span className="text-[9px] font-mono font-bold text-[#065F46]">
                  MAIN PUMP AUTO-START
                </span>
                <span className="text-xs font-black font-mono text-[#047857] mt-0.5">
                  7.0 BAR PRESSURE
                </span>
                <span className="text-[9px] text-[#44403C]">
                  Cut-In 5.5 Bar / Cut-Out 7.0 Bar
                </span>
                <span className="text-[8px] font-mono text-[#57534E] mt-1">
                  15/01/26 · 12:10 PM
                </span>
              </div>
              <div className="text-[10px] text-slate-700 space-y-0.5">
                <p>
                  <strong>Location:</strong> Pump Room Sub-Level 2
                </p>
                <p className="font-mono text-[9px] text-slate-500">
                  GPS: 28.4592° N, 77.0262° E
                </p>
                <p className="text-emerald-700 font-semibold text-[10px]">
                  Operational · Verified
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Actionable Defect Remediation & Refill Estimate Table */}
        <div className="mb-6 pt-4 border-t border-slate-200 print-avoid-break">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-[#C2410C]" />
              <span>Annexure 2: GST Defect Repair &amp; Refill Quote</span>
            </h3>
            <span className="text-[11px] text-slate-500 font-mono">
              Quote Ref: EST-2026-APEX-042
            </span>
          </div>

          <p className="text-[11px] text-slate-600 mb-3">
            The parts and refills below match the flagged items in the inspection table. Facility head sign-off approves the repair job.
          </p>

          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-slate-100 text-slate-700 uppercase text-[10px] font-bold border-b border-slate-300">
                <tr>
                  <th className="py-2 px-3 border-r border-slate-300">Item Description</th>
                  <th className="py-2 px-2.5 border-r border-slate-300 text-center">Asset Tag</th>
                  <th className="py-2 px-2.5 border-r border-slate-300 text-center">Qty</th>
                  <th className="py-2 px-3 border-r border-slate-300 text-right">Unit Rate (₹)</th>
                  <th className="py-2 px-3 text-right">Subtotal (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-[11px]">
                <tr className="print-avoid-break">
                  <td className="py-2 px-3 font-semibold text-slate-800 border-r border-slate-200">
                    4.5kg CO2 Gas Refill (IS 2878) + Safety Pin &amp; Tamper Seal
                  </td>
                  <td className="py-2 px-2.5 font-mono text-center border-r border-slate-200 whitespace-nowrap">
                    VIGIL-CO-0102
                  </td>
                  <td className="py-2 px-2.5 text-center border-r border-slate-200 font-mono">1</td>
                  <td className="py-2 px-3 text-right border-r border-slate-200 font-mono">
                    ₹1,450.00
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                    ₹1,450.00
                  </td>
                </tr>
                <tr className="print-avoid-break">
                  <td className="py-2 px-3 font-semibold text-slate-800 border-r border-slate-200">
                    63mm Gunmetal Landing Valve Rubber Flange Washer &amp; Gland Repacking
                  </td>
                  <td className="py-2 px-2.5 font-mono text-center border-r border-slate-200 whitespace-nowrap">
                    VIGIL-HY-0103
                  </td>
                  <td className="py-2 px-2.5 text-center border-r border-slate-200 font-mono">1</td>
                  <td className="py-2 px-3 text-right border-r border-slate-200 font-mono">
                    ₹680.00
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                    ₹680.00
                  </td>
                </tr>
                <tr className="print-avoid-break">
                  <td className="py-2 px-3 font-semibold text-slate-800 border-r border-slate-200">
                    4kg Clean Agent FE-36 Annual Refilling &amp; Leak Test
                  </td>
                  <td className="py-2 px-2.5 font-mono text-center border-r border-slate-200 whitespace-nowrap">
                    VIGIL-CA-0107
                  </td>
                  <td className="py-2 px-2.5 text-center border-r border-slate-200 font-mono">1</td>
                  <td className="py-2 px-3 text-right border-r border-slate-200 font-mono">
                    ₹2,400.00
                  </td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-slate-900">
                    ₹2,400.00
                  </td>
                </tr>
                <tr className="bg-slate-50 font-bold">
                  <td colSpan={4} className="py-2 px-3 text-right border-r border-slate-200 text-slate-700">
                    Net Estimate (Excl. 18% GST):
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-slate-900">₹4,530.00</td>
                </tr>
                <tr className="bg-slate-50 font-bold border-t border-slate-300">
                  <td colSpan={4} className="py-2 px-3 text-right border-r border-slate-200 text-[#9A3412]">
                    Total Including 18% GST (CGST 9% + SGST 9%):
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-[#9A3412] text-xs">
                    ₹5,345.40
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Dual Signoff Block: Client Approval + Licensed Agency Stamp */}
        <div className="pt-5 border-t-2 border-slate-900 grid grid-cols-1 sm:grid-cols-2 gap-6 print-avoid-break">
          {/* Client Facility Approval */}
          <div className="border border-slate-300 rounded-xl p-4 space-y-2.5 bg-slate-50">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              1. Client Facility Manager Authorization:
            </span>
            <p className="text-[11px] text-slate-600 leading-snug">
              I acknowledge the inspection readings and approve the itemized GST repair and refill quote in Annexure 2.
            </p>
            <div className="pt-3 border-t border-slate-200 space-y-0.5">
              <div className="h-8 flex items-end">
                <span className="font-serif italic text-sm font-bold text-slate-700">
                  R. K. Sharma
                </span>
              </div>
              <div className="font-bold text-xs text-slate-900">
                Authorized Signatory &bull; Facility Operations
              </div>
              <div className="text-[10px] text-slate-500">
                For Apex Tech Park Facility Management Services
              </div>
              <div className="text-[10px] text-slate-400 font-mono">Date: 16 Jan 2026</div>
            </div>
          </div>

          {/* Licensed Agency Certification Stamp */}
          <div className="border border-slate-300 rounded-xl p-4 space-y-2.5 bg-slate-50">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
              2. Licensed Fire Agency Seal &amp; Declaration:
            </span>
            <p className="text-[11px] text-slate-600 leading-snug">
              Certified that the fire-fighting installations listed above have been physically inspected and recorded against NBC 2016 Part 4 and IS 2190:2024 checks.
            </p>
            <div className="pt-3 border-t border-slate-200 space-y-0.5">
              <div className="h-8 flex items-end">
                <span className="font-serif italic text-sm font-bold text-slate-700">
                  V. P. Deshmukh
                </span>
              </div>
              <div className="font-bold text-xs text-slate-900">
                Licensed Agency Representative (Sample)
              </div>
              <div className="text-[10px] text-slate-600">
                For <strong>Apex Fire Protection &amp; Safety Engineers Pvt. Ltd.</strong>
              </div>
              <div className="text-[10px] text-slate-600 font-mono">
                Agency License: <strong>DL/FIRE/LIC/SAMPLE (Sample License)</strong>
              </div>
            </div>
          </div>
        </div>

        {/* Regulatory Disclaimer Notice */}
        <div className="mt-6 pt-4 border-t border-slate-200 text-[10px] text-slate-500 text-center leading-relaxed print-avoid-break">
          <p>
            <strong>LEGAL NOTICE &amp; COMPLIANCE DISCLAIMER:</strong> This document is generated using the VigilAMC software platform based on equipment registration, inspection records, maintenance inputs and photographic evidence entered by the servicing agency and/or authorized system users. VigilAMC is a fire safety inspection and maintenance management software platform and is not a government authority, fire service department, statutory licensing body or government certification agency. Unless explicitly issued or endorsed by the competent statutory authority under applicable law, this report does not constitute a Government Fire Safety Certificate, Fire NOC, statutory license or official government approval. Compliance determinations, statutory submissions and regulatory certifications remain subject to applicable central, state and local fire safety laws, rules, building codes and inspection by the competent authority.
          </p>
        </div>
      </div>

      {/* Bottom Agency CTA (Hidden when printing) */}
      <div className="max-w-4xl mx-auto mt-6 no-print flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-2xl bg-white border border-[#FED7AA] shadow-sm">
        <div>
          <p className="text-sm font-bold text-[#1C1917]">
            Want this report generated on your agency letterhead?
          </p>
          <p className="text-xs text-[#44403C] mt-0.5">
            Bring one building&apos;s Excel register to a 15-minute walkthrough. We map the columns on the call.
          </p>
        </div>
        <div className="flex items-center gap-4 shrink-0">
          <Link
            href="/contact"
            className="btn-flame min-h-[44px] px-5 py-2.5 rounded-xl text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-sm"
          >
            <span>Book a 15-min walkthrough</span>
          </Link>
          <Link
            href="/login?mode=signup"
            className="text-xs font-semibold text-[#C2410C] hover:text-[#9A3412] underline underline-offset-4"
          >
            Start free testing
          </Link>
        </div>
      </div>
    </div>
  );
}
