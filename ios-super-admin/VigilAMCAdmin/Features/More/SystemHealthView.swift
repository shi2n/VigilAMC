import SwiftUI

struct SystemHealthView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var health: SystemHealthResponse?
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 18) {
                    if isLoading && health == nil {
                        ForEach(0..<4, id: \.self) { _ in SkeletonRow() }
                    } else if let errorMessage, health == nil {
                        ContentUnavailableView("Health Check Failed", systemImage: "exclamationmark.triangle", description: Text(errorMessage))
                    } else if let health {
                        HStack {
                            Text("Environment: \(health.environment.uppercased()) · \(health.region)")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                            Spacer()
                            Text("Checked \(VigilFormatters.relative(health.checkedAt))")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        }
                        .padding(.horizontal, 4)

                        VStack(spacing: 10) {
                            serviceRow("API Server", health.services.api, systemImage: "network")
                            serviceRow("PostgreSQL Database", health.services.database, systemImage: "cylinder.split.1x2.fill")
                            serviceRow("Razorpay Billing", health.services.razorpay, systemImage: "creditcard.fill")
                            serviceRow("Resend Email", health.services.email, systemImage: "envelope.fill")
                            serviceRow("Apple Push (APNs)", health.services.pushApns, systemImage: "bell.badge.fill")
                        }

                        SectionHeaderRow("Background Queues (24h)")

                        LazyVGrid(columns: [GridItem(.flexible(), spacing: 10), GridItem(.flexible(), spacing: 10)], spacing: 10) {
                            MetricTile(title: "Sync Jobs (24h)", value: "\(health.queues.syncSynced24h)/\(health.queues.syncTotal24h)", systemImage: "arrow.triangle.2.circlepath", tint: VigilTheme.success)
                            MetricTile(title: "Failed Syncs", value: "\(health.queues.syncFailedCount)", systemImage: "exclamationmark.octagon.fill", tint: health.queues.syncFailedCount > 0 ? VigilTheme.danger : VigilTheme.success)
                            MetricTile(title: "Pending Queue", value: "\(health.queues.syncPendingCount)", systemImage: "clock.fill", tint: VigilTheme.warning)
                            MetricTile(title: "Unsent Push", value: "\(health.queues.unsentPush24h)", systemImage: "bell.slash.fill", tint: VigilTheme.neutral)
                        }
                    }
                }
                .padding(16)
            }
            .refreshable { await load() }
        }
        .navigationTitle("System Health")
        .task { await load() }
    }

    private func serviceRow(_ title: String, _ service: ServiceCheckStatus, systemImage: String) -> some View {
        let tint: Color = switch service.status {
        case "HEALTHY": VigilTheme.success
        case "DEGRADED": VigilTheme.danger
        default: VigilTheme.warning
        }

        return HStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.title3)
                .foregroundStyle(tint)
                .frame(width: 36, height: 36)
                .background(tint.opacity(0.14), in: .rect(cornerRadius: 10))

            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.subheadline).bold()
                Text(service.detail).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
            StatusPill(text: service.status.replacingOccurrences(of: "_", with: " "), tint: tint)
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func load() async {
        if authStore.isPreviewSession {
            health = SyntheticPreviewFixtures.systemHealth
            return
        }
        isLoading = health == nil
        errorMessage = nil
        do {
            health = try await APIClient.shared.request("/api/admin/system-health")
        } catch {
            errorMessage = error.localizedDescription
        }
        isLoading = false
    }
}
