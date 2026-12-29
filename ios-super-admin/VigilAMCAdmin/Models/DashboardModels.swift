import Foundation

enum DashboardDateRange: String, CaseIterable, Identifiable, Sendable {
    case today = "today"
    case yesterday = "yesterday"
    case sevenDays = "7d"
    case thirtyDays = "30d"
    case ninetyDays = "90d"
    case thisMonth = "this_month"
    case lastMonth = "last_month"
    case thisYear = "this_year"
    case custom = "custom"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .today: "Today"
        case .yesterday: "Yesterday"
        case .sevenDays: "7D"
        case .thirtyDays: "30D"
        case .ninetyDays: "90D"
        case .thisMonth: "This Month"
        case .lastMonth: "Last Month"
        case .thisYear: "This Year"
        case .custom: "Custom"
        }
    }
}

struct DashboardResponse: Decodable, Sendable {
    let success: Bool
    let syncedAt: String
    let timezone: String
    let revenue: DashboardRevenue
    let businessMetrics: DashboardBusinessMetrics
    let platformUsage: DashboardPlatformUsage
    let needsAttention: DashboardNeedsAttention
    let activityTimeline: [ActivityTimelineItem]
}

struct DashboardRevenue: Decodable, Sendable {
    let mrr: Int
    let arr: Int
    let collectedInRange: Int
    let collectedToday: Int
    let collectedThisMonth: Int
    let growthPercent: Double?
    let currency: String
    let chartPoints: [RevenueChartPoint]
}

struct RevenueChartPoint: Decodable, Sendable, Identifiable {
    var id: String { date }
    let date: String
    let mrr: Int
    let collected: Int
    let signups: Int

    var parsedDate: Date {
        VigilFormatters.parseISO(date) ?? .now
    }
}

struct DashboardBusinessMetrics: Decodable, Sendable {
    let totalAgencies: Int
    let activePayingAgencies: Int
    let freeTrialAgencies: Int
    let expiredSubscriptions: Int
    let cancelledSubscriptions: Int
    let newRegistrationsToday: Int
    let newRegistrationsInRange: Int
    let upcomingRenewals7d: Int
    let failedPayments: Int
    let conversionRate: Double?
    let churnRate: Double?
    let activeTechnicians: Int
    let totalClientAccounts: Int
}

struct DashboardPlatformUsage: Decodable, Sendable {
    let totalBuildings: Int
    let totalEquipment: Int
    let inspectionsCompleted: Int
    let inspectionsInRange: Int
    let reportsGenerated: Int
    let reportsInRange: Int
    let activeUsers30d: Int
    let storageUsageBytes: Int?
}

struct DashboardNeedsAttention: Decodable, Sendable {
    let trialsExpiringSoon: Int
    let failedPayments: Int
    let inactiveAgencies: Int
    let newDemoRequests: Int
    let unresolvedSupportTickets: Int
    let subscriptionProblems: Int
    let agenciesApproachingLimits: Int
    let failedBackgroundJobs: Int
}

struct ActivityTimelineItem: Decodable, Sendable, Identifiable {
    let id: String
    let kind: String
    let title: String
    let subtitle: String
    let timestamp: String
}
