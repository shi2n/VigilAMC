import SwiftUI
import UniformTypeIdentifiers

private struct SendGmailAttachmentPayload: Encodable {
    let filename: String
    let mimeType: String
    let contentBase64: String
}

private struct SendGmailFullPayload: Encodable {
    let accountId: String?
    let to: String
    let cc: String?
    let bcc: String?
    let subject: String
    let body: String
    let threadId: String?
    let inReplyTo: String?
    let references: String?
    let leadId: String?
    let attachments: [SendGmailAttachmentPayload]?
}

struct GmailWorkspaceView: View {
    let accounts: [GoogleAccountItem]
    @Environment(\.colorScheme) private var colorScheme

    @State private var selectedAccountId: String = ""
    @State private var mailbox: String = "INBOX"
    @State private var searchQuery = ""
    @State private var messages: [GmailMessageSummary] = []
    @State private var isLoading = false
    @State private var isSyncing = false
    @State private var showCompose = false
    @State private var statusMessage: String?

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            if accounts.isEmpty {
                ContentUnavailableView(
                    "Connect a Google Account First",
                    systemImage: "envelope.badge.shield.half.filled",
                    description: Text("Connect your personal or Central Business Google account to access Inbox, Sent, Reply, Forward, Attachments, and Sync.")
                )
            } else {
                VStack(spacing: 10) {
                    if accounts.count > 1 {
                        Picker("Account", selection: $selectedAccountId) {
                            ForEach(accounts) { acc in
                                Text("\(acc.googleEmail) (\(acc.accountScope == "CENTRAL_BUSINESS" ? "Business" : "Personal"))")
                                    .tag(acc.id)
                            }
                        }
                        .pickerStyle(.menu)
                        .padding(.horizontal, 16)
                    }

                    Picker("Mailbox", selection: $mailbox) {
                        Text("Inbox").tag("INBOX")
                        Text("Sent").tag("SENT")
                        Text("All Mail").tag("ALL")
                    }
                    .pickerStyle(.segmented)
                    .padding(.horizontal, 16)

                    ScrollView {
                        LazyVStack(spacing: 10) {
                            if isLoading && messages.isEmpty {
                                ForEach(0..<4, id: \.self) { _ in SkeletonRow() }
                            } else if messages.isEmpty {
                                ContentUnavailableView("No Messages in \(mailbox.capitalized)", systemImage: "tray")
                                    .padding(.top, 40)
                            } else {
                                ForEach(messages) { msg in
                                    NavigationLink {
                                        GmailMessageDetailView(
                                            messageId: msg.id,
                                            accountId: selectedAccountId.isEmpty ? accounts.first?.id : selectedAccountId
                                        )
                                    } label: {
                                        VStack(alignment: .leading, spacing: 5) {
                                            HStack {
                                                Text(msg.subject).font(.subheadline).bold().foregroundStyle(.primary).lineLimit(1)
                                                Spacer()
                                                if msg.isUnread {
                                                    Circle().fill(VigilTheme.flame).frame(width: 8, height: 8)
                                                }
                                            }
                                            Text(mailbox == "SENT" ? "To: \(msg.to)" : msg.from)
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                                .lineLimit(1)
                                            Text(msg.snippet)
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                                .lineLimit(2)
                                        }
                                        .padding(14)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                                    }
                                    .buttonStyle(PressableButtonStyle())
                                }
                            }
                        }
                        .padding(16)
                    }
                    .refreshable { await load() }
                }
            }

            if let statusMessage {
                ToastBanner(message: statusMessage, isError: false).padding(.bottom, 16)
            }
        }
        .navigationTitle("Gmail")
        .searchable(text: $searchQuery, prompt: "Search Gmail messages")
        .toolbar {
            if !accounts.isEmpty {
                ToolbarItemGroup(placement: .topBarTrailing) {
                    Button {
                        Task { await runGmailSync() }
                    } label: {
                        if isSyncing { ProgressView() } else { Image(systemName: "arrow.triangle.2.circlepath") }
                    }
                    .accessibilityLabel("Sync Gmail with CRM")

                    Button("Compose", systemImage: "square.and.pencil") {
                        showCompose = true
                    }
                }
            }
        }
        .sheet(isPresented: $showCompose) {
            GmailComposeSheet(
                accountId: selectedAccountId.isEmpty ? accounts.first?.id : selectedAccountId,
                modeTitle: "New Email",
                initialTo: "",
                initialCc: "",
                initialSubject: "",
                initialBody: "",
                threadId: nil,
                inReplyTo: nil,
                references: nil
            ) { msg in
                statusMessage = msg
                Task { await load() }
            }
        }
        .onAppear {
            if selectedAccountId.isEmpty, let first = accounts.first {
                selectedAccountId = first.id
            }
        }
        .task(id: "\(selectedAccountId)-\(mailbox)-\(searchQuery)") {
            guard !accounts.isEmpty else { return }
            if !searchQuery.isEmpty { try? await Task.sleep(for: .milliseconds(300)) }
            await load()
        }
    }

    private func load() async {
        isLoading = messages.isEmpty
        var query = [URLQueryItem(name: "mailbox", value: mailbox)]
        if !selectedAccountId.isEmpty {
            query.append(URLQueryItem(name: "accountId", value: selectedAccountId))
        }
        if !searchQuery.isEmpty {
            query.append(URLQueryItem(name: "q", value: searchQuery))
        }
        if let res: GmailMessagesResponse = try? await APIClient.shared.request("/api/admin/google/gmail", query: query) {
            messages = res.messages
        }
        isLoading = false
    }

    private func runGmailSync() async {
        isSyncing = true
        do {
            let body: [String: String] = selectedAccountId.isEmpty ? [:] : ["accountId": selectedAccountId]
            let res: GmailSyncResponse = try await APIClient.shared.request(
                "/api/admin/google/gmail/sync",
                method: "POST",
                body: body
            )
            statusMessage = res.message
            await load()
        } catch {
            statusMessage = error.localizedDescription
        }
        isSyncing = false
    }
}

struct GmailMessageDetailView: View {
    let messageId: String
    let accountId: String?

    @Environment(\.colorScheme) private var colorScheme
    @State private var detail: GmailMessageFull?
    @State private var composeConfig: ComposeSheetConfig?
    @State private var downloadedAttachmentURL: URL?
    @State private var statusMessage: String?

    struct ComposeSheetConfig: Identifiable {
        let id = UUID()
        let title: String
        let to: String
        let cc: String
        let subject: String
        let body: String
        let threadId: String?
        let inReplyTo: String?
        let references: String?
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                if let msg = detail {
                    VStack(alignment: .leading, spacing: 14) {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(msg.subject).font(.title3).bold()
                            Text("From: \(msg.from)").font(.footnote).foregroundStyle(.secondary)
                            Text("To: \(msg.to)").font(.footnote).foregroundStyle(.secondary)
                            if let cc = msg.cc, !cc.isEmpty {
                                Text("CC: \(cc)").font(.footnote).foregroundStyle(.secondary)
                            }
                            Text(msg.date).font(.caption).foregroundStyle(.secondary)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)

                        // Reply / Reply All / Forward Action Bar
                        HStack(spacing: 10) {
                            actionBtn("Reply", icon: "arrowshape.turn.up.left.fill") {
                                let subj = msg.subject.lowercased().hasPrefix("re:") ? msg.subject : "Re: \(msg.subject)"
                                composeConfig = ComposeSheetConfig(
                                    title: "Reply",
                                    to: msg.from,
                                    cc: "",
                                    subject: subj,
                                    body: "\n\n---\nOn \(msg.date), \(msg.from) wrote:\n\(msg.bodyText)",
                                    threadId: msg.threadId,
                                    inReplyTo: msg.messageIdHeader,
                                    references: msg.referencesHeader ?? msg.messageIdHeader
                                )
                            }
                            actionBtn("Reply All", icon: "arrowshape.turn.up.left.2.fill") {
                                let subj = msg.subject.lowercased().hasPrefix("re:") ? msg.subject : "Re: \(msg.subject)"
                                let ccAll = [msg.to, msg.cc].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
                                composeConfig = ComposeSheetConfig(
                                    title: "Reply All",
                                    to: msg.from,
                                    cc: ccAll,
                                    subject: subj,
                                    body: "\n\n---\nOn \(msg.date), \(msg.from) wrote:\n\(msg.bodyText)",
                                    threadId: msg.threadId,
                                    inReplyTo: msg.messageIdHeader,
                                    references: msg.referencesHeader ?? msg.messageIdHeader
                                )
                            }
                            actionBtn("Forward", icon: "arrowshape.turn.up.right.fill") {
                                let subj = msg.subject.lowercased().hasPrefix("fwd:") ? msg.subject : "Fwd: \(msg.subject)"
                                composeConfig = ComposeSheetConfig(
                                    title: "Forward",
                                    to: "",
                                    cc: "",
                                    subject: subj,
                                    body: "\n\n--- Forwarded message ---\nFrom: \(msg.from)\nDate: \(msg.date)\nSubject: \(msg.subject)\n\n\(msg.bodyText)",
                                    threadId: nil,
                                    inReplyTo: nil,
                                    references: nil
                                )
                            }
                        }

                        Text(msg.bodyText)
                            .font(.body)
                            .padding(16)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)

                        if !msg.attachments.isEmpty {
                            SectionHeaderRow("Attachments (\(msg.attachments.count))")
                            ForEach(msg.attachments) { att in
                                Button {
                                    Task { await downloadAttachment(att) }
                                } label: {
                                    HStack {
                                        Label(att.filename, systemImage: "paperclip")
                                            .font(.subheadline)
                                            .foregroundStyle(.primary)
                                            .lineLimit(1)
                                        Spacer()
                                        Text(ByteCountFormatter.string(fromByteCount: Int64(att.size), countStyle: .file))
                                            .font(.caption)
                                            .foregroundStyle(.secondary)
                                        Image(systemName: "arrow.down.circle.fill")
                                            .foregroundStyle(VigilTheme.flame)
                                    }
                                    .padding(12)
                                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                                }
                            }
                            if let downloadedAttachmentURL {
                                ShareLink(item: downloadedAttachmentURL) {
                                    Label("Share / Save \(downloadedAttachmentURL.lastPathComponent)", systemImage: "square.and.arrow.up")
                                        .bold()
                                        .frame(maxWidth: .infinity)
                                        .frame(minHeight: 44)
                                        .foregroundStyle(.white)
                                        .background(VigilTheme.flame, in: .rect(cornerRadius: 12))
                                }
                            }
                        }
                    }
                    .padding(16)
                } else {
                    SkeletonRow().frame(height: 220).padding(16)
                }
            }

            if let statusMessage {
                ToastBanner(message: statusMessage, isError: false).padding(.bottom, 16)
            }
        }
        .navigationTitle("Message")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $composeConfig) { cfg in
            GmailComposeSheet(
                accountId: accountId,
                modeTitle: cfg.title,
                initialTo: cfg.to,
                initialCc: cfg.cc,
                initialSubject: cfg.subject,
                initialBody: cfg.body,
                threadId: cfg.threadId,
                inReplyTo: cfg.inReplyTo,
                references: cfg.references
            ) { msg in
                statusMessage = msg
            }
        }
        .task {
            var q: [URLQueryItem] = []
            if let accountId { q.append(URLQueryItem(name: "accountId", value: accountId)) }
            if let res: GmailMessageDetailResponse = try? await APIClient.shared.request("/api/admin/google/gmail/\(messageId)", query: q) {
                detail = res.message
            }
        }
    }

    private func actionBtn(_ title: String, icon: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 4) {
                Image(systemName: icon).foregroundStyle(VigilTheme.flame)
                Text(title).font(.caption).bold().foregroundStyle(.primary)
            }
            .frame(maxWidth: .infinity)
            .frame(height: 54)
            .liquidGlassCard(cornerRadius: VigilTheme.Radius.small)
        }
        .buttonStyle(PressableButtonStyle())
    }

    private func downloadAttachment(_ att: GmailAttachmentItem) async {
        do {
            var q = [
                URLQueryItem(name: "messageId", value: messageId),
                URLQueryItem(name: "attachmentId", value: att.attachmentId),
                URLQueryItem(name: "filename", value: att.filename),
                URLQueryItem(name: "mimeType", value: att.mimeType)
            ]
            if let accountId { q.append(URLQueryItem(name: "accountId", value: accountId)) }
            let data = try await APIClient.shared.downloadData("/api/admin/google/gmail/attachments", query: q)
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(att.filename)
            try data.write(to: url, options: .atomic)
            downloadedAttachmentURL = url
            statusMessage = "Downloaded \(att.filename)"
        } catch {
            statusMessage = error.localizedDescription
        }
    }
}

struct GmailComposeSheet: View {
    let accountId: String?
    let modeTitle: String
    let initialTo: String
    let initialCc: String
    let initialSubject: String
    let initialBody: String
    let threadId: String?
    let inReplyTo: String?
    let references: String?
    let onSent: (String) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var to = ""
    @State private var cc = ""
    @State private var bcc = ""
    @State private var subject = ""
    @State private var bodyText = ""
    @State private var attachedFile: (name: String, mime: String, b64: String)?
    @State private var showFilePicker = false
    @State private var isSending = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            Form {
                if let errorMessage {
                    Text(errorMessage).foregroundStyle(VigilTheme.danger).font(.footnote)
                }
                Section("Recipients") {
                    TextField("To", text: $to).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                    TextField("CC (optional)", text: $cc).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                    TextField("BCC (optional)", text: $bcc).keyboardType(.emailAddress).textInputAutocapitalization(.never)
                }
                Section("Message") {
                    TextField("Subject", text: $subject)
                    TextEditor(text: $bodyText).frame(minHeight: 160)
                }
                Section("Attachment") {
                    Button {
                        showFilePicker = true
                    } label: {
                        Label(attachedFile?.name ?? "Attach File from iPhone Files", systemImage: "paperclip")
                    }
                }
            }
            .navigationTitle(modeTitle)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Send") { Task { await send() } }
                        .bold()
                        .disabled(isSending || to.isEmpty || subject.isEmpty || bodyText.isEmpty)
                }
            }
            .fileImporter(isPresented: $showFilePicker, allowedContentTypes: [.item]) { result in
                if case .success(let url) = result {
                    let ok = url.startAccessingSecurityScopedResource()
                    defer { if ok { url.stopAccessingSecurityScopedResource() } }
                    if let data = try? Data(contentsOf: url) {
                        attachedFile = (url.lastPathComponent, "application/octet-stream", data.base64EncodedString())
                    }
                }
            }
            .onAppear {
                to = initialTo
                cc = initialCc
                subject = initialSubject
                bodyText = initialBody
            }
        }
    }

    private func send() async {
        isSending = true
        errorMessage = nil
        let atts = attachedFile.map { [SendGmailAttachmentPayload(filename: $0.name, mimeType: $0.mime, contentBase64: $0.b64)] }
        let payload = SendGmailFullPayload(
            accountId: accountId,
            to: to,
            cc: cc.isEmpty ? nil : cc,
            bcc: bcc.isEmpty ? nil : bcc,
            subject: subject,
            body: bodyText,
            threadId: threadId,
            inReplyTo: inReplyTo,
            references: references,
            leadId: nil,
            attachments: atts
        )
        do {
            let res: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/google/gmail",
                method: "POST",
                body: payload
            )
            onSent(res.message ?? "Sent via Gmail.")
            dismiss()
        } catch {
            errorMessage = error.localizedDescription
        }
        isSending = false
    }
}
