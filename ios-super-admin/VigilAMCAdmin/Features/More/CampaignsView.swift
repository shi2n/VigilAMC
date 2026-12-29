import SwiftUI

struct CampaignsView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var campaigns: [CampaignRecord] = []
    @State private var title = ""
    @State private var message = ""
    @State private var audience = "ALL"
    @State private var destinationLink = ""
    @State private var estimatedRecipients: Int?
    @State private var isSubmitting = false
    @State private var showConfirmSend = false
    @State private var toastMessage: String?
    @State private var toastIsError = false

    private let audiences: [(id: String, label: String)] = [
        ("ALL", "All Agencies"),
        ("PAYING", "Paying Agencies"),
        ("TRIAL", "Trial Agencies"),
        ("EXPIRED", "Expired Agencies"),
        ("INACTIVE", "Inactive Agencies")
    ]

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    composerCard
                    previewCard
                    historySection
                }
                .padding(16)
                .padding(.bottom, 40)
            }
            .refreshable { await load() }

            if let toastMessage {
                ToastBanner(message: toastMessage, isError: toastIsError)
                    .padding(.bottom, 16)
            }
        }
        .navigationTitle("Campaigns")
        .confirmationDialog("Queue Announcement Campaign?", isPresented: $showConfirmSend, titleVisibility: .visible) {
            Button("Queue for \(estimatedRecipients ?? 0) Agencies") {
                Task { await submitCampaign(testOnly: false) }
            }
        } message: {
            Text("This queues the announcement for asynchronous backend delivery. Duplicate sends are blocked by an idempotency key.")
        }
        .task(id: audience) {
            await estimateAudience()
        }
        .task {
            await load()
        }
    }

    private var composerCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Compose Announcement")

            VStack(spacing: 12) {
                TextField("Announcement Title", text: $title)
                    .padding(12)
                    .background(.quaternary.opacity(0.45), in: .rect(cornerRadius: 10))

                TextEditor(text: $message)
                    .frame(minHeight: 88)
                    .scrollContentBackground(.hidden)
                    .padding(10)
                    .background(.quaternary.opacity(0.45), in: .rect(cornerRadius: 10))

                Picker("Target Audience", selection: $audience) {
                    ForEach(audiences, id: \.id) { item in
                        Text(item.label).tag(item.id)
                    }
                }
                .pickerStyle(.menu)
                .frame(maxWidth: .infinity, alignment: .leading)

                if let estimatedRecipients {
                    Label("Estimated recipients: \(estimatedRecipients) agencies", systemImage: "person.2.fill")
                        .font(.footnote)
                        .foregroundStyle(VigilTheme.flame)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }

                TextField("Optional Destination Link (https://...)", text: $destinationLink)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .padding(12)
                    .background(.quaternary.opacity(0.45), in: .rect(cornerRadius: 10))

                HStack(spacing: 10) {
                    Button {
                        Task { await submitCampaign(testOnly: true) }
                    } label: {
                        Text("Send Test to Me")
                            .font(.subheadline)
                            .bold()
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 46)
                            .foregroundStyle(VigilTheme.flame)
                            .background(VigilTheme.flame.opacity(0.14), in: .rect(cornerRadius: 12))
                    }
                    .buttonStyle(PressableButtonStyle())
                    .disabled(isSubmitting || title.isEmpty || message.isEmpty)

                    Button {
                        showConfirmSend = true
                    } label: {
                        Text("Queue Send")
                            .font(.subheadline)
                            .bold()
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 46)
                            .foregroundStyle(.white)
                            .background(VigilTheme.flame, in: .rect(cornerRadius: 12))
                    }
                    .buttonStyle(PressableButtonStyle())
                    .disabled(isSubmitting || title.isEmpty || message.isEmpty)
                }
            }
            .padding(16)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
        }
    }

    private var previewCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            SectionHeaderRow("Notification Preview")
            HStack(alignment: .top, spacing: 12) {
                Image("VigilLogo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 38, height: 38)
                    .clipShape(.rect(cornerRadius: 9))
                VStack(alignment: .leading, spacing: 3) {
                    Text(title.isEmpty ? "VigilAMC Update" : title)
                        .font(.subheadline)
                        .bold()
                    Text(message.isEmpty ? "Your announcement preview appears here." : message)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .lineLimit(3)
                }
                Spacer()
                Text("now")
                    .font(.caption)
                    .foregroundStyle(.tertiary)
            }
            .padding(14)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        }
    }

    private var historySection: some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeaderRow("Campaign History")
            if campaigns.isEmpty {
                Text("No campaigns queued yet.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(14)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
            } else {
                ForEach(campaigns) { camp in
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(camp.title).font(.subheadline).bold()
                            Spacer()
                            StatusPill(text: camp.testOnly ? "TEST" : camp.status, tint: camp.testOnly ? VigilTheme.neutral : VigilTheme.success)
                        }
                        Text("\(camp.audience) · \(camp.recipientCount) recipients · \(VigilFormatters.relative(camp.createdAt))")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    .padding(14)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                }
            }
        }
    }

    private func load() async {
        if authStore.isPreviewSession {
            estimatedRecipients = 74
            return
        }
        if let res: CampaignsListResponse = try? await APIClient.shared.request("/api/admin/campaigns") {
            campaigns = res.campaigns
        }
    }

    private func estimateAudience() async {
        if authStore.isPreviewSession {
            estimatedRecipients = audience == "ALL" ? 112 : 74
            return
        }
        if let res: CampaignEstimateResponse = try? await APIClient.shared.request(
            "/api/admin/campaigns",
            query: [URLQueryItem(name: "estimateAudience", value: audience)]
        ) {
            estimatedRecipients = res.recipientCount
        }
    }

    private func submitCampaign(testOnly: Bool) async {
        if authStore.isPreviewSession {
            showToast(testOnly ? "Preview: test notification simulated." : "Preview: campaign send blocked in preview mode.", isError: false)
            return
        }
        isSubmitting = true
        do {
            let payload = CreateCampaignRequest(
                title: title,
                message: message,
                audience: audience,
                planFilter: nil,
                destinationLink: destinationLink.isEmpty ? nil : destinationLink,
                scheduledFor: nil,
                testOnly: testOnly,
                idempotencyKey: UUID().uuidString
            )
            let res: CreateCampaignResponse = try await APIClient.shared.request(
                "/api/admin/campaigns",
                method: "POST",
                body: payload
            )
            showToast(res.message, isError: false)
            if !testOnly {
                title = ""
                message = ""
                destinationLink = ""
            }
            await load()
        } catch {
            showToast(error.localizedDescription, isError: true)
        }
        isSubmitting = false
    }

    private func showToast(_ msg: String, isError: Bool) {
        withAnimation(VigilTheme.Motion.crispSpring) {
            toastMessage = msg
            toastIsError = isError
        }
        Task {
            try? await Task.sleep(for: .seconds(3))
            withAnimation { toastMessage = nil }
        }
    }
}
