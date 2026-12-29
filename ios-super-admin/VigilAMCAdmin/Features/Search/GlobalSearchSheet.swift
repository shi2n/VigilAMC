import SwiftUI

struct GlobalSearchSheet: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(AppNavigationCoordinator.self) private var coordinator
    @Environment(\.dismiss) private var dismiss

    @State private var query = ""
    @State private var results: GlobalSearchResponse?
    @State private var isSearching = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            List {
                if let errorMessage {
                    Text(errorMessage).foregroundStyle(VigilTheme.danger)
                }

                if let results {
                    if !results.agencies.isEmpty {
                        Section("Agencies") {
                            ForEach(results.agencies) { agency in
                                NavigationLink {
                                    AgencyDetailView(agencyId: agency.id, agencyName: agency.name)
                                } label: {
                                    HStack {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(agency.name).font(.subheadline).bold()
                                            Text([agency.city, agency.state].compactMap { $0 }.joined(separator: ", "))
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                        Spacer()
                                        StatusPill(text: agency.plan, tint: VigilTheme.flame)
                                    }
                                }
                            }
                        }
                    }

                    if !results.users.isEmpty {
                        Section("Users") {
                            ForEach(results.users) { user in
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(user.fullName ?? user.email).font(.subheadline).bold()
                                    Text("\(user.email) · \(user.role)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }

                    if !results.enquiries.isEmpty {
                        Section("Leads & Enquiries") {
                            ForEach(results.enquiries) { enq in
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(enq.company ?? enq.name ?? enq.email).font(.subheadline).bold()
                                    Text("\(enq.type) · \(enq.status)")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    }

                    if !results.coupons.isEmpty {
                        Section("Promo Codes") {
                            ForEach(results.coupons) { coupon in
                                HStack {
                                    Text(coupon.code).font(.subheadline.monospaced()).bold()
                                    Spacer()
                                    StatusPill(text: coupon.isActive ? "ACTIVE" : "PAUSED", tint: coupon.isActive ? VigilTheme.success : VigilTheme.neutral)
                                }
                            }
                        }
                    }

                    if results.agencies.isEmpty && results.users.isEmpty && results.enquiries.isEmpty && results.coupons.isEmpty {
                        ContentUnavailableView.search
                    }
                } else if query.trimmingCharacters(in: .whitespaces).count < 2 {
                    ContentUnavailableView(
                        "Search VigilAMC",
                        systemImage: "magnifyingglass",
                        description: Text("Find agencies, owners, leads, users, or promo codes.")
                    )
                }
            }
            .navigationTitle("Global Search")
            .navigationBarTitleDisplayMode(.inline)
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Agency, email, phone, city, promo...")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .task(id: query) {
                let clean = query.trimmingCharacters(in: .whitespacesAndNewlines)
                guard clean.count >= 2 else {
                    results = nil
                    return
                }
                try? await Task.sleep(for: .milliseconds(300))
                guard !Task.isCancelled else { return }

                if authStore.isPreviewSession {
                    let matching = SyntheticPreviewFixtures.agencies.filter {
                        $0.name.localizedCaseInsensitiveContains(clean) ||
                        $0.ownerName.localizedCaseInsensitiveContains(clean) ||
                        ($0.city?.localizedCaseInsensitiveContains(clean) ?? false)
                    }
                    results = GlobalSearchResponse(
                        success: true,
                        query: clean,
                        agencies: matching.map { SearchAgencyHit(id: $0.id, name: $0.name, city: $0.city, state: $0.state, plan: $0.plan, subscriptionStatus: $0.subscriptionStatus) },
                        users: [],
                        enquiries: [],
                        coupons: []
                    )
                    return
                }

                isSearching = true
                errorMessage = nil
                do {
                    results = try await APIClient.shared.request(
                        "/api/admin/search",
                        query: [URLQueryItem(name: "q", value: clean)]
                    )
                } catch is CancellationError {
                    return
                } catch {
                    errorMessage = error.localizedDescription
                }
                isSearching = false
            }
        }
    }
}
