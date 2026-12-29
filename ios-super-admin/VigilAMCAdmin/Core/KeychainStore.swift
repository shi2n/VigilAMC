import Foundation
import Security

struct SavedNativeSession: Codable, Sendable, Equatable {
    var accessToken: String
    var accessTokenExpiresAt: String
    var refreshToken: String?
    var refreshTokenExpiresAt: String?
    var deviceSessionId: String?
    var admin: SuperAdminProfile
}

enum KeychainStore {
    private static let service = "com.vigilamc.superadmin.session.v2"
    private static let deviceIdAccount = "stable_ios_device_id"

    private static func sessionAccount(for environment: BackendEnvironment) -> String {
        "session_\(environment.rawValue)"
    }

    static func stableDeviceId() -> String {
        if let existing = loadString(account: deviceIdAccount), !existing.isEmpty {
            return existing
        }
        let generated = "ios-\(UUID().uuidString.lowercased())"
        saveString(generated, account: deviceIdAccount)
        return generated
    }

    static func saveSession(_ session: SavedNativeSession, for environment: BackendEnvironment) {
        guard let data = try? JSONEncoder().encode(session) else { return }
        saveData(data, account: sessionAccount(for: environment))
    }

    static func loadSession(for environment: BackendEnvironment) -> SavedNativeSession? {
        guard let data = loadData(account: sessionAccount(for: environment)) else { return nil }
        return try? JSONDecoder().decode(SavedNativeSession.self, from: data)
    }

    static func clearSession(for environment: BackendEnvironment) {
        delete(account: sessionAccount(for: environment))
    }

    private static func saveString(_ value: String, account: String) {
        guard let data = value.data(using: .utf8) else { return }
        saveData(data, account: account)
    }

    private static func loadString(account: String) -> String? {
        guard let data = loadData(account: account) else { return nil }
        return String(data: data, encoding: .utf8)
    }

    private static func saveData(_ data: Data, account: String) {
        delete(account: account)
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData as String: data
        ]
        SecItemAdd(query as CFDictionary, nil)
    }

    private static func loadData(account: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else { return nil }
        return data
    }

    private static func delete(account: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        SecItemDelete(query as CFDictionary)
    }
}
