import SwiftUI

struct AgenciesListView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(AppNavigationCoordinator.self) private var coordinator
    @Environment(\.colorScheme) private var colorScheme

    @State private var viewModel = AgenciesViewModel()
    @State private var hapticTick = 0

    var body: some View {
        NavigationStack {
            ZStack {
                VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

                ScrollView {
                    LazyVStack(spacing: 12) {
                        filterChipsBar

                        HStack {
                            Text("\(viewModel.totalCount) \(viewModel.totalCount == 1 ? "agency" : "agencies")")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                            Spacer()
                            Menu {
                                Picker("Plan", selection: $viewModel.selectedPlan) {
                                    Text("All Plans").tag("ALL")
                                    Text("Basic").tag("BASIC")
                                    Text("Pro").tag("PRO")
                                    Text("Max").tag("ADVANCED")
                                }
                                Picker("Billing", selection: $viewModel.selectedCycle) {
                                    Text("All Cycles").tag("ALL")
                                    Text("Monthly").tag("MONTHLY")
                                    Text("Yearly").tag("ANNUAL")
                                }
                            } label: {
                                Label("Plan & Cycle", systemImage: "line.3.horizontal.decrease.circle")
                                    .font(.footnote)
                                    .foregroundStyle(VigilTheme.flame)
                            }
                        }
                        .padding(.horizontal, 4)

                        if viewModel.isLoading && viewModel.agencies.isEmpty {
                            ForEach(0..<5, id: \.self) { _ in SkeletonRow() }
                        } else if let error = viewModel.errorMessage, viewModel.agencies.isEmpty {
                            ContentUnavailableView {
                                Label("Could Not Load Agencies", systemImage: "exclamationmark.triangle")
                            } description: {
                                Text(error)
                            } actions: {
                                Button("Retry") {
                                    Task { await viewModel.loadFirstPage(authStore: authStore) }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(VigilTheme.flame)
                            }
                        } else if viewModel.agencies.isEmpty {
                            if !viewModel.searchQuery.isEmpty {
                                ContentUnavailableView.search
                            } else {
                                ContentUnavailableView(
                                    "No Agencies Found",
                                    systemImage: "building.2",
                                    description: Text("No agencies match the selected filter.")
                                )
                            }
                        } else {
                            ForEach(viewModel.agencies) { agency in
                                NavigationLink {
                                    AgencyDetailView(agencyId: agency.id, agencyName: agency.name)
                                } label: {
                                    AgencyRowCard(agency: agency)
                                }
                                .buttonStyle(PressableButtonStyle())
                                .task {
                                    await viewModel.loadNextPageIfNeeded(currentItem: agency, authStore: authStore)
                                }
                            }

                            if viewModel.isLoadingMore {
                                ProgressView()
                                    .tint(VigilTheme.flame)
                                    .padding()
                            }
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.bottom, 28)
                }
                .refreshable {
                    await viewModel.loadFirstPage(authStore: authStore)
                }
            }
            .navigationTitle("Agencies")
            .searchable(text: $viewModel.searchQuery, prompt: "Name, owner, phone, email, city, ID")
            .sensoryFeedback(.selection, trigger: hapticTick)
            .onChange(of: coordinator.agenciesInitialFilter) { _, newFilter in
                viewModel.selectedFilter = newFilter
            }
            .task(id: "\(viewModel.selectedFilter.rawValue)-\(viewModel.selectedPlan)-\(viewModel.selectedCycle)-\(viewModel.searchQuery)") {
                if !viewModel.searchQuery.isEmpty {
                    try? await Task.sleep(for: .milliseconds(280))
                }
                guard !Task.isCancelled else { return }
                await viewModel.loadFirstPage(authStore: authStore)
            }
        }
    }

    private var filterChipsBar: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(AgencyFilter.allCases) { filter in
                    let selected = viewModel.selectedFilter == filter
                    Button {
                        hapticTick += 1
                        withAnimation(VigilTheme.Motion.crispSpring) {
                            viewModel.selectedFilter = filter
                        }
                    } label: {
                        Text(filter.label)
                            .font(.subheadline)
                            .bold(selected)
                            .foregroundStyle(selected ? .white : .primary)
                            .padding(.horizontal, 14)
                            .padding(.vertical, 8)
                            .background(
                                selected ? AnyShapeStyle(VigilTheme.flame) : AnyShapeStyle(.quaternary.opacity(0.6)),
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
}

struct AgencyRowCard: View {
    let agency: AgencySummary

    private var statusTint: Color {
        switch agency.subscriptionStatus {
        case "ACTIVE": VigilTheme.success
        case "TRIAL": VigilTheme.warning
        case "PAST_DUE", "SUSPENDED": VigilTheme.danger
        default: VigilTheme.neutral
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .top, spacing: 12) {
                Text(agency.initials)
                    .font(.subheadline)
                    .bold()
                    .foregroundStyle(VigilTheme.flame)
                    .frame(width: 42, height: 42)
                    .background(VigilTheme.flame.opacity(0.14), in: .rect(cornerRadius: 12))

                VStack(alignment: .leading, spacing: 3) {
                    Text(agency.name)
                        .font(.headline)
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                    Text(agency.locationLine.isEmpty ? agency.ownerName : "\(agency.ownerName) · \(agency.locationLine)")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }

                Spacer()

                StatusPill(text: agency.subscriptionStatus, tint: statusTint)
            }

            HStack(spacing: 12) {
                Label("\(agency.planDisplayName) · \(agency.billingCycle == "ANNUAL" ? "Yearly" : "Monthly")", systemImage: "crown.fill")
                    .font(.caption)
                    .foregroundStyle(VigilTheme.flame)

                Spacer()

                if let days = agency.daysUntilExpiry {
                    Text(days >= 0 ? "Renews in \(days)d" : "Expired \(-days)d ago")
                        .font(.caption)
                        .foregroundStyle(days <= 5 ? VigilTheme.warning : .secondary)
                }
            }

            Divider()

            HStack(spacing: 14) {
                Label("\(agency.counts.buildings) sites", systemImage: "building.fill")
                Label("\(agency.counts.equipment) assets", systemImage: "flame.fill")
                Spacer()
                Text("Active \(VigilFormatters.relative(agency.lastActiveAt))")
            }
            .font(.caption)
            .foregroundStyle(.secondary)
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }
}
