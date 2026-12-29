import Foundation

enum InboxCategory: String, CaseIterable, Identifiable, Sendable {
    case all
    case demo
    case support
    case contact
    case alerts

    var id: String { rawValue }

    var label: String {
        switch self {
        case .all: "All"
        case .demo: "Demos & Leads"
        case .support: "Support"
        case .contact: "Contacts"
        case .alerts: "Alerts"
        }
    }
}

enum SalesPipelineStage: String, CaseIterable, Identifiable, Sendable {
    case newLead = "NEW"
    case contacted = "CONTACTED"
    case demoScheduled = "DEMO_SCHEDULED"
    case demoCompleted = "DEMO_COMPLETED"
    case freeTrial = "FREE_TRIAL"
    case negotiation = "NEGOTIATION"
    case converted = "CONVERTED"
    case lost = "ARCHIVED"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .newLead: "New Lead"
        case .contacted: "Contacted"
        case .demoScheduled: "Demo Scheduled"
        case .demoCompleted: "Demo Completed"
        case .freeTrial: "Free Trial"
        case .negotiation: "Negotiation"
        case .converted: "Converted"
        case .lost: "Lost / Archived"
        }
    }
}

struct InboxResponse: Decodable, Sendable {
    let success: Bool
    let items: [InboxItem]
    let counts: InboxCounts
}

struct InboxCounts: Decodable, Sendable {
    let all: Int
    let demo: Int
    let support: Int
    let contact: Int
    let alerts: Int
    let unread: Int
}

struct InboxItem: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let kind: String
    let category: String
    let title: String
    let subtitle: String
    let body: String?
    let email: String?
    let phone: String?
    let source: String
    let status: String
    let priority: String
    let createdAt: String
    let updatedAt: String
}

struct UpdateInboxStatusRequest: Encodable, Sendable {
    let id: String
    let kind: String
    let status: String
}
