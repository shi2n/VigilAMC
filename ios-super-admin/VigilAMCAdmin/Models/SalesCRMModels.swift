import SwiftUI

enum SalesDateRange: String, CaseIterable, Identifiable, Sendable {
    case today = "today"
    case yesterday = "yesterday"
    case sevenDays = "7d"
    case thisMonth = "this_month"
    case lastMonth = "last_month"
    case custom = "custom"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .today: "Today"
        case .yesterday: "Yesterday"
        case .sevenDays: "7 Days"
        case .thisMonth: "This Month"
        case .lastMonth: "Last Month"
        case .custom: "Custom"
        }
    }
}

enum SalesPipelineStageV2: String, CaseIterable, Identifiable, Codable, Sendable {
    case newLead = "NEW_LEAD"
    case contacted = "CONTACTED"
    case waitingForReply = "WAITING_FOR_REPLY"
    case interested = "INTERESTED"
    case demoScheduled = "DEMO_SCHEDULED"
    case demoCompleted = "DEMO_COMPLETED"
    case freeTrialStarted = "FREE_TRIAL_STARTED"
    case followUpRequired = "FOLLOW_UP_REQUIRED"
    case negotiation = "NEGOTIATION"
    case paymentPending = "PAYMENT_PENDING"
    case converted = "CONVERTED"
    case notInterested = "NOT_INTERESTED"
    case lost = "LOST"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .newLead: "New Lead"
        case .contacted: "Contacted"
        case .waitingForReply: "Waiting for Reply"
        case .interested: "Interested"
        case .demoScheduled: "Demo Scheduled"
        case .demoCompleted: "Demo Completed"
        case .freeTrialStarted: "Free Trial Started"
        case .followUpRequired: "Follow-up Required"
        case .negotiation: "Negotiation"
        case .paymentPending: "Payment Pending"
        case .converted: "Converted / Paid"
        case .notInterested: "Not Interested"
        case .lost: "Lost"
        }
    }

    var tint: Color {
        switch self {
        case .newLead: VigilTheme.flame
        case .contacted, .waitingForReply, .followUpRequired: VigilTheme.ember
        case .interested, .demoScheduled, .demoCompleted: VigilTheme.warning
        case .freeTrialStarted, .negotiation, .paymentPending: .blue
        case .converted: VigilTheme.success
        case .notInterested, .lost: VigilTheme.neutral
        }
    }
}

enum SalesLeadSource: String, CaseIterable, Identifiable, Sendable {
    case googleMaps = "GOOGLE_MAPS"
    case googleSearch = "GOOGLE_SEARCH"
    case instagram = "INSTAGRAM"
    case facebook = "FACEBOOK"
    case linkedin = "LINKEDIN"
    case justdial = "JUSTDIAL"
    case indiamart = "INDIAMART"
    case websiteEnquiry = "WEBSITE_ENQUIRY"
    case referral = "REFERRAL"
    case coldCalling = "COLD_CALLING"
    case whatsapp = "WHATSAPP"
    case email = "EMAIL"
    case other = "OTHER"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .googleMaps: "Google Maps"
        case .googleSearch: "Google Search"
        case .instagram: "Instagram"
        case .facebook: "Facebook"
        case .linkedin: "LinkedIn"
        case .justdial: "Justdial"
        case .indiamart: "IndiaMART"
        case .websiteEnquiry: "Website Enquiry"
        case .referral: "Referral"
        case .coldCalling: "Cold Calling"
        case .whatsapp: "WhatsApp"
        case .email: "Email"
        case .other: "Other"
        }
    }
}

enum SalesActivityOutcome: String, CaseIterable, Identifiable, Sendable {
    case messageSent = "MESSAGE_SENT"
    case emailSent = "EMAIL_SENT"
    case callConnected = "CALL_CONNECTED"
    case noAnswer = "NO_ANSWER"
    case busy = "BUSY"
    case wrongNumber = "WRONG_NUMBER"
    case interested = "INTERESTED"
    case notInterested = "NOT_INTERESTED"
    case askedToCallLater = "ASKED_TO_CALL_LATER"
    case demoBooked = "DEMO_BOOKED"
    case trialStarted = "TRIAL_STARTED"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .messageSent: "Message Sent"
        case .emailSent: "Email Sent"
        case .callConnected: "Call Connected"
        case .noAnswer: "No Answer"
        case .busy: "Busy"
        case .wrongNumber: "Wrong Number"
        case .interested: "Interested"
        case .notInterested: "Not Interested"
        case .askedToCallLater: "Asked to Call Later"
        case .demoBooked: "Demo Booked"
        case .trialStarted: "Trial Started"
        }
    }
}

struct AdminPermissionsDTO: Codable, Sendable, Equatable {
    var canManageTeam: Bool
    var canViewRevenue: Bool
    var canManageAgencies: Bool
    var canManageTargets: Bool
    var canManageSecurity: Bool
    var canManageLeads: Bool
    var canDeleteLeads: Bool
    var canExportData: Bool
    var canManageTemplates: Bool
}

struct TeamMemberSummary: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let username: String
    let name: String
}

struct TeamMemberFull: Decodable, Sendable, Identifiable {
    let id: String
    let username: String
    let displayName: String
    let roleType: String
    let isActive: Bool
    let permissions: AdminPermissionsDTO
    let lastLoginAt: String?
    let createdAt: String
}

struct TeamListResponse: Decodable, Sendable {
    let success: Bool
    let members: [TeamMemberFull]
}

struct SalesDashboardResponse: Decodable, Sendable {
    let success: Bool
    let syncedAt: String
    let currentAdmin: SalesCurrentAdmin
    let teamMembers: [TeamMemberSummary]
    let metrics: SalesMetricsDTO
    let targetProgress: SalesTargetProgressDTO
    let pipelineSummary: [PipelineStageBucket]
    let teamComparison: [TeamMemberPerformance]
    let topSources: [LeadSourceStat]
    let sharedTimeline: [SharedSalesTimelineItem]
}

struct SalesCurrentAdmin: Decodable, Sendable {
    let id: String
    let username: String
    let name: String
    let roleType: String
    let permissions: AdminPermissionsDTO
}

struct SalesMetricsDTO: Decodable, Sendable {
    let newLeadsAdded: Int
    let totalLeads: Int
    let uniquePeopleContacted: Int
    let whatsappSent: Int
    let emailsSent: Int
    let callsMade: Int
    let connectedCalls: Int
    let repliesReceived: Int
    let interestedCustomers: Int
    let demosScheduled: Int
    let demosCompleted: Int
    let trialsStarted: Int
    let activeFreeTrials: Int
    let paidConversions: Int
    let revenueGenerated: Int?
    let followUpsCompleted: Int
    let pendingFollowUps: Int
    let conversionPercentage: Double
}

struct TargetPair: Decodable, Sendable {
    let done: Int
    let target: Int
    var progress: Double {
        guard target > 0 else { return 0 }
        return min(1.0, Double(done) / Double(target))
    }
}

struct SalesTargetProgressDTO: Decodable, Sendable {
    let newLeads: TargetPair
    let whatsapp: TargetPair
    let emails: TargetPair
    let calls: TargetPair
    let interested: TargetPair
    let demos: TargetPair
    let trials: TargetPair
}

struct PipelineStageBucket: Decodable, Sendable, Identifiable {
    var id: String { stage }
    let stage: String
    let count: Int
    let estimatedValue: Int
}

struct TeamMemberPerformance: Decodable, Sendable, Identifiable {
    var id: String { adminId }
    let adminId: String
    let name: String
    let username: String
    let leadsAdded: Int
    let uniqueContacted: Int
    let whatsappSent: Int
    let emailsSent: Int
    let callsMade: Int
    let repliesReceived: Int
    let demosBooked: Int
    let trialsStarted: Int
    let paidConversions: Int
    let revenueAttributed: Int?
    let followUpsCompleted: Int
    let pendingFollowUps: Int
    let conversionRate: Double
    let targetCompletionPct: Int
}

struct LeadSourceStat: Decodable, Sendable, Identifiable {
    var id: String { source }
    let source: String
    let count: Int
    let converted: Int
}

struct SharedSalesTimelineItem: Decodable, Sendable, Identifiable {
    let id: String
    let leadId: String
    let companyName: String
    let adminName: String
    let channel: String
    let outcome: String
    let notes: String?
    let createdAt: String
}

struct SalesLeadsListResponse: Decodable, Sendable {
    let success: Bool
    let leads: [SalesLead]
    let pagination: PaginationMeta
}

struct SalesLead: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let companyName: String
    let contactName: String?
    let phone: String?
    let whatsapp: String?
    let email: String?
    let city: String?
    let state: String?
    let website: String?
    let address: String?
    let businessType: String?
    let technicianCount: Int?
    let estimatedClients: Int?
    let currentSoftware: String?
    let interestedPlan: String?
    let estimatedValue: Int
    let source: String
    let stage: String
    let priority: String
    let assignedToId: String?
    let assignedToName: String?
    let createdById: String
    let createdByName: String
    let nextFollowUpAt: String?
    let notes: String?
    let linkedOrganizationId: String?
    let convertedAt: String?
    let convertedRevenue: Int?
    let optOutWhatsapp: Bool
    let optOutEmail: Bool
    let createdAt: String
    let updatedAt: String

    var stageEnum: SalesPipelineStageV2 {
        SalesPipelineStageV2(rawValue: stage) ?? .newLead
    }
}

struct SalesLeadDetailResponse: Decodable, Sendable {
    let success: Bool
    let lead: SalesLead
    let stageHistory: [LeadStageHistoryItem]
    let activities: [SalesActivityItem]
    let followUps: [SalesFollowUpItem]
    let linkedOrganization: LinkedOrgSummary?
}

struct LeadStageHistoryItem: Decodable, Sendable, Identifiable {
    let id: String
    let previousStage: String?
    let newStage: String
    let updatedByName: String
    let note: String?
    let createdAt: String
}

struct SalesActivityItem: Decodable, Sendable, Identifiable {
    let id: String
    let leadId: String
    let adminId: String
    let adminName: String
    let channel: String
    let outcome: String
    let notes: String?
    let nextFollowUpAt: String?
    let verificationSource: String
    let createdAt: String
}

struct LinkedOrgSummary: Decodable, Sendable {
    let id: String
    let name: String
    let plan: String
    let status: String
    let amount: Int
    let expiresAt: String?
    let buildings: Int
    let equipment: Int
    let inspections: Int
    let reports: Int
}

struct SalesFollowUpsResponse: Decodable, Sendable {
    let success: Bool
    let followUps: [SalesFollowUpItem]
    let counts: FollowUpCountsDTO
}

struct FollowUpCountsDTO: Decodable, Sendable {
    let overdue: Int
    let today: Int
    let tomorrow: Int
    let thisWeek: Int
    let upcoming: Int
    let completed: Int
}

struct SalesFollowUpItem: Decodable, Sendable, Identifiable {
    let id: String
    let leadId: String
    let companyName: String?
    let contactName: String?
    let phone: String?
    let whatsapp: String?
    let leadStage: String?
    let assignedToId: String
    let assignedToName: String
    let kind: String
    let dueAt: String
    let status: String
    let notes: String?
    let completedAt: String?
    let bucket: String?
}

struct SalesTemplatesResponse: Decodable, Sendable {
    let success: Bool
    let templates: [SalesTemplate]
}

struct SalesTemplate: Decodable, Sendable, Identifiable {
    let id: String
    let name: String
    let category: String
    let language: String
    let channel: String
    let subject: String?
    let body: String

    func renderedBody(for lead: SalesLead, salespersonName: String) -> String {
        body
            .replacingOccurrences(of: "{{customer_name}}", with: lead.contactName ?? lead.companyName)
            .replacingOccurrences(of: "{{company_name}}", with: lead.companyName)
            .replacingOccurrences(of: "{{salesperson_name}}", with: salespersonName)
            .replacingOccurrences(of: "{{trial_end_date}}", with: "7 days")
            .replacingOccurrences(of: "{{demo_link}}", with: "https://www.vigilamc.com/#demo")
            .replacingOccurrences(of: "{{website_link}}", with: "https://www.vigilamc.com")
    }
}

struct SalesImportHistoryResponse: Decodable, Sendable {
    let success: Bool
    let imports: [SalesImportLogItem]
}

struct SalesImportLogItem: Decodable, Sendable, Identifiable {
    let id: String
    let adminName: String
    let fileName: String
    let totalRows: Int
    let importedCount: Int
    let duplicateCount: Int
    let failedCount: Int
    let createdAt: String
}
