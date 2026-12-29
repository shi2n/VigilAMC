import SwiftUI

struct SalesDashboardView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var selectedRange: SalesDateRange = .today
    @State private var selectedTeamId = "all"
    @State private var customFrom = Calendar.current.date(byAdding: .day, value: -7, to: .now) ?? .now
    @State private var customTo = Date.now
    @State private var data: SalesDashboardResponse?
    @State private var isLoading = false
    @State private var errorMessage: String?

    @State private var showAddLead = false
    @State private var showCustomRange = false
    @State private var hapticTick = 0

    var body: some View {
        NavigationStack {
            ZStack {
                VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 18) {
                        teamAndDateBar

                        quickToolsGrid

                        if isLoading && data == nil {
                            SkeletonRow().frame(height: 150)
                            SkeletonRow().frame(height: 180)
                        } else if let errorMessage, data == nil {
                            ContentUnavailableView {
                                Label("Sales Dashboard Unavailable", systemImage: "exclamationmark.triangle")
                            } description: {
                                Text(errorMessage)
                            } actions: {
                                Button("Retry") { Task { await load() } }
                                    .buttonStyle(.borderedProminent)
                                    .tint(VigilTheme.flame)
                            }
                            .padding(.top, 32)
                        } else if let data {
                            targetProgressCard(data.targetProgress, canEditTargets: data.currentAdmin.permissions.canManageTargets)
                            interactiveMetricsGrid(data.metrics)
                            sharedTimelineSection(data.sharedTimeline)
                        }
                    }
                    .padding(16)
                    .padding(.bottom, 32)
                }
                .refreshable { await load() }
            }
            .navigationTitle("Sales CRM")
            .toolbar {
                ToolbarItem(placement: .primaryAction) {
                    Button {
                        hapticTick += 1
                        showAddLead = true
                    } label: {
                        Label("Add Lead", systemImage: "plus.circle.fill")
                            .bold()
                    }
                    .tint(VigilTheme.flame)
                    .accessibilityIdentifier("addLeadButton")
                }
            }
            .sensoryFeedback(.selection, trigger: hapticTick)
            .sheet(isPresented: $showAddLead) {
                AddLeadSheet(teamMembers: data?.teamMembers ?? []) {
                    Task { await load() }
                }
            }
            .sheet(isPresented: $showCustomRange) {
                customDateSheet
            }
            .task(id: "\(selectedRange.rawValue)-\(selectedTeamId)") {
                await load()
            }
        }
    }

    private var teamAndDateBar: some View {
        VStack(alignment: .leading, spacing: 10) {
            // Team Member Selector
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    teamChip(id: "all", label: "Everyone")
                    teamChip(id: "me", label: "Me")
                    ForEach(data?.teamMembers ?? []) { member in
                        if member.id != data?.currentAdmin.id {
                            teamChip(id: member.id, label: member.name)
                        }
                    }
                }
            }
            .scrollIndicators(.hidden)

            // Date Filter Selector
            ScrollView(.horizontal) {
                HStack(spacing: 8) {
                    ForEach(SalesDateRange.allCases) { range in
                        let active = selectedRange == range
                        Button {
                            hapticTick += 1
                            if range == .custom {
                                showCustomRange = true
                            } else {
                                withAnimation(VigilTheme.Motion.crispSpring) {
                                    selectedRange = range
                                }
                            }
                        } label: {
                            Text(range.label)
                                .font(.footnote)
                                .bold(active)
                                .foregroundStyle(active ? .white : .primary)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 7)
                                .background(
                                    active ? AnyShapeStyle(VigilTheme.flame) : AnyShapeStyle(.quaternary.opacity(0.6)),
                                    in: Capsule()
                                )
                        }
                        .buttonStyle(PressableButtonStyle())
                    }
                }
            }
            .scrollIndicators(.hidden)
        }
    }

    private func teamChip(id: String, label: String) -> some View {
        let active = selectedTeamId == id
        return Button {
            hapticTick += 1
            withAnimation(VigilTheme.Motion.crispSpring) {
                selectedTeamId = id
            }
        } label: {
            Label(label, systemImage: id == "all" ? "person.2.fill" : "person.fill")
                .font(.footnote)
                .bold(active)
                .foregroundStyle(active ? .white : .primary)
                .padding(.horizontal, 12)
                .padding(.vertical, 7)
                .background(
                    active ? AnyShapeStyle(VigilTheme.flameDeep) : AnyShapeStyle(.quaternary.opacity(0.6)),
                    in: Capsule()
                )
        }
        .buttonStyle(PressableButtonStyle())
    }

    private var quickToolsGrid: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
            NavigationLink {
                SalesPipelineView(initialStage: nil)
            } label: {
                toolTile("Pipeline", subtitle: "13 stages · List & Kanban", icon: "rectangle.3.group.fill", tint: VigilTheme.flame)
            }
            .buttonStyle(PressableButtonStyle())

            NavigationLink {
                FollowUpsView()
            } label: {
                toolTile("Follow-Ups", subtitle: "\(data?.metrics.pendingFollowUps ?? 0) pending tasks", icon: "calendar.badge.clock", tint: VigilTheme.warning)
            }
            .buttonStyle(PressableButtonStyle())

            NavigationLink {
                TeamPerformanceView(dashboard: data)
            } label: {
                toolTile("Team Performance", subtitle: "Founder vs Co-Founder", icon: "chart.bar.xaxis", tint: VigilTheme.success)
            }
            .buttonStyle(PressableButtonStyle())

            NavigationLink {
                SalesToolsHubView(teamMembers: data?.teamMembers ?? [])
            } label: {
                toolTile("Templates & Import", subtitle: "EN/HI/Hinglish · CSV", icon: "doc.badge.arrow.up.fill", tint: VigilTheme.ember)
            }
            .buttonStyle(PressableButtonStyle())
        }
    }

    private func toolTile(_ title: String, subtitle: String, icon: String, tint: Color) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(tint)
                .frame(width: 36, height: 36)
                .background(tint.opacity(0.14), in: .rect(cornerRadius: 10))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline).bold().foregroundStyle(.primary)
                Text(subtitle).font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer(minLength: 0)
        }
        .padding(12)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func targetProgressCard(_ t: SalesTargetProgressDTO, canEditTargets: Bool) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Text("Daily Target Progress")
                    .font(.headline)
                Spacer()
                if canEditTargets {
                    NavigationLink("Edit Targets") {
                        SalesTargetsEditorView()
                    }
                    .font(.subheadline)
                    .foregroundStyle(VigilTheme.flame)
                }
            }

            HStack(spacing: 14) {
                targetRing("WhatsApp", pair: t.whatsapp, tint: VigilTheme.success)
                targetRing("Emails", pair: t.emails, tint: .blue)
                targetRing("Calls", pair: t.calls, tint: VigilTheme.flame)
                targetRing("Demos", pair: t.demos, tint: VigilTheme.warning)
            }

            VStack(spacing: 8) {
                targetBarRow("New Leads", pair: t.newLeads, tint: VigilTheme.flame)
                targetBarRow("WhatsApp Messages", pair: t.whatsapp, tint: VigilTheme.success)
                targetBarRow("Emails Sent", pair: t.emails, tint: .blue)
                targetBarRow("Phone Calls", pair: t.calls, tint: VigilTheme.ember)
                targetBarRow("Free Trials", pair: t.trials, tint: VigilTheme.warning)
            }
        }
        .padding(16)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private func targetRing(_ label: String, pair: TargetPair, tint: Color) -> some View {
        VStack(spacing: 6) {
            ZStack {
                Circle()
                    .stroke(tint.opacity(0.18), lineWidth: 6)
                Circle()
                    .trim(from: 0, to: pair.progress)
                    .stroke(tint, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .animation(VigilTheme.Motion.gentleSpring, value: pair.progress)
                Text("\(Int(pair.progress * 100))%")
                    .font(.caption)
                    .bold()
                    .monospacedDigit()
            }
            .frame(width: 54, height: 54)
            Text(label)
                .font(.caption)
                .foregroundStyle(.secondary)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity)
    }

    private func targetBarRow(_ title: String, pair: TargetPair, tint: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(title).font(.footnote)
                Spacer()
                Text("\(pair.done)/\(pair.target)")
                    .font(.footnote)
                    .bold()
                    .monospacedDigit()
                    .foregroundStyle(pair.done >= pair.target && pair.target > 0 ? VigilTheme.success : .secondary)
            }
            ProgressView(value: pair.progress)
                .tint(tint)
        }
    }

    private func interactiveMetricsGrid(_ m: SalesMetricsDTO) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Sales Metrics (Tap to Filter)")

            LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                metricNav("New Leads", "\(m.newLeadsAdded)", "Total: \(m.totalLeads)", "person.badge.plus", VigilTheme.flame, stage: .newLead)
                metricNav("People Contacted", "\(m.uniquePeopleContacted)", "Unique leads", "person.wave.2.fill", VigilTheme.ember, stage: .contacted)
                metricNav("WhatsApp Sent", "\(m.whatsappSent)", "Confirmed", "message.fill", VigilTheme.success, stage: .contacted)
                metricNav("Emails Sent", "\(m.emailsSent)", "Confirmed", "envelope.fill", .blue, stage: .contacted)
                metricNav("Phone Calls", "\(m.callsMade)", "\(m.connectedCalls) connected", "phone.fill", VigilTheme.flame, stage: .contacted)
                metricNav("Replies Received", "\(m.repliesReceived)", "Engaged", "arrowshape.turn.up.left.fill", VigilTheme.success, stage: .waitingForReply)
                metricNav("Interested", "\(m.interestedCustomers)", "Warm pipeline", "star.fill", VigilTheme.warning, stage: .interested)
                metricNav("Demos Booked", "\(m.demosScheduled)", "\(m.demosCompleted) completed", "video.fill", VigilTheme.warning, stage: .demoScheduled)
                metricNav("Free Trials", "\(m.trialsStarted)", "\(m.activeFreeTrials) active DB", "hourglass", .blue, stage: .freeTrialStarted)
                metricNav("Paid Conversions", "\(m.paidConversions)", String(format: "%.1f%% conv.", m.conversionPercentage), "checkmark.seal.fill", VigilTheme.success, stage: .converted)
                if let rev = m.revenueGenerated {
                    metricNav("Revenue", VigilFormatters.inr(rev), "Attributed", "indianrupeesign.circle.fill", VigilTheme.success, stage: .converted)
                }
                NavigationLink {
                    FollowUpsView()
                } label: {
                    MetricTile(title: "Follow-Ups", value: "\(m.pendingFollowUps) due", subtitle: "\(m.followUpsCompleted) completed", systemImage: "checklist", tint: VigilTheme.warning)
                }
                .buttonStyle(PressableButtonStyle())
            }
        }
    }

    private func metricNav(_ title: String, _ value: String, _ subtitle: String, _ icon: String, _ tint: Color, stage: SalesPipelineStageV2) -> some View {
        NavigationLink {
            SalesPipelineView(initialStage: stage)
        } label: {
            MetricTile(title: title, value: value, subtitle: subtitle, systemImage: icon, tint: tint)
        }
        .buttonStyle(PressableButtonStyle())
    }

    private func sharedTimelineSection(_ items: [SharedSalesTimelineItem]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            SectionHeaderRow("Shared Activity Timeline")
            if items.isEmpty {
                Text("No sales activities logged yet. Tap any lead to log a call, WhatsApp, or email.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(16)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
            } else {
                VStack(spacing: 0) {
                    ForEach(Array(items.prefix(15).enumerated()), id: \.element.id) { idx, item in
                        NavigationLink {
                            LeadDetailView(leadId: item.leadId, companyName: item.companyName)
                        } label: {
                            HStack(alignment: .top, spacing: 12) {
                                Image(systemName: iconForChannel(item.channel))
                                    .font(.footnote)
                                    .foregroundStyle(VigilTheme.flame)
                                    .frame(width: 28, height: 28)
                                    .background(VigilTheme.flame.opacity(0.14), in: Circle())
                                VStack(alignment: .leading, spacing: 2) {
                                    Text("\(item.adminName) · \(item.outcome.replacingOccurrences(of: "_", with: " ").capitalized)")
                                        .font(.subheadline)
                                        .bold()
                                        .foregroundStyle(.primary)
                                    Text(item.companyName)
                                        .font(.footnote)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Text(VigilFormatters.relative(item.createdAt))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(14)
                        }
                        if idx < min(items.count, 15) - 1 { Divider().padding(.leading, 54) }
                    }
                }
                .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
            }
        }
    }

    private func iconForChannel(_ ch: String) -> String {
        switch ch {
        case "CALL": "phone.fill"
        case "WHATSAPP": "message.fill"
        case "EMAIL": "envelope.fill"
        case "DEMO": "video.fill"
        case "TRIAL": "hourglass"
        default: "note.text"
        }
    }

    private var customDateSheet: some View {
        NavigationStack {
            Form {
                DatePicker("From", selection: $customFrom, in: ...Date.now, displayedComponents: .date)
                DatePicker("To", selection: $customTo, in: customFrom...Date.now, displayedComponents: .date)
            }
            .navigationTitle("Custom Sales Range")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { showCustomRange = false } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Apply") {
                        selectedRange = .custom
                        showCustomRange = false
                        Task { await load() }
                    }.bold()
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func load() async {
        isLoading = data == nil
        errorMessage = nil
        var query = [
            URLQueryItem(name: "range", value: selectedRange.rawValue),
            URLQueryItem(name: "teamId", value: selectedTeamId)
        ]
        if selectedRange == .custom {
            let iso = ISO8601DateFormatter()
            query.append(URLQueryItem(name: "from", value: iso.string(from: customFrom)))
            query.append(URLQueryItem(name: "to", value: iso.string(from: customTo)))
        }
        do {
            data = try await APIClient.shared.request("/api/admin/sales/dashboard", query: query)
        } catch let err as APIError where err.isUnauthorized {
            authStore.handleUnauthorized()
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
