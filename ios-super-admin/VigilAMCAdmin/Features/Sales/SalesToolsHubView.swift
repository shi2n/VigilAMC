import SwiftUI
import UniformTypeIdentifiers

private struct UpsertTargetPayload: Encodable {
    let adminId: String
    let period: String
    let newLeadsTarget: Int
    let whatsappTarget: Int
    let emailsTarget: Int
    let callsTarget: Int
    let interestedTarget: Int
    let demosTarget: Int
    let trialsTarget: Int
}

private struct ImportLeadRowPayload: Encodable {
    let companyName: String
    let contactName: String?
    let phone: String?
    let email: String?
    let city: String?
    let source: String?
}

private struct BulkImportPayload: Encodable {
    let fileName: String
    let assignToId: String?
    let defaultSource: String
    let rows: [ImportLeadRowPayload]
}

struct SalesToolsHubView: View {
    let teamMembers: [TeamMemberSummary]
    @Environment(\.colorScheme) private var colorScheme
    @State private var templates: [SalesTemplate] = []
    @State private var imports: [SalesImportLogItem] = []
    @State private var showFileImporter = false
    @State private var importStatus: String?
    @State private var isImporting = false

    var body: some View {
        ZStack {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    SectionHeaderRow("CSV / Excel Lead Import")
                    VStack(alignment: .leading, spacing: 12) {
                        Text("Import leads directly from your iPhone Files app (CSV/TSV columns: Company, Contact, Phone, Email, City, Source). Duplicates are automatically skipped.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)

                        Button {
                            showFileImporter = true
                        } label: {
                            HStack {
                                if isImporting { ProgressView().tint(.white) }
                                Label("Import CSV from iPhone Files", systemImage: "doc.badge.arrow.up.fill").bold()
                            }
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 46)
                            .foregroundStyle(.white)
                            .background(VigilTheme.flame, in: .rect(cornerRadius: 12))
                        }
                        .buttonStyle(PressableButtonStyle())
                        .disabled(isImporting)

                        if let importStatus {
                            Text(importStatus).font(.footnote).foregroundStyle(VigilTheme.success)
                        }
                    }
                    .padding(16)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)

                    if !imports.isEmpty {
                        SectionHeaderRow("Recent Imports")
                        ForEach(imports.prefix(6)) { imp in
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(imp.fileName).font(.subheadline).bold()
                                    Text("\(imp.importedCount) imported · \(imp.duplicateCount) duplicates · \(imp.failedCount) invalid")
                                        .font(.caption)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                Text(VigilFormatters.relative(imp.createdAt))
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            .padding(12)
                            .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                        }
                    }

                    SectionHeaderRow("Sales Templates (EN / HI / Hinglish)")
                    ForEach(templates) { tpl in
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(tpl.name).font(.subheadline).bold()
                                Spacer()
                                StatusPill(text: "\(tpl.channel) · \(tpl.language)", tint: VigilTheme.flame)
                            }
                            Text(tpl.body)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(4)
                        }
                        .padding(14)
                        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                    }
                }
                .padding(16)
            }
        }
        .navigationTitle("Templates & Import")
        .fileImporter(
            isPresented: $showFileImporter,
            allowedContentTypes: [.commaSeparatedText, .tabSeparatedText, .plainText]
        ) { result in
            Task { await handlePickedFile(result) }
        }
        .task { await load() }
    }

    private func load() async {
        async let tReq: SalesTemplatesResponse? = try? APIClient.shared.request("/api/admin/sales/templates")
        async let iReq: SalesImportHistoryResponse? = try? APIClient.shared.request("/api/admin/sales/import")
        templates = (await tReq)?.templates ?? []
        imports = (await iReq)?.imports ?? []
    }

    private func handlePickedFile(_ result: Result<URL, Error>) async {
        guard case .success(let url) = result else { return }
        let accessed = url.startAccessingSecurityScopedResource()
        defer { if accessed { url.stopAccessingSecurityScopedResource() } }

        guard let raw = try? String(contentsOf: url, encoding: .utf8) else {
            importStatus = "Could not read file text."
            return
        }

        let lines = raw.components(separatedBy: .newlines).filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
        guard lines.count > 1 else {
            importStatus = "File must contain a header row and at least 1 lead row."
            return
        }

        let separator: Character = lines[0].contains("\t") ? "\t" : ","
        var parsedRows: [ImportLeadRowPayload] = []
        for line in lines.dropFirst() {
            let cols = line.split(separator: separator, omittingEmptySubsequences: false).map {
                String($0).trimmingCharacters(in: CharacterSet(charactersIn: "\" "))
            }
            guard !cols.isEmpty, !cols[0].isEmpty else { continue }
            parsedRows.append(ImportLeadRowPayload(
                companyName: cols[0],
                contactName: cols.count > 1 && !cols[1].isEmpty ? cols[1] : nil,
                phone: cols.count > 2 && !cols[2].isEmpty ? cols[2] : nil,
                email: cols.count > 3 && !cols[3].isEmpty ? cols[3] : nil,
                city: cols.count > 4 && !cols[4].isEmpty ? cols[4] : nil,
                source: cols.count > 5 && !cols[5].isEmpty ? cols[5] : nil
            ))
        }

        isImporting = true
        do {
            let res: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/sales/import",
                method: "POST",
                body: BulkImportPayload(
                    fileName: url.lastPathComponent,
                    assignToId: nil,
                    defaultSource: "OTHER",
                    rows: parsedRows
                )
            )
            importStatus = res.message ?? "Import completed."
            await load()
        } catch {
            importStatus = error.localizedDescription
        }
        isImporting = false
    }
}

struct SalesTargetsEditorView: View {
    @State private var members: [TeamMemberSummary] = []
    @State private var selectedAdminId = ""
    @State private var newLeads = 50
    @State private var whatsapp = 30
    @State private var emails = 20
    @State private var calls = 15
    @State private var interested = 5
    @State private var demos = 3
    @State private var trials = 2
    @State private var statusMessage: String?

    private struct TargetsGetResponse: Decodable {
        let members: [TeamMemberSummary]
    }

    var body: some View {
        Form {
            Section("Team Member") {
                Picker("Assign Targets To", selection: $selectedAdminId) {
                    ForEach(members) { m in
                        Text(m.name).tag(m.id)
                    }
                }
            }
            Section("Daily Targets") {
                Stepper("New Leads: \(newLeads)", value: $newLeads, in: 0...500, step: 5)
                Stepper("WhatsApp Messages: \(whatsapp)", value: $whatsapp, in: 0...500, step: 5)
                Stepper("Emails Sent: \(emails)", value: $emails, in: 0...500, step: 5)
                Stepper("Phone Calls: \(calls)", value: $calls, in: 0...500, step: 5)
                Stepper("Interested Prospects: \(interested)", value: $interested, in: 0...100)
                Stepper("Demos Booked: \(demos)", value: $demos, in: 0...50)
                Stepper("Free Trials Started: \(trials)", value: $trials, in: 0...50)
            }
            Section {
                Button("Save Daily Targets") {
                    Task { await save() }
                }
                .foregroundStyle(VigilTheme.flame)
                .bold()
                .disabled(selectedAdminId.isEmpty)

                if let statusMessage {
                    Text(statusMessage).font(.footnote).foregroundStyle(.secondary)
                }
            }
        }
        .navigationTitle("Daily Sales Targets")
        .task {
            if let res: TargetsGetResponse = try? await APIClient.shared.request("/api/admin/sales/targets") {
                members = res.members
                if selectedAdminId.isEmpty, let first = members.first {
                    selectedAdminId = first.id
                }
            }
        }
    }

    private func save() async {
        do {
            let res: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/sales/targets",
                method: "PUT",
                body: UpsertTargetPayload(
                    adminId: selectedAdminId,
                    period: "DAILY",
                    newLeadsTarget: newLeads,
                    whatsappTarget: whatsapp,
                    emailsTarget: emails,
                    callsTarget: calls,
                    interestedTarget: interested,
                    demosTarget: demos,
                    trialsTarget: trials
                )
            )
            statusMessage = res.message ?? "Saved."
        } catch {
            statusMessage = error.localizedDescription
        }
    }
}
