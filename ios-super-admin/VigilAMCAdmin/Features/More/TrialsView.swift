import SwiftUI

struct TrialsView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme

    enum TrialTab: String, CaseIterable, Identifiable {
        case active = "Active"
        case expiring7d = "Expiring 7d"
        case expired = "Expired"
        case zeroUsage = "Zero Usage"
        var id: String { rawValue }
    }

    @State private var selectedTab: TrialTab = .active
    @State private var agencies: [AgencySummary] = []
    @State private var isLoading = false
    @State private var toastMessage: String?

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                VStack(spacing: 14) {
                    Picker("Trial Filter", selection: $selectedTab) {
                        ForEach(TrialTab.allCases) { tab in
                            Text(tab.rawValue).tag(tab)
                        }
                    }
                    .pickerStyle(.segmented)

                    if isLoading && agencies.isEmpty {
                        ForEach(0..<3, id: \.self) { _ in SkeletonRow() }
                    } else if filteredAgencies.isEmpty {
                        ContentUnavailableView("No Trials in This Segment", systemImage: "clock.badge.checkmark")
                            .padding(.top, 32)
                    } else {
                        ForEach(filteredAgencies) { agency in
                            trialCard(agency)
                        }
                    }
                }
                .padding(16)
            }
            .refreshable { await load() }

            if let toastMessage {
                ToastBanner(message: toastMessage, isError: false)
                    .padding(.bottom, 16)
            }
        }
        .navigationTitle("Free Trials")
        .task { await load() }
    }

    private var filteredAgencies: [AgencySummary] {
        switch selectedTab {
        case .active:
            agencies.filter { $0.subscriptionStatus == "TRIAL" }
        case .expiring7d:
            agencies.filter { $0.subscriptionStatus == "TRIAL" && ($0.daysUntilExpiry ?? 99) <= 7 && ($0.daysUntilExpiry ?? -1) >= 0 }
        case .expired:
            agencies.filter { $0.subscriptionStatus == "EXPIRED" }
        case .zeroUsage:
            agencies.filter { $0.counts.buildings == 0 && $0.counts.equipment == 0 }
        }
    }

    private func trialCard(_ agency: AgencySummary) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(agency.name).font(.headline)
                    Text("\(agency.ownerName) · \(agency.locationLine)")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                if let days = agency.daysUntilExpiry {
                    StatusPill(
                        text: days >= 0 ? "\(days)d left" : "Expired",
                        tint: days <= 3 ? VigilTheme.danger : VigilTheme.warning
                    )
                }
            }

            HStack(spacing: 8) {
                ForEach([3, 7, 15, 30], id: \.self) { days in
                    Button("+\(days)d") {
                        Task { await extendTrial(agencyId: agency.id, days: days) }
                    }
                    .font(.footnote)
                    .bold()
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: 36)
                    .foregroundStyle(VigilTheme.flame)
                    .background(VigilTheme.flame.opacity(0.12), in: .rect(cornerRadius: 10))
                    .buttonStyle(PressableButtonStyle())
                }
            }
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func load() async {
        if authStore.isPreviewSession {
            agencies = SyntheticPreviewFixtures.agencies
            return
        }
        isLoading = true
        do {
            let response: AgenciesListResponse = try await APIClient.shared.request(
                "/api/admin/agencies",
                query: [URLQueryItem(name: "pageSize", value: "100")]
            )
            agencies = response.agencies
        } catch {}
        isLoading = false
    }

    private func extendTrial(agencyId: String, days: Int) async {
        if authStore.isPreviewSession {
            toastMessage = "Preview: extended trial by \(days) days."
            return
        }
        do {
            let res: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/agencies/\(agencyId)",
                method: "PATCH",
                body: AgencyPatchPayload(action: "EXTEND_TRIAL", extendDays: days)
            )
            toastMessage = res.message ?? "Extended by \(days) days."
            await load()
        } catch {
            toastMessage = error.localizedDescription
        }
    }
}
