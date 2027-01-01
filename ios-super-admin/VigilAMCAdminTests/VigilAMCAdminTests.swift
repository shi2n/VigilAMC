import Testing
import Foundation
@testable import VigilAMCAdmin

struct VigilAMCAdminTests {

    @Test("Indian currency formatter uses ₹ and Indian grouping")
    func inrFormatting() {
        #expect(VigilFormatters.inr(1400).contains("1,400"))
        #expect(VigilFormatters.inr(1400).contains("₹"))
        #expect(VigilFormatters.inr(204_800).contains("2,04,800"))
        #expect(VigilFormatters.compactINR(2_457_600) == "₹24.58 L")
        #expect(VigilFormatters.compactINR(12_500_000) == "₹1.25 Cr")
    }

    @Test("IST greeting switches accurately by hour")
    func istGreetingHours() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = VigilFormatters.istTimeZone
        let morning = cal.date(from: DateComponents(year: 2026, month: 6, day: 1, hour: 9))!
        let afternoon = cal.date(from: DateComponents(year: 2026, month: 6, day: 1, hour: 14))!
        let evening = cal.date(from: DateComponents(year: 2026, month: 6, day: 1, hour: 20))!

        #expect(VigilFormatters.istGreeting(date: morning) == "Good morning")
        #expect(VigilFormatters.istGreeting(date: afternoon) == "Good afternoon")
        #expect(VigilFormatters.istGreeting(date: evening) == "Good evening")
    }

    @Test("All 9 dashboard date ranges exist with distinct API keys")
    func dashboardDateRanges() {
        let keys = Set(DashboardDateRange.allCases.map(\.rawValue))
        #expect(keys.count == 9)
        #expect(keys.contains("today"))
        #expect(keys.contains("30d"))
        #expect(keys.contains("this_year"))
        #expect(keys.contains("custom"))
    }

    @Test("Agency initials and location line format cleanly")
    func agencySummaryHelpers() {
        let sample = SyntheticPreviewFixtures.agencies[0]
        #expect(sample.initials == "AF")
        #expect(sample.locationLine == "Mumbai, Maharashtra")
    }

    @Test("Transient network/5xx/decoding errors NEVER trigger session invalidation")
    func transientErrorsNeverLogout() {
        #expect(APIError.network("The Internet connection appears to be offline.").isConfirmedSessionInvalidation == false)
        #expect(APIError.serverError(500, "Internal Server Error").isConfirmedSessionInvalidation == false)
        #expect(APIError.serverError(503, "Service Unavailable").isConfirmedSessionInvalidation == false)
        #expect(APIError.decoding("Type mismatch").isConfirmedSessionInvalidation == false)

        // Confirmed auth revocations DO trigger invalidation
        #expect(APIError.unauthorized("Revoked", code: "SESSION_REVOKED").isConfirmedSessionInvalidation == true)
        #expect(APIError.unauthorized("Expired", code: "SESSION_EXPIRED").isConfirmedSessionInvalidation == true)
        #expect(APIError.unauthorized("Reuse", code: "REFRESH_TOKEN_REUSE").isConfirmedSessionInvalidation == true)
        #expect(APIError.forbidden("Disabled", code: "ACCOUNT_DISABLED").isConfirmedSessionInvalidation == true)
    }

    @Test("Keychain isolates saved sessions per backend environment")
    func keychainEnvironmentIsolation() {
        let prodSession = SavedNativeSession(
            accessToken: "prod_at_123",
            accessTokenExpiresAt: "2026-12-30T00:00:00Z",
            refreshToken: "vsa_rt_prod_token",
            refreshTokenExpiresAt: "2027-03-30T00:00:00Z",
            deviceSessionId: "sads_prod",
            admin: SuperAdminProfile(id: "1", username: "founder", fullName: "Founder", role: "SUPER_ADMIN")
        )
        let localSession = SavedNativeSession(
            accessToken: "local_at_456",
            accessTokenExpiresAt: "2026-12-30T00:00:00Z",
            refreshToken: "vsa_rt_local_token",
            refreshTokenExpiresAt: "2027-03-30T00:00:00Z",
            deviceSessionId: "sads_local",
            admin: SuperAdminProfile(id: "2", username: "dev", fullName: "Dev", role: "SUPER_ADMIN")
        )

        KeychainStore.saveSession(prodSession, for: .production)
        KeychainStore.saveSession(localSession, for: .local)

        #expect(KeychainStore.loadSession(for: .production)?.accessToken == "prod_at_123")
        #expect(KeychainStore.loadSession(for: .local)?.accessToken == "local_at_456")

        KeychainStore.clearSession(for: .local)
        #expect(KeychainStore.loadSession(for: .local) == nil)
        #expect(KeychainStore.loadSession(for: .production)?.refreshToken == "vsa_rt_prod_token")

        KeychainStore.clearSession(for: .production)
    }

    @Test("Native verify-otp response decodes rotating refresh token payload")
    func verifyOtpResponseDecoding() throws {
        let json = """
        {
          "success": true,
          "message": "Authenticated successfully.",
          "accessToken": "at_short_15m",
          "accessTokenExpiresAt": "2026-12-29T19:30:00Z",
          "refreshToken": "vsa_rt_abcdef1234567890",
          "refreshTokenExpiresAt": "2027-03-29T19:15:00Z",
          "deviceSessionId": "sads_001",
          "admin": { "id": "cred_1", "username": "founder", "fullName": "Shaizan", "role": "SUPER_ADMIN" }
        }
        """.data(using: .utf8)!

        let decoded = try JSONDecoder().decode(AdminVerifyOTPResponse.self, from: json)
        #expect(decoded.resolvedAccessToken == "at_short_15m")
        #expect(decoded.refreshToken == "vsa_rt_abcdef1234567890")
        #expect(decoded.deviceSessionId == "sads_001")
    }

    @Test("Backend environments map to distinct hosts")
    func backendEnvironments() {
        #expect(BackendEnvironment.production.baseURL.host() == "www.vigilamc.com")
        #expect(BackendEnvironment.staging.baseURL.host() == "vigilamc.vercel.app")
        #expect(BackendEnvironment.local.baseURL.host() == "127.0.0.1")
    }

    @Test("Google Workspace multi-account status decodes Personal and Central Business accounts")
    func googleWorkspaceStatusDecoding() throws {
        let json = """
        {
          "success": true,
          "oauthConfigured": true,
          "redirectUri": "https://www.vigilamc.com/api/admin/google/callback",
          "canConnectCentralBusiness": true,
          "connected": true,
          "accounts": [
            {
              "id": "aga_1",
              "credentialId": "cred_founder",
              "isOwner": true,
              "googleEmail": "sales@vigilamc.com",
              "googleName": "VigilAMC Sales",
              "accountScope": "CENTRAL_BUSINESS",
              "scopes": ["https://www.googleapis.com/auth/gmail.modify", "https://www.googleapis.com/auth/spreadsheets"],
              "gmailHistoryId": "987654",
              "lastGmailSyncAt": "2027-01-01T10:00:00Z",
              "connectedAt": "2027-01-01T09:00:00Z"
            },
            {
              "id": "aga_2",
              "credentialId": "cred_founder",
              "isOwner": true,
              "googleEmail": "founder@vigilamc.com",
              "googleName": "Founder",
              "accountScope": "PERSONAL",
              "scopes": ["https://www.googleapis.com/auth/gmail.send"],
              "gmailHistoryId": null,
              "lastGmailSyncAt": null,
              "connectedAt": "2027-01-01T09:05:00Z"
            }
          ],
          "connection": {
            "googleEmail": "sales@vigilamc.com",
            "googleName": "VigilAMC Sales",
            "scopes": ["https://www.googleapis.com/auth/gmail.modify"],
            "connectedAt": "2027-01-01T09:00:00Z"
          },
          "recentSheetSyncs": []
        }
        """.data(using: .utf8)!

        let decoded = try JSONDecoder().decode(GoogleWorkspaceStatusResponse.self, from: json)
        #expect(decoded.connected == true)
        #expect(decoded.canConnectCentralBusiness == true)
        #expect(decoded.accounts?.count == 2)
        #expect(decoded.accounts?.first?.accountScope == "CENTRAL_BUSINESS")
        #expect(decoded.accounts?.last?.accountScope == "PERSONAL")
    }

    @Test("Gmail detail response decodes thread headers and attachments")
    func gmailMessageDetailDecoding() throws {
        let json = """
        {
          "success": true,
          "accountId": "aga_1",
          "googleEmail": "sales@vigilamc.com",
          "message": {
            "id": "msg_101",
            "threadId": "thd_55",
            "messageIdHeader": "<abc@mail.gmail.com>",
            "referencesHeader": "<prev@mail.gmail.com>",
            "from": "client@abcfire.in",
            "to": "sales@vigilamc.com",
            "cc": "cofounder@vigilamc.com",
            "subject": "Re: VigilAMC Proposal",
            "date": "Fri, 01 Jan 2027 10:30:00 +0530",
            "bodyText": "Please share the updated quote.",
            "attachments": [
              {
                "attachmentId": "att_01",
                "filename": "building-list.xlsx",
                "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                "size": 14320
              }
            ]
          }
        }
        """.data(using: .utf8)!

        let decoded = try JSONDecoder().decode(GmailMessageDetailResponse.self, from: json)
        #expect(decoded.message.threadId == "thd_55")
        #expect(decoded.message.cc == "cofounder@vigilamc.com")
        #expect(decoded.message.attachments.count == 1)
        #expect(decoded.message.attachments[0].filename == "building-list.xlsx")
    }

    @Test("Google Sheet detail and Excel edit responses decode formulas and integrity reports")
    func sheetAndExcelDecoding() throws {
        let sheetJson = """
        {
          "success": true,
          "accountId": "aga_1",
          "spreadsheetId": "sheet_abc",
          "title": "Q1 Fire Safety Leads",
          "modifiedTime": "2027-01-01T10:15:00.000Z",
          "version": "42",
          "tabs": [
            { "sheetId": 0, "title": "Leads", "rowCount": 100, "columnCount": 12 },
            { "sheetId": 1, "title": "Summary", "rowCount": 20, "columnCount": 6 }
          ],
          "activeTab": "Leads",
          "activeSheetId": 0,
          "rows": [["Company", "Value"], ["ABC Fire", "26400"]],
          "formulas": [["Company", "Value"], ["ABC Fire", "=12*2200"]]
        }
        """.data(using: .utf8)!

        let sheet = try JSONDecoder().decode(GoogleSheetDetailResponse.self, from: sheetJson)
        #expect(sheet.tabs.count == 2)
        #expect(sheet.modifiedTime == "2027-01-01T10:15:00.000Z")
        #expect(sheet.formulas[1][1] == "=12*2200")

        let excelJson = """
        {
          "success": true,
          "fileName": "leads.xlsx",
          "sheetNames": ["Leads", "KPIs"],
          "activeSheetName": "Leads",
          "rows": [["Company", "Total"], ["ABC Fire", "52800"]],
          "editedBase64": "UEsDBAoAAAAA",
          "integrity": {
            "verified": true,
            "sheetCount": 2,
            "byteLength": 9412,
            "sha256": "e3b0c44298fc1c149afbf4c8996fb924",
            "formulasPreserved": true
          },
          "message": "Workbook saved."
        }
        """.data(using: .utf8)!

        let excel = try JSONDecoder().decode(ExcelEditResponse.self, from: excelJson)
        #expect(excel.integrity.verified == true)
        #expect(excel.integrity.formulasPreserved == true)
        #expect(excel.integrity.sheetCount == 2)
    }
}
