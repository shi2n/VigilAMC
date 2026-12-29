import Foundation

struct CampaignsListResponse: Decodable, Sendable {
    let success: Bool
    let campaigns: [CampaignRecord]
}

struct CampaignRecord: Decodable, Sendable, Identifiable {
    let id: String
    let title: String
    let message: String
    let audience: String
    let recipientCount: Int
    let status: String
    let testOnly: Bool
    let scheduledFor: String?
    let createdAt: String
    let createdBy: String
}

struct CampaignEstimateResponse: Decodable, Sendable {
    let success: Bool
    let audience: String
    let recipientCount: Int
}

struct CreateCampaignRequest: Encodable, Sendable {
    let title: String
    let message: String
    let audience: String
    let planFilter: String?
    let destinationLink: String?
    let scheduledFor: String?
    let testOnly: Bool
    let idempotencyKey: String
}

struct CreateCampaignResponse: Decodable, Sendable {
    let success: Bool
    let status: String
    let recipientCount: Int?
    let message: String
}

struct SystemHealthResponse: Decodable, Sendable {
    let success: Bool
    let checkedAt: String
    let environment: String
    let region: String
    let services: SystemHealthServices
    let queues: SystemHealthQueues
}

struct SystemHealthServices: Decodable, Sendable {
    let api: ServiceCheckStatus
    let database: ServiceCheckStatus
    let razorpay: ServiceCheckStatus
    let email: ServiceCheckStatus
    let pushApns: ServiceCheckStatus
}

struct ServiceCheckStatus: Decodable, Sendable {
    let status: String
    let latencyMs: Int?
    let detail: String
}

struct SystemHealthQueues: Decodable, Sendable {
    let syncTotal24h: Int
    let syncSynced24h: Int
    let syncFailedCount: Int
    let syncPendingCount: Int
    let unsentPush24h: Int
}

struct AuditLogsResponse: Decodable, Sendable {
    let success: Bool
    let logs: [AuditLogRecord]
    let total: Int
}

struct AuditLogRecord: Decodable, Sendable, Identifiable {
    let id: String
    let adminId: String
    let adminEmail: String?
    let action: String
    let targetType: String
    let targetId: String
    let ipAddress: String?
    let timestamp: String
}

struct GlobalSearchResponse: Decodable, Sendable {
    let success: Bool
    let query: String
    let agencies: [SearchAgencyHit]
    let users: [SearchUserHit]
    let enquiries: [SearchEnquiryHit]
    let coupons: [SearchCouponHit]
}

struct SearchAgencyHit: Decodable, Sendable, Identifiable {
    let id: String
    let name: String
    let city: String?
    let state: String?
    let plan: String
    let subscriptionStatus: String
}

struct SearchUserHit: Decodable, Sendable, Identifiable {
    let id: String
    let fullName: String?
    let email: String
    let role: String
    let status: String
    let organizationId: String?
}

struct SearchEnquiryHit: Decodable, Sendable, Identifiable {
    let id: String
    let name: String?
    let company: String?
    let email: String
    let type: String
    let status: String
}

struct SearchCouponHit: Decodable, Sendable, Identifiable {
    let id: String
    let code: String
    let discountType: String
    let discountValue: Double
    let isActive: Bool
}
