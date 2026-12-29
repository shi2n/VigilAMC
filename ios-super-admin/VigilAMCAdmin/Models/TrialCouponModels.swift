import Foundation

struct CouponsListResponse: Decodable, Sendable {
    let success: Bool
    let coupons: [PromoCoupon]
    let total: Int
}

struct PromoCoupon: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let code: String
    let discountType: String
    let discountValue: Double
    let applicableCycle: String
    let yearlyDiscountValue: Double?
    let maxUses: Int?
    let usedCount: Int
    let expiresAt: String?
    let isActive: Bool
    let effectiveStatus: String
    let createdAt: String
}

struct CreateCouponRequest: Encodable, Sendable {
    let code: String
    let discountType: String
    let discountValue: Double
    let applicableCycle: String
    let yearlyDiscountValue: Double?
    let maxUses: Int?
    let expiresAt: String?
    let isActive: Bool
}

struct UpdateCouponStatusRequest: Encodable, Sendable {
    let isActive: Bool
}
