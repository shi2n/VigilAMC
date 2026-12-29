import Foundation

struct SuperAdminProfile: Codable, Sendable, Equatable {
    let id: String
    let username: String
    let fullName: String?
    let role: String
}

struct AdminLoginRequest: Encodable, Sendable {
    let username: String
    let password: String
}

struct AdminLoginResponse: Decodable, Sendable {
    let success: Bool
    let challengeId: String
    let expiresInSeconds: Int
    let message: String
}

struct AdminVerifyOTPRequest: Encodable, Sendable {
    let challengeId: String
    let otp: String
    let trustBrowser: Bool
    let rememberDevice: Bool
    let deviceId: String
    let deviceName: String
}

struct AdminVerifyOTPResponse: Decodable, Sendable {
    let success: Bool
    let message: String
    let accessToken: String?
    let accessTokenExpiresAt: String?
    let sessionToken: String?
    let expiresAt: String?
    let refreshToken: String?
    let refreshTokenExpiresAt: String?
    let deviceSessionId: String?
    let admin: SuperAdminProfile?

    var resolvedAccessToken: String? {
        accessToken ?? sessionToken
    }

    var resolvedAccessExpiry: String? {
        accessTokenExpiresAt ?? expiresAt
    }
}

struct AdminRefreshRequest: Encodable, Sendable {
    let refreshToken: String
}

struct AdminLogoutRequest: Encodable, Sendable {
    let refreshToken: String?
    let deviceSessionId: String?
}

struct AdminMeResponse: Decodable, Sendable {
    let success: Bool
    let admin: SuperAdminProfile
    let expiresAt: String
    let issuedAt: String
}

struct AdminRefreshResponse: Decodable, Sendable {
    let success: Bool
    let accessToken: String?
    let accessTokenExpiresAt: String?
    let sessionToken: String?
    let expiresAt: String
    let refreshToken: String?
    let refreshTokenExpiresAt: String?
    let deviceSessionId: String?
    let admin: SuperAdminProfile

    var resolvedAccessToken: String? {
        accessToken ?? sessionToken
    }

    var resolvedAccessExpiry: String {
        accessTokenExpiresAt ?? expiresAt
    }
}

struct TrustedDeviceSessionsResponse: Decodable, Sendable {
    let success: Bool
    let sessions: [TrustedDeviceSession]
}

struct TrustedDeviceSession: Decodable, Sendable, Identifiable {
    let id: String
    let deviceId: String
    let deviceName: String
    let platform: String
    let expiresAt: String
    let lastUsedAt: String
    let ipAddress: String?
    let createdAt: String
}

struct GenericActionResponse: Decodable, Sendable {
    let success: Bool
    let message: String?
}
