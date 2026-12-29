import SwiftUI

enum MainTab: Hashable {
    case overview
    case agencies
    case revenue
    case inbox
    case more
}

@Observable
final class AppNavigationCoordinator {
    var selectedTab: MainTab = .overview
    var agenciesInitialFilter: AgencyFilter = .all
    var inboxInitialCategory: InboxCategory = .all
    var showGlobalSearch = false

    func openAgencies(filter: AgencyFilter) {
        agenciesInitialFilter = filter
        selectedTab = .agencies
    }

    func openInbox(category: InboxCategory) {
        inboxInitialCategory = category
        selectedTab = .inbox
    }
}

struct RootView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @State private var coordinator = AppNavigationCoordinator()
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        Group {
            switch authStore.state {
            case .checking:
                ZStack {
                    VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()
                    VStack(spacing: 16) {
                        Image("VigilLogo")
                            .resizable()
                            .scaledToFit()
                            .frame(width: 60, height: 60)
                            .clipShape(.rect(cornerRadius: 15))
                        ProgressView()
                            .tint(VigilTheme.flame)
                        Text("Verifying Founder Session…")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                }
            case .signedOut, .awaitingOTP:
                SignInView()
            case .authenticated:
                ZStack {
                    MainTabView()
                        .environment(coordinator)

                    if authStore.isLocked {
                        FaceIDLockView()
                            .transition(.opacity)
                    }
                }
                .animation(VigilTheme.Motion.crispSpring, value: authStore.isLocked)
            }
        }
    }
}

struct MainTabView: View {
    @Environment(AppNavigationCoordinator.self) private var coordinator
    @Environment(PushNotificationManager.self) private var pushManager
    @State private var unreadInboxCount = 0

    var body: some View {
        @Bindable var nav = coordinator

        TabView(selection: $nav.selectedTab) {
            Tab("Overview", systemImage: "chart.line.uptrend.xyaxis", value: MainTab.overview) {
                OverviewView()
            }

            Tab("Agencies", systemImage: "building.2.fill", value: MainTab.agencies) {
                AgenciesListView()
            }

            Tab("Revenue", systemImage: "indianrupeesign.circle.fill", value: MainTab.revenue) {
                RevenueView()
            }

            Tab("Inbox", systemImage: "tray.full.fill", value: MainTab.inbox) {
                InboxView(unreadCount: $unreadInboxCount)
            }
            .badge(unreadInboxCount > 0 ? unreadInboxCount : 0)

            Tab("More", systemImage: "square.grid.2x2.fill", value: MainTab.more) {
                MoreView()
            }
        }
        .tint(VigilTheme.flame)
        .sheet(isPresented: $nav.showGlobalSearch) {
            GlobalSearchSheet()
                .environment(coordinator)
        }
        .onChange(of: pushManager.pendingDeepLink) { _, target in
            guard let target else { return }
            switch target.route {
            case "agency":
                coordinator.openAgencies(filter: .all)
            case "revenue":
                coordinator.selectedTab = .revenue
            case "inbox":
                coordinator.openInbox(category: .all)
            case "system_health":
                coordinator.selectedTab = .more
            default:
                coordinator.selectedTab = .overview
            }
            pushManager.pendingDeepLink = nil
        }
    }
}
