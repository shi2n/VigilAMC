import SwiftUI

struct SettingsView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(PushNotificationManager.self) private var pushManager
    @State private var auditLogs: [AuditLogRecord] = []
    @State private var trustedDevices: [TrustedDeviceSession] = []
    @State private var showSignOutConfirm = false
    @State private var showRevokeAllConfirm = false
    @State private var refreshStatusMessage: String?
    @State private var testPushMessage: String?
    @State private var isSendingTestPush = false

    var body: some View {
        @Bindable var auth = authStore
        @Bindable var push = pushManager

        Form {
            Section("Founder Profile") {
                LabeledContent("Name", value: auth.adminProfile?.fullName ?? "Super Admin")
                LabeledContent("Username", value: auth.adminProfile?.username ?? "founder")
                LabeledContent("Role", value: auth.adminProfile?.role ?? "SUPER_ADMIN")
                if let exp = auth.refreshExpiresAt {
                    LabeledContent("Trusted Device Valid Until", value: VigilFormatters.mediumDate(exp))
                }
                if let exp = auth.sessionExpiresAt {
                    LabeledContent("Access Token Refresh", value: VigilFormatters.dateTime(exp))
                }
                Button("Renew Session Token") {
                    Task {
                        do {
                            try await auth.refreshSession()
                            refreshStatusMessage = "Trusted device session rotated cleanly."
                        } catch {
                            refreshStatusMessage = error.localizedDescription
                        }
                    }
                }
                .foregroundStyle(VigilTheme.flame)

                if let refreshStatusMessage {
                    Text(refreshStatusMessage).font(.footnote).foregroundStyle(.secondary)
                }
            }

            Section("Security & Biometrics") {
                Toggle("Require \(BiometricAuthManager.availableKind.label)", isOn: $auth.faceIDEnabled)
                    .tint(VigilTheme.flame)

                Picker("Auto-Lock Delay", selection: $auth.autoLockDuration) {
                    ForEach(AutoLockDuration.allCases) { option in
                        Text(option.displayName).tag(option)
                    }
                }

                Button("Lock App Now") {
                    auth.isLocked = true
                }
            }

            Section("Appearance") {
                Picker("Theme", selection: $auth.appearance) {
                    ForEach(AppAppearance.allCases) { theme in
                        Text(theme.displayName).tag(theme)
                    }
                }
                .pickerStyle(.segmented)
            }

            Section("APNs Push Status") {
                LabeledContent("Permission", value: permissionLabel(push.authorizationStatus))
                LabeledContent(
                    "Device Token",
                    value: push.apnsDeviceToken.map { "\($0.prefix(8))…\($0.suffix(6))" } ?? "Not Registered"
                )
                if let err = push.registrationError {
                    Text(err).font(.footnote).foregroundStyle(VigilTheme.danger)
                }
                if let sync = push.serverSyncStatus {
                    Text(sync).font(.footnote).foregroundStyle(.secondary)
                }

                Button("Enable & Register APNs Push") {
                    Task { _ = await push.requestPermissionAndRegister() }
                }
                .foregroundStyle(VigilTheme.flame)

                Button {
                    Task {
                        isSendingTestPush = true
                        let res = await push.sendTestPush()
                        testPushMessage = res.message
                        isSendingTestPush = false
                    }
                } label: {
                    HStack {
                        Text("Send Test Push to This iPhone")
                        Spacer()
                        if isSendingTestPush { ProgressView() }
                    }
                }
                .foregroundStyle(VigilTheme.flame)
                .disabled(isSendingTestPush)

                if let testPushMessage {
                    Text(testPushMessage).font(.footnote).foregroundStyle(.secondary)
                }

                Toggle("Privacy-Friendly Lock Screen Previews", isOn: $push.preferences.privacyFriendlyLockScreen)
                    .tint(VigilTheme.flame)
            }

            Section("Login Notification Controls") {
                Toggle("User Logins", isOn: $push.preferences.userLogin).tint(VigilTheme.flame)
                if push.preferences.userLogin {
                    Toggle("Agency Owners", isOn: $push.preferences.loginNotifyOwners).tint(VigilTheme.flame)
                    Toggle("Field Technicians", isOn: $push.preferences.loginNotifyTechnicians).tint(VigilTheme.flame)
                    Toggle("Client Portal Users", isOn: $push.preferences.loginNotifyClients).tint(VigilTheme.flame)
                    Picker("Login Frequency", selection: $push.preferences.loginFrequency) {
                        ForEach(LoginNotificationFrequency.allCases) { freq in
                            Text(freq.label).tag(freq)
                        }
                    }
                }
            }

            Section("Event Notification Categories") {
                Toggle("1. New Agency Registration", isOn: $push.preferences.newAgencyRegistration).tint(VigilTheme.flame)
                Toggle("3. New Website Enquiry", isOn: $push.preferences.newWebsiteEnquiry).tint(VigilTheme.flame)
                Toggle("4. New Demo Request", isOn: $push.preferences.newDemoRequest).tint(VigilTheme.flame)
                Toggle("5. New Subscription", isOn: $push.preferences.newSubscription).tint(VigilTheme.flame)
                Toggle("6. Payment Received", isOn: $push.preferences.paymentReceived).tint(VigilTheme.flame)
                Toggle("7. Payment Failed", isOn: $push.preferences.paymentFailed).tint(VigilTheme.flame)
                Toggle("8. Free Trial Started", isOn: $push.preferences.freeTrialStarted).tint(VigilTheme.flame)
                Toggle("9. Free Trial Expiring", isOn: $push.preferences.freeTrialExpiring).tint(VigilTheme.flame)
                Toggle("10. Subscription Cancelled", isOn: $push.preferences.subscriptionCancelled).tint(VigilTheme.flame)
                Toggle("11. Subscription Renewed", isOn: $push.preferences.subscriptionRenewed).tint(VigilTheme.flame)
                Toggle("12. New Support Request", isOn: $push.preferences.newSupportRequest).tint(VigilTheme.flame)
                Toggle("13. New Feedback Received", isOn: $push.preferences.newFeedbackReceived).tint(VigilTheme.flame)
                Toggle("14. Account Deletion Request", isOn: $push.preferences.accountDeletionRequest).tint(VigilTheme.flame)
                Toggle("15. Critical System Errors", isOn: $push.preferences.criticalSystemError).tint(VigilTheme.flame)
            }

            Section("Backend Environment") {
                Picker("Target Server", selection: $auth.environment) {
                    ForEach(BackendEnvironment.allCases) { env in
                        Text(env.displayName).tag(env)
                    }
                }
                LabeledContent("Endpoint", value: auth.environment.baseURL.absoluteString)
                    .font(.footnote)
                LabeledContent("App Version", value: "1.0.0 (1)")
            }

            Section("Recent Administrative Audit Logs") {
                if auditLogs.isEmpty {
                    Text("No audit entries loaded.")
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(auditLogs.prefix(15)) { log in
                        VStack(alignment: .leading, spacing: 3) {
                            HStack {
                                Text(log.action.replacingOccurrences(of: "_", with: " "))
                                    .font(.subheadline)
                                    .bold()
                                Spacer()
                                Text(VigilFormatters.relative(log.timestamp))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Text("\(log.targetType) · \(log.adminEmail ?? "Super Admin")")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            }

            Section("Trusted Devices") {
                if trustedDevices.isEmpty {
                    Text("No active trusted device sessions listed.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                } else {
                    ForEach(trustedDevices) { device in
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                HStack(spacing: 6) {
                                    Text(device.deviceName).font(.subheadline).bold()
                                    if device.id == auth.currentDeviceSessionId {
                                        StatusPill(text: "This iPhone", tint: VigilTheme.success)
                                    }
                                }
                                Text("Last active \(VigilFormatters.relative(device.lastUsedAt)) · Expires \(VigilFormatters.mediumDate(device.expiresAt))")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Button("Revoke", role: .destructive) {
                                Task { await revokeDevice(sessionId: device.id) }
                            }
                            .font(.caption)
                        }
                    }
                }

                Button("Sign Out All Devices", role: .destructive) {
                    showRevokeAllConfirm = true
                }
            }

            Section {
                Button("Sign Out", role: .destructive) {
                    showSignOutConfirm = true
                }
            }
        }
        .navigationTitle("Settings")
        .confirmationDialog("Sign Out All Trusted Devices?", isPresented: $showRevokeAllConfirm, titleVisibility: .visible) {
            Button("Revoke All Devices", role: .destructive) {
                Task { await revokeAllDevices() }
            }
        } message: {
            Text("Revokes all 90-day trusted device sessions on the server immediately.")
        }
        .confirmationDialog("Sign Out of VigilAMC Admin?", isPresented: $showSignOutConfirm, titleVisibility: .visible) {
            Button("Sign Out", role: .destructive) {
                Task { await authStore.signOut() }
            }
        } message: {
            Text("Removes the Super Admin session token from Keychain on this iPhone.")
        }
        .task {
            if authStore.isPreviewSession {
                auditLogs = [
                    AuditLogRecord(id: "a1", adminId: "preview", adminEmail: "founder", action: "SUPER_ADMIN_LOGIN", targetType: "SESSION", targetId: "preview", ipAddress: "127.0.0.1", timestamp: ISO8601DateFormatter().string(from: .now))
                ]
                return
            }
            if let res: AuditLogsResponse = try? await APIClient.shared.request("/api/admin/audit-logs", query: [URLQueryItem(name: "limit", value: "20")]) {
                auditLogs = res.logs
            }
            if let devRes: TrustedDeviceSessionsResponse = try? await APIClient.shared.request("/api/admin/auth/sessions") {
                trustedDevices = devRes.sessions
            }
        }
    }

    private func revokeDevice(sessionId: String) async {
        let _: GenericActionResponse? = try? await APIClient.shared.request(
            "/api/admin/auth/sessions",
            method: "DELETE",
            query: [URLQueryItem(name: "sessionId", value: sessionId)]
        )
        trustedDevices.removeAll { $0.id == sessionId }
        if sessionId == authStore.currentDeviceSessionId {
            await authStore.signOut()
        }
    }

    private func revokeAllDevices() async {
        let _: GenericActionResponse? = try? await APIClient.shared.request(
            "/api/admin/auth/sessions",
            method: "DELETE",
            query: [URLQueryItem(name: "all", value: "true")]
        )
        trustedDevices = []
        await authStore.signOut()
    }

    private func permissionLabel(_ status: UNAuthorizationStatus) -> String {
        switch status {
        case .authorized: "Authorized"
        case .denied: "Denied"
        case .provisional: "Provisional"
        case .ephemeral: "Ephemeral"
        case .notDetermined: "Not Requested"
        @unknown default: "Unknown"
        }
    }
}
