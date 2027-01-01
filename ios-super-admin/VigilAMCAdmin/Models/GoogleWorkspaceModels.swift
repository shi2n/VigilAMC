import Foundation

struct GoogleWorkspaceStatusResponse: Decodable, Sendable {
    let success: Bool
    let oauthConfigured: Bool
    let redirectUri: String
    let canConnectCentralBusiness: Bool?
    let connected: Bool
    let accounts: [GoogleAccountItem]?
    let connection: GoogleConnectionInfo?
    let recentSheetSyncs: [GoogleSheetSyncRecord]
}

struct GoogleAccountItem: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let credentialId: String
    let isOwner: Bool
    let googleEmail: String
    let googleName: String?
    let accountScope: String // PERSONAL | CENTRAL_BUSINESS
    let scopes: [String]
    let gmailHistoryId: String?
    let lastGmailSyncAt: String?
    let connectedAt: String
}

struct GoogleConnectionInfo: Decodable, Sendable {
    let googleEmail: String
    let googleName: String?
    let scopes: [String]
    let connectedAt: String
}

struct GoogleSheetSyncRecord: Decodable, Sendable, Identifiable {
    let id: String
    let spreadsheetId: String
    let spreadsheetName: String
    let sheetTab: String?
    let syncDirection: String
    let rowCount: Int
    let lastSyncedAt: String
}

struct GoogleConnectResponse: Decodable, Sendable {
    let success: Bool
    let authUrl: String
    let redirectUri: String
}

struct GmailMessagesResponse: Decodable, Sendable {
    let success: Bool
    let accountId: String?
    let googleEmail: String
    let mailbox: String?
    let messages: [GmailMessageSummary]
}

struct GmailMessageSummary: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let threadId: String
    let messageIdHeader: String?
    let from: String
    let to: String
    let cc: String?
    let subject: String
    let date: String
    let snippet: String
    let isUnread: Bool
    let isSent: Bool?
}

struct GmailMessageDetailResponse: Decodable, Sendable {
    let success: Bool
    let accountId: String
    let googleEmail: String
    let message: GmailMessageFull
}

struct GmailMessageFull: Decodable, Sendable, Identifiable {
    let id: String
    let threadId: String
    let messageIdHeader: String?
    let referencesHeader: String?
    let from: String
    let to: String
    let cc: String?
    let subject: String
    let date: String
    let bodyText: String
    let attachments: [GmailAttachmentItem]
}

struct GmailAttachmentItem: Decodable, Sendable, Identifiable {
    var id: String { attachmentId }
    let attachmentId: String
    let filename: String
    let mimeType: String
    let size: Int
}

struct GmailSyncResponse: Decodable, Sendable {
    let success: Bool
    let inspectedMessages: Int
    let syncedNewActivities: Int
    let historyId: String?
    let message: String
}

struct GoogleSpreadsheetsResponse: Decodable, Sendable {
    let success: Bool
    let spreadsheets: [GoogleSpreadsheetItem]
}

struct GoogleSpreadsheetItem: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let name: String
    let modifiedTime: String?
    let webViewLink: String?
}

struct GoogleSheetDetailResponse: Decodable, Sendable {
    let success: Bool
    let accountId: String
    let spreadsheetId: String
    let title: String
    let modifiedTime: String?
    let version: String?
    let tabs: [GoogleSheetTabItem]
    let activeTab: String
    let activeSheetId: Int
    let rows: [[String]]
    let formulas: [[String]]
}

struct GoogleSheetTabItem: Decodable, Sendable, Identifiable {
    var id: Int { sheetId }
    let sheetId: Int
    let title: String
    let rowCount: Int
    let columnCount: Int
}

struct GoogleSheetActionResponse: Decodable, Sendable {
    let success: Bool
    let spreadsheetId: String?
    let spreadsheetUrl: String?
    let importedCount: Int?
    let duplicateCount: Int?
    let exportedCount: Int?
    let message: String
}

struct ExcelImportResponse: Decodable, Sendable {
    let success: Bool
    let dryRun: Bool
    let sheetNames: [String]
    let activeSheetName: String
    let headers: [String]
    let totalRows: Int
    let importedCount: Int
    let duplicateCount: Int
    let failedCount: Int
    let preview: [ExcelPreviewRow]
    let message: String
}

struct ExcelPreviewRow: Decodable, Sendable, Identifiable {
    var id: String { "\(companyName)-\(phone)-\(status)" }
    let companyName: String
    let contactName: String
    let phone: String
    let status: String
}

struct ExcelEditResponse: Decodable, Sendable {
    let success: Bool
    let fileName: String
    let sheetNames: [String]
    let activeSheetName: String
    let rows: [[String]]
    let editedBase64: String?
    let integrity: ExcelIntegrityReport
    let message: String?
}

struct ExcelIntegrityReport: Decodable, Sendable {
    let verified: Bool
    let sheetCount: Int
    let byteLength: Int
    let sha256: String
    let formulasPreserved: Bool
}

struct DriveExcelListResponse: Decodable, Sendable {
    let success: Bool
    let files: [DriveExcelFileItem]
}

struct DriveExcelFileItem: Decodable, Sendable, Identifiable, Hashable {
    let id: String
    let name: String
    let modifiedTime: String?
    let md5Checksum: String?
    let size: Int?
}

struct DriveExcelDetailResponse: Decodable, Sendable {
    let success: Bool
    let accountId: String
    let file: DriveExcelFileItem
    let sheetNames: [String]
    let activeSheetName: String
    let rows: [[String]]
}
