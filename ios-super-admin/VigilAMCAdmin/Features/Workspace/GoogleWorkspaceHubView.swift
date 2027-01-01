import SwiftUI
import AuthenticationServices

struct GoogleWorkspaceHubView: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.webAuthenticationSession) private var webAuthSession

    @State private var status: GoogleWorkspaceStatusResponse?
    @State private var isLoading = false
    @State private var isConnecting = false
    @State private var bannerMessage: String?
    @State private var bannerIsError = false

    private var accounts: [GoogleAccountItem] {
        status?.accounts ?? []
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    accountsCard

                    VStack(spacing: 10) {
                        SectionHeaderRow("Google Workspace")

                        NavigationLink {
                            GmailWorkspaceView(accounts: accounts)
                        } label: {
                            workspaceRow(
                                title: "Gmail (Inbox, Sent, Reply, Sync)",
                                subtitle: "Multi-account Gmail, Reply/Reply All/Forward, CC/BCC, attachments & sync",
                                icon: "envelope.badge.fill",
                                tint: VigilTheme.danger
                            )
                        }
                        .buttonStyle(PressableButtonStyle())

                        NavigationLink {
                            GoogleSheetsWorkspaceView(accounts: accounts)
                        } label: {
                            workspaceRow(
                                title: "Google Sheets Editor & Sync",
                                subtitle: "Browse tabs, edit cells, add/delete rows, conflict detection & CRM sync",
                                icon: "tablecells.fill",
                                tint: VigilTheme.success
                            )
                        }
                        .buttonStyle(PressableButtonStyle())
                    }

                    VStack(spacing: 10) {
                        SectionHeaderRow("Microsoft Excel (.xlsx)")

                        NavigationLink {
                            ExcelWorkspaceView(accounts: accounts)
                        } label: {
                            workspaceRow(
                                title: "Excel Workbook Editor & Drive Sync",
                                subtitle: "Import/edit/save .xlsx with formula & integrity checks + Google Drive upload",
                                icon: "doc.richtext.fill",
                                tint: VigilTheme.flame
                            )
                        }
                        .buttonStyle(PressableButtonStyle())
                    }
                }
                .padding(16)
                .padding(.bottom, 36)
            }
            .refreshable { await loadStatus() }

            if let bannerMessage {
                ToastBanner(message: bannerMessage, isError: bannerIsError)
                    .padding(.bottom, 16)
            }
        }
        .navigationTitle("Google & Excel")
        .task { await loadStatus() }
    }

    private var accountsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label("Connected Google Accounts", systemImage: "person.2.badge.key.fill")
                    .font(.headline)
                Spacer()
                if let status {
                    StatusPill(
                        text: status.connected ? "\(accounts.count) Active" : (status.oauthConfigured ? "Not Connected" : "Setup Required"),
                        tint: status.connected ? VigilTheme.success : VigilTheme.warning
                    )
                }
            }

            if !accounts.isEmpty {
                ForEach(accounts) { acc in
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            HStack(spacing: 6) {
                                Text(acc.googleEmail).font(.subheadline).bold()
                                StatusPill(
                                    text: acc.accountScope == "CENTRAL_BUSINESS" ? "Business" : "Personal",
                                    tint: acc.accountScope == "CENTRAL_BUSINESS" ? VigilTheme.flame : .blue
                                )
                            }
                            Text("Synced \(VigilFormatters.relative(acc.lastGmailSyncAt ?? acc.connectedAt))")
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                        Spacer()
                        if acc.isOwner || status?.canConnectCentralBusiness == true {
                            Button("Disconnect", role: .destructive) {
                                Task { await disconnect(accountId: acc.id) }
                            }
                            .font(.caption)
                            .bold()
                        }
                    }
                    .padding(10)
                    .background(.quaternary.opacity(0.4), in: .rect(cornerRadius: 10))
                }
            } else if status?.oauthConfigured == false {
                Text("Google Cloud OAuth credentials (GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET) are not configured on the server yet. Local Microsoft Excel (.xlsx) import, cell editing, integrity checks & export work immediately.")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            if status?.oauthConfigured != false {
                HStack(spacing: 10) {
                    Button {
                        Task { await connectGoogle(scope: "PERSONAL") }
                    } label: {
                        HStack {
                            if isConnecting { ProgressView().tint(.white) }
                            Label("Add Personal", systemImage: "plus.circle.fill").font(.subheadline).bold()
                        }
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 44)
                        .foregroundStyle(.white)
                        .background(VigilTheme.flame, in: .rect(cornerRadius: 12))
                    }
                    .buttonStyle(PressableButtonStyle())
                    .disabled(isConnecting)

                    if status?.canConnectCentralBusiness == true {
                        Button {
                            Task { await connectGoogle(scope: "CENTRAL_BUSINESS") }
                        } label: {
                            Label("Add Business", systemImage: "building.2.fill")
                                .font(.subheadline)
                                .bold()
                                .frame(maxWidth: .infinity)
                                .frame(minHeight: 44)
                                .foregroundStyle(VigilTheme.flame)
                                .background(VigilTheme.flame.opacity(0.14), in: .rect(cornerRadius: 12))
                        }
                        .buttonStyle(PressableButtonStyle())
                        .disabled(isConnecting)
                    }
                }
            }
        }
        .padding(16)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large, tinted: true)
    }

    private func workspaceRow(title: String, subtitle: String, icon: String, tint: Color) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon)
                .font(.title3)
                .foregroundStyle(tint)
                .frame(width: 40, height: 40)
                .background(tint.opacity(0.14), in: .rect(cornerRadius: 12))
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.headline).foregroundStyle(.primary)
                Text(subtitle).font(.caption).foregroundStyle(.secondary).lineLimit(2)
            }
            Spacer()
            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
        }
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
    }

    private func loadStatus() async {
        isLoading = status == nil
        do {
            status = try await APIClient.shared.request("/api/admin/google/status")
        } catch {
            showBanner(error.localizedDescription, isError: true)
        }
        isLoading = false
    }

    private func connectGoogle(scope: String) async {
        isConnecting = true
        do {
            let res: GoogleConnectResponse = try await APIClient.shared.request(
                "/api/admin/google/connect",
                query: [URLQueryItem(name: "scope", value: scope)]
            )
            guard let url = URL(string: res.authUrl) else {
                showBanner("Invalid OAuth URL.", isError: true)
                isConnecting = false
                return
            }
            let callbackURL = try await webAuthSession.authenticate(
                using: url,
                callbackURLScheme: "vigilamcadmin"
            )
            let comps = URLComponents(url: callbackURL, resolvingAgainstBaseURL: false)
            let cbStatus = comps?.queryItems?.first(where: { $0.name == "status" })?.value
            if cbStatus == "connected" {
                let email = comps?.queryItems?.first(where: { $0.name == "email" })?.value ?? "Google"
                showBanner("Connected \(email).", isError: false)
                await loadStatus()
            } else {
                let msg = comps?.queryItems?.first(where: { $0.name == "message" })?.value ?? "Connection cancelled."
                showBanner(msg, isError: true)
            }
        } catch {
            showBanner(error.localizedDescription, isError: true)
        }
        isConnecting = false
    }

    private func disconnect(accountId: String) async {
        do {
            let _: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/google/disconnect",
                method: "POST",
                body: ["accountId": accountId]
            )
            showBanner("Google account disconnected.", isError: false)
            await loadStatus()
        } catch {
            showBanner(error.localizedDescription, isError: true)
        }
    }

    private func showBanner(_ msg: String, isError: Bool) {
        withAnimation(VigilTheme.Motion.crispSpring) {
            bannerMessage = msg
            bannerIsError = isError
        }
        Task {
            try? await Task.sleep(for: .seconds(3))
            withAnimation { bannerMessage = nil }
        }
    }
}
