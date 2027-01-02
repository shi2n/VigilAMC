import SwiftUI
import UniformTypeIdentifiers

// MARK: - Google Sheets Browser + Interactive Editor

private struct GoogleSheetActionPayload: Encodable {
    let action: String
    let spreadsheetId: String?
    let spreadsheetName: String?
    let sheetTab: String?
    let importAllTabs: Bool
    let range: String
    let accountId: String?
}

private struct SheetCellUpdateItem: Encodable {
    let a1Cell: String
    let value: String
}

private struct SheetPatchPayload: Encodable {
    let accountId: String?
    let action: String
    let sheetTitle: String
    let sheetId: Int?
    let expectedModifiedTime: String?
    let forceOverwrite: Bool
    var updates: [SheetCellUpdateItem]?
    var rowValues: [String]?
    var deleteRowIndex: Int?
}

struct GoogleSheetsWorkspaceView: View {
    let accounts: [GoogleAccountItem]
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.openURL) private var openURL
    @State private var selectedAccountId = ""
    @State private var spreadsheets: [GoogleSpreadsheetItem] = []
    @State private var isLoading = false
    @State private var isWorking = false
    @State private var statusMessage: String?
    @State private var statusIsError = false

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            if accounts.isEmpty {
                ContentUnavailableView(
                    "Connect Google Workspace First",
                    systemImage: "tablecells.badge.ellipsis",
                    description: Text("Connect your Google account to browse, edit cells, add/delete rows, and sync Google Sheets.")
                )
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 14) {
                        if accounts.count > 1 {
                            ScrollView(.horizontal) {
                                HStack(spacing: 8) {
                                    ForEach(accounts) { acc in
                                        let active = selectedAccountId == acc.id
                                        Button {
                                            selectedAccountId = acc.id
                                            Task { await load() }
                                        } label: {
                                            Text(acc.googleEmail)
                                                .font(.caption)
                                                .bold(active)
                                                .foregroundStyle(active ? .white : .primary)
                                                .padding(.horizontal, 12)
                                                .padding(.vertical, 7)
                                                .background(active ? AnyShapeStyle(VigilTheme.flame) : AnyShapeStyle(.quaternary.opacity(0.6)), in: Capsule())
                                        }
                                    }
                                }
                            }
                            .scrollIndicators(.hidden)
                        }

                        Button {
                            Task { await exportCRMToNewSheet() }
                        } label: {
                            HStack {
                                if isWorking { ProgressView().tint(.white) }
                                Label("Export Live CRM Leads to New Google Sheet", systemImage: "arrow.up.doc.fill").bold()
                            }
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 48)
                            .foregroundStyle(.white)
                            .background(VigilTheme.success, in: .rect(cornerRadius: 12))
                        }
                        .buttonStyle(PressableButtonStyle())
                        .disabled(isWorking)

                        SectionHeaderRow("Accessible Google Spreadsheets")

                        if isLoading && spreadsheets.isEmpty {
                            ForEach(0..<3, id: \.self) { _ in SkeletonRow() }
                        } else if spreadsheets.isEmpty {
                            ContentUnavailableView("No Spreadsheets Found", systemImage: "tablecells")
                        } else {
                            ForEach(spreadsheets) { sheet in
                                HStack {
                                    NavigationLink {
                                        GoogleSheetEditorView(
                                            spreadsheetId: sheet.id,
                                            spreadsheetName: sheet.name,
                                            accountId: selectedAccountId.isEmpty ? accounts.first?.id : selectedAccountId
                                        )
                                    } label: {
                                        VStack(alignment: .leading, spacing: 2) {
                                            Text(sheet.name).font(.subheadline).bold().foregroundStyle(.primary).lineLimit(1)
                                            Text("Tap to browse tabs & edit · \(VigilFormatters.relative(sheet.modifiedTime))")
                                                .font(.caption)
                                                .foregroundStyle(.secondary)
                                        }
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                    }

                                    Button("Import") {
                                        Task { await importFromSheet(sheet) }
                                    }
                                    .font(.caption)
                                    .bold()
                                    .foregroundStyle(VigilTheme.flame)
                                    .disabled(isWorking)
                                }
                                .padding(14)
                                .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
                            }
                        }
                    }
                    .padding(16)
                }
                .refreshable { await load() }
            }

            if let statusMessage {
                ToastBanner(message: statusMessage, isError: statusIsError).padding(.bottom, 16)
            }
        }
        .navigationTitle("Google Sheets")
        .task {
            if selectedAccountId.isEmpty, let first = accounts.first {
                selectedAccountId = first.id
            }
            if !accounts.isEmpty { await load() }
        }
    }

    private func load() async {
        isLoading = spreadsheets.isEmpty
        var q: [URLQueryItem] = []
        let targetId = selectedAccountId.isEmpty ? accounts.first?.id : selectedAccountId
        if let targetId { q.append(URLQueryItem(name: "accountId", value: targetId)) }
        do {
            let res: GoogleSpreadsheetsResponse = try await APIClient.shared.request("/api/admin/google/sheets", query: q)
            spreadsheets = res.spreadsheets
            statusIsError = false
        } catch {
            statusIsError = true
            statusMessage = error.localizedDescription
        }
        isLoading = false
    }

    private func importFromSheet(_ sheet: GoogleSpreadsheetItem) async {
        isWorking = true
        do {
            let res: GoogleSheetActionResponse = try await APIClient.shared.request(
                "/api/admin/google/sheets",
                method: "POST",
                body: GoogleSheetActionPayload(
                    action: "IMPORT_LEADS",
                    spreadsheetId: sheet.id,
                    spreadsheetName: sheet.name,
                    sheetTab: nil,
                    importAllTabs: true,
                    range: "A1:M1000",
                    accountId: selectedAccountId.isEmpty ? nil : selectedAccountId
                )
            )
            statusMessage = res.message
        } catch {
            statusMessage = error.localizedDescription
        }
        isWorking = false
    }

    private func exportCRMToNewSheet() async {
        isWorking = true
        do {
            let res: GoogleSheetActionResponse = try await APIClient.shared.request(
                "/api/admin/google/sheets",
                method: "POST",
                body: GoogleSheetActionPayload(
                    action: "EXPORT_CRM",
                    spreadsheetId: nil,
                    spreadsheetName: "VigilAMC CRM Export",
                    sheetTab: nil,
                    importAllTabs: false,
                    range: "A1:K1000",
                    accountId: selectedAccountId.isEmpty ? nil : selectedAccountId
                )
            )
            statusMessage = res.message
            if let urlStr = res.spreadsheetUrl, let url = URL(string: urlStr) { openURL(url) }
            await load()
        } catch {
            statusMessage = error.localizedDescription
        }
        isWorking = false
    }
}

struct GoogleSheetEditorView: View {
    let spreadsheetId: String
    let spreadsheetName: String
    let accountId: String?

    @Environment(\.colorScheme) private var colorScheme
    @State private var detail: GoogleSheetDetailResponse?
    @State private var selectedTab: String = ""
    @State private var editCellRef = "A2"
    @State private var editCellValue = ""
    @State private var showEditCellSheet = false
    @State private var showAddRowSheet = false
    @State private var newRowCSV = ""
    @State private var conflictPayload: SheetPatchPayload?
    @State private var statusMessage: String?

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            if let detail {
                VStack(spacing: 10) {
                    // Worksheet Tabs Bar
                    ScrollView(.horizontal) {
                        HStack(spacing: 8) {
                            ForEach(detail.tabs) { tab in
                                let active = tab.title == detail.activeTab
                                Button {
                                    selectedTab = tab.title
                                    Task { await load(tab: tab.title) }
                                } label: {
                                    Text(tab.title)
                                        .font(.footnote)
                                        .bold(active)
                                        .foregroundStyle(active ? .white : .primary)
                                        .padding(.horizontal, 12)
                                        .padding(.vertical, 7)
                                        .background(active ? AnyShapeStyle(VigilTheme.flame) : AnyShapeStyle(.quaternary.opacity(0.6)), in: Capsule())
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                    }
                    .scrollIndicators(.hidden)

                    // Scrollable Rows & Columns Grid
                    ScrollView([.horizontal, .vertical]) {
                        LazyVStack(alignment: .leading, spacing: 4) {
                            ForEach(Array(detail.rows.enumerated()), id: \.offset) { rowIdx, row in
                                HStack(spacing: 4) {
                                    Text("\(rowIdx + 1)")
                                        .font(.caption.monospacedDigit())
                                        .foregroundStyle(.secondary)
                                        .frame(width: 28, alignment: .trailing)

                                    ForEach(Array(row.enumerated()), id: \.offset) { colIdx, cell in
                                        let a1 = "\(columnLetter(colIdx))\(rowIdx + 1)"
                                        Button {
                                            editCellRef = a1
                                            let formulaVal = rowIdx < detail.formulas.count && colIdx < detail.formulas[rowIdx].count
                                                ? detail.formulas[rowIdx][colIdx]
                                                : cell
                                            editCellValue = formulaVal
                                            showEditCellSheet = true
                                        } label: {
                                            Text(cell.isEmpty ? "—" : cell)
                                                .font(rowIdx == 0 ? .caption.bold() : .caption)
                                                .foregroundStyle(.primary)
                                                .frame(width: 120, alignment: .leading)
                                                .padding(8)
                                                .background(
                                                    rowIdx == 0 ? VigilTheme.flame.opacity(0.14) : Color.secondary.opacity(0.10),
                                                    in: .rect(cornerRadius: 6)
                                                )
                                                .lineLimit(1)
                                        }
                                    }

                                    if rowIdx > 0 {
                                        Button(role: .destructive) {
                                            Task { await deleteRow(rowIdx) }
                                        } label: {
                                            Image(systemName: "trash")
                                                .font(.caption)
                                                .padding(6)
                                        }
                                    }
                                }
                            }
                        }
                        .padding(12)
                    }
                }
            } else {
                SkeletonRow().frame(height: 220).padding(16)
            }

            if let statusMessage {
                ToastBanner(message: statusMessage, isError: false).padding(.bottom, 16)
            }
        }
        .navigationTitle(detail?.title ?? spreadsheetName)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Menu {
                    Button("Import Current Tab to Sales CRM", systemImage: "square.and.arrow.down") {
                        Task { await importToCRM(allTabs: false) }
                    }
                    Button("Import All City Tabs to Sales CRM", systemImage: "square.and.arrow.down.on.square") {
                        Task { await importToCRM(allTabs: true) }
                    }
                } label: {
                    Label("Import to CRM", systemImage: "person.badge.plus")
                }
                Button("Add Row", systemImage: "plus.rectangle.on.rectangle") {
                    showAddRowSheet = true
                }
                Button("Reload", systemImage: "arrow.clockwise") {
                    Task { await load(tab: selectedTab.isEmpty ? nil : selectedTab) }
                }
            }
        }
        .sheet(isPresented: $showEditCellSheet) {
            NavigationStack {
                Form {
                    Section("Edit Cell \(editCellRef)") {
                        TextField("Value or =FORMULA()", text: $editCellValue)
                    }
                }
                .navigationTitle("Edit \(editCellRef)")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { showEditCellSheet = false } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Save to Sheet") {
                            showEditCellSheet = false
                            Task { await saveCell(a1: editCellRef, value: editCellValue, force: false) }
                        }.bold()
                    }
                }
            }
            .presentationDetents([.height(220)])
        }
        .sheet(isPresented: $showAddRowSheet) {
            NavigationStack {
                Form {
                    Section("Comma-separated values for new row") {
                        TextField("Apex Fire, Rajesh, +919820112345, Mumbai", text: $newRowCSV)
                    }
                }
                .navigationTitle("Append Row")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { showAddRowSheet = false } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Append") {
                            showAddRowSheet = false
                            let vals = newRowCSV.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }
                            Task { await appendRow(vals, force: false) }
                        }.bold().disabled(newRowCSV.isEmpty)
                    }
                }
            }
            .presentationDetents([.height(220)])
        }
        .alert("External Modification Conflict", isPresented: Binding(get: { conflictPayload != nil }, set: { if !$0 { conflictPayload = nil } })) {
            Button("Reload Latest Sheet") {
                conflictPayload = nil
                Task { await load(tab: selectedTab.isEmpty ? nil : selectedTab) }
            }
            Button("Overwrite Anyway", role: .destructive) {
                if var pending = conflictPayload {
                    conflictPayload = nil
                    pending = SheetPatchPayload(
                        accountId: pending.accountId,
                        action: pending.action,
                        sheetTitle: pending.sheetTitle,
                        sheetId: pending.sheetId,
                        expectedModifiedTime: pending.expectedModifiedTime,
                        forceOverwrite: true,
                        updates: pending.updates,
                        rowValues: pending.rowValues,
                        deleteRowIndex: pending.deleteRowIndex
                    )
                    Task { await sendPatch(pending) }
                }
            }
        } message: {
            Text("This Google Sheet was modified externally since you loaded it. Reload to preserve external edits, or overwrite.")
        }
        .task { await load(tab: nil) }
    }

    private func columnLetter(_ index: Int) -> String {
        var n = index
        var result = ""
        repeat {
            result = String(UnicodeScalar(65 + (n % 26))!) + result
            n = (n / 26) - 1
        } while n >= 0
        return result
    }

    private func load(tab: String?) async {
        var q: [URLQueryItem] = []
        if let accountId { q.append(URLQueryItem(name: "accountId", value: accountId)) }
        if let tab { q.append(URLQueryItem(name: "tab", value: tab)) }
        do {
            let res: GoogleSheetDetailResponse = try await APIClient.shared.request("/api/admin/google/sheets/\(spreadsheetId)", query: q)
            detail = res
            selectedTab = res.activeTab
        } catch {
            statusMessage = error.localizedDescription
        }
    }

    private func importToCRM(allTabs: Bool) async {
        statusMessage = allTabs ? "Importing all city tabs to Sales CRM..." : "Importing tab to Sales CRM..."
        do {
            let res: GoogleSheetActionResponse = try await APIClient.shared.request(
                "/api/admin/google/sheets",
                method: "POST",
                body: GoogleSheetActionPayload(
                    action: "IMPORT_LEADS",
                    spreadsheetId: spreadsheetId,
                    spreadsheetName: detail?.title ?? spreadsheetName,
                    sheetTab: allTabs ? nil : (detail?.activeTab ?? (selectedTab.isEmpty ? nil : selectedTab)),
                    importAllTabs: allTabs,
                    range: "A1:M1000",
                    accountId: accountId
                )
            )
            statusMessage = res.message
        } catch {
            statusMessage = error.localizedDescription
        }
    }

    private func saveCell(a1: String, value: String, force: Bool) async {
        guard let detail else { return }
        let payload = SheetPatchPayload(
            accountId: accountId,
            action: "UPDATE_CELLS",
            sheetTitle: detail.activeTab,
            sheetId: detail.activeSheetId,
            expectedModifiedTime: detail.modifiedTime,
            forceOverwrite: force,
            updates: [SheetCellUpdateItem(a1Cell: a1, value: value)]
        )
        await sendPatch(payload)
    }

    private func appendRow(_ values: [String], force: Bool) async {
        guard let detail else { return }
        let payload = SheetPatchPayload(
            accountId: accountId,
            action: "APPEND_ROW",
            sheetTitle: detail.activeTab,
            sheetId: detail.activeSheetId,
            expectedModifiedTime: detail.modifiedTime,
            forceOverwrite: force,
            rowValues: values
        )
        await sendPatch(payload)
    }

    private func deleteRow(_ rowIndex: Int) async {
        guard let detail else { return }
        let payload = SheetPatchPayload(
            accountId: accountId,
            action: "DELETE_ROW",
            sheetTitle: detail.activeTab,
            sheetId: detail.activeSheetId,
            expectedModifiedTime: detail.modifiedTime,
            forceOverwrite: false,
            deleteRowIndex: rowIndex
        )
        await sendPatch(payload)
    }

    private func sendPatch(_ payload: SheetPatchPayload) async {
        do {
            let res: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/google/sheets/\(spreadsheetId)",
                method: "PATCH",
                body: payload
            )
            statusMessage = res.message ?? "Saved."
            await load(tab: selectedTab.isEmpty ? nil : selectedTab)
        } catch let apiErr as APIError {
            if case .serverError(409, _, _) = apiErr {
                conflictPayload = payload
            } else {
                statusMessage = apiErr.localizedDescription
            }
        } catch {
            statusMessage = error.localizedDescription
        }
    }
}

// MARK: - Microsoft Excel (.xlsx) Local Editor, Importer, Exporter & Google Drive .xlsx Sync

private struct ExcelEditCellPayload: Encodable {
    let sheetName: String
    let cellRef: String
    let value: String
}

private struct ExcelEditRequestPayload: Encodable {
    let action: String
    let fileName: String
    let fileBase64: String
    let sheetName: String?
    let updates: [ExcelEditCellPayload]?
}

private struct ExcelUploadPayload: Encodable {
    let fileName: String
    let fileBase64: String
    let sheetName: String?
    let dryRun: Bool
    let defaultSource: String
}

private struct DriveExcelPatchPayload: Encodable {
    let accountId: String?
    let fileId: String
    let expectedModifiedTime: String?
    let expectedMd5: String?
    let forceOverwrite: Bool
    let updates: [ExcelEditCellPayload]
}

struct ExcelWorkspaceView: View {
    let accounts: [GoogleAccountItem]
    @Environment(\.colorScheme) private var colorScheme

    @State private var showFileImporter = false
    @State private var pickedFileName: String?
    @State private var pickedBase64: String?
    @State private var editState: ExcelEditResponse?
    @State private var importPreview: ExcelImportResponse?
    @State private var editCellRef = "A2"
    @State private var editCellVal = ""
    @State private var showEditCell = false
    @State private var driveFiles: [DriveExcelFileItem] = []
    @State private var exportedFileURL: URL?
    @State private var isWorking = false
    @State private var statusMessage: String?

    private var allowedTypes: [UTType] {
        var types: [UTType] = [.spreadsheet, .commaSeparatedText, .tabSeparatedText]
        if let xlsx = UTType(filenameExtension: "xlsx") { types.append(xlsx) }
        if let xls = UTType(filenameExtension: "xls") { types.append(xls) }
        return types
    }

    var body: some View {
        ZStack(alignment: .bottom) {
            VigilTheme.canvasBackground(colorScheme).ignoresSafeArea()

            ScrollView {
                LazyVStack(alignment: .leading, spacing: 18) {
                    VStack(alignment: .leading, spacing: 12) {
                        SectionHeaderRow("Open, Edit & Import Local .xlsx Workbook")
                        Button {
                            showFileImporter = true
                        } label: {
                            HStack {
                                if isWorking { ProgressView().tint(.white) }
                                Label("Open .xlsx from iPhone Files", systemImage: "doc.badge.plus").bold()
                            }
                            .frame(maxWidth: .infinity)
                            .frame(minHeight: 46)
                            .foregroundStyle(.white)
                            .background(VigilTheme.flame, in: .rect(cornerRadius: 12))
                        }
                        .buttonStyle(PressableButtonStyle())
                        .disabled(isWorking)

                        if let editState {
                            HStack {
                                Text("\(editState.fileName) · \(editState.activeSheetName)")
                                    .font(.footnote)
                                    .bold()
                                Spacer()
                                StatusPill(text: editState.integrity.verified ? "Integrity Verified" : "Unverified", tint: VigilTheme.success)
                            }
                            Text("SHA-256: \(editState.integrity.sha256.prefix(16))… · \(editState.integrity.sheetCount) sheet(s)")
                                .font(.caption.monospaced())
                                .foregroundStyle(.secondary)

                            HStack(spacing: 10) {
                                Button("Edit Cell") { showEditCell = true }
                                    .font(.footnote)
                                    .bold()
                                    .foregroundStyle(VigilTheme.flame)
                                Spacer()
                                Button("Import into CRM Leads") {
                                    Task { await importCurrentWorkbook() }
                                }
                                .font(.footnote)
                                .bold()
                                .foregroundStyle(VigilTheme.success)
                            }
                        }
                    }
                    .padding(16)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)

                    if !accounts.isEmpty {
                        VStack(alignment: .leading, spacing: 10) {
                            SectionHeaderRow("Google Drive .xlsx Files (Edit & Save Back)")
                            if driveFiles.isEmpty {
                                Text("No .xlsx files found in Google Drive.")
                                    .font(.footnote)
                                    .foregroundStyle(.secondary)
                            } else {
                                ForEach(driveFiles) { file in
                                    NavigationLink {
                                        DriveExcelEditorView(file: file, accountId: accounts.first?.id)
                                    } label: {
                                        HStack {
                                            VStack(alignment: .leading, spacing: 2) {
                                                Text(file.name).font(.subheadline).bold().foregroundStyle(.primary).lineLimit(1)
                                                Text("Modified \(VigilFormatters.relative(file.modifiedTime))")
                                                    .font(.caption)
                                                    .foregroundStyle(.secondary)
                                            }
                                            Spacer()
                                            Image(systemName: "chevron.right").font(.caption).foregroundStyle(.tertiary)
                                        }
                                        .padding(12)
                                        .liquidGlassCard(cornerRadius: VigilTheme.Radius.small)
                                    }
                                }
                            }
                        }
                        .padding(16)
                        .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
                    }

                    VStack(alignment: .leading, spacing: 10) {
                        SectionHeaderRow("Export Real .xlsx Workbooks")
                        exportRow("Sales Leads (.xlsx)", dataset: "leads", icon: "person.2.fill")
                        exportRow("Team Performance (.xlsx)", dataset: "performance", icon: "chart.bar.fill")
                        exportRow("Registered Agencies (.xlsx)", dataset: "agencies", icon: "building.2.fill")
                        exportRow("Sample Import Template (.xlsx)", dataset: "sample", icon: "doc.text.fill")

                        if let exportedFileURL {
                            ShareLink(item: exportedFileURL) {
                                Label("Share / Save \(exportedFileURL.lastPathComponent)", systemImage: "square.and.arrow.up.fill")
                                    .bold()
                                    .frame(maxWidth: .infinity)
                                    .frame(minHeight: 46)
                                    .foregroundStyle(.white)
                                    .background(VigilTheme.flame, in: .rect(cornerRadius: 12))
                            }
                        }
                    }
                    .padding(16)
                    .liquidGlassCard(cornerRadius: VigilTheme.Radius.large)
                }
                .padding(16)
                .padding(.bottom, 36)
            }

            if let statusMessage {
                ToastBanner(message: statusMessage, isError: false).padding(.bottom, 16)
            }
        }
        .navigationTitle("Microsoft Excel")
        .fileImporter(isPresented: $showFileImporter, allowedContentTypes: allowedTypes) { result in
            Task { await handlePicked(result) }
        }
        .sheet(isPresented: $showEditCell) {
            NavigationStack {
                Form {
                    TextField("Cell (e.g. B2)", text: $editCellRef).textInputAutocapitalization(.characters)
                    TextField("New Value or =FORMULA()", text: $editCellVal)
                }
                .navigationTitle("Edit Excel Cell")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { showEditCell = false } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Save & Verify") {
                            showEditCell = false
                            Task { await applyLocalCellEdit() }
                        }.bold()
                    }
                }
            }
            .presentationDetents([.height(240)])
        }
        .task {
            if !accounts.isEmpty,
               let res: DriveExcelListResponse = try? await APIClient.shared.request("/api/admin/google/drive-excel") {
                driveFiles = res.files
            }
        }
    }

    private func exportRow(_ title: String, dataset: String, icon: String) -> some View {
        Button {
            Task { await downloadWorkbook(dataset: dataset) }
        } label: {
            HStack {
                Label(title, systemImage: icon).font(.subheadline).foregroundStyle(.primary)
                Spacer()
                Image(systemName: "arrow.down.circle.fill").foregroundStyle(VigilTheme.flame)
            }
            .padding(12)
            .background(.quaternary.opacity(0.45), in: .rect(cornerRadius: 10))
        }
        .disabled(isWorking)
    }

    private func handlePicked(_ result: Result<URL, Error>) async {
        guard case .success(let url) = result else { return }
        let ok = url.startAccessingSecurityScopedResource()
        defer { if ok { url.stopAccessingSecurityScopedResource() } }
        guard let data = try? Data(contentsOf: url) else { return }
        pickedFileName = url.lastPathComponent
        pickedBase64 = data.base64EncodedString()
        isWorking = true
        do {
            editState = try await APIClient.shared.request(
                "/api/admin/excel/edit",
                method: "POST",
                body: ExcelEditRequestPayload(action: "READ", fileName: url.lastPathComponent, fileBase64: pickedBase64!, sheetName: nil, updates: nil)
            )
            statusMessage = "Loaded & verified \(url.lastPathComponent)"
        } catch {
            statusMessage = error.localizedDescription
        }
        isWorking = false
    }

    private func applyLocalCellEdit() async {
        guard let name = pickedFileName, let b64 = pickedBase64, let sheet = editState?.activeSheetName else { return }
        isWorking = true
        do {
            let res: ExcelEditResponse = try await APIClient.shared.request(
                "/api/admin/excel/edit",
                method: "POST",
                body: ExcelEditRequestPayload(
                    action: "EDIT",
                    fileName: name,
                    fileBase64: b64,
                    sheetName: sheet,
                    updates: [ExcelEditCellPayload(sheetName: sheet, cellRef: editCellRef.uppercased(), value: editCellVal)]
                )
            )
            editState = res
            if let editedB64 = res.editedBase64, let outData = Data(base64Encoded: editedB64) {
                pickedBase64 = editedB64
                let url = FileManager.default.temporaryDirectory.appendingPathComponent("edited-\(name)")
                try outData.write(to: url, options: .atomic)
                exportedFileURL = url
            }
            statusMessage = res.message ?? "Saved edited workbook."
        } catch {
            statusMessage = error.localizedDescription
        }
        isWorking = false
    }

    private func importCurrentWorkbook() async {
        guard let name = pickedFileName, let b64 = pickedBase64 else { return }
        isWorking = true
        do {
            let res: ExcelImportResponse = try await APIClient.shared.request(
                "/api/admin/excel/import",
                method: "POST",
                body: ExcelUploadPayload(fileName: name, fileBase64: b64, sheetName: editState?.activeSheetName, dryRun: false, defaultSource: "EXCEL_IMPORT")
            )
            importPreview = res
            statusMessage = res.message
        } catch {
            statusMessage = error.localizedDescription
        }
        isWorking = false
    }

    private func downloadWorkbook(dataset: String) async {
        isWorking = true
        do {
            let data = try await APIClient.shared.downloadData("/api/admin/excel/export", query: [URLQueryItem(name: "dataset", value: dataset)])
            let url = FileManager.default.temporaryDirectory.appendingPathComponent("vigilamc-\(dataset).xlsx")
            try data.write(to: url, options: .atomic)
            exportedFileURL = url
            statusMessage = "Exported vigilamc-\(dataset).xlsx"
        } catch {
            statusMessage = error.localizedDescription
        }
        isWorking = false
    }
}

struct DriveExcelEditorView: View {
    let file: DriveExcelFileItem
    let accountId: String?

    @State private var detail: DriveExcelDetailResponse?
    @State private var cellRef = "A2"
    @State private var cellVal = ""
    @State private var showConflict = false
    @State private var statusMessage: String?

    var body: some View {
        Form {
            if let detail {
                Section("Original Google Drive File") {
                    LabeledContent("File", value: detail.file.name)
                    LabeledContent("Worksheet", value: detail.activeSheetName)
                    LabeledContent("Modified", value: VigilFormatters.relative(detail.file.modifiedTime))
                }
                Section("Edit Cell & Upload Back to Original File") {
                    TextField("Cell (e.g. B2)", text: $cellRef).textInputAutocapitalization(.characters)
                    TextField("Value or =FORMULA()", text: $cellVal)
                    Button("Save to Google Drive") {
                        Task { await uploadEdit(force: false) }
                    }
                    .foregroundStyle(VigilTheme.flame)
                    .bold()
                }
            }
            if let statusMessage {
                Section { Text(statusMessage).font(.footnote) }
            }
        }
        .navigationTitle(file.name)
        .alert("External File Modification Detected", isPresented: $showConflict) {
            Button("Reload Latest") { Task { await load() } }
            Button("Overwrite Original", role: .destructive) { Task { await uploadEdit(force: true) } }
        } message: {
            Text("This .xlsx file on Google Drive was modified externally since you opened it.")
        }
        .task { await load() }
    }

    private func load() async {
        var q = [URLQueryItem(name: "fileId", value: file.id)]
        if let accountId { q.append(URLQueryItem(name: "accountId", value: accountId)) }
        detail = try? await APIClient.shared.request("/api/admin/google/drive-excel", query: q)
    }

    private func uploadEdit(force: Bool) async {
        guard let detail else { return }
        do {
            let res: GenericActionResponse = try await APIClient.shared.request(
                "/api/admin/google/drive-excel",
                method: "PATCH",
                body: DriveExcelPatchPayload(
                    accountId: accountId,
                    fileId: detail.file.id,
                    expectedModifiedTime: detail.file.modifiedTime,
                    expectedMd5: detail.file.md5Checksum,
                    forceOverwrite: force,
                    updates: [ExcelEditCellPayload(sheetName: detail.activeSheetName, cellRef: cellRef.uppercased(), value: cellVal)]
                )
            )
            statusMessage = res.message ?? "Uploaded to Google Drive."
            await load()
        } catch let apiErr as APIError {
            if case .serverError(409, _, _) = apiErr { showConflict = true }
            else { statusMessage = apiErr.localizedDescription }
        } catch {
            statusMessage = error.localizedDescription
        }
    }
}
