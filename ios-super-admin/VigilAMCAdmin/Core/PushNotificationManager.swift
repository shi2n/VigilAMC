import Foundation
import UIKit
import UserNotifications
import Observation

enum LoginNotificationFrequency: String, CaseIterable, Identifiable, Codable, Sendable {
    case everyLogin = "EVERY_LOGIN"
    case firstOfDay = "FIRST_OF_DAY"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .everyLogin: "Every Successful Login"
        case .firstOfDay: "First Login of the Day"
        }
    }
}

struct AdminNotificationPreferences: Codable, Equatable, Sendable {
    // 15 Event Categories
    var newAgencyRegistration = true
    var userLogin = true
    var newWebsiteEnquiry = true
    var newDemoRequest = true
    var newSubscription = true
    var paymentReceived = true
    var paymentFailed = true
    var freeTrialStarted = true
    var freeTrialExpiring = true
    var subscriptionCancelled = true
    var subscriptionRenewed = true
    var newSupportRequest = true
    var newFeedbackReceived = true
    var accountDeletionRequest = true
    var criticalSystemError = true

    // Granular Login Controls
    var loginNotifyOwners = true
    var loginNotifyTechnicians = false
    var loginNotifyClients = false
    var loginFrequency: LoginNotificationFrequency = .firstOfDay

    // Privacy
    var privacyFriendlyLockScreen = false
}

struct AdminNotificationHistoryItem: Codable, Identifiable, Sendable {
    let id: String
    let eventType: String
    let title: String
    let body: String
    let route: String?
    let entityId: String?
    let read: Bool
    let createdAt: String
}

struct AdminNotificationHistoryResponse: Decodable, Sendable {
    let success: Bool
    let notifications: [AdminNotificationHistoryItem]
    let unreadCount: Int
}

struct RegisterPushDevicePayload: Encodable, Sendable {
    let apnsToken: String
    let deviceName: String
    let apsEnvironment: String
    let preferences: AdminNotificationPreferences
}

struct RegisterPushDeviceResponse: Decodable, Sendable {
    let success: Bool
    let apnsConfigured: Bool
    let message: String
}

struct TestPushResponse: Decodable, Sendable {
    let success: Bool
    let delivered: Bool?
    let apnsConfigured: Bool?
    let message: String
}

struct DeepLinkTarget: Equatable, Sendable {
    let route: String
    let entityId: String?
}

@Observable
final class PushNotificationManager {
    static let shared = PushNotificationManager()

    var authorizationStatus: UNAuthorizationStatus = .notDetermined
    var apnsDeviceToken: String?
    var registrationError: String?
    var serverSyncStatus: String?
    var isApnsConfiguredOnServer: Bool?
    var history: [AdminNotificationHistoryItem] = []
    var unreadBadgeCount: Int = 0
    var pendingDeepLink: DeepLinkTarget?

    var preferences: AdminNotificationPreferences {
        didSet {
            persistPreferences()
            Task { await syncPreferencesWithServer() }
        }
    }

    private let prefsKey = "vigil_admin_push_prefs_v2"
    private let tokenKey = "vigil_admin_apns_token"

    init() {
        if let data = UserDefaults.standard.data(forKey: "vigil_admin_push_prefs_v2"),
           let decoded = try? JSONDecoder().decode(AdminNotificationPreferences.self, from: data) {
            self.preferences = decoded
        } else {
            self.preferences = AdminNotificationPreferences()
        }
        self.apnsDeviceToken = UserDefaults.standard.string(forKey: "vigil_admin_apns_token")
    }

    func refreshAuthorizationStatus() async {
        let settings = await UNUserNotificationCenter.current().notificationSettings()
        authorizationStatus = settings.authorizationStatus
        if settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional {
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    func requestPermissionAndRegister() async -> Bool {
        do {
            let granted = try await UNUserNotificationCenter.current().requestAuthorization(
                options: [.alert, .badge, .sound]
            )
            await refreshAuthorizationStatus()
            if granted {
                UIApplication.shared.registerForRemoteNotifications()
            }
            return granted
        } catch {
            registrationError = error.localizedDescription
            return false
        }
    }

    func didRegisterForRemoteNotifications(deviceToken: Data) {
        let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
        apnsDeviceToken = hex
        registrationError = nil
        UserDefaults.standard.set(hex, forKey: tokenKey)
        Task { await syncPreferencesWithServer() }
    }

    func didFailToRegisterForRemoteNotifications(error: Error) {
        registrationError = error.localizedDescription
    }

    func syncPreferencesWithServer() async {
        guard let token = apnsDeviceToken, !token.isEmpty else { return }
        #if DEBUG
        let apsEnv = "sandbox"
        #else
        let apsEnv = "production"
        #endif

        let payload = RegisterPushDevicePayload(
            apnsToken: token,
            deviceName: UIDevice.current.name,
            apsEnvironment: apsEnv,
            preferences: preferences
        )
        do {
            let res: RegisterPushDeviceResponse = try await APIClient.shared.request(
                "/api/admin/device-token",
                method: "POST",
                body: payload
            )
            isApnsConfiguredOnServer = res.apnsConfigured
            serverSyncStatus = res.message
        } catch {
            serverSyncStatus = error.localizedDescription
        }
    }

    func loadHistory(isPreview: Bool) async {
        if isPreview {
            let iso = ISO8601DateFormatter().string(from: .now)
            history = [
                AdminNotificationHistoryItem(id: "n1", eventType: "NEW_AGENCY_REGISTRATION", title: "🎉 New Agency Registered", body: "Apex Fire Services from Delhi has registered on VigilAMC.", route: "agency", entityId: "org-preview-1", read: false, createdAt: iso),
                AdminNotificationHistoryItem(id: "n2", eventType: "NEW_SUBSCRIPTION", title: "💰 New Subscription", body: "Metro Shield Fire purchased the Pro Monthly plan for ₹2,500.", route: "revenue", entityId: nil, read: false, createdAt: iso),
                AdminNotificationHistoryItem(id: "n3", eventType: "NEW_DEMO_REQUEST", title: "📅 New Demo Request", body: "Vikram Malhotra has requested a VigilAMC product demonstration.", route: "inbox", entityId: "inq-1", read: true, createdAt: iso)
            ]
            unreadBadgeCount = 2
            return
        }
        do {
            let res: AdminNotificationHistoryResponse = try await APIClient.shared.request("/api/admin/notifications")
            history = res.notifications
            unreadBadgeCount = res.unreadCount
            try? await UNUserNotificationCenter.current().setBadgeCount(res.unreadCount)
        } catch {
            // Keep existing local history on transient network failure
        }
    }

    func sendTestPush() async -> TestPushResponse {
        do {
            let body: [String: String] = apnsDeviceToken.map { ["apnsToken": $0] } ?? [:]
            return try await APIClient.shared.request(
                "/api/admin/notifications/test",
                method: "POST",
                body: body
            )
        } catch {
            return TestPushResponse(success: false, delivered: false, apnsConfigured: false, message: error.localizedDescription)
        }
    }

    func handleIncomingNotification(route: String, entityId: String?, openDeepLink: Bool) {
        if openDeepLink {
            pendingDeepLink = DeepLinkTarget(route: route, entityId: entityId)
        }
    }

    private func persistPreferences() {
        if let data = try? JSONEncoder().encode(preferences) {
            UserDefaults.standard.set(data, forKey: prefsKey)
        }
    }
}

final class VigilAppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in
            PushNotificationManager.shared.didRegisterForRemoteNotifications(deviceToken: deviceToken)
        }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        Task { @MainActor in
            PushNotificationManager.shared.didFailToRegisterForRemoteNotifications(error: error)
        }
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        let userInfo = notification.request.content.userInfo
        let route = userInfo["route"] as? String ?? "overview"
        let entityId = userInfo["entityId"] as? String
        await MainActor.run {
            PushNotificationManager.shared.handleIncomingNotification(route: route, entityId: entityId, openDeepLink: false)
        }
        return [.banner, .list, .sound, .badge]
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        let userInfo = response.notification.request.content.userInfo
        let route = userInfo["route"] as? String ?? "overview"
        let entityId = userInfo["entityId"] as? String
        await MainActor.run {
            PushNotificationManager.shared.handleIncomingNotification(route: route, entityId: entityId, openDeepLink: true)
        }
    }
}
