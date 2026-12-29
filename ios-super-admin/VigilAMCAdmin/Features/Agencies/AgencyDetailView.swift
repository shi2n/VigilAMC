import SwiftUI

struct AgencyDetailView: View {
    let agencyId: String
    let agencyName: String

    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.openURL) private var openURL

    @State private var detail: AgencyDetailResponse?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var founderNotes = ""
    @State private var isSavingNotes = false
    @State private var toastMessage: String?
    @State private var toastIsError = false

    @State private var showExtendTrialSheet = false
    @State private var showSuspendConfirm = false
    @State private var showResetConfirm = false
    @State private var showRevokeConfirm = false
    @State private var suspendReason = ""

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                if isLoading && detail == nil {
                    VStack(spacing: 14) {
                        SkeletonRow().frame(height: 140)
                        SkeletonRow().frame(height: 160)
                        SkeletonRow().frame(height: 180)
                    }
                    .padding(16)
                } else if let errorMessage, detail == nil {
                    ContentUnavailableView {
                        Label("Failed to Load Agency", systemImage: "exclamationmark.triangle")
                    } description: {
                        Text(errorMessage)
                    } actions: {
                        Button("Retry") { Task { await loadDetail() } }
                            .buttonStyle(.borderedProminent)
                            .tint(VigilTheme.flame)
                    }
                    .padding(.top, 48)
                } else if let detail {
                    LazyVStack(alignment: .leading, spacing: 18) {
                        quickContactBar(detail.agency)
                        businessInfoCard(detail.agency)
                        subscriptionCard(detail.subscription)
                        usageCard(detail.usage)
                        founderNotesCard
                        adminActionsCard(detail.agency)
                        activityHistoryCard(detail.activityHistory)
                    }
                    .padding(16)
                    .padding(.bottom, 40)
                }
            }
            .refreshable { await loadDetail() }

            if let toastMessage {
                ToastBanner(message: toastMessage, isError: toastIsError)
                    .padding(.bottom, 16)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .navigationTitle(detail?.agency.name ?? agencyName)
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $showExtendTrialSheet) {
            extendTrialSheet
        }
        .confirmationDialog(
            "Suspend Agency Account?",
            isPresented: $showSuspendConfirm,
            titleVisibility: .visible
        ) {
            Button("Suspend Account", role: .destructive) {
                Task { await performAction(AgencyPatchPayload(action: "SUSPEND", reason: suspendReason.isEmpty ? "Suspended by Super Admin" : suspendReason)) }
            }
        } message: {
            Text("The agency owner will immediately lose dashboard access until reactivated. Existing compliance data is preserved.")
        }
        .confirmationDialog(
            "Send Password Reset Email?",
            isPresented: $showResetConfirm,
            titleVisibility: .visible
        ) {
            Button("Send Reset Link") {
                Task { await performAction(AgencyPatchPayload(action: "SEND_PASSWORD_RESET")) }
            }
        } message: {
            Text("Sends a secure password reset email to \(detail?.agency.email ?? "the agency owner"). Passwords are never displayed.")
        }
        .confirmationDialog(
            "Revoke Active Sessions?",
            isPresented: $showRevokeConfirm,
            titleVisibility: .visible
        ) {
            Button("Revoke All Sessions", role: .destructive) {
                Task { await performAction(AgencyPatchPayload(action: "REVOKE_SESSIONS")) }
            }
        } message: {
            Text("Signs out the agency owner from all active web and mobile sessions immediately.")
        }
        .task { await loadDetail() }
    }

    private func quickContactBar(_ info: AgencyBusinessInfo) -> some View {
        HStack(spacing: 10) {
            if let phone = info.phone, !phone.isEmpty {
                contactButton("Call", systemImage: "phone.fill") {
                    let digits = phone.filter { $0.isNumber || $0 == "+" }
                    if let url = URL(string: "tel://\(digits)") { openURL(url) }
                }
                contactButton("WhatsApp", systemImage: "message.fill") {
                    let digits = phone.filter(\.isNumber)
                    if let url = URL(string: "https://wa.me/\(digits)") { openURL(url) }
                }
            }
            if !info.email.isEmpty {
                contactButton("Email", systemImage: "envelope.fill") {
                    if let url = URL(string: "mailto:\(info.email)") { openURL(url) }
                }
            }
        }
    }

    private func contactButton(_ title: String, systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: systemImage)
                .font(.subheadline)
                .bold()
                .frame(maxWidth: .infinity)
                .frame(minHeight: 44)
                .foregroundStyle(VigilTheme.flame)
                .liquidGlassCard(cornerRadius: VigilTheme.Radius.small)
        }
        .buttonStyle(PressableButtonStyle())
    }

    private func businessInfoCard(_ info: AgencyBusinessInfo) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Business Information")
            VStack(spacing: 10) {
                infoRow("Owner", info.ownerName)
                infoRow("Email", info.email)
                infoRow("Phone", info.phone ?? "Not provided")
                infoRow("Location", [info.city, info.state].compactMap { $0 }.joined(separator: ", ").nilIfEmpty ?? "Not provided")
                infoRow("GSTIN", info.gstin ?? "Not provided")
                infoRow("Fire Licence", info.licenseNumber ?? "Not provided")
                infoRow("Registered", VigilFormatters.mediumDate(info.registeredAt))
                infoRow("Last Login", VigilFormatters.relative(info.lastLoginAt))
                infoRow("Account Status", info.accountStatus)
            }
            .padding(16)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
        }
    }

    private func subscriptionCard(_ sub: AgencySubscriptionInfo) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Subscription & Billing")
            VStack(spacing: 10) {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("\(sub.planDisplayName) Plan")
                            .font(.headline)
                        Text("\(VigilFormatters.inr(sub.amount)) · \(sub.billingCycle)")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    StatusPill(text: sub.status, tint: sub.status == "ACTIVE" ? VigilTheme.success : VigilTheme.warning)
                }
                Divider()
                infoRow("Started", VigilFormatters.mediumDate(sub.startedAt))
                infoRow("Expires", VigilFormatters.mediumDate(sub.expiresAt))
                infoRow("Next Billing", VigilFormatters.mediumDate(sub.renewalDate))
                if let days = sub.daysRemaining {
                    infoRow("Remaining", days >= 0 ? "\(days) days" : "Expired \(-days) days ago")
                }
                if let rzp = sub.razorpaySubscriptionId {
                    infoRow("Razorpay Sub", rzp)
                }
            }
            .padding(16)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
        }
    }

    private func usageCard(_ usage: AgencyDetailedUsage) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Usage & Plan Quotas")
            VStack(spacing: 14) {
                QuotaProgressBar(title: "Buildings", used: usage.buildingsUsed, limit: usage.buildingsLimit, systemImage: "building.fill")
                QuotaProgressBar(title: "Fire Assets", used: usage.equipmentUsed, limit: usage.equipmentLimit, systemImage: "flame.fill")
                QuotaProgressBar(title: "Technicians", used: usage.techniciansUsed, limit: usage.techniciansLimit, systemImage: "person.badge.shield.checkmark.fill")
                QuotaProgressBar(title: "Email Reports / mo", used: usage.emailReportsUsed, limit: usage.emailReportsLimit, systemImage: "envelope.open.fill")

                Divider()

                HStack {
                    Label("Client Portal", systemImage: usage.clientPortalEnabled ? "checkmark.circle.fill" : "xmark.circle")
                        .foregroundStyle(usage.clientPortalEnabled ? VigilTheme.success : .secondary)
                    Spacer()
                    Label("Messaging", systemImage: usage.messagingEnabled ? "checkmark.circle.fill" : "xmark.circle")
                        .foregroundStyle(usage.messagingEnabled ? VigilTheme.success : .secondary)
                }
                .font(.footnote)

                HStack {
                    Text("\(usage.inspectionsCount) inspections completed")
                    Spacer()
                    Text("\(usage.reportsCount) reports generated")
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
            .padding(16)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
        }
    }

    private var founderNotesCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Internal Founder Notes")
            VStack(alignment: .leading, spacing: 10) {
                TextEditor(text: $founderNotes)
                    .frame(minHeight: 90)
                    .scrollContentBackground(.hidden)
                    .padding(10)
                    .background(.quaternary.opacity(0.45), in: .rect(cornerRadius: 12))

                Button {
                    Task {
                        isSavingNotes = true
                        await performAction(AgencyPatchPayload(action: "SAVE_NOTES", notes: founderNotes))
                        isSavingNotes = false
                    }
                } label: {
                    HStack {
                        if isSavingNotes { ProgressView().tint(.white) }
                        Text("Save Private Notes").bold()
                    }
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 44)
                    .foregroundStyle(.white)
                    .background(VigilTheme.flame, in: .rect(cornerRadius: 12))
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(isSavingNotes)
            }
            .padding(16)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
        }
    }

    private func adminActionsCard(_ info: AgencyBusinessInfo) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Administrative Actions")
            VStack(spacing: 10) {
                actionButton("Extend Free Trial", systemImage: "calendar.badge.plus", tint: VigilTheme.flame) {
                    showExtendTrialSheet = true
                }
                actionButton("Trigger Password Reset", systemImage: "key.fill", tint: VigilTheme.warning) {
                    showResetConfirm = true
                }
                actionButton("Revoke Active Sessions", systemImage: "rectangle.portrait.and.arrow.right", tint: VigilTheme.warning) {
                    showRevokeConfirm = true
                }
                if info.accountStatus == "SUSPENDED" {
                    actionButton("Reactivate Agency Account", systemImage: "checkmark.shield.fill", tint: VigilTheme.success) {
                        Task { await performAction(AgencyPatchPayload(action: "REACTIVATE")) }
                    }
                } else {
                    actionButton("Suspend Agency Account", systemImage: "hand.raised.fill", tint: VigilTheme.danger) {
                        showSuspendConfirm = true
                    }
                }
            }
        }
    }

    private func actionButton(_ title: String, systemImage: String, tint: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack {
                Label(title, systemImage: systemImage)
                    .font(.subheadline)
                    .bold()
                    .foregroundStyle(tint)
                Spacer()
                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(.tertiary)
            }
            .padding(14)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        }
        .buttonStyle(PressableButtonStyle())
    }

    private func activityHistoryCard(_ history: [AgencyActivityEntry]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Activity & Audit History")
            if history.isEmpty {
                Text("No recorded activity yet.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(history.prefix(15).enumerated()), id: \.element.id) { idx, item in
                        VStack(alignment: .leading, spacing: 3) {
                            HStack {
                                Text(item.action.replacingOccurrences(of: "_", with: " "))
                                    .font(.subheadline)
                                    .bold()
                                Spacer()
                                Text(VigilFormatters.relative(item.timestamp))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Text("\(item.actor) · \(item.source)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        .padding(14)
                        if idx < min(history.count, 15) - 1 {
                            Divider().padding(.leading, 14)
                        }
                    }
                }
                .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
            }
        }
    }

    private var extendTrialSheet: some View {
        NavigationStack {
            List {
                Section("Quick Extend") {
                    ForEach([3, 7, 15, 30], id: \.self) { days in
                        Button("Extend by \(days) days") {
                            showExtendTrialSheet = false
                            Task { await performAction(AgencyPatchPayload(action: "EXTEND_TRIAL", extendDays: days)) }
                        }
                        .foregroundStyle(VigilTheme.flame)
                    }
                }
            }
            .navigationTitle("Extend Free Trial")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showExtendTrialSheet = false }
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func infoRow(_ label: String, _ value: String) -> some View {
        LabeledContent(label) {
            Text(value)
                .multilineTextAlignment(.trailing)
                .foregroundStyle(.primary)
        }
        .font(.subheadline)
    }

    private func loadDetail() async {
        if authStore.isPreviewSession {
            let sample = SyntheticPreviewFixtures.agencies.first(where: { $0.id == agencyId }) ?? SyntheticPreviewFixtures.agencies[0]
            detail = AgencyDetailResponse(
                success: true,
                agency: AgencyBusinessInfo(
                    id: sample.id,
                    name: sample.name,
                    ownerId: sample.ownerId,
                    ownerName: sample.ownerName,
                    email: sample.email,
                    phone: sample.phone,
                    address: "Plot 42, MIDC Industrial Estate",
                    city: sample.city,
                    state: sample.state,
                    gstin: "27AABCA1234F1Z5",
                    licenseNumber: "MFS-LA-2026-0842",
                    logoUrl: nil,
                    registeredAt: sample.registeredAt,
                    lastLoginAt: sample.lastActiveAt,
                    accountStatus: "ACTIVE",
                    subscriptionNotes: "Interested in upgrading to Max Annual before Q2 renewal."
                ),
                subscription: AgencySubscriptionInfo(
                    plan: sample.plan,
                    planDisplayName: sample.planDisplayName,
                    status: sample.subscriptionStatus,
                    billingCycle: sample.billingCycle,
                    amount: sample.amount,
                    currency: "INR",
                    startedAt: sample.registeredAt,
                    expiresAt: sample.expiresAt,
                    renewalDate: sample.renewalDate,
                    daysRemaining: sample.daysUntilExpiry,
                    razorpaySubscriptionId: "sub_Q8kL9x2M1a",
                    razorpayCustomerId: "cust_Q8kL001"
                ),
                usage: AgencyDetailedUsage(
                    buildingsUsed: sample.counts.buildings,
                    buildingsLimit: 50,
                    equipmentUsed: sample.counts.equipment,
                    equipmentLimit: 500,
                    techniciansUsed: sample.counts.users,
                    techniciansLimit: 10,
                    emailReportsUsed: 34,
                    emailReportsLimit: 50,
                    clientPortalEnabled: true,
                    messagingEnabled: true,
                    inspectionsCount: sample.counts.inspections,
                    reportsCount: 148,
                    storageUsageBytes: nil
                ),
                team: [],
                activityHistory: [
                    AgencyActivityEntry(id: "h1", source: "SUPER_ADMIN", action: "CHANGE_SUBSCRIPTION", details: "Upgraded to Pro Annual", actor: "founder", timestamp: sample.registeredAt)
                ]
            )
            founderNotes = detail?.agency.subscriptionNotes ?? ""
            return
        }

        isLoading = true
        errorMessage = nil
        do {
            let response: AgencyDetailResponse = try await APIClient.shared.request("/api/admin/agencies/\(agencyId)")
            detail = response
            founderNotes = response.agency.subscriptionNotes ?? ""
        } catch let err as APIError where err.isUnauthorized {
            authStore.handleUnauthorized()
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func performAction(_ payload: AgencyPatchPayload) async {
        if authStore.isPreviewSession {
            showToast("Preview mode: action simulated without modifying production.", isError: false)
            return
        }
        do {
            let response: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/agencies/\(agencyId)",
                method: "PATCH",
                body: payload
            )
            showToast(response.message ?? "Updated successfully.", isError: false)
            await loadDetail()
        } catch let err as APIError where err.isUnauthorized {
            authStore.handleUnauthorized()
        } catch {
            showToast(error.localizedDescription, isError: true)
        }
    }

    private func showToast(_ message: String, isError: Bool) {
        withAnimation(VigilTheme.Motion.crispSpring) {
            toastMessage = message
            toastIsError = isError
        }
        Task {
            try? await Task.sleep(for: .seconds(3))
            withAnimation(VigilTheme.Motion.crispSpring) {
                toastMessage = nil
            }
        }
    }
}

private extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}
