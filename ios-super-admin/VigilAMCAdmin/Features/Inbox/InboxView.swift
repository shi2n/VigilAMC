import SwiftUI

struct InboxView: View {
    @Binding var unreadCount: Int
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(AppNavigationCoordinator.self) private var coordinator
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.openURL) private var openURL

    @State private var selectedCategory: InboxCategory = .all
    @State private var items: [InboxItem] = []
    @State private var counts: InboxCounts?
    @State private var isLoading = false
    @State private var errorMessage: String?
    @State private var selectedItem: InboxItem?
    @State private var toastMessage: String?

    var body: some View {
        NavigationStack {
            ZStack(alignment: .bottom) {
                VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

                ScrollView {
                    LazyVStack(spacing: 12) {
                        categoryStrip

                        if isLoading && items.isEmpty {
                            ForEach(0..<4, id: \.self) { _ in SkeletonRow() }
                        } else if let errorMessage, items.isEmpty {
                            ContentUnavailableView {
                                Label("Could Not Load Inbox", systemImage: "tray")
                            } description: {
                                Text(errorMessage)
                            } actions: {
                                Button("Retry") { Task { await load() } }
                                    .buttonStyle(.borderedProminent)
                                    .tint(VigilTheme.flame)
                            }
                        } else if items.isEmpty {
                            ContentUnavailableView("All Caught Up", systemImage: "checkmark.circle", description: Text("No items in this inbox category."))
                        } else {
                            ForEach(items) { item in
                                Button {
                                    selectedItem = item
                                } label: {
                                    inboxCard(item)
                                }
                                .buttonStyle(PressableButtonStyle())
                            }
                        }
                    }
                    .padding(16)
                    .padding(.bottom, 32)
                }
                .refreshable { await load() }

                if let toastMessage {
                    ToastBanner(message: toastMessage, isError: false)
                        .padding(.bottom, 16)
                }
            }
            .navigationTitle("Inbox & CRM")
            .sheet(item: $selectedItem) { item in
                InboxItemDetailSheet(item: item) { newStatus in
                    Task { await updateStatus(item: item, status: newStatus) }
                }
            }
            .onChange(of: coordinator.inboxInitialCategory) { _, newCat in
                selectedCategory = newCat
            }
            .task(id: selectedCategory) {
                await load()
            }
        }
    }

    private var categoryStrip: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(InboxCategory.allCases) { cat in
                    let active = selectedCategory == cat
                    Button {
                        withAnimation(VigilTheme.Motion.crispSpring) {
                            selectedCategory = cat
                        }
                    } label: {
                        Text(cat.label)
                            .font(.subheadline)
                            .bold(active)
                            .foregroundStyle(active ? .white : .primary)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(
                                active ? AnyShapeStyle(VigilTheme.flame) : AnyShapeStyle(.quaternary.opacity(0.6)),
                                in: Capsule()
                            )
                    }
                    .buttonStyle(PressableButtonStyle())
                }
            }
            .padding(.vertical, 4)
        }
        .scrollIndicators(.hidden)
    }

    private func inboxCard(_ item: InboxItem) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(item.title)
                        .font(.headline)
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    Text(item.subtitle)
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
                Spacer()
                StatusPill(
                    text: item.status.replacingOccurrences(of: "_", with: " "),
                    tint: tintForStatus(item.status)
                )
            }

            if let body = item.body, !body.isEmpty {
                Text(body)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }

            HStack {
                Label(item.source, systemImage: "tag")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(VigilFormatters.relative(item.createdAt))
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func tintForStatus(_ status: String) -> Color {
        switch status {
        case "NEW", "PENDING", "OPEN": VigilTheme.flame
        case "CONVERTED", "RESOLVED", "PROCESSED": VigilTheme.success
        case "ALERT": VigilTheme.danger
        default: VigilTheme.neutral
        }
    }

    private func load() async {
        if authStore.isPreviewSession {
            let fixture = SyntheticPreviewFixtures.inbox
            counts = fixture.counts
            unreadCount = fixture.counts.unread
            items = selectedCategory == .all ? fixture.items : fixture.items.filter { $0.category == selectedCategory.rawValue }
            return
        }

        isLoading = items.isEmpty
        errorMessage = nil
        do {
            let response: InboxResponse = try await APIClient.shared.request(
                "/api/admin/inbox",
                query: [URLQueryItem(name: "category", value: selectedCategory.rawValue)]
            )
            items = response.items
            counts = response.counts
            unreadCount = response.counts.unread
        } catch let err as APIError where err.isUnauthorized {
            authStore.handleUnauthorized()
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func updateStatus(item: InboxItem, status: String) async {
        if authStore.isPreviewSession {
            toastMessage = "Preview: stage set to \(status)"
            return
        }
        do {
            let _: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/inbox",
                method: "PATCH",
                body: UpdateInboxStatusRequest(id: item.id, kind: item.kind, status: status)
            )
            selectedItem = nil
            toastMessage = "Updated to \(status)"
            await load()
            Task {
                try? await Task.sleep(for: .seconds(2.5))
                toastMessage = nil
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }
}

private struct InboxItemDetailSheet: View {
    let item: InboxItem
    let onUpdateStatus: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL

    var body: some View {
        NavigationStack {
            List {
                Section("Lead / Request Details") {
                    LabeledContent("Title", value: item.title)
                    LabeledContent("Source", value: item.source)
                    LabeledContent("Status", value: item.status)
                    LabeledContent("Received", value: VigilFormatters.dateTime(item.createdAt))
                    if let email = item.email { LabeledContent("Email", value: email) }
                    if let phone = item.phone { LabeledContent("Phone", value: phone) }
                }

                if let body = item.body, !body.isEmpty {
                    Section("Message") {
                        Text(body)
                    }
                }

                if item.phone != nil || item.email != nil {
                    Section("Quick Outreach") {
                        if let phone = item.phone, !phone.isEmpty {
                            Button {
                                let digits = phone.filter { $0.isNumber || $0 == "+" }
                                if let url = URL(string: "tel://\(digits)") { openURL(url) }
                            } label: {
                                Label("Call \(phone)", systemImage: "phone.fill")
                            }
                            Button {
                                let digits = phone.filter(\.isNumber)
                                if let url = URL(string: "https://wa.me/\(digits)") { openURL(url) }
                            } label: {
                                Label("Message on WhatsApp", systemImage: "message.fill")
                            }
                        }
                        if let email = item.email, !email.isEmpty {
                            Button {
                                if let url = URL(string: "mailto:\(email)") { openURL(url) }
                            } label: {
                                Label("Compose Email", systemImage: "envelope.fill")
                            }
                        }
                    }
                }

                if item.kind == "ENQUIRY" {
                    Section("Update Sales Pipeline Stage") {
                        ForEach(SalesPipelineStage.allCases) { stage in
                            Button {
                                onUpdateStatus(stage.rawValue)
                            } label: {
                                HStack {
                                    Text(stage.label)
                                    Spacer()
                                    if item.status == stage.rawValue {
                                        Image(systemName: "checkmark").foregroundStyle(VigilTheme.flame)
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Details")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
