import SwiftUI
import Charts

struct TeamPerformanceView: View {
    let dashboard: SalesDashboardResponse?
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    if let comparison = dashboard?.teamComparison, !comparison.isEmpty {
                        comparisonChartCard(comparison)

                        SectionHeaderRow("Individual Scorecards")
                        ForEach(comparison) { member in
                            memberCard(member)
                        }
                    } else {
                        ContentUnavailableView("No Team Data", systemImage: "person.2")
                    }

                    if let sources = dashboard?.topSources, !sources.isEmpty {
                        SectionHeaderRow("Best-Performing Lead Sources")
                        VStack(spacing: 0) {
                            ForEach(Array(sources.enumerated()), id: \.element.id) { idx, src in
                                HStack {
                                    Text(src.source.replacingOccurrences(of: "_", with: " ").capitalized)
                                        .font(.subheadline)
                                        .bold()
                                    Spacer()
                                    Text("\(src.count) leads · \(src.converted) paid")
                                        .font(.footnote)
                                        .foregroundStyle(.secondary)
                                }
                                .padding(14)
                                if idx < sources.count - 1 { Divider().padding(.leading, 14) }
                            }
                        }
                        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                    }
                }
                .padding(16)
                .padding(.bottom, 32)
            }
        }
        .navigationTitle("Team Performance")
    }

    private func comparisonChartCard(_ members: [TeamMemberPerformance]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("Outreach Comparison")
                .font(.headline)

            Chart(members) { m in
                BarMark(
                    x: .value("Member", m.name),
                    y: .value("Contacted", m.uniqueContacted)
                )
                .foregroundStyle(VigilTheme.flame.gradient)
                .cornerRadius(8)
                .annotation(position: .top) {
                    Text("\(m.uniqueContacted)")
                        .font(.caption)
                        .bold()
                }
            }
            .frame(height: 170)
        }
        .padding(16)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private func memberCard(_ m: TeamMemberPerformance) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(m.name).font(.headline)
                    Text("@\(m.username) · \(String(format: "%.1f%%", m.conversionRate)) conv.")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                StatusPill(text: "\(m.targetCompletionPct)% target", tint: m.targetCompletionPct >= 80 ? VigilTheme.success : VigilTheme.warning)
            }

            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 3), spacing: 8) {
                statMini("Leads", "\(m.leadsAdded)")
                statMini("Contacted", "\(m.uniqueContacted)")
                statMini("WhatsApp", "\(m.whatsappSent)")
                statMini("Emails", "\(m.emailsSent)")
                statMini("Calls", "\(m.callsMade)")
                statMini("Demos", "\(m.demosBooked)")
                statMini("Trials", "\(m.trialsStarted)")
                statMini("Paid", "\(m.paidConversions)")
                if let rev = m.revenueAttributed {
                    statMini("Revenue", VigilFormatters.compactINR(rev))
                } else {
                    statMini("Follow-ups", "\(m.followUpsCompleted)")
                }
            }
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func statMini(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption).foregroundStyle(.secondary)
            Text(value).font(.subheadline).bold().monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
