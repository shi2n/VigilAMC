import Foundation

enum AgencyFilter: String, CaseIterable, Identifiable, Sendable {
    case all
    case active
    case trial
    case paid
    case expired
    case suspended
    case cancelled
    case inactive
    case recent
    case trialExpiring = "trial_expiring"
    case failedPayments = "failed_payments"
    case nearLimit = "near_limit"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .all: "All"
        case .active: "Active"
        case .trial: "Free Trial"
        case .paid: "Paid"
        case .expired: "Expired"
        case .suspended: "Suspended"
        case .cancelled: "Cancelled"
        case .inactive: "Inactive"
        case .recent: "Recent"
        case .trialExpiring: "Expiring Soon"
        case .failedPayments: "Failed Payments"
        case .nearLimit: "Near Limit"
        }
    }
}

struct AgenciesListResponse: Decodable, Sendable {
    let success: Bool
    let agencies: [AgencySummary]
    let pagination: PaginationMeta
}

struct PaginationMeta: Decodable, Sendable {
    let page: Int
    let pageSize: Int
    let total: Int
    let totalPages: Int
    let hasMore: Bool
}

struct AgencySummary: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let name: String
    let ownerId: String?
    let ownerName: String
    let email: String
    let phone: String?
    let city: String?
    let state: String?
    let logoUrl: String?
    let plan: String
    let planDisplayName: String
    let billingCycle: String
    let subscriptionStatus: String
    let amount: Int
    let registeredAt: String
    let lastActiveAt: String?
    let expiresAt: String?
    let renewalDate: String?
    let daysUntilExpiry: Int?
    let isInactive: Bool
    let nearLimit: Bool
    let counts: AgencyUsageCounts

    var initials: String {
        let words = name.split(separator: " ")
        let chars = words.prefix(2).compactMap(\.first)
        return chars.isEmpty ? "VA" : String(chars).uppercased()
    }

    var locationLine: String {
        [city, state].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
    }
}

struct AgencyUsageCounts: Decodable, Sendable, Hashable {
    let buildings: Int
    let equipment: Int
    let users: Int
    let inspections: Int
}

struct AgencyDetailResponse: Decodable, Sendable {
    let success: Bool
    let agency: AgencyBusinessInfo
    let subscription: AgencySubscriptionInfo
    let usage: AgencyDetailedUsage
    let team: [AgencyTeamMember]
    let activityHistory: [AgencyActivityEntry]
}

struct AgencyBusinessInfo: Decodable, Sendable {
    let id: String
    let name: String
    let ownerId: String?
    let ownerName: String
    let email: String
    let phone: String?
    let address: String?
    let city: String?
    let state: String?
    let gstin: String?
    let licenseNumber: String?
    let logoUrl: String?
    let registeredAt: String
    let lastLoginAt: String?
    let accountStatus: String
    let subscriptionNotes: String?
}

struct AgencySubscriptionInfo: Decodable, Sendable {
    let plan: String
    let planDisplayName: String
    let status: String
    let billingCycle: String
    let amount: Int
    let currency: String
    let startedAt: String
    let expiresAt: String?
    let renewalDate: String?
    let daysRemaining: Int?
    let razorpaySubscriptionId: String?
    let razorpayCustomerId: String?
}

struct AgencyDetailedUsage: Decodable, Sendable {
    let buildingsUsed: Int
    let buildingsLimit: Int
    let equipmentUsed: Int
    let equipmentLimit: Int
    let techniciansUsed: Int
    let techniciansLimit: Int
    let emailReportsUsed: Int
    let emailReportsLimit: Int
    let clientPortalEnabled: Bool
    let messagingEnabled: Bool
    let inspectionsCount: Int
    let reportsCount: Int
    let storageUsageBytes: Int?
}

struct AgencyTeamMember: Decodable, Sendable, Identifiable {
    let id: String
    let email: String
    let fullName: String?
    let role: String
    let status: String
    let phone: String?
    let lastLoginAt: String?
}

struct AgencyActivityEntry: Decodable, Sendable, Identifiable {
    let id: String
    let source: String
    let action: String
    let details: String?
    let actor: String
    let timestamp: String
}

struct AgencyPatchPayload: Encodable, Sendable {
    let action: String
    var name: String?
    var contactPerson: String?
    var phone: String?
    var city: String?
    var state: String?
    var gstin: String?
    var licenseNumber: String?
    var extendDays: Int?
    var customExpiresAt: String?
    var reason: String?
    var notes: String?
}
