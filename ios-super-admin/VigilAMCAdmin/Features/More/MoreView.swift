import SwiftUI

struct MoreView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        NavigationStack {
            ZStack {
                VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 18) {
                        founderProfileBanner

                        VStack(spacing: 10) {
                            SectionHeaderRow("Growth & Operations")
                            moreNavRow(
                                title: "Inbox & Website Enquiries",
                                subtitle: "Demo requests, support feedback & sync alerts",
                                systemImage: "tray.full.fill",
                                tint: VigilTheme.flame
                            ) {
                                InboxView(unreadCount: .constant(0))
                            }

                            moreNavRow(
                                title: "Google Workspace & Excel",
                                subtitle: "Gmail inbox/send, Google Sheets sync & .xlsx import/export",
                                systemImage: "tablecells.badge.ellipsis",
                                tint: VigilTheme.success
                            ) {
                                GoogleWorkspaceHubView()
                            }

                            moreNavRow(
                                title: "Team & Permissions",
                                subtitle: "Invite Co-Founder & customize role permissions",
                                systemImage: "person.2.badge.gearshape.fill",
                                tint: VigilTheme.success
                            ) {
                                TeamPermissionsView()
                            }

                            moreNavRow(
                                title: "Free Trials",
                                subtitle: "Expiring trials, extensions & zero-usage accounts",
                                systemImage: "hourglass.bottomhalf.filled",
                                tint: VigilTheme.warning
                            ) {
                                TrialsView()
                            }

                            moreNavRow(
                                title: "Promo Codes",
                                subtitle: "Discounts, free demo codes & redemptions",
                                systemImage: "ticket.fill",
                                tint: VigilTheme.flame
                            ) {
                                PromoCodesView()
                            }

                            moreNavRow(
                                title: "Campaigns & Broadcasts",
                                subtitle: "Audience announcements, previews & queue history",
                                systemImage: "megaphone.fill",
                                tint: VigilTheme.ember
                            ) {
                                CampaignsView()
                            }
                        }

                        VStack(spacing: 10) {
                            SectionHeaderRow("Infrastructure & Security")
                            moreNavRow(
                                title: "Notification History",
                                subtitle: "Real-time APNs alerts & tap-to-open log",
                                systemImage: "bell.badge.fill",
                                tint: VigilTheme.flame
                            ) {
                                NotificationHistoryView()
                            }

                            moreNavRow(
                                title: "System Health",
                                subtitle: "API, PostgreSQL latency, Razorpay, APNs & Sync Queue",
                                systemImage: "heart.text.square.fill",
                                tint: VigilTheme.success
                            ) {
                                SystemHealthView()
                            }

                            moreNavRow(
                                title: "Settings & Audit Logs",
                                subtitle: "Face ID, auto-lock, notifications, environment & logs",
                                systemImage: "gearshape.fill",
                                tint: VigilTheme.neutral
                            ) {
                                SettingsView()
                            }
                        }
                    }
                    .padding(16)
                    .padding(.bottom, 32)
                }
            }
            .navigationTitle("More")
        }
    }

    private var founderProfileBanner: some View {
        HStack(spacing: 14) {
            Image("VigilLogo")
                .resizable()
                .scaledToFit()
                .frame(width: 52, height: 52)
                .clipShape(.rect(cornerRadius: 14))

            VStack(alignment: .leading, spacing: 3) {
                Text(authStore.adminProfile?.fullName ?? "Founder")
                    .font(.headline)
                Text("@\(authStore.adminProfile?.username ?? "founder") · Super Admin")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            Spacer()
            StatusPill(text: authStore.environment.displayName, tint: VigilTheme.flame)
        }
        .padding(16)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private func moreNavRow<Destination: View>(
        title: String,
        subtitle: String,
        systemImage: String,
        tint: Color,
        @ViewBuilder destination: () -> Destination
    ) -> some View {
        NavigationLink(destination: destination) {
            HStack(spacing: 14) {
                Image(systemName: systemImage)
                    .font(.title3)
                    .foregroundStyle(tint)
                    .frame(width: 40, height: 40)
                    .background(tint.opacity(0.14), in: .rect(cornerRadius: 12))

                VStack(alignment: .leading, spacing: 2) {
                    Text(title)
                        .font(.headline)
                        .foregroundStyle(.primary)
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .lineLimit(2)
                }

                Spacer()

                Image(systemName: "chevron.right")
                    .font(.caption)
                    .foregroundStyle(.tertiary)
            }
            .padding(14)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        }
        .buttonStyle(PressableButtonStyle())
    }
}
