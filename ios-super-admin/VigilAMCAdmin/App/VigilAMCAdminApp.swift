import SwiftUI

@main
struct VigilAMCAdminApp: App {
    @UIApplicationDelegateAdaptor(VigilAppDelegate.self) private var appDelegate
    @State private var authStore = AuthSessionStore()
    @State private var pushManager = PushNotificationManager.shared
    @Environment(\.scenePhase) private var scenePhase
    @State private var showPrivacyShield = false

    private var preferredScheme: ColorScheme? {
        switch authStore.appearance {
        case .system: nil
        case .light: .light
        case .dark: .dark
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(authStore)
                .environment(pushManager)
                .preferredColorScheme(preferredScheme)
                .overlay {
                    if showPrivacyShield && authStore.state == .authenticated {
                        PrivacyShieldOverlay()
                            .transition(.opacity)
                    }
                }
                .animation(.easeOut(duration: 0.16), value: showPrivacyShield)
                .task {
                    await authStore.bootstrap()
                    await pushManager.refreshAuthorizationStatus()
                }
                .onChange(of: scenePhase) { _, newPhase in
                    switch newPhase {
                    case .active:
                        showPrivacyShield = false
                        authStore.noteDidBecomeActive()
                    case .inactive:
                        showPrivacyShield = true
                    case .background:
                        showPrivacyShield = true
                        authStore.noteDidEnterBackground()
                    @unknown default:
                        break
                    }
                }
        }
    }
}

private struct PrivacyShieldOverlay: View {
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme)
                .ignoresSafeArea()
            VStack(spacing: 14) {
                Image("VigilLogo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 64, height: 64)
                    .clipShape(.rect(cornerRadius: 16))
                Text("VigilAMC Admin")
                    .font(.headline)
                Text("Protected Founder Workspace")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
        }
    }
}
