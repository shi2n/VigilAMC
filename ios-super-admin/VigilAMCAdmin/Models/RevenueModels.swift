import Foundation

struct RevenueResponse: Decodable, Sendable {
    let success: Bool
    let currency: String
    let catalogPlans: [CatalogPlanSpec]
    let summary: RevenueSummary
    let revenueByPlan: [PlanRevenueSlice]
    let razorpay: RazorpayStatusInfo
    let transactions: [RazorpayTransaction]
}

struct CatalogPlanSpec: Decodable, Sendable, Identifiable {
    let id: String
    let name: String
    let monthlyPrice: Int
    let yearlyTotalPrice: Int
    let yearlyMonthlyRate: Int
}

struct RevenueSummary: Decodable, Sendable {
    let mrr: Int
    let arr: Int
    let arpu: Int
    let activePaidCount: Int
    let monthlySubscribers: Int
    let annualSubscribers: Int
    let upcomingExpected30d: Int
    let renewalCount30d: Int
    let totalCollected: Int?
    let todayCollected: Int?
    let monthCollected: Int?
    let yearCollected: Int?
    let successfulPaymentsCount: Int?
    let failedPaymentsCount: Int?
    let refundedAmount: Int?
}

struct PlanRevenueSlice: Decodable, Sendable, Identifiable {
    var id: String { plan }
    let plan: String
    let name: String
    let count: Int
    let mrr: Int
}

struct RazorpayStatusInfo: Decodable, Sendable {
    let connected: Bool
    let error: String?
    let activeRazorpaySubscriptions: Int
}

struct RazorpayTransaction: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let amount: Int
    let currency: String
    let status: String
    let method: String?
    let email: String?
    let contact: String?
    let orderId: String?
    let invoiceId: String?
    let description: String?
    let errorDescription: String?
    let refundStatus: String?
    let amountRefunded: Int
    let createdAt: String?
}
