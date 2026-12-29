import SwiftUI
import Charts

struct OverviewView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(AppNavigationCoordinator.self) private var coordinator
    @Environment(\.colorScheme) private var colorScheme

    @State private var viewModel = OverviewViewModel()
    @State private var selectedChartMetric: ChartMetric = .mrr
    @State private var scrubbedDate: Date?
    @State private var showCustomRangeSheet = false
    @State private var hapticTick = 0

    enum ChartMetric: String, CaseIterable, Identifiable {
        case mrr = "MRR"
        case collected = "Collected"
        var id: String { rawValue }
    }

    var body: some View {
        NavigationStack {
            ZStack {
                VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 20) {
                        founderHeader

                        if let warning = authStore.connectionWarning {
                            HStack(spacing: 10) {
                                Image(systemName: "wifi.exclamationmark")
                                    .foregroundStyle(VigilTheme.warning)
                                Text(warning)
                                    .font(.footnote)
                                    .foregroundStyle(.primary)
                                Spacer()
                                Button("Retry") {
                                    Task {
                                        _ = await authStore.refreshUsingTrustedDeviceToken()
                                        await viewModel.load(authStore: authStore)
                                    }
                                }
                                .font(.footnote)
                                .bold()
                                .foregroundStyle(VigilTheme.flame)
                            }
                            .padding(12)
                            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                        }

                        dateFilterStrip

                        if viewModel.isLoading && viewModel.dashboard == nil {
                            loadingSkeleton
                        } else if let error = viewModel.errorMessage, viewModel.dashboard == nil {
                            ContentUnavailableView {
                                Label("Unable to Load Dashboard", systemImage: "wifi.exclamationmark")
                            } description: {
                                Text(error)
                            } actions: {
                                Button("Retry") {
                                    Task { await viewModel.load(authStore: authStore) }
                                }
                                .buttonStyle(.borderedProminent)
                                .tint(VigilTheme.flame)
                            }
                            .padding(.top, 32)
                        } else if let data = viewModel.dashboard {
                            if let error = viewModel.errorMessage {
                                ToastBanner(message: error, isError: true)
                            }

                            revenueHeroCard(data.revenue)

                            needsAttentionSection(data.needsAttention)

                            businessMetricsGrid(data.businessMetrics, revenue: data.revenue)

                            platformUsageGrid(data.platformUsage)

                            activityTimelineSection(data.activityTimeline)
                        }
                    }
                    .padding(.horizontal, 16)
                    .padding(.top, 8)
                    .padding(.bottom, 32)
                }
                .refreshable {
                    await viewModel.load(authStore: authStore)
                }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Image("VigilLogo")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 28, height: 28)
                        .clipShape(.rect(cornerRadius: 7))
                        .accessibilityLabel("VigilAMC")
                }
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button("Search", systemImage: "magnifyingglass") {
                        coordinator.showGlobalSearch = true
                    }
                    Button("Inbox Alerts", systemImage: "bell.badge") {
                        coordinator.openInbox(category: .alerts)
                    }
                }
            }
            .sensoryFeedback(.selection, trigger: hapticTick)
            .sheet(isPresented: $showCustomRangeSheet) {
                customDateSheet
            }
            .task(id: viewModel.selectedRange) {
                await viewModel.load(authStore: authStore)
            }
        }
    }

    private var founderHeader: some View {
        HStack(alignment: .center) {
            VStack(alignment: .leading, spacing: 3) {
                Text("\(VigilFormatters.istGreeting()), \(authStore.adminProfile?.fullName?.split(separator: " ").first.map(String.init) ?? "Founder")")
                    .font(.title2)
                    .bold()
                HStack(spacing: 6) {
                    Text(VigilFormatters.todayHeader())
                    if let synced = viewModel.dashboard?.syncedAt {
                        Text("·")
                        Text("Synced \(VigilFormatters.relative(synced))")
                    }
                }
                .font(.footnote)
                .foregroundStyle(.secondary)
            }
            Spacer()
            if authStore.isPreviewSession {
                StatusPill(text: "Preview", tint: VigilTheme.warning)
            } else if authStore.environment != .production {
                StatusPill(text: authStore.environment.displayName, tint: VigilTheme.warning)
            }
        }
        .padding(.horizontal, 4)
    }

    private var dateFilterStrip: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                ForEach(DashboardDateRange.allCases) { range in
                    let active = viewModel.selectedRange == range
                    Button {
                        hapticTick += 1
                        if range == .custom {
                            showCustomRangeSheet = true
                        } else {
                            withAnimation(VigilTheme.Motion.crispSpring) {
                                viewModel.selectedRange = range
                            }
                        }
                    } label: {
                        Text(range.label)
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
            .padding(.vertical, 2)
        }
        .scrollIndicators(.hidden)
    }

    private func revenueHeroCard(_ rev: DashboardRevenue) -> some View {
        let activePoint = scrubbedPoint(in: rev.chartPoints)

        return VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(selectedChartMetric == .mrr ? "Monthly Recurring Revenue" : "Revenue Collected")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)

                    let displayValue: Int = {
                        if let activePoint {
                            return selectedChartMetric == .mrr ? activePoint.mrr : activePoint.collected
                        }
                        return selectedChartMetric == .mrr ? rev.mrr : rev.collectedInRange
                    }()

                    Text(VigilFormatters.inr(displayValue))
                        .font(.system(.largeTitle, design: .rounded))
                        .bold()
                        .monospacedDigit()
                        .contentTransition(.numericText())

                    HStack(spacing: 8) {
                        if let activePoint {
                            Text(VigilFormatters.mediumDate(activePoint.date))
                                .font(.footnote)
                                .foregroundStyle(VigilTheme.flame)
                                .bold()
                        } else {
                            Text("ARR \(VigilFormatters.compactINR(rev.arr))")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                            if let growth = rev.growthPercent {
                                Label(
                                    String(format: "%+.1f%%", growth),
                                    systemImage: growth >= 0 ? "arrow.up.right" : "arrow.down.right"
                                )
                                .font(.footnote)
                                .bold()
                                .foregroundStyle(growth >= 0 ? VigilTheme.success : VigilTheme.danger)
                            }
                        }
                    }
                }

                Spacer()

                Picker("Metric", selection: $selectedChartMetric) {
                    ForEach(ChartMetric.allCases) { metric in
                        Text(metric.rawValue).tag(metric)
                    }
                }
                .pickerStyle(.segmented)
                .frame(width: 150)
            }

            if rev.chartPoints.isEmpty {
                Text("No revenue data points in this window.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(height: 150, alignment: .center)
            } else {
                Chart(rev.chartPoints) { point in
                    let yVal = selectedChartMetric == .mrr ? point.mrr : point.collected

                    AreaMark(
                        x: .value("Date", point.parsedDate),
                        y: .value("Amount", yVal)
                    )
                    .foregroundStyle(
                        LinearGradient(
                            colors: [VigilTheme.flame.opacity(0.32), VigilTheme.flame.opacity(0.02)],
                            startPoint: .top,
                            endPoint: .bottom
                        )
                    )
                    .interpolationMethod(.catmullRom)

                    LineMark(
                        x: .value("Date", point.parsedDate),
                        y: .value("Amount", yVal)
                    )
                    .foregroundStyle(VigilTheme.flame)
                    .lineStyle(StrokeStyle(lineWidth: 2.5, lineCap: .round))
                    .interpolationMethod(.catmullRom)

                    if let activePoint, activePoint.id == point.id {
                        RuleMark(x: .value("Selected", point.parsedDate))
                            .foregroundStyle(VigilTheme.flame.opacity(0.45))
                            .lineStyle(StrokeStyle(lineWidth: 1, dash: [4, 4]))

                        PointMark(
                            x: .value("Date", point.parsedDate),
                            y: .value("Amount", yVal)
                        )
                        .foregroundStyle(VigilTheme.flame)
                        .symbolSize(70)
                    }
                }
                .chartXSelection(value: $scrubbedDate)
                .chartYAxis {
                    AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { value in
                        AxisGridLine(stroke: StrokeStyle(lineWidth: 0.5))
                            .foregroundStyle(.quaternary)
                        AxisValueLabel {
                            if let intVal = value.as(Int.self) {
                                Text(VigilFormatters.compactINR(intVal))
                                    .font(.caption)
                            }
                        }
                    }
                }
                .chartXAxis {
                    AxisMarks(values: .automatic(desiredCount: 4)) { _ in
                        AxisValueLabel(format: .dateTime.day().month(.abbreviated))
                            .font(.caption)
                    }
                }
                .frame(height: 175)
            }

            Divider()

            HStack {
                miniStat(label: "Today", value: VigilFormatters.inr(rev.collectedToday))
                Spacer()
                miniStat(label: "This Month", value: VigilFormatters.inr(rev.collectedThisMonth))
                Spacer()
                miniStat(label: "In Window", value: VigilFormatters.inr(rev.collectedInRange))
            }
        }
        .padding(18)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private func miniStat(label: String, value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label)
                .font(.caption)
                .foregroundStyle(.secondary)
            Text(value)
                .font(.subheadline)
                .bold()
                .monospacedDigit()
        }
    }

    private func scrubbedPoint(in points: [RevenueChartPoint]) -> RevenueChartPoint? {
        guard let scrubbedDate, !points.isEmpty else { return nil }
        return points.min { abs($0.parsedDate.timeIntervalSince(scrubbedDate)) < abs($1.parsedDate.timeIntervalSince(scrubbedDate)) }
    }

    private func needsAttentionSection(_ attention: DashboardNeedsAttention) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Needs Attention")

            VStack(spacing: 8) {
                attentionRow(
                    title: "Trials Expiring Soon",
                    count: attention.trialsExpiringSoon,
                    systemImage: "hourglass.bottomhalf.filled",
                    tint: VigilTheme.warning
                ) {
                    coordinator.openAgencies(filter: .trialExpiring)
                }

                attentionRow(
                    title: "Failed Payments",
                    count: attention.failedPayments,
                    systemImage: "creditcard.trianglebadge.exclamationmark",
                    tint: VigilTheme.danger
                ) {
                    coordinator.openAgencies(filter: .failedPayments)
                }

                attentionRow(
                    title: "New Demo Requests",
                    count: attention.newDemoRequests,
                    systemImage: "person.crop.circle.badge.plus",
                    tint: VigilTheme.flame
                ) {
                    coordinator.openInbox(category: .demo)
                }

                attentionRow(
                    title: "Agencies Near Plan Limits",
                    count: attention.agenciesApproachingLimits,
                    systemImage: "gauge.with.dots.needle.67percent",
                    tint: VigilTheme.warning
                ) {
                    coordinator.openAgencies(filter: .nearLimit)
                }

                attentionRow(
                    title: "Inactive Agencies (30d)",
                    count: attention.inactiveAgencies,
                    systemImage: "moon.zzz.fill",
                    tint: VigilTheme.neutral
                ) {
                    coordinator.openAgencies(filter: .inactive)
                }

                attentionRow(
                    title: "Support & Sync Alerts",
                    count: attention.unresolvedSupportTickets + attention.failedBackgroundJobs,
                    systemImage: "wrench.and.screwdriver.fill",
                    tint: attention.failedBackgroundJobs > 0 ? VigilTheme.danger : VigilTheme.neutral
                ) {
                    coordinator.openInbox(category: .support)
                }
            }
        }
    }

    private func attentionRow(
        title: String,
        count: Int,
        systemImage: String,
        tint: Color,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: systemImage)
                    .font(.body)
                    .foregroundStyle(count > 0 ? tint : .secondary)
                    .frame(width: 34, height: 34)
                    .background((count > 0 ? tint : VigilTheme.neutral).opacity(0.14), in: .rect(cornerRadius: 10))

                Text(title)
                    .font(.subheadline)
                    .foregroundStyle(.primary)

                Spacer()

                Text("\(count)")
                    .font(.subheadline)
                    .bold()
                    .monospacedDigit()
                    .foregroundStyle(count > 0 ? tint : .secondary)

                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(.tertiary)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        }
        .buttonStyle(PressableButtonStyle())
    }

    private func businessMetricsGrid(_ m: DashboardBusinessMetrics, revenue: DashboardRevenue) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Business Health", trailingText: "All Agencies") {
                coordinator.openAgencies(filter: .all)
            }

            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                MetricTile(title: "Total Agencies", value: "\(m.totalAgencies)", subtitle: "+\(m.newRegistrationsToday) today", systemImage: "building.2.fill", tint: VigilTheme.flame)
                MetricTile(title: "Paying Agencies", value: "\(m.activePayingAgencies)", subtitle: "\(m.upcomingRenewals7d) renewing in 7d", systemImage: "checkmark.seal.fill", tint: VigilTheme.success)
                MetricTile(title: "Free Trials", value: "\(m.freeTrialAgencies)", subtitle: "\(m.expiredSubscriptions) expired", systemImage: "clock.badge.checkmark", tint: VigilTheme.warning)
                MetricTile(title: "Cancelled", value: "\(m.cancelledSubscriptions)", subtitle: "\(m.failedPayments) failed payments", systemImage: "xmark.circle.fill", tint: VigilTheme.danger)
                MetricTile(
                    title: "Conversion",
                    value: m.conversionRate.map { String(format: "%.1f%%", $0) } ?? "N/A",
                    subtitle: "Registered → Paid",
                    systemImage: "arrow.triangle.branch",
                    tint: VigilTheme.success
                )
                MetricTile(
                    title: "Churn Rate",
                    value: m.churnRate.map { String(format: "%.1f%%", $0) } ?? "N/A",
                    subtitle: "Lapsed / Paid Base",
                    systemImage: "chart.line.downtrend.xyaxis",
                    tint: VigilTheme.neutral
                )
                MetricTile(title: "Active Techs", value: "\(m.activeTechnicians)", subtitle: "Field accounts", systemImage: "person.badge.shield.checkmark.fill", tint: VigilTheme.flame)
                MetricTile(title: "Client Accounts", value: "\(m.totalClientAccounts)", subtitle: "Managed clients", systemImage: "person.3.fill", tint: VigilTheme.ember)
            }
        }
    }

    private func platformUsageGrid(_ u: DashboardPlatformUsage) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Platform Usage")

            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                MetricTile(title: "Buildings", value: "\(u.totalBuildings)", systemImage: "building.fill", tint: VigilTheme.flame)
                MetricTile(title: "Fire Assets", value: "\(u.totalEquipment)", systemImage: "flame.fill", tint: VigilTheme.ember)
                MetricTile(title: "Inspections", value: "\(u.inspectionsCompleted)", subtitle: "\(u.inspectionsInRange) in window", systemImage: "checklist.checked", tint: VigilTheme.success)
                MetricTile(title: "Reports", value: "\(u.reportsGenerated)", subtitle: "\(u.reportsInRange) in window", systemImage: "doc.text.fill", tint: VigilTheme.neutral)
                MetricTile(title: "Active Users (30d)", value: "\(u.activeUsers30d)", systemImage: "person.2.wave.2.fill", tint: VigilTheme.success)
                MetricTile(
                    title: "Storage",
                    value: u.storageUsageBytes.map { ByteCountFormatter.string(fromByteCount: Int64($0), countStyle: .file) } ?? "Not Tracked",
                    subtitle: "R2 telemetry",
                    systemImage: "externaldrive.fill",
                    tint: VigilTheme.neutral
                )
            }
        }
    }

    private func activityTimelineSection(_ items: [ActivityTimelineItem]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Recent Activity")

            if items.isEmpty {
                ContentUnavailableView("No Recent Activity", systemImage: "clock")
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(items.prefix(10).enumerated()), id: \.element.id) { index, item in
                        HStack(alignment: .top, spacing: 12) {
                            Image(systemName: iconForActivity(item.kind))
                                .font(.footnote)
                                .foregroundStyle(VigilTheme.flame)
                                .frame(width: 28, height: 28)
                                .background(VigilTheme.flame.opacity(0.12), in: Circle())

                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.title)
                                    .font(.subheadline)
                                    .lineLimit(2)
                                Text(item.subtitle)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Text(VigilFormatters.relative(item.timestamp))
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        .padding(14)

                        if index < min(items.count, 10) - 1 {
                            Divider().padding(.leading, 54)
                        }
                    }
                }
                .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
            }
        }
    }

    private func iconForActivity(_ kind: String) -> String {
        switch kind {
        case "AGENCY_REGISTERED": "building.2.crop.circle.fill"
        case "DEMO_REQUEST": "person.crop.circle.badge.plus"
        default: "shield.lefthalf.filled"
        }
    }

    private var loadingSkeleton: some View {
        VStack(spacing: 14) {
            SkeletonRow().frame(height: 220)
            SkeletonRow()
            SkeletonRow()
            SkeletonRow()
        }
    }

    private var customDateSheet: some View {
        NavigationStack {
            Form {
                DatePicker("From", selection: $viewModel.customFromDate, in: ...Date.now, displayedComponents: .date)
                DatePicker("To", selection: $viewModel.customToDate, in: viewModel.customFromDate...Date.now, displayedComponents: .date)
            }
            .navigationTitle("Custom Range")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { showCustomRangeSheet = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Apply") {
                        viewModel.selectedRange = .custom
                        showCustomRangeSheet = false
                        Task { await viewModel.load(authStore: authStore) }
                    }
                    .bold()
                }
            }
        }
        .presentationDetents([.medium])
    }
}
