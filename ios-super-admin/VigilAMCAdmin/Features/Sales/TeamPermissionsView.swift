import SwiftUI

private struct InviteMemberPayload: Encodable {
    let username: String
    let displayName: String
    let password: String
    let otpEmail: String
    let roleType: String
    let permissions: [String: Bool]
}

private struct UpdateMemberPayload: Encodable {
    let credentialId: String
    var isActive: Bool?
    var revokeSessions: Bool?
    var permissions: [String: Bool]?
}

struct TeamPermissionsView: View {
    @Environment(\.colorScheme) private var colorScheme
    @State private var members: [TeamMemberFull] = []
    @State private var showInviteSheet = false
    @State private var statusBanner: String?
    @State private var errorMessage: String?

    @State private var inviteUsername = ""
    @State private var inviteName = ""
    @State private var invitePassword = ""
    @State private var inviteEmail = ""
    @State private var inviteRole = "CO_FOUNDER"
    @State private var inviteCanViewRevenue = false
    @State private var inviteCanManageAgencies = false
    @State private var inviteCanManageTargets = false
    @State private var inviteCanDeleteLeads = false
    @State private var isInviting = false

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                LazyVStack(spacing: 14) {
                    Button {
                        showInviteSheet = true
                    } label: {
                        Label("Add Team Member", systemImage: "person.badge.plus.fill")
                            .bold()
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 48)
                            .foregroundStyle(.white)
                            .background(VigilTheme.flame, in: .rect(cornerRadius: 14))
                    }
                    .buttonStyle(PressableButtonStyle())

                    if let errorMessage {
                        ToastBanner(message: errorMessage, isError: true)
                    }

                    ForEach(members) { member in
                        VStack(alignment: .leading, spacing: 10) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(member.displayName).font(.headline)
                                    Text("@\(member.username) · \(member.roleType.replacingOccurrences(of: "_", with: " "))")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                StatusPill(
                                    text: member.isActive ? "ACTIVE" : "SUSPENDED",
                                    tint: member.isActive ? VigilTheme.success : VigilTheme.danger
                                )
                            }

                            if member.roleType != "FOUNDER" {
                                Divider()
                                permToggle("View Revenue & Subscriptions", isOn: member.permissions.canViewRevenue) { val in
                                    Task { await updateMember(UpdateMemberPayload(credentialId: member.id, permissions: ["canViewRevenue": val])) }
                                }
                                permToggle("Manage Agencies", isOn: member.permissions.canManageAgencies) { val in
                                    Task { await updateMember(UpdateMemberPayload(credentialId: member.id, permissions: ["canManageAgencies": val])) }
                                }
                                permToggle("Edit Daily Targets", isOn: member.permissions.canManageTargets) { val in
                                    Task { await updateMember(UpdateMemberPayload(credentialId: member.id, permissions: ["canManageTargets": val])) }
                                }
                                permToggle("Delete Leads", isOn: member.permissions.canDeleteLeads) { val in
                                    Task { await updateMember(UpdateMemberPayload(credentialId: member.id, permissions: ["canDeleteLeads": val])) }
                                }

                                Divider()

                                HStack(spacing: 10) {
                                    Button(member.isActive ? "Suspend Access" : "Reactivate") {
                                        Task {
                                            await updateMember(UpdateMemberPayload(credentialId: member.id, isActive: !member.isActive))
                                        }
                                    }
                                    .font(.footnote)
                                    .bold()
                                    .foregroundStyle(member.isActive ? VigilTheme.danger : VigilTheme.success)

                                    Spacer()

                                    Button("Revoke Sessions") {
                                        Task {
                                            await updateMember(UpdateMemberPayload(credentialId: member.id, revokeSessions: true))
                                        }
                                    }
                                    .font(.footnote)
                                    .bold()
                                    .foregroundStyle(VigilTheme.warning)
                                }
                            }
                        }
                        .padding(14)
                        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                    }
                }
                .padding(16)
                .padding(.bottom, 32)
            }
            .refreshable { await load() }

            if let statusBanner {
                ToastBanner(message: statusBanner, isError: false)
                    .padding(.bottom, 16)
            }
        }
        .navigationTitle("Team & Permissions")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Add Team Member", systemImage: "person.badge.plus") {
                    showInviteSheet = true
                }
            }
        }
        .sheet(isPresented: $showInviteSheet) {
            inviteSheet
        }
        .task { await load() }
    }

    private func permToggle(_ title: String, isOn: Bool, onChange: @escaping (Bool) -> Void) -> some View {
        Toggle(title, isOn: Binding(get: { isOn }, set: onChange))
            .font(.footnote)
            .tint(VigilTheme.flame)
    }

    private var inviteSheet: some View {
        NavigationStack {
            Form {
                Section("New Administrator Account") {
                    TextField("Full Name (e.g. Co-Founder)", text: $inviteName)
                    TextField("Username (e.g. cofounder)", text: $inviteUsername)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                    TextField("OTP Email Address", text: $inviteEmail)
                        .keyboardType(.emailAddress)
                        .textInputAutocapitalization(.never)
                    SecureField("Initial Password (min 8 chars)", text: $invitePassword)
                    Picker("Role", selection: $inviteRole) {
                        Text("Co-Founder / Sales Admin").tag("CO_FOUNDER")
                        Text("Sales Admin").tag("SALES_ADMIN")
                        Text("Founder / Full Access").tag("FOUNDER")
                    }
                }
                if inviteRole != "FOUNDER" {
                    Section("Customise Permissions") {
                        Toggle("View Revenue & Subscriptions", isOn: $inviteCanViewRevenue).tint(VigilTheme.flame)
                        Toggle("Manage Agencies", isOn: $inviteCanManageAgencies).tint(VigilTheme.flame)
                        Toggle("Edit Daily Targets", isOn: $inviteCanManageTargets).tint(VigilTheme.flame)
                        Toggle("Delete Leads", isOn: $inviteCanDeleteLeads).tint(VigilTheme.flame)
                    }
                }
                Section {
                    Text("Sends a secure invitation email. Co-Founder accounts get full Sales CRM, Leads, Pipeline, Activities, Follow-Ups, Trials, and Team Performance access; security settings remain Founder-only.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Add Team Member")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { showInviteSheet = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Send Invite") {
                        Task { await invite() }
                    }
                    .bold()
                    .disabled(isInviting || inviteUsername.count < 3 || invitePassword.count < 8 || !inviteEmail.contains("@"))
                }
            }
        }
    }

    private func load() async {
        do {
            let res: TeamListResponse = try await APIClient.shared.request("/api/admin/team")
            members = res.members
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func invite() async {
        isInviting = true
        errorMessage = nil
        do {
            let res: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/team",
                method: "POST",
                body: InviteMemberPayload(
                    username: inviteUsername,
                    displayName: inviteName,
                    password: invitePassword,
                    otpEmail: inviteEmail,
                    roleType: inviteRole,
                    permissions: [
                        "canViewRevenue": inviteCanViewRevenue,
                        "canManageAgencies": inviteCanManageAgencies,
                        "canManageTargets": inviteCanManageTargets,
                        "canDeleteLeads": inviteCanDeleteLeads
                    ]
                )
            )
            inviteUsername = ""
            inviteName = ""
            invitePassword = ""
            inviteEmail = ""
            showInviteSheet = false
            showStatus(res.message ?? "Invitation sent.")
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
        isInviting = false
    }

    private func updateMember(_ payload: UpdateMemberPayload) async {
        do {
            let res: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/team",
                method: "PATCH",
                body: payload
            )
            showStatus(res.message ?? "Updated.")
            await load()
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func showStatus(_ msg: String) {
        withAnimation(VigilTheme.Motion.crispSpring) { statusBanner = msg }
        Task {
            try? await Task.sleep(for: .seconds(2.5))
            withAnimation { statusBanner = nil }
        }
    }
}
