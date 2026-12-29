import SwiftUI

struct FaceIDLockView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    @State private var isAuthenticating = false
    @State private var failedMessage: String?
    @State private var showSwitchAccountConfirm = false
    @State private var pulseRing = false
    @State private var hapticSuccess = 0
    @State private var hapticError = 0

    private var biometricKind: BiometricAuthManager.BiometricKind {
        BiometricAuthManager.availableKind
    }

    private var greetingName: String {
        if let first = authStore.adminProfile?.fullName?.split(separator: " ").first {
            return String(first)
        }
        return "Founder"
    }

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme)
                .ignoresSafeArea()

            RadialGradient(
                colors: [VigilTheme.flame.opacity(colorScheme == .dark ? 0.24 : 0.14), .clear],
                center: .center,
                startRadius: 24,
                endRadius: 260
            )
            .ignoresSafeArea()

            VStack(spacing: 26) {
                Spacer()

                ZStack {
                    if !reduceMotion {
                        Circle()
                            .stroke(VigilTheme.flame.opacity(pulseRing ? 0.08 : 0.28), lineWidth: 2)
                            .frame(width: pulseRing ? 124 : 96, height: pulseRing ? 124 : 96)
                            .animation(.easeInOut(duration: 1.6).repeatForever(autoreverses: true), value: pulseRing)
                    }

                    Image("VigilLogo")
                        .resizable()
                        .scaledToFit()
                        .frame(width: 78, height: 78)
                        .clipShape(.rect(cornerRadius: 20))
                        .shadow(color: VigilTheme.flame.opacity(0.32), radius: 20, x: 0, y: 10)
                }

                VStack(spacing: 6) {
                    Text("Welcome back, \(greetingName)")
                        .font(.title2)
                        .bold()
                    Text("Unlock VigilAMC Admin with \(biometricKind.label)")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }

                if let failedMessage {
                    Label(failedMessage, systemImage: "lock.circle")
                        .font(.footnote)
                        .foregroundStyle(VigilTheme.warning)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 24)
                }

                Button {
                    triggerUnlock()
                } label: {
                    HStack(spacing: 10) {
                        if isAuthenticating {
                            ProgressView().tint(.white)
                        } else {
                            Image(systemName: biometricKind.systemImage)
                                .font(.title3)
                            Text(failedMessage == nil ? "Unlock with \(biometricKind.label)" : "Retry \(biometricKind.label)")
                                .bold()
                        }
                    }
                    .frame(maxWidth: 280)
                    .frame(minHeight: 54)
                    .foregroundStyle(.white)
                    .background(VigilTheme.flame, in: .rect(cornerRadius: 16))
                }
                .buttonStyle(PressableButtonStyle())
                .disabled(isAuthenticating)
                .accessibilityIdentifier("retryFaceIDButton")

                Spacer()

                Button("Sign In with Password & OTP") {
                    showSwitchAccountConfirm = true
                }
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .padding(.bottom, 24)
            }
            .padding(24)
        }
        .sensoryFeedback(.success, trigger: hapticSuccess)
        .sensoryFeedback(.error, trigger: hapticError)
        .confirmationDialog(
            "Sign In with Password & OTP?",
            isPresented: $showSwitchAccountConfirm,
            titleVisibility: .visible
        ) {
            Button("Sign Out & Re-authenticate", role: .destructive) {
                Task { await authStore.signOut() }
            }
        } message: {
            Text("This will sign out the saved trusted session on this iPhone and return to Username + Password + Email OTP sign-in.")
        }
        .onAppear {
            pulseRing = true
        }
        .task {
            // Automatically present Face ID when the lock screen appears
            try? await Task.sleep(for: .milliseconds(250))
            triggerUnlock()
        }
    }

    private func triggerUnlock() {
        guard !isAuthenticating else { return }
        isAuthenticating = true
        failedMessage = nil
        Task {
            let ok = await authStore.unlockWithBiometrics()
            if ok {
                hapticSuccess += 1
            } else {
                hapticError += 1
                failedMessage = "Face ID was cancelled. Your saved session is still intact—tap Retry to unlock."
            }
            isAuthenticating = false
        }
    }
}
