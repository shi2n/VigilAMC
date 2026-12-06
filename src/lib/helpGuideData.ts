export interface HelpScreenshot {
  src: string;
  alt: string;
  caption: string;
  orientation: 'desktop' | 'mobile';
}

export interface HelpAccordionItem {
  id: string;
  section: 'agency-admin' | 'technician' | 'troubleshooting';
  title: string;
  badge: string;
  settingPath: string;
  summary: string;
  details: string[];
  tip?: string;
  keywords: string[];
  screenshot: HelpScreenshot;
}

export interface WorkflowStep {
  stepNumber: string;
  role: string;
  title: string;
  description: string;
  highlights: string[];
  screenshot: HelpScreenshot;
}

export const AGENCY_ADMIN_ITEMS: HelpAccordionItem[] = [
  {
    id: 'admin-profile-branding',
    section: 'agency-admin',
    title: 'Agency Profile & Branding',
    badge: 'Identity & Reports',
    settingPath: 'Dashboard -> Settings -> Profile',
    summary:
      'Set your agency name, logo, authorized signatory, support contact, and operating hours so every report, invoice, and SLA timer stays accurate.',
    details: [
      'Agency Name, License Number, and Registered Address appear on Form-B and Annex B compliance certificates, client portals, and service invoices.',
      'Uploading your Agency Logo (PNG or JPEG) and Signatory Signature replaces the default header on printed building reports while keeping statutory IS 2190 clauses intact.',
      'Support Contact details (emergency dispatch phone and official service email) print on client-facing headers and receive automated dispatch replies.',
      'Operating Hours and Timezone control when SLA response clocks count down and when scheduled inspection digests go out to your team.',
    ],
    tip: 'Click Save Agency Profile or Save Report Branding after updating fields or uploading a new logo.',
    keywords: [
      'profile',
      'branding',
      'logo',
      'signature',
      'signatory',
      'invoice',
      'form-b',
      'operating hours',
      'timezone',
      'sla timer',
      'white-label',
      'client portal',
      'support contact',
    ],
    screenshot: {
      src: '/images/help/admin-profile-branding.png',
      alt: 'VigilAMC Agency Settings screen showing White-Label Report Branding with logo upload, authorized signatory name, designation, and footer line preview',
      caption: 'Agency Settings: Logo upload, signatory fields, and live certificate footer preview',
      orientation: 'desktop',
    },
  },
  {
    id: 'admin-team-roles',
    section: 'agency-admin',
    title: 'Team & Role Management',
    badge: 'Access & Seats',
    settingPath: 'Dashboard -> Settings -> Team',
    summary:
      'Invite technicians and office staff, assign role permissions, and cleanly reassign open work orders when someone is deactivated.',
    details: [
      'Agency Admin accounts control billing, subscription plans, rate cards, client rosters, compliance cycles, and staff invitations.',
      'Dispatcher and Manager roles handle day-to-day scheduling, building assignments, work order dispatch, and inspection review without changing subscription or billing settings.',
      'Technician accounts access assigned sites, checklists, photo proof capture, and personal notification preferences in the mobile field app.',
      'Before deactivating a technician, reassign their open or in-progress work orders to an active team member so scheduled inspections do not stall.',
    ],
    tip: 'Review the Roles & Permissions Matrix inside Settings -> Team whenever you onboard a new coordinator.',
    keywords: [
      'team',
      'role',
      'permissions',
      'invite',
      'technician',
      'dispatcher',
      'manager',
      'agency admin',
      'deactivate',
      'reassign',
      'open tickets',
      'seats',
    ],
    screenshot: {
      src: '/images/help/admin-team-roles.png',
      alt: 'VigilAMC Technicians workspace showing Team, Assignments, and Activity tabs with technician updates and building assignment audit events',
      caption: 'Technicians workspace: Team roster, site assignments, and live activity audit trail',
      orientation: 'desktop',
    },
  },
  {
    id: 'admin-categories-pricing-slas',
    section: 'agency-admin',
    title: 'Service Categories, Pricing & SLAs',
    badge: 'Rates & Compliance',
    settingPath: 'Dashboard -> Settings -> Profile & Preferences',
    summary:
      'Configure job categories, default rate cards, tax rules, and SLA response thresholds across your client buildings.',
    details: [
      'Job Categories group recurring AMC visits, extinguisher refilling, hydrant and pump checks, and fire alarm servicing so work orders route to qualified technicians.',
      'Default hourly and flat rate cards (such as Standard Quarterly AMC Fees and Per-Cylinder Refill Rates) pre-fill estimates and billing lines automatically.',
      'Tax rules (including GST rates and invoice display settings) apply consistently to service quotes and completed work orders.',
      'SLA response and resolution thresholds, paired with per-building Compliance Cycles (Monthly, Quarterly, Half-Yearly, Yearly) and lead-time windows, trigger reminders before any certificate lapses.',
    ],
    tip: 'Use asset-type overrides in Compliance Cycles when extinguishers need quarterly checks while hydrants follow a different interval.',
    keywords: [
      'service categories',
      'pricing',
      'rate card',
      'hourly',
      'flat rate',
      'amc fee',
      'refill rate',
      'tax',
      'gst',
      'sla',
      'threshold',
      'compliance cycle',
      'lead time',
    ],
    screenshot: {
      src: '/images/help/admin-compliance-cycles.png',
      alt: 'VigilAMC Compliance Cycles and Lead-Time Auto-Scheduler table with per-building inspection frequencies, lead-time windows, and extinguisher or hydrant overrides',
      caption: 'Compliance Cycles & SLAs: Per-building schedules, lead-time windows, and asset overrides',
      orientation: 'desktop',
    },
  },
  {
    id: 'admin-dispatch-automation',
    section: 'agency-admin',
    title: 'Dispatch & Automation Rules',
    badge: 'Auto-Dispatch',
    settingPath: 'Dashboard -> Settings -> Preferences & Alerts',
    summary:
      'Control how incoming work orders match technicians automatically and when high-value repairs require admin sign-off.',
    details: [
      'Auto-assignment evaluates technician skill tags, current active workload, availability status, and site proximity to recommend or assign the right field engineer.',
      'Automatic Lead-Time Work Order Generation creates OPEN work orders as soon as an asset enters its building lead-time window, giving dispatchers time to confirm routes.',
      'Admin approval workflows pause high-value parts replacements, hydro-testing quotes, or major corrective actions until an Agency Admin approves the work.',
      'Alert intervals (60 days, 30 days, and 7 days prior to due dates) keep dispatchers ahead of overdue inspections.',
    ],
    tip: 'Use Run scheduling now in Settings -> Preferences after importing a new building sheet to generate upcoming OPEN work orders right away.',
    keywords: [
      'dispatch',
      'automation',
      'auto-assignment',
      'skill tags',
      'workload',
      'proximity',
      'approval',
      'high-value',
      'parts',
      'scheduler',
      'work orders',
    ],
    screenshot: {
      src: '/images/help/admin-dispatch-automation.png',
      alt: 'VigilAMC Repairs and Work Orders dispatch screen showing Run scheduling now button, status filter pills, and assigned overdue service jobs',
      caption: 'Work Orders & Dispatch: Auto-scheduling trigger, status queues, and technician assignments',
      orientation: 'desktop',
    },
  },
  {
    id: 'admin-billing-payouts-integrations',
    section: 'agency-admin',
    title: 'Billing, Payouts & Integrations',
    badge: 'Plans & Exports',
    settingPath: 'Dashboard -> Settings -> Subscription & Preferences',
    summary:
      'Track seat usage, download billing statements, and export clean operational records for payment and accounting tools.',
    details: [
      'Seat Management shows active technician and admin seats against your current plan so you can add capacity before onboarding new crews.',
      'Billing Statements and plan history live under Settings -> Subscription, where Agency Admins can upgrade, adjust renewals, and download invoices.',
      'Excel (.xlsx) import and export tools under Settings -> Preferences let you move client lists, equipment registers, and completed inspection logs into external accounting or payout workflows.',
      'Verified transactional email DNS records (SPF, DKIM, DMARC) in Settings -> Alerts keep billing and reminder emails out of client spam folders.',
    ],
    tip: 'Deactivate unused technician accounts before your next billing cycle so you only pay for active seats.',
    keywords: [
      'billing',
      'payouts',
      'integrations',
      'subscription',
      'seats',
      'plan',
      'statements',
      'invoices',
      'accounting',
      'payment',
      'excel',
      'export',
      'import',
    ],
    screenshot: {
      src: '/images/help/admin-import-export.png',
      alt: 'VigilAMC Excel Data Import Engine showing 6-step template import guide and accepted column formats for Clients, Buildings, Fire Assets, and Technicians',
      caption: 'Excel Import & Export Center: Bulk spreadsheet onboarding and accounting-ready .xlsx records',
      orientation: 'desktop',
    },
  },
];

export const TECHNICIAN_ITEMS: HelpAccordionItem[] = [
  {
    id: 'tech-profile-skills',
    section: 'technician',
    title: 'Personal Profile & Skill Tags',
    badge: 'Dispatch Matching',
    settingPath: 'Field App -> Profile',
    summary:
      'Keep your contact details, staff ID, and Skill Tags accurate so auto-dispatch sends you jobs you are certified to complete.',
    details: [
      'Your Profile screen displays your Staff ID, assigned agency, completed inspection count, and live sync status.',
      'Skill Tags and Certifications (for example: ABC/CO2 Extinguisher Refilling, Hydrant & Sprinkler Systems, Fire Alarm Panels, or Pump Room Maintenance) tell the dispatch engine which service categories you can handle.',
      'If a required certification or skill tag is missing from your profile, jobs in that category will skip your queue and route to another technician.',
      'Ask your Agency Admin if a license or certification field is managed centrally and needs an update.',
    ],
    tip: 'Keep your phone number and certifications up to date whenever you renew a safety qualification.',
    keywords: [
      'personal profile',
      'skill tags',
      'certifications',
      'staff id',
      'auto-dispatched',
      'matching jobs',
      'extinguisher',
      'hydrant',
      'alarm',
    ],
    screenshot: {
      src: '/images/help/tech-profile.png',
      alt: 'VigilAMC Technician Profile mobile screen displaying technician name, Staff ID, assigned agency, inspections count, sites count, sync health, and account options',
      caption: 'Technician Profile: Staff ID, agency identity, inspection stats, and GPS/account controls',
      orientation: 'mobile',
    },
  },
  {
    id: 'tech-availability-schedule',
    section: 'technician',
    title: 'Availability & Shift Schedule',
    badge: 'Shifts & Status',
    settingPath: 'Field App -> Profile & Field Settings',
    summary:
      'Set your working hours, log planned breaks or leave, and switch your live status so dispatchers know when you can take a job.',
    details: [
      'Working Hours define the daily shift window when auto-dispatch can assign new work orders to you.',
      'Log time-off or scheduled breaks in advance so urgent site visits route to available colleagues instead of stalling in your queue.',
      'Use the live status toggle accurately: Available means ready for new jobs, Busy / On-Job tells dispatch you are active at a site, and Offline pauses new assignments at shift end.',
      'Even when mobile data drops in basements or pump rooms, VigilAMC caches your assigned sites locally and syncs completed checks automatically once signal returns.',
    ],
    tip: 'Switch your status back to Available after wrapping up an emergency callout if you are ready for another dispatch.',
    keywords: [
      'availability',
      'shift',
      'schedule',
      'working hours',
      'time-off',
      'breaks',
      'status toggle',
      'available',
      'busy',
      'on-job',
      'offline',
    ],
    screenshot: {
      src: '/images/help/tech-tasks-schedule.png',
      alt: 'VigilAMC Technician Tasks view showing Overdue, Due Soon, and Upcoming counts along with IN_PROGRESS and OPEN dispatched jobs and Navigate actions',
      caption: 'Technician Schedule & Active Tasks: Live status cards, due dates, and site navigation',
      orientation: 'desktop',
    },
  },
  {
    id: 'tech-notifications',
    section: 'technician',
    title: 'Notification Preferences',
    badge: 'Alerts & SLA',
    settingPath: 'Field App -> Profile -> Message Sound & Notification Settings',
    summary:
      'Turn on Push, SMS, Email, and audio alerts so you see new job assignments, 30-minute SLA warnings, and admin approvals on time.',
    details: [
      'Push notifications alert you immediately when an Agency Admin assigns a new work order or sends a direct message.',
      '30-minute SLA warnings give you advance notice before an inspection response window expires so you can update status or contact the site coordinator.',
      'SMS and Email fallbacks keep critical dispatch updates and admin approvals visible when you are in low-bandwidth zones.',
      'The Message Sound toggle on your Profile screen controls audible chimes for incoming chat messages from the office.',
    ],
    tip: 'Allow notifications in your phone OS settings (Android Settings -> Apps -> VigilAMC -> Notifications) if push alerts stop appearing.',
    keywords: [
      'notifications',
      'push',
      'sms',
      'email',
      'alerts',
      '30-minute',
      'sla warning',
      'approvals',
      'message sound',
      'chime',
    ],
    screenshot: {
      src: '/images/help/tech-notifications.png',
      alt: 'VigilAMC Technician Task Notifications drawer with Enable Push Alerts button and New Task Assigned alert cards showing timestamps and due dates',
      caption: 'Task Notifications Drawer: Enable Push Alerts and track real-time job dispatch alerts',
      orientation: 'desktop',
    },
  },
  {
    id: 'tech-security-device',
    section: 'technician',
    title: 'Security & Device Access',
    badge: 'Account Safety',
    settingPath: 'Field App -> Profile -> Log Out & Field Settings',
    summary:
      'Protect your field account with strong credentials, Two-Factor Authentication (2FA), proper device permissions, and clean logouts.',
    details: [
      'Update your password regularly and never share your 6-digit agency security PIN with anyone outside your authorized verification flow.',
      'Enable Two-Factor Authentication (2FA) where configured by your agency to protect client building rosters and compliance records.',
      'Keep Location (GPS) and Camera permissions enabled for VigilAMC so every field inspection photo carries a valid timestamp and coordinate stamp.',
      'Always tap Log Out at the bottom of your Profile screen when finishing a shift on a shared bench tablet or spare company phone.',
    ],
    tip: 'Check Sync Details before logging out of a shared phone so zero offline inspections or photos remain unsynced on that device.',
    keywords: [
      'security',
      'device access',
      'password',
      'pin',
      '2fa',
      'two-factor',
      'logout',
      'log out',
      'shared device',
      'mobile session',
      'gps',
      'camera',
      'sync',
    ],
    screenshot: {
      src: '/images/help/tech-field-settings.png',
      alt: 'VigilAMC Technician Field Settings sheet showing Recalibrate GPS, Offline Outbox and Diagnostics, and Refresh App Data options',
      caption: 'Field Settings Sheet: Recalibrate GPS, inspect offline outbox, and refresh device data',
      orientation: 'mobile',
    },
  },
];

export const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    stepNumber: '01',
    role: 'Agency Admin',
    title: 'Admin Setup',
    description:
      'The Agency Admin defines Service Categories, Rate Cards, Compliance Cycles, and SLA response rules in Workspace Settings.',
    highlights: [
      'Service categories & compliance intervals',
      'Default AMC & refill rate cards',
      'SLA response targets & approval rules',
    ],
    screenshot: {
      src: '/images/help/admin-compliance-cycles.png',
      alt: 'Agency Admin configuring compliance cycles and SLA lead times per building',
      caption: 'Step 1: Admin configures cycles, rate cards, and SLA rules',
      orientation: 'desktop',
    },
  },
  {
    stepNumber: '02',
    role: 'Field Technician',
    title: 'Technician Setup',
    description:
      'Each Technician keeps their Skill Tags, Working Hours, live Availability status, and Push/SMS alert channels configured.',
    highlights: [
      'Verified skill tags & certifications',
      'Shift schedule & Available status toggle',
      'Push, SMS & 30-min SLA warning alerts',
    ],
    screenshot: {
      src: '/images/help/tech-notifications.png',
      alt: 'Technician enabling push alerts and viewing assigned tasks',
      caption: 'Step 2: Technician enables push alerts and keeps profile ready',
      orientation: 'desktop',
    },
  },
  {
    stepNumber: '03',
    role: 'Automated Matching',
    title: 'System Matching',
    description:
      'Incoming jobs match the Service Category to an Available Technician with the right Skill Tag and apply the Admin Rate Card automatically.',
    highlights: [
      'Matches category to certified available tech',
      'Applies agency rate card & SLA clock',
      'Logs GPS photo proof back to Form-B report',
    ],
    screenshot: {
      src: '/images/help/workflow-matching-lifecycle.png',
      alt: 'VigilAMC Work Order Status and Lifecycle Guide showing OPEN, ASSIGNED, IN_PROGRESS, and COMPLETED stages',
      caption: 'Step 3: Work orders progress cleanly from OPEN to ASSIGNED and COMPLETED',
      orientation: 'desktop',
    },
  },
];

export const TROUBLESHOOTING_ITEMS: HelpAccordionItem[] = [
  {
    id: 'faq-not-receiving-jobs',
    section: 'troubleshooting',
    title: 'I am not receiving new job assignments',
    badge: 'Dispatch',
    settingPath: 'Field App -> Profile & Notifications',
    summary:
      'Verify your availability status, shift hours, skill tags, and device notification permissions in order.',
    details: [
      'Check your Availability toggle and confirm it is set to Available rather than Busy / On-Job or Offline.',
      'Verify that the current day and time fall inside your configured Working Hours and that no time-off block is active.',
      'Confirm with your Agency Admin that your Skill Tags match the active Service Categories for the sites you cover.',
      'Tap Refresh App Data on your Profile screen and check that Push Notifications are allowed in your phone settings.',
    ],
    tip: 'If you recently signed in on a new phone, open Field Settings -> Push Notifications to grant alert permission.',
    keywords: [
      'not receiving',
      'new job',
      'assignments',
      'no jobs',
      'work orders',
      'available',
      'working hours',
      'skill tags',
      'service categories',
    ],
    screenshot: {
      src: '/images/help/tech-notifications.png',
      alt: 'Task Notifications drawer showing the Allow button for Push Alerts and incoming work order notifications',
      caption: 'Check the Allow Push Alerts banner inside Task Notifications if new dispatches are silent',
      orientation: 'desktop',
    },
  },
  {
    id: 'faq-settings-locked',
    section: 'troubleshooting',
    title: 'Why are some settings locked or greyed out?',
    badge: 'Permissions',
    settingPath: 'Dashboard -> Settings -> Team -> Roles & Permissions',
    summary:
      'Role-based access control restricts billing, pricing, taxes, SLA rules, and staff permissions to Agency Admins.',
    details: [
      'Pricing rate cards, GST tax configuration, SLA thresholds, subscription billing, and user role changes can only be edited by an Agency Admin.',
      'Dispatchers and Managers can manage schedules and work orders without altering agency financial settings.',
      'Technicians can update personal field preferences, alert toggles, GPS calibration, and session security, while organization-wide policies stay read-only.',
      'Contact your Agency Admin if your job role changed and you need updated workspace permissions.',
    ],
    tip: 'Agency Admins can inspect exact module access in Settings -> Team -> Roles & Permissions Matrix.',
    keywords: [
      'locked',
      'greyed out',
      'grayed out',
      'disabled',
      'permissions',
      'role',
      'access control',
      'rbac',
      'pricing',
      'taxes',
      'slas',
    ],
    screenshot: {
      src: '/images/help/admin-dashboard-overview.png',
      alt: 'VigilAMC Agency Admin Dashboard overview showing organization-level controls restricted to Agency Admins',
      caption: 'Organization-level controls and Settings live in the Agency Admin dashboard',
      orientation: 'desktop',
    },
  },
  {
    id: 'faq-changes-not-saving',
    section: 'troubleshooting',
    title: "Changes to notifications or settings aren't saving",
    badge: 'Saving & Sync',
    settingPath: 'Settings Form Footer & Browser Permissions',
    summary:
      'Confirm you clicked the section Save button, check device notification permissions, and verify network connectivity.',
    details: [
      'In Agency Admin Settings, each panel has its own confirmation button (such as Save Agency Profile, Save Report Branding, Save alert settings, or Save Cycles). Navigating away before clicking Save discards edits.',
      'If browser or mobile push notification toggles revert immediately, your browser or phone OS has blocked notifications for VigilAMC. Re-enable them in site or app notification settings and try again.',
      'Check for an expired session banner or unstable mobile data connection. Sign back in if prompted, then submit the change once more.',
      'Wait for the confirmation toast message before closing the tab or switching sections.',
    ],
    tip: 'Open Help links in a new tab when you have unsaved edits in Settings so your open form stays intact.',
    keywords: [
      'not saving',
      'save changes',
      'notifications',
      'reverts',
      'browser permission',
      'device permission',
      'lost changes',
      'toast',
    ],
    screenshot: {
      src: '/images/help/admin-save-changes.png',
      alt: 'Agency Settings branding form showing the orange Save Report Branding confirmation button at the bottom right',
      caption: 'Click the primary Save button at the bottom of each settings panel to commit changes',
      orientation: 'desktop',
    },
  },
  {
    id: 'faq-offline-sync-gps',
    section: 'troubleshooting',
    title: 'Inspections or photos show "Pending Sync" or GPS is unavailable',
    badge: 'Field App',
    settingPath: 'Field App -> Profile -> Sync Details',
    summary:
      'Offline records stay safe on your device and upload automatically as soon as mobile data or Wi-Fi returns.',
    details: [
      'When working in basements or pump rooms without signal, VigilAMC stores completed inspections and stamped photos in your local outbox.',
      'You do not need to re-enter completed checks. Once your device reconnects, background sync uploads queued items and turns the header pill back to Synced.',
      'Open Profile -> Sync Details to inspect any failed photo uploads and retry them directly.',
      'If GPS shows Denied or Basement Cached, step near an exit or enable Location access for VigilAMC, then tap Recalibrate GPS in Field Settings.',
    ],
    tip: 'Do not clear browser data or log out while Sync Details shows pending items.',
    keywords: [
      'offline',
      'sync',
      'pending',
      'photos',
      'upload',
      'gps',
      'basement',
      'location',
      'recalibrate',
      'outbox',
    ],
    screenshot: {
      src: '/images/help/tech-sync-diagnostics.png',
      alt: 'VigilAMC Sync Diagnostics mobile sheet showing outbox drain audit trail and Copy Logs action',
      caption: 'Sync Diagnostics: Inspect queued offline records and copy logs if support needs them',
      orientation: 'mobile',
    },
  },
];

export const ALL_HELP_ITEMS: HelpAccordionItem[] = [
  ...AGENCY_ADMIN_ITEMS,
  ...TECHNICIAN_ITEMS,
  ...TROUBLESHOOTING_ITEMS,
];
