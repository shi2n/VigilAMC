import SwiftUI

private struct CompleteFollowUpPayload: Encodable {
    let id: String
    let status: String
}

struct FollowUpsView: View {
    @Environment(\.colorScheme) private var colorScheme
    @State private var selectedBucket = "today"
    @State private var items: [SalesFollowUpItem] = []
    @State private var counts: FollowUpCountsDTO?
    @State private var isLoading = false

    private let buckets: [(id: String, label: String)] = [
        ("overdue", "Overdue"),
        ("today", "Today"),
        ("tomorrow", "Tomorrow"),
        ("this_week", "This Week"),
        ("upcoming", "Upcoming"),
        ("completed", "Completed")
    ]

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                LazyVStack(spacing: 12) {
                    ScrollView(.horizontal) {
                        HStack(spacing: 8) {
                            ForEach(buckets, id: \.id) { b in
                                let active = selectedBucket == b.id
                                Button {
                                    withAnimation(VigilTheme.Motion.crispSpring) {
                                        selectedBucket = b.id
                                    }
                                } label: {
                                    Text(b.label)
                                        .font(.footnote)
                                        .bold(active)
                                        .foregroundStyle(active ? .white : .primary)
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 7)
                                        .background(
                                            active ? AnyShapeStyle(b.id == "overdue" ? VigilTheme.danger : VigilTheme.flame) : AnyShapeStyle(.quaternary.opacity(0.6)),
                                            in: Capsule()
                                        )
                                }
                                .buttonStyle(PressableButtonStyle())
                            }
                        }
                        .padding(.horizontal, 16)
                    }
                    .scrollIndicators(.hidden)

                    if isLoading && items.isEmpty {
                        ForEach(0..<3, id: \.self) { _ in SkeletonRow().padding(.horizontal, 16) }
                    } else if items.isEmpty {
                        ContentUnavailableView("No Follow-ups Here", systemImage: "checkmark.circle", description: Text("Schedule follow-ups from any lead profile."))
                            .padding(.top, 40)
                    } else {
                        ForEach(items) { item in
                            HStack(spacing: 12) {
                                NavigationLink {
                                    LeadDetailView(leadId: item.leadId, companyName: item.companyName ?? "Lead")
                                } label: {
                                    VStack(alignment: .leading, spacing: 4) {
                                        Text(item.companyName ?? "Lead")
                                            .font(.headline)
                                            .foregroundStyle(.primary)
                                        Text("\(item.kind) · \(item.assignedToName) · \(VigilFormatters.dateTime(item.dueAt))")
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                        if let notes = item.notes, !notes.isEmpty {
                                            Text(notes).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                                        }
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                }

                                if item.status != "COMPLETED" {
                                    Button {
                                        Task { await markCompleted(item.id) }
                                    } label: {
                                        Image(systemName: "checkmark.circle.fill")
                                            .font(.title2)
                                            .foregroundStyle(VigilTheme.success)
                                    }
                                    .accessibilityLabel("Mark follow-up complete")
                                }
                            }
                            .padding(14)
                            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                            .padding(.horizontal, 16)
                        }
                    }
                }
                .padding(.vertical, 8)
            }
            .refreshable { await load() }
        }
        .navigationTitle("Follow-Ups")
        .task(id: selectedBucket) { await load() }
    }

    private func load() async {
        isLoading = items.isEmpty
        if let res: SalesFollowUpsResponse = try? await APIClient.shared.request(
            "/api/admin/sales/follow-ups",
            query: [URLQueryItem(name: "bucket", value: selectedBucket)]
        ) {
            items = res.followUps
            counts = res.counts
        }
        isLoading = false
    }

    private func markCompleted(_ id: String) async {
        let _: GenericActionResponse? = try? await APIClient.shared.request(
            "/api/admin/sales/follow-ups",
            method: "PATCH",
            body: CompleteFollowUpPayload(id: id, status: "COMPLETED")
        )
        await load()
    }
}
