import Foundation

/// Synthetic test fixtures used ONLY when launching with `-UITestPreviewMode`
/// during automated UI tests and simulator visual verification.
/// Production sessions always fetch live data from the VigilAMC backend.
enum SyntheticPreviewFixtures {
    static let dashboard: DashboardResponse = {
        let iso = ISO8601DateFormatter()
        let now = Date.now
        let points: [RevenueChartPoint] = (0..<14).map { idx in
            let day = Calendar.current.date(byAdding: .day, value: -(13 - idx), to: now) ?? now
            let mrr = 148_000 + (idx * 4_200) + ((idx % 3) * 1_800)
            let collected = idx % 2 == 0 ? 18_400 + (idx * 1_200) : 7_900
            return RevenueChartPoint(
                date: iso.string(from: day),
                mrr: mrr,
                collected: collected,
                signups: idx % 3 == 0 ? 2 : 1
            )
        }
        return DashboardResponse(
            success: true,
            syncedAt: iso.string(from: now),
            timezone: "Asia/Kolkata",
            revenue: DashboardRevenue(
                mrr: 204_800,
                arr: 2_457_600,
                collectedInRange: 186_500,
                collectedToday: 14_400,
                collectedThisMonth: 186_500,
                growthPercent: 18.4,
                currency: "INR",
                chartPoints: points
            ),
            businessMetrics: DashboardBusinessMetrics(
                totalAgencies: 112,
                activePayingAgencies: 74,
                freeTrialAgencies: 21,
                expiredSubscriptions: 11,
                cancelledSubscriptions: 6,
                newRegistrationsToday: 3,
                newRegistrationsInRange: 26,
                upcomingRenewals7d: 9,
                failedPayments: 2,
                conversionRate: 66.1,
                churnRate: 4.8,
                activeTechnicians: 348,
                totalClientAccounts: 890
            ),
            platformUsage: DashboardPlatformUsage(
                totalBuildings: 1_420,
                totalEquipment: 18_640,
                inspectionsCompleted: 9_812,
                inspectionsInRange: 1_240,
                reportsGenerated: 2_415,
                reportsInRange: 312,
                activeUsers30d: 402,
                storageUsageBytes: nil
            ),
            needsAttention: DashboardNeedsAttention(
                trialsExpiringSoon: 5,
                failedPayments: 2,
                inactiveAgencies: 8,
                newDemoRequests: 4,
                unresolvedSupportTickets: 3,
                subscriptionProblems: 7,
                agenciesApproachingLimits: 6,
                failedBackgroundJobs: 1
            ),
            activityTimeline: [
                ActivityTimelineItem(
                    id: "act-1",
                    kind: "AGENCY_REGISTERED",
                    title: "New agency: Apex Fire & Safety Pvt Ltd",
                    subtitle: "Mumbai · PRO",
                    timestamp: iso.string(from: now.addingTimeInterval(-1800))
                ),
                ActivityTimelineItem(
                    id: "act-2",
                    kind: "DEMO_REQUEST",
                    title: "Demo request: ShieldGuard AMC Services",
                    subtitle: "NEW",
                    timestamp: iso.string(from: now.addingTimeInterval(-5400))
                ),
                ActivityTimelineItem(
                    id: "act-3",
                    kind: "ADMIN_ACTION",
                    title: "EXTEND TRIAL",
                    subtitle: "SUBSCRIPTION · founder",
                    timestamp: iso.string(from: now.addingTimeInterval(-14400))
                )
            ]
        )
    }()

    static let agencies: [AgencySummary] = {
        let iso = ISO8601DateFormatter()
        let now = Date.now
        return [
            AgencySummary(
                id: "org-preview-1",
                name: "Apex Fire & Safety Pvt Ltd",
                ownerId: "user-1",
                ownerName: "Rajesh Sharma",
                email: "rajesh@apexfiresafety.in",
                phone: "+91 98201 44210",
                city: "Mumbai",
                state: "Maharashtra",
                logoUrl: nil,
                plan: "PRO",
                planDisplayName: "Pro",
                billingCycle: "ANNUAL",
                subscriptionStatus: "ACTIVE",
                amount: 26400,
                registeredAt: iso.string(from: now.addingTimeInterval(-86400 * 65)),
                lastActiveAt: iso.string(from: now.addingTimeInterval(-1800)),
                expiresAt: iso.string(from: now.addingTimeInterval(86400 * 300)),
                renewalDate: iso.string(from: now.addingTimeInterval(86400 * 300)),
                daysUntilExpiry: 300,
                isInactive: false,
                nearLimit: true,
                counts: AgencyUsageCounts(buildings: 44, equipment: 430, users: 8, inspections: 612)
            ),
            AgencySummary(
                id: "org-preview-2",
                name: "Metro Shield Fire Systems",
                ownerId: "user-2",
                ownerName: "Ananya Verma",
                email: "ananya@metroshield.in",
                phone: "+91 98111 77820",
                city: "New Delhi",
                state: "Delhi",
                logoUrl: nil,
                plan: "ADVANCED",
                planDisplayName: "Max",
                billingCycle: "MONTHLY",
                subscriptionStatus: "ACTIVE",
                amount: 4000,
                registeredAt: iso.string(from: now.addingTimeInterval(-86400 * 120)),
                lastActiveAt: iso.string(from: now.addingTimeInterval(-7200)),
                expiresAt: iso.string(from: now.addingTimeInterval(86400 * 14)),
                renewalDate: iso.string(from: now.addingTimeInterval(86400 * 14)),
                daysUntilExpiry: 14,
                isInactive: false,
                nearLimit: false,
                counts: AgencyUsageCounts(buildings: 68, equipment: 940, users: 14, inspections: 1204)
            ),
            AgencySummary(
                id: "org-preview-3",
                name: "Deccan Fire Compliance",
                ownerId: "user-3",
                ownerName: "Karthik Reddy",
                email: "karthik@deccanfire.in",
                phone: "+91 90001 33490",
                city: "Hyderabad",
                state: "Telangana",
                logoUrl: nil,
                plan: "BASIC",
                planDisplayName: "Basic",
                billingCycle: "MONTHLY",
                subscriptionStatus: "TRIAL",
                amount: 0,
                registeredAt: iso.string(from: now.addingTimeInterval(-86400 * 11)),
                lastActiveAt: iso.string(from: now.addingTimeInterval(-36000)),
                expiresAt: iso.string(from: now.addingTimeInterval(86400 * 3)),
                renewalDate: iso.string(from: now.addingTimeInterval(86400 * 3)),
                daysUntilExpiry: 3,
                isInactive: false,
                nearLimit: false,
                counts: AgencyUsageCounts(buildings: 4, equipment: 42, users: 2, inspections: 19)
            ),
            AgencySummary(
                id: "org-preview-4",
                name: "Surya Hydrant & AMC",
                ownerId: "user-4",
                ownerName: "Pradeep Nair",
                email: "pradeep@suryahydrant.in",
                phone: "+91 98450 91234",
                city: "Bengaluru",
                state: "Karnataka",
                logoUrl: nil,
                plan: "BASIC",
                planDisplayName: "Basic",
                billingCycle: "MONTHLY",
                subscriptionStatus: "PAST_DUE",
                amount: 1400,
                registeredAt: iso.string(from: now.addingTimeInterval(-86400 * 48)),
                lastActiveAt: iso.string(from: now.addingTimeInterval(-86400 * 9)),
                expiresAt: iso.string(from: now.addingTimeInterval(-86400 * 2)),
                renewalDate: iso.string(from: now.addingTimeInterval(-86400 * 2)),
                daysUntilExpiry: -2,
                isInactive: false,
                nearLimit: false,
                counts: AgencyUsageCounts(buildings: 7, equipment: 85, users: 2, inspections: 94)
            )
        ]
    }()

    static let revenue: RevenueResponse = {
        let iso = ISO8601DateFormatter()
        let now = Date.now
        return RevenueResponse(
            success: true,
            currency: "INR",
            catalogPlans: [
                CatalogPlanSpec(id: "basic", name: "Basic", monthlyPrice: 1400, yearlyTotalPrice: 14400, yearlyMonthlyRate: 1200),
                CatalogPlanSpec(id: "pro", name: "Pro", monthlyPrice: 2500, yearlyTotalPrice: 26400, yearlyMonthlyRate: 2200),
                CatalogPlanSpec(id: "advanced", name: "Max", monthlyPrice: 4000, yearlyTotalPrice: 45588, yearlyMonthlyRate: 3799)
            ],
            summary: RevenueSummary(
                mrr: 204_800,
                arr: 2_457_600,
                arpu: 2_768,
                activePaidCount: 74,
                monthlySubscribers: 46,
                annualSubscribers: 28,
                upcomingExpected30d: 138_200,
                renewalCount30d: 49,
                totalCollected: 1_482_400,
                todayCollected: 14_400,
                monthCollected: 186_500,
                yearCollected: 1_482_400,
                successfulPaymentsCount: 418,
                failedPaymentsCount: 9,
                refundedAmount: 5_000
            ),
            revenueByPlan: [
                PlanRevenueSlice(plan: "BASIC", name: "Basic", count: 28, mrr: 37_200),
                PlanRevenueSlice(plan: "PRO", name: "Pro", count: 31, mrr: 75_600),
                PlanRevenueSlice(plan: "ADVANCED", name: "Max", count: 15, mrr: 92_000)
            ],
            razorpay: RazorpayStatusInfo(connected: true, error: nil, activeRazorpaySubscriptions: 74),
            transactions: [
                RazorpayTransaction(
                    id: "pay_Q8kL9x2M1a",
                    amount: 26400,
                    currency: "INR",
                    status: "CAPTURED",
                    method: "upi",
                    email: "rajesh@apexfiresafety.in",
                    contact: "+919820144210",
                    orderId: "order_Q8kL119",
                    invoiceId: "inv_99182",
                    description: "Pro Annual Subscription",
                    errorDescription: nil,
                    refundStatus: nil,
                    amountRefunded: 0,
                    createdAt: iso.string(from: now.addingTimeInterval(-3600))
                ),
                RazorpayTransaction(
                    id: "pay_Q8kH2m0P9c",
                    amount: 4000,
                    currency: "INR",
                    status: "CAPTURED",
                    method: "card",
                    email: "ananya@metroshield.in",
                    contact: "+919811177820",
                    orderId: "order_Q8kH002",
                    invoiceId: "inv_99181",
                    description: "Max Monthly Subscription",
                    errorDescription: nil,
                    refundStatus: nil,
                    amountRefunded: 0,
                    createdAt: iso.string(from: now.addingTimeInterval(-21600))
                ),
                RazorpayTransaction(
                    id: "pay_Q8jZ4n8R2b",
                    amount: 1400,
                    currency: "INR",
                    status: "FAILED",
                    method: "emandate",
                    email: "pradeep@suryahydrant.in",
                    contact: "+919845091234",
                    orderId: "order_Q8jZ004",
                    invoiceId: nil,
                    description: "Basic Monthly Auto-Renewal",
                    errorDescription: "Insufficient funds in mandate account",
                    refundStatus: nil,
                    amountRefunded: 0,
                    createdAt: iso.string(from: now.addingTimeInterval(-86400))
                )
            ]
        )
    }()

    static let inbox: InboxResponse = {
        let iso = ISO8601DateFormatter()
        let now = Date.now
        return InboxResponse(
            success: true,
            items: [
                InboxItem(
                    id: "inq-1",
                    kind: "ENQUIRY",
                    category: "demo",
                    title: "ShieldGuard AMC Services",
                    subtitle: "Vikram Malhotra · Pune",
                    body: "Managing 45 commercial towers across Pune & Pimpri. Interested in Pro Annual plan demo.",
                    email: "vikram@shieldguard.in",
                    phone: "+91 98230 11223",
                    source: "Pricing Page",
                    status: "NEW",
                    priority: "HIGH",
                    createdAt: iso.string(from: now.addingTimeInterval(-2400)),
                    updatedAt: iso.string(from: now.addingTimeInterval(-2400))
                ),
                InboxItem(
                    id: "inq-2",
                    kind: "ENQUIRY",
                    category: "demo",
                    title: "SafeZone Fire Solutions",
                    subtitle: "Meera Nair · Kochi",
                    body: "Need multi-technician Form-B inspection reports for 18 hospital sites.",
                    email: "meera@safezonefire.in",
                    phone: "+91 98950 44112",
                    source: "Website Demo",
                    status: "DEMO_SCHEDULED",
                    priority: "NORMAL",
                    createdAt: iso.string(from: now.addingTimeInterval(-43200)),
                    updatedAt: iso.string(from: now.addingTimeInterval(-10800))
                ),
                InboxItem(
                    id: "sup-1",
                    kind: "FEEDBACK",
                    category: "support",
                    title: "rajesh@apexfiresafety.in",
                    subtitle: "Rating: 4/5",
                    body: "Can we get bulk GST invoice export for Q4 renewals?",
                    email: "rajesh@apexfiresafety.in",
                    phone: nil,
                    source: "In-App Feedback",
                    status: "OPEN",
                    priority: "NORMAL",
                    createdAt: iso.string(from: now.addingTimeInterval(-86400)),
                    updatedAt: iso.string(from: now.addingTimeInterval(-86400))
                ),
                InboxItem(
                    id: "alt-1",
                    kind: "SYSTEM_ALERT",
                    category: "alerts",
                    title: "Sync Failed: UPLOAD_PHOTO",
                    subtitle: "Surya Hydrant & AMC · Ravi Kumar",
                    body: "Network timeout while uploading offline inspection evidence.",
                    email: nil,
                    phone: nil,
                    source: "Field Sync Queue",
                    status: "ALERT",
                    priority: "HIGH",
                    createdAt: iso.string(from: now.addingTimeInterval(-18000)),
                    updatedAt: iso.string(from: now.addingTimeInterval(-18000))
                )
            ],
            counts: InboxCounts(all: 4, demo: 2, support: 1, contact: 0, alerts: 1, unread: 2)
        )
    }()

    static let systemHealth: SystemHealthResponse = {
        SystemHealthResponse(
            success: true,
            checkedAt: ISO8601DateFormatter().string(from: .now),
            environment: "production",
            region: "bom1",
            services: SystemHealthServices(
                api: ServiceCheckStatus(status: "HEALTHY", latencyMs: nil, detail: "Next.js App Router responding"),
                database: ServiceCheckStatus(status: "HEALTHY", latencyMs: 24, detail: "PostgreSQL connected (24ms)"),
                razorpay: ServiceCheckStatus(status: "HEALTHY", latencyMs: nil, detail: "API + Webhook secret configured"),
                email: ServiceCheckStatus(status: "HEALTHY", latencyMs: nil, detail: "Resend mailer configured"),
                pushApns: ServiceCheckStatus(status: "HEALTHY", latencyMs: nil, detail: "APNs HTTP/2 token auth configured")
            ),
            queues: SystemHealthQueues(syncTotal24h: 184, syncSynced24h: 183, syncFailedCount: 1, syncPendingCount: 0, unsentPush24h: 0)
        )
    }()
}
