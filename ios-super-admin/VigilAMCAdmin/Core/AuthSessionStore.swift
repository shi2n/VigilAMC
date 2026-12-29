import Foundation
import UIKit
import Observation

@Observable
final class AuthSessionStore {
    enum AuthState: Equatable {
        case checking
        case signedOut
        case awaitingOTP(challengeId: String, username: String, message: String)
        case authenticated
    }

    var state: AuthState = .checking
    var adminProfile: SuperAdminProfile?
    var sessionExpiresAt: String?
    var refreshExpiresAt: String?
    var currentDeviceSessionId: String?
    var isLocked: Bool = false
    var isPreviewSession: Bool = false

    /// Non-destructive banner shown when the device is offline or backend is temporarily unreachable
    /// so saved Keychain credentials are NEVER wiped by transient network/server failures.
    var connectionWarning: String?
    var signedOutReason: String?

    var environment: BackendEnvironment {
        didSet {
            guard oldValue != environment else { return }
            UserDefaults.standard.set(environment.rawValue, forKey: "vigil_admin_env")
            Task { await bootstrap() }
        }
    }

    var faceIDEnabled: Bool {
        didSet { UserDefaults.standard.set(faceIDEnabled, forKey: "vigil_admin_faceid") }
    }

    var autoLockDuration: AutoLockDuration {
        didSet { UserDefaults.standard.set(autoLockDuration.rawValue, forKey: "vigil_admin_autolock") }
    }

    var appearance: AppAppearance {
        didSet { UserDefaults.standard.set(appearance.rawValue, forKey: "vigil_admin_appearance") }
    }

    private var backgroundedAt: Date?
    private var inFlightRefreshTask: Task<Bool, Never>?

    init() {
        let savedEnv = UserDefaults.standard.string(forKey: "vigil_admin_env")
        self.environment = BackendEnvironment(rawValue: savedEnv ?? "") ?? .production
        self.faceIDEnabled = UserDefaults.standard.object(forKey: "vigil_admin_faceid") as? Bool ?? true
        let savedLock = UserDefaults.standard.object(forKey: "vigil_admin_autolock") as? Int ?? AutoLockDuration.oneMinute.rawValue
        self.autoLockDuration = AutoLockDuration(rawValue: savedLock) ?? .oneMinute
        let savedApp = UserDefaults.standard.string(forKey: "vigil_admin_appearance")
        self.appearance = AppAppearance(rawValue: savedApp ?? "") ?? .system

        APIClient.shared.tokenRefresher = { [weak self] in
            guard let self else { return false }
            return await self.refreshUsingTrustedDeviceToken()
        }
    }

    func bootstrap() async {
        connectionWarning = nil

        if ProcessInfo.processInfo.arguments.contains("-UITestPreviewMode") {
            enterSyntheticPreviewSession()
            return
        }

        guard let saved = KeychainStore.loadSession(for: environment) else {
            APIClient.shared.configure(environment: environment, token: nil)
            adminProfile = nil
            sessionExpiresAt = nil
            refreshExpiresAt = nil
            currentDeviceSessionId = nil
            isLocked = false
            state = .signedOut
            return
        }

        // Restore immediately into authenticated + Face ID locked state so Face ID appears instantly on launch!
        APIClient.shared.configure(environment: environment, token: saved.accessToken)
        adminProfile = saved.admin
        sessionExpiresAt = saved.accessTokenExpiresAt
        refreshExpiresAt = saved.refreshTokenExpiresAt
        currentDeviceSessionId = saved.deviceSessionId
        isPreviewSession = false
        state = .authenticated
        if faceIDEnabled {
            isLocked = true
        }

        // Validate or transparently refresh access token in the background WITHOUT wiping Keychain on network/5xx errors
        await validateOrRefreshSessionInBackground(saved: saved)
    }

    private func validateOrRefreshSessionInBackground(saved: SavedNativeSession) async {
        // If access token is already expired or expiring within 2 minutes, proactively rotate via refresh token first
        if let expDate = VigilFormatters.parseISO(saved.accessTokenExpiresAt),
           expDate.timeIntervalSinceNow < 120,
           saved.refreshToken != nil {
            _ = await refreshUsingTrustedDeviceToken()
            return
        }

        do {
            let response: AdminMeResponse = try await APIClient.shared.request(
                "/api/admin/auth/me",
                allowAutoRefresh: true
            )
            adminProfile = response.admin
            sessionExpiresAt = response.expiresAt
            connectionWarning = nil
        } catch let apiError as APIError {
            if apiError.isUnauthorized {
                let refreshed = await refreshUsingTrustedDeviceToken()
                if !refreshed && state == .authenticated {
                    // Only cleared inside refreshUsingTrustedDeviceToken if server confirmed revocation/expiry
                }
            } else if apiError.isConfirmedSessionInvalidation {
                invalidateSessionLocally(reason: apiError.localizedDescription)
            } else {
                // Offline, timeout, 5xx, or decoding error: NEVER delete Keychain session!
                connectionWarning = "Offline or server temporarily unavailable. Your session is preserved."
            }
        } catch {
            connectionWarning = "Unable to reach VigilAMC server. Your session is preserved."
        }
    }

    func startLogin(username: String, password: String) async throws {
        signedOutReason = nil
        connectionWarning = nil
        APIClient.shared.configure(environment: environment, token: nil)

        let cleanUsername = username.trimmingCharacters(in: .whitespacesAndNewlines)
        let payload = AdminLoginRequest(username: cleanUsername, password: password)
        let response: AdminLoginResponse = try await APIClient.shared.request(
            "/api/admin/auth/login",
            method: "POST",
            body: payload,
            allowAutoRefresh: false
        )
        state = .awaitingOTP(
            challengeId: response.challengeId,
            username: cleanUsername,
            message: response.message
        )
    }

    func verifyOTP(challengeId: String, otp: String, rememberDevice: Bool) async throws {
        let payload = AdminVerifyOTPRequest(
            challengeId: challengeId,
            otp: otp.trimmingCharacters(in: .whitespacesAndNewlines),
            trustBrowser: rememberDevice,
            rememberDevice: rememberDevice,
            deviceId: KeychainStore.stableDeviceId(),
            deviceName: UIDevice.current.name
        )
        let response: AdminVerifyOTPResponse = try await APIClient.shared.request(
            "/api/admin/auth/verify-otp",
            method: "POST",
            body: payload,
            allowAutoRefresh: false
        )

        guard let accessToken = response.resolvedAccessToken, !accessToken.isEmpty else {
            throw APIError.serverError(
                502,
                "The backend at \(environment.baseURL.host() ?? "server") does not yet have the updated native iOS authentication deployed. Deploy branch feat/ios-super-admin to enable persistent iOS sign-in."
            )
        }

        let profile = response.admin ?? SuperAdminProfile(
            id: "founder",
            username: "founder",
            fullName: "Founder",
            role: "SUPER_ADMIN"
        )
        let saved = SavedNativeSession(
            accessToken: accessToken,
            accessTokenExpiresAt: response.resolvedAccessExpiry ?? "",
            refreshToken: response.refreshToken,
            refreshTokenExpiresAt: response.refreshTokenExpiresAt,
            deviceSessionId: response.deviceSessionId,
            admin: profile
        )

        KeychainStore.saveSession(saved, for: environment)
        APIClient.shared.configure(environment: environment, token: accessToken)
        adminProfile = profile
        sessionExpiresAt = saved.accessTokenExpiresAt
        refreshExpiresAt = saved.refreshTokenExpiresAt
        currentDeviceSessionId = saved.deviceSessionId
        connectionWarning = nil
        signedOutReason = nil
        isPreviewSession = false
        isLocked = false
        state = .authenticated
    }

    /// Single-flight rotating refresh token exchange. Never wipes Keychain on network/5xx errors.
    func refreshUsingTrustedDeviceToken() async -> Bool {
        if let existing = inFlightRefreshTask {
            return await existing.value
        }

        let task = Task<Bool, Never> { [weak self] in
            guard let self else { return false }
            defer { self.inFlightRefreshTask = nil }

            guard !self.isPreviewSession else { return true }
            guard let saved = KeychainStore.loadSession(for: self.environment) else {
                return false
            }
            guard let refreshToken = saved.refreshToken, !refreshToken.isEmpty else {
                // Non-remembered session whose short-lived access token expired
                self.invalidateSessionLocally(reason: "Your temporary session expired. Sign in with 'Remember this iPhone' enabled to stay signed in.")
                return false
            }

            do {
                let response: AdminRefreshResponse = try await APIClient.shared.request(
                    "/api/admin/auth/refresh",
                    method: "POST",
                    body: AdminRefreshRequest(refreshToken: refreshToken),
                    allowAutoRefresh: false
                )

                guard let newAccessToken = response.resolvedAccessToken, !newAccessToken.isEmpty else {
                    self.connectionWarning = "Session renewal returned an unexpected response."
                    return false
                }

                let updated = SavedNativeSession(
                    accessToken: newAccessToken,
                    accessTokenExpiresAt: response.resolvedAccessExpiry,
                    refreshToken: response.refreshToken ?? refreshToken,
                    refreshTokenExpiresAt: response.refreshTokenExpiresAt ?? saved.refreshTokenExpiresAt,
                    deviceSessionId: response.deviceSessionId ?? saved.deviceSessionId,
                    admin: response.admin
                )

                KeychainStore.saveSession(updated, for: self.environment)
                APIClient.shared.updateToken(newAccessToken)
                self.adminProfile = response.admin
                self.sessionExpiresAt = updated.accessTokenExpiresAt
                self.refreshExpiresAt = updated.refreshTokenExpiresAt
                self.currentDeviceSessionId = updated.deviceSessionId
                self.connectionWarning = nil
                return true
            } catch let apiError as APIError {
                if apiError.isConfirmedSessionInvalidation {
                    self.invalidateSessionLocally(reason: apiError.localizedDescription)
                } else {
                    // Network error, timeout, 500, or decoding error -> preserve Keychain!
                    self.connectionWarning = "Could not refresh session right now. Check your connection and retry."
                }
                return false
            } catch {
                self.connectionWarning = "Offline — saved session preserved."
                return false
            }
        }

        inFlightRefreshTask = task
        return await task.value
    }

    func refreshSession() async throws {
        let ok = await refreshUsingTrustedDeviceToken()
        if !ok, let warning = connectionWarning {
            throw APIError.network(warning)
        }
    }

    func signOut() async {
        if !isPreviewSession {
            let saved = KeychainStore.loadSession(for: environment)
            let payload = AdminLogoutRequest(
                refreshToken: saved?.refreshToken,
                deviceSessionId: saved?.deviceSessionId
            )
            let _: GenericActionResponse? = try? await APIClient.shared.request(
                "/api/admin/auth/logout",
                method: "POST",
                body: payload,
                allowAutoRefresh: false
            )
        }
        invalidateSessionLocally(reason: nil)
    }

    func handleUnauthorized() {
        guard !isPreviewSession else { return }
        Task {
            let refreshed = await refreshUsingTrustedDeviceToken()
            if !refreshed && state == .authenticated {
                // Only sign out if refreshUsingTrustedDeviceToken confirmed revocation/expiration
            }
        }
    }

    private func invalidateSessionLocally(reason: String?) {
        KeychainStore.clearSession(for: environment)
        APIClient.shared.updateToken(nil)
        adminProfile = nil
        sessionExpiresAt = nil
        refreshExpiresAt = nil
        currentDeviceSessionId = nil
        connectionWarning = nil
        signedOutReason = reason
        isPreviewSession = false
        isLocked = false
        state = .signedOut
    }

    func noteDidEnterBackground() {
        backgroundedAt = .now
    }

    func noteDidBecomeActive() {
        guard state == .authenticated, faceIDEnabled, !isPreviewSession else { return }
        if let backgroundedAt {
            let elapsed = Date.now.timeIntervalSince(backgroundedAt)
            if elapsed >= Double(autoLockDuration.rawValue) {
                isLocked = true
            }
        }
        backgroundedAt = nil
    }

    func unlockWithBiometrics() async -> Bool {
        let ok = await BiometricAuthManager.authenticate(reason: "Unlock VigilAMC Admin")
        if ok {
            isLocked = false
            // Proactively refresh access token after Face ID unlock if needed
            if let saved = KeychainStore.loadSession(for: environment) {
                await validateOrRefreshSessionInBackground(saved: saved)
            }
        }
        return ok
    }

    func enterSyntheticPreviewSession() {
        isPreviewSession = true
        adminProfile = SuperAdminProfile(
            id: "preview-founder",
            username: "founder",
            fullName: "Shaizan (Founder)",
            role: "SUPER_ADMIN"
        )
        sessionExpiresAt = ISO8601DateFormatter().string(from: Date.now.addingTimeInterval(900))
        refreshExpiresAt = ISO8601DateFormatter().string(from: Date.now.addingTimeInterval(86400 * 90))
        isLocked = false
        state = .authenticated
    }
}
