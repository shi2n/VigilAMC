import SwiftUI

struct NotificationHistoryView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(PushNotificationManager.self) private var pushManager
    @Environment(AppNavigationCoordinator.self) private var coordinator
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                LazyVStack(spacing: 10) {
                    if pushManager.history.isEmpty {
                        ContentUnavailableView(
                            "No Notifications Yet",
                            systemImage: "bell.badge",
                            description: Text("Real-time Super Admin alerts for registrations, logins, payments, and system errors will appear here.")
                        )
                        .padding(.top, 48)
                    } else {
                        ForEach(pushManager.history) { item in
                            Button {
                                routeToRecord(item)
                            } label: {
                                HStack(alignment: .top, spacing: 12) {
                                    Circle()
                                        .fill(item.read ? Color.clear : VigilTheme.flame)
                                        .frame(width: 8, height: 8)
                                        .padding(.top, 6)

                                    VStack(alignment: .leading, spacing: 4) {
                                        HStack {
                                            Text(item.title)
                                                .font(.subheadline)
                                                .bold()
                                                .foregroundStyle(.primary)
                                            Spacer()
                                            Text(VigilFormatters.relative(item.createdAt))
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                        Text(item.body)
                                            .font(.footnote)
                                            .foregroundStyle(.secondary)
                                            .multilineTextAlignment(.leading)
                                    }
                                }
                                .padding(14)
                                .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                            }
                            .buttonStyle(PressableButtonStyle())
                        }
                    }
                }
                .padding(16)
            }
            .refreshable {
                await pushManager.loadHistory(isPreview: authStore.isPreviewSession)
            }
        }
        .navigationTitle("Notification History")
        .task {
            await pushManager.loadHistory(isPreview: authStore.isPreviewSession)
        }
    }

    private func routeToRecord(_ item: AdminNotificationHistoryItem) {
        switch item.route {
        case "agency":
            coordinator.openAgencies(filter: .all)
        case "revenue":
            coordinator.selectedTab = .revenue
        case "inbox":
            coordinator.openInbox(category: .all)
        default:
            coordinator.selectedTab = .overview
        }
    }
}
