import SwiftUI

private struct LogActivityPayload: Encodable {
    let leadId: String
    let channel: String
    let outcome: String
    let notes: String?
    let nextFollowUpAt: String?
    let verificationSource: String
    let dedupeKey: String
}

private struct StageUpdatePayload: Encodable {
    let stage: String
    let stageNote: String?
}

struct LeadDetailView: View {
    let leadId: String
    let companyName: String

    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var scenePhase

    @State private var detail: SalesLeadDetailResponse?
    @State private var templates: [SalesTemplate] = []
    @State private var isLoading = false

    // Return-to-App Activity Confirmation Sheet State
    @State private var pendingOutreachChannel: String?
    @State private var showActivityConfirmSheet = false
    @State private var selectedOutcome: SalesActivityOutcome = .messageSent
    @State private var activityNote = ""
    @State private var scheduleNextFollowUp = false
    @State private var nextFollowUpDate = Calendar.current.date(byAdding: .day, value: 1, to: .now) ?? .now

    @State private var showTemplatePicker = false
    @State private var showStagePicker = false
    @State private var toastMessage: String?

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                if isLoading && detail == nil {
                    SkeletonRow().frame(height: 160).padding(16)
                } else if let detail {
                    LazyVStack(alignment: .leading, spacing: 16) {
                        headerCard(detail.lead)
                        quickOutreachGrid(detail.lead)

                        if let org = detail.linkedOrganization {
                            linkedTrialCard(org)
                        }

                        leadInfoCard(detail.lead)
                        activitiesCard(detail.activities)
                        stageHistoryCard(detail.stageHistory)
                    }
                    .padding(16)
                    .padding(.bottom, 40)
                }
            }
            .refreshable { await load() }

            if let toastMessage {
                ToastBanner(message: toastMessage, isError: false)
                    .padding(.bottom, 16)
            }
        }
        .navigationTitle(detail?.lead.companyName ?? companyName)
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: scenePhase) { _, newPhase in
            // Automatically present "What happened?" confirmation sheet upon returning from Phone/WhatsApp/Mail!
            if newPhase == .active, pendingOutreachChannel != nil {
                showActivityConfirmSheet = true
            }
        }
        .sheet(isPresented: $showActivityConfirmSheet, onDismiss: { pendingOutreachChannel = nil }) {
            activityConfirmationSheet
        }
        .sheet(isPresented: $showStagePicker) {
            stagePickerSheet
        }
        .sheet(isPresented: $showTemplatePicker) {
            if let lead = detail?.lead {
                templateQuickSendSheet(lead: lead)
            }
        }
        .task { await load() }
    }

    private func headerCard(_ lead: SalesLead) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                VStack(alignment: .leading, spacing: 3) {
                    Text(lead.companyName).font(.title3).bold()
                    if let contact = lead.contactName {
                        Text(contact).font(.subheadline).foregroundStyle(.secondary)
                    }
                }
                Spacer()
                Button {
                    showStagePicker = true
                } label: {
                    StatusPill(text: lead.stageEnum.label, tint: lead.stageEnum.tint)
                }
            }

            HStack(spacing: 16) {
                Label(VigilFormatters.inr(lead.estimatedValue), systemImage: "indianrupeesign.circle.fill")
                    .font(.subheadline)
                    .bold()
                    .foregroundStyle(VigilTheme.flame)
                if let plan = lead.interestedPlan {
                    Label(plan, systemImage: "crown.fill").font(.footnote).foregroundStyle(.secondary)
                }
                Spacer()
                Text(lead.assignedToName ?? "Unassigned").font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(16)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private func quickOutreachGrid(_ lead: SalesLead) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 8) {
            outreachButton("Call", icon: "phone.fill", tint: VigilTheme.flame) {
                guard let phone = lead.phone, !phone.isEmpty else { return }
                let digits = phone.filter { $0.isNumber || $0 == "+" }
                if let url = URL(string: "tel://\(digits)") {
                    pendingOutreachChannel = "CALL"
                    selectedOutcome = .callConnected
                    openURL(url)
                }
            }

            outreachButton("WhatsApp", icon: "message.fill", tint: VigilTheme.success) {
                showTemplatePicker = true
            }

            outreachButton("Email", icon: "envelope.fill", tint: .blue) {
                guard let email = lead.email, !email.isEmpty else { return }
                if let url = URL(string: "mailto:\(email)") {
                    pendingOutreachChannel = "EMAIL"
                    selectedOutcome = .emailSent
                    openURL(url)
                }
            }

            outreachButton("Log", icon: "checkmark.bubble.fill", tint: VigilTheme.warning) {
                pendingOutreachChannel = "NOTE"
                selectedOutcome = .interested
                showActivityConfirmSheet = true
            }
        }
    }

    private func outreachButton(_ title: String, icon: String, tint: Color, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 6) {
                Image(systemName: icon).font(.title3).foregroundStyle(tint)
                Text(title).font(.caption).bold().foregroundStyle(.primary)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 64)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        }
        .buttonStyle(PressableButtonStyle())
    }

    private func linkedTrialCard(_ org: LinkedOrgSummary) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Label("Linked VigilAMC Account", systemImage: "link.circle.fill")
                    .font(.subheadline)
                    .bold()
                    .foregroundStyle(VigilTheme.success)
                Spacer()
                StatusPill(text: "\(org.plan) · \(org.status)", tint: VigilTheme.success)
            }
            HStack(spacing: 14) {
                Text("\(org.buildings) buildings")
                Text("\(org.equipment) assets")
                Text("\(org.inspections) inspections")
            }
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func leadInfoCard(_ lead: SalesLead) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeaderRow("Lead Information")
            VStack(spacing: 8) {
                LabeledContent("Phone", value: lead.phone ?? "—")
                LabeledContent("WhatsApp", value: lead.whatsapp ?? "—")
                LabeledContent("Email", value: lead.email ?? "—")
                LabeledContent("Location", value: [lead.city, lead.state].compactMap { $0 }.joined(separator: ", "))
                LabeledContent("Source", value: lead.source.replacingOccurrences(of: "_", with: " "))
                LabeledContent("Added By", value: "\(lead.createdByName) · \(VigilFormatters.mediumDate(lead.createdAt))")
                if let notes = lead.notes, !notes.isEmpty {
                    Divider()
                    Text(notes).font(.footnote).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .font(.subheadline)
            .padding(14)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        }
    }

    private func activitiesCard(_ activities: [SalesActivityItem]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeaderRow("Confirmed Activities (\(activities.count))")
            if activities.isEmpty {
                Text("No confirmed activities yet. Opening Phone/WhatsApp never falsely increments counters until you confirm the outcome.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(14)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(activities.prefix(15).enumerated()), id: \.element.id) { idx, act in
                        VStack(alignment: .leading, spacing: 4) {
                            HStack {
                                Text("\(act.channel) · \(act.outcome.replacingOccurrences(of: "_", with: " ").capitalized)")
                                    .font(.subheadline)
                                    .bold()
                                Spacer()
                                Text(VigilFormatters.relative(act.createdAt))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Text("By \(act.adminName)\(act.notes.map { " — \($0)" } ?? "")")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        .padding(12)
                        if idx < min(activities.count, 15) - 1 { Divider().padding(.leading, 12) }
                    }
                }
                .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
            }
        }
    }

    private func stageHistoryCard(_ history: [LeadStageHistoryItem]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeaderRow("Stage History")
            VStack(spacing: 0) {
                ForEach(Array(history.prefix(10).enumerated()), id: \.element.id) { idx, item in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(item.previousStage ?? "NEW") → \(item.newStage)")
                                .font(.caption)
                                .bold()
                            Text("By \(item.updatedByName)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        Text(VigilFormatters.relative(item.createdAt))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(12)
                    if idx < min(history.count, 10) - 1 { Divider().padding(.leading, 12) }
                }
            }
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        }
    }

    private var activityConfirmationSheet: some View {
        NavigationStack {
            Form {
                Section("What happened? (\(pendingOutreachChannel ?? "Activity"))") {
                    Picker("Outcome", selection: $selectedOutcome) {
                        ForEach(SalesActivityOutcome.allCases) { outcome in
                            Text(outcome.label).tag(outcome)
                        }
                    }
                    TextField("Short Note (optional)", text: $activityNote, axis: .vertical)
                        .lineLimit(2...4)
                }

                Section("Next Follow-up") {
                    Toggle("Schedule Next Follow-up", isOn: $scheduleNextFollowUp).tint(VigilTheme.flame)
                    if scheduleNextFollowUp {
                        DatePicker("Due Date & Time", selection: $nextFollowUpDate, in: Date.now...)
                    }
                }
            }
            .navigationTitle("Confirm Activity")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Skip") {
                        pendingOutreachChannel = nil
                        showActivityConfirmSheet = false
                    }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Confirm & Log") {
                        Task { await confirmActivity() }
                    }.bold()
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var stagePickerSheet: some View {
        NavigationStack {
            List(SalesPipelineStageV2.allCases) { stage in
                Button {
                    showStagePicker = false
                    Task { await updateStage(stage) }
                } label: {
                    HStack {
                        Circle().fill(stage.tint).frame(width: 10, height: 10)
                        Text(stage.label)
                        Spacer()
                        if detail?.lead.stage == stage.rawValue {
                            Image(systemName: "checkmark").foregroundStyle(VigilTheme.flame)
                        }
                    }
                }
            }
            .navigationTitle("Update Pipeline Stage")
            .navigationBarTitleDisplayMode(.inline)
        }
        .presentationDetents([.medium, .large])
    }

    private func templateQuickSendSheet(lead: SalesLead) -> some View {
        NavigationStack {
            List {
                Section("Open Blank WhatsApp") {
                    Button("Open WhatsApp Chat") {
                        showTemplatePicker = false
                        openWhatsApp(lead: lead, message: "")
                    }
                    .foregroundStyle(VigilTheme.success)
                }
                Section("Use Sales Template (EN / HI / Hinglish)") {
                    ForEach(templates.filter { $0.channel == "WHATSAPP" }) { tpl in
                        Button {
                            let rendered = tpl.renderedBody(for: lead, salespersonName: authStore.adminProfile?.fullName ?? "VigilAMC")
                            showTemplatePicker = false
                            openWhatsApp(lead: lead, message: rendered)
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                HStack {
                                    Text(tpl.name).font(.subheadline).bold().foregroundStyle(.primary)
                                    Spacer()
                                    StatusPill(text: tpl.language, tint: VigilTheme.flame)
                                }
                                Text(tpl.renderedBody(for: lead, salespersonName: authStore.adminProfile?.fullName ?? "VigilAMC"))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(3)
                            }
                        }
                    }
                }
            }
            .navigationTitle("WhatsApp Outreach")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { showTemplatePicker = false }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private func openWhatsApp(lead: SalesLead, message: String) {
        let raw = lead.whatsapp ?? lead.phone ?? ""
        let digits = raw.filter(\.isNumber)
        guard !digits.isEmpty else { return }
        let encoded = message.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
        let urlStr = encoded.isEmpty ? "https://wa.me/\(digits)" : "https://wa.me/\(digits)?text=\(encoded)"
        if let url = URL(string: urlStr) {
            pendingOutreachChannel = "WHATSAPP"
            selectedOutcome = .messageSent
            openURL(url)
        }
    }

    private func confirmActivity() async {
        let channel = pendingOutreachChannel ?? "NOTE"
        let payload = LogActivityPayload(
            leadId: leadId,
            channel: channel,
            outcome: selectedOutcome.rawValue,
            notes: activityNote.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : activityNote,
            nextFollowUpAt: scheduleNextFollowUp ? ISO8601DateFormatter().string(from: nextFollowUpDate) : nil,
            verificationSource: "MANUAL_CONFIRMED",
            dedupeKey: UUID().uuidString
        )
        do {
            let _: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/sales/activities",
                method: "POST",
                body: payload
            )
            activityNote = ""
            scheduleNextFollowUp = false
            pendingOutreachChannel = nil
            showActivityConfirmSheet = false
            showToast("Activity confirmed and logged.")
            await load()
        } catch {
            showToast(error.localizedDescription)
        }
    }

    private func updateStage(_ stage: SalesPipelineStageV2) async {
        do {
            let _: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/sales/leads/\(leadId)",
                method: "PATCH",
                body: StageUpdatePayload(stage: stage.rawValue, stageNote: nil)
            )
            showToast("Stage updated to \(stage.label).")
            await load()
        } catch {
            showToast(error.localizedDescription)
        }
    }

    private func load() async {
        isLoading = detail == nil
        async let detailReq: SalesLeadDetailResponse? = try? APIClient.shared.request("/api/admin/sales/leads/\(leadId)")
        async let tplReq: SalesTemplatesResponse? = try? APIClient.shared.request("/api/admin/sales/templates")
        detail = await detailReq
        templates = (await tplReq)?.templates ?? []
        isLoading = false
    }

    private func showToast(_ msg: String) {
        withAnimation(VigilTheme.Motion.crispSpring) { toastMessage = msg }
        Task {
            try? await Task.sleep(for: .seconds(2.5))
            withAnimation { toastMessage = nil }
        }
    }
}
