import SwiftUI

struct SignInView: View {
    @Environment(AuthSessionStore.self) private var authStore
    @Environment(\.colorScheme) private var colorScheme

    @State private var username = ""
    @State private var password = ""
    @State private var otpCode = ""
    @State private var rememberDevice = true
    @State private var isSubmitting = false
    @State private var isResending = false
    @State private var resendCooldown = 0
    @State private var errorMessage: String?
    @State private var infoBanner: String?
    @State private var hapticTrigger = 0

    var body: some View {
        NavigationStack {
            ZStack {
                VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

                RadialGradient(
                    colors: [VigilTheme.flame.opacity(colorScheme == .dark ? 0.22 : 0.12), .clear],
                    center: .top,
                    startRadius: 20,
                    endRadius: 340
                )
                .ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 24) {
                        headerSection

                        if let reason = authStore.signedOutReason, !reason.isEmpty {
                            Label(reason, systemImage: "info.circle.fill")
                                .font(.footnote)
                                .foregroundStyle(VigilTheme.warning)
                                .padding(12)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                        }

                        if case .awaitingOTP(let challengeId, let activeUsername, let infoMessage) = authStore.state {
                            otpCard(challengeId: challengeId, username: activeUsername, infoMessage: infoMessage)
                                .transition(.asymmetric(
                                    insertion: .move(edge: .trailing).combined(with: .opacity),
                                    removal: .move(edge: .leading).combined(with: .opacity)
                                ))
                        } else {
                            credentialsCard
                                .transition(.opacity)
                        }

                        environmentPickerCard
                    }
                    .padding(.horizontal, 20)
                    .padding(.top, 36)
                    .padding(.bottom, 40)
                }
                .scrollDismissesKeyboard(.interactively)
            }
            .sensoryFeedback(.impact(flexibility: .soft), trigger: hapticTrigger)
            .animation(VigilTheme.Motion.crispSpring, value: authStore.state)
            .task(id: resendCooldown) {
                guard resendCooldown > 0 else { return }
                try? await Task.sleep(for: .seconds(1))
                if !Task.isCancelled && resendCooldown > 0 {
                    resendCooldown -= 1
                }
            }
        }
    }

    private var headerSection: some View {
        VStack(spacing: 12) {
            Image("VigilLogo")
                .resizable()
                .scaledToFit()
                .frame(width: 72, height: 72)
                .clipShape(.rect(cornerRadius: 18))
                .shadow(color: VigilTheme.flame.opacity(0.28), radius: 18, x: 0, y: 8)

            Text("VigilAMC Admin")
                .font(.title2)
                .bold()

            Text("Private Founder Control Plane")
                .font(.subheadline)
                .foregroundStyle(.secondary)
        }
        .padding(.bottom, 4)
    }

    private var credentialsCard: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("Super Admin Sign In")
                .font(.headline)

            VStack(spacing: 12) {
                TextField("Username", text: $username)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .textContentType(.username)
                    .padding(14)
                    .background(.quaternary.opacity(0.55), in: .rect(cornerRadius: 12))
                    .accessibilityIdentifier("usernameField")

                SecureField("Password", text: $password)
                    .textContentType(.password)
                    .padding(14)
                    .background(.quaternary.opacity(0.55), in: .rect(cornerRadius: 12))
                    .accessibilityIdentifier("passwordField")
            }

            if let errorMessage {
                Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                    .font(.footnote)
                    .foregroundStyle(VigilTheme.danger)
            }

            Button {
                submitCredentials()
            } label: {
                HStack {
                    if isSubmitting {
                        ProgressView().tint(.white)
                    } else {
                        Text("Continue with Email OTP")
                            .bold()
                    }
                }
                .frame(maxWidth: .infinity)
                .frame(minHeight: 50)
                .foregroundStyle(.white)
                .background(VigilTheme.flame, in: .rect(cornerRadius: 14))
            }
            .buttonStyle(PressableButtonStyle())
            .disabled(isSubmitting || username.trimmingCharacters(in: .whitespaces).isEmpty || password.isEmpty)
            .accessibilityIdentifier("signInContinueButton")

            Label("Sign in once with Email OTP, then unlock daily with Face ID.", systemImage: "faceid")
                .font(.footnote)
                .foregroundStyle(.secondary)
        }
        .padding(20)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private func otpCard(challengeId: String, username: String, infoMessage: String) -> some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Enter Verification Code")
                        .font(.headline)
                    Text("Account: \(username)")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }
                Spacer()
                Button("Back") {
                    otpCode = ""
                    errorMessage = nil
                    infoBanner = nil
                    resendCooldown = 0
                    authStore.state = .signedOut
                }
                .font(.subheadline)
                .foregroundStyle(VigilTheme.flame)
                .disabled(isSubmitting || isResending)
            }

            Text(infoBanner ?? infoMessage)
                .font(.subheadline)
                .foregroundStyle(infoBanner != nil ? VigilTheme.success : .secondary)

            TextField("6-digit verification code", text: $otpCode)
                .keyboardType(.numberPad)
                .textContentType(.oneTimeCode)
                .font(.title3.monospaced())
                .multilineTextAlignment(.center)
                .padding(14)
                .background(.quaternary.opacity(0.55), in: .rect(cornerRadius: 12))
                .accessibilityIdentifier("otpField")
                .onChange(of: otpCode) { _, newValue in
                    let digitsOnly = newValue.filter(\.isNumber)
                    if digitsOnly != newValue || digitsOnly.count > 6 {
                        otpCode = String(digitsOnly.prefix(6))
                    }
                }

            VStack(alignment: .leading, spacing: 4) {
                Toggle("Remember this iPhone", isOn: $rememberDevice)
                    .tint(VigilTheme.flame)
                    .font(.subheadline)
                    .bold()
                Text("Stay signed in for up to 90 days of inactivity and unlock instantly with Face ID—no daily password or OTP needed.")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            if let errorMessage {
                Label(errorMessage, systemImage: "exclamationmark.triangle.fill")
                    .font(.footnote)
                    .foregroundStyle(VigilTheme.danger)
            }

            Button {
                submitOTP(challengeId: challengeId)
            } label: {
                HStack {
                    if isSubmitting {
                        ProgressView().tint(.white)
                    } else {
                        Text("Verify & Sign In")
                            .bold()
                    }
                }
                .frame(maxWidth: .infinity)
                .frame(minHeight: 50)
                .foregroundStyle(.white)
                .background(VigilTheme.flame, in: .rect(cornerRadius: 14))
            }
            .buttonStyle(PressableButtonStyle())
            .disabled(isSubmitting || isResending || otpCode.count < 6)
            .accessibilityIdentifier("verifyOTPButton")

            HStack {
                Spacer()
                Button {
                    resendOTP()
                } label: {
                    if isResending {
                        HStack(spacing: 6) {
                            ProgressView().controlSize(.small)
                            Text("Sending fresh code…")
                        }
                    } else if resendCooldown > 0 {
                        Text("Resend OTP in \(resendCooldown)s")
                            .foregroundStyle(.secondary)
                    } else {
                        Label("Resend OTP", systemImage: "arrow.clockwise")
                            .foregroundStyle(VigilTheme.flame)
                    }
                }
                .font(.subheadline)
                .bold()
                .disabled(isSubmitting || isResending || resendCooldown > 0 || password.isEmpty)
                .accessibilityIdentifier("resendOTPButton")
                Spacer()
            }
        }
        .padding(20)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private var environmentPickerCard: some View {
        @Bindable var store = authStore
        return VStack(alignment: .leading, spacing: 10) {
            HStack {
                Label("Backend Environment", systemImage: "server.rack")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(store.environment.baseURL.host() ?? "")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }
            Picker("Backend Environment", selection: $store.environment) {
                ForEach(BackendEnvironment.allCases) { env in
                    Text(env.displayName).tag(env)
                }
            }
            .pickerStyle(.segmented)
        }
        .padding(16)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func submitCredentials() {
        guard !isSubmitting else { return }
        errorMessage = nil
        infoBanner = nil
        isSubmitting = true
        hapticTrigger += 1
        Task {
            do {
                try await authStore.startLogin(username: username, password: password)
                resendCooldown = 30
            } catch {
                errorMessage = error.localizedDescription
            }
            isSubmitting = false
        }
    }

    private func resendOTP() {
        guard !isResending, !isSubmitting, resendCooldown == 0 else { return }
        errorMessage = nil
        infoBanner = nil
        isResending = true
        hapticTrigger += 1
        Task {
            do {
                try await authStore.startLogin(username: username, password: password)
                otpCode = ""
                resendCooldown = 30
                infoBanner = "A fresh verification code has been sent to your registered email."
            } catch {
                errorMessage = error.localizedDescription
            }
            isResending = false
        }
    }

    private func submitOTP(challengeId: String) {
        guard !isSubmitting, !isResending else { return }
        errorMessage = nil
        infoBanner = nil
        isSubmitting = true
        hapticTrigger += 1
        Task {
            do {
                try await authStore.verifyOTP(
                    challengeId: challengeId,
                    otp: otpCode,
                    rememberDevice: rememberDevice
                )
                // Clear in-memory password & OTP immediately once native session is established
                password = ""
                otpCode = ""
            } catch {
                errorMessage = error.localizedDescription
            }
            isSubmitting = false
        }
    }
}
