import Foundation
import os

enum APIError: LocalizedError, Sendable {
    case invalidURL
    case unauthorized(String, code: String? = nil)
    case forbidden(String, code: String? = nil)
    case rateLimited(String)
    case serverError(Int, String, code: String? = nil)
    case network(String)
    case decoding(String)

    var errorDescription: String? {
        switch self {
        case .invalidURL:
            return "Invalid backend URL."
        case .unauthorized(let msg, _):
            return msg.isEmpty ? "Your Super Admin session expired. Please sign in again." : msg
        case .forbidden(let msg, _):
            return msg.isEmpty ? "Super Admin access is required for this action." : msg
        case .rateLimited(let msg):
            return msg.isEmpty ? "Too many attempts. Please wait before trying again." : msg
        case .serverError(_, let msg, _):
            return msg.isEmpty ? "Server request failed." : msg
        case .network(let msg):
            return msg
        case .decoding(let msg):
            return "Unexpected server response: \(msg)"
        }
    }

    var serverCode: String? {
        switch self {
        case .unauthorized(_, let code), .forbidden(_, let code), .serverError(_, _, let code):
            return code
        default:
            return nil
        }
    }

    var isUnauthorized: Bool {
        if case .unauthorized = self { return true }
        return false
    }

    /// True ONLY for confirmed server-side auth revocation/disablement, NEVER for offline/timeout/5xx/decoding.
    var isConfirmedSessionInvalidation: Bool {
        switch self {
        case .unauthorized(_, let code):
            return code == "SESSION_REVOKED"
                || code == "SESSION_EXPIRED"
                || code == "REFRESH_TOKEN_REUSE"
                || code == "INVALID_REFRESH_TOKEN"
                || code == "UNAUTHENTICATED"
        case .forbidden(_, let code):
            return code == "ACCOUNT_DISABLED" || code == "SUSPENDED" || code == "FORBIDDEN"
        default:
            return false
        }
    }
}

private struct ServerErrorEnvelope: Decodable {
    let error: String?
    let message: String?
    let code: String?
}

final class APIClient {
    static let shared = APIClient()

    private let session: URLSession
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder
    private let logger = Logger(subsystem: "com.vigilamc.superadmin", category: "APIClient")

    private var baseURL: URL = BackendEnvironment.production.baseURL
    private var bearerToken: String?

    /// Single-flight token refresh hook wired by AuthSessionStore.
    var tokenRefresher: (() async -> Bool)?

    init() {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 45
        config.waitsForConnectivity = true
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        self.session = URLSession(configuration: config)
        self.decoder = JSONDecoder()
        self.encoder = JSONEncoder()
    }

    func configure(environment: BackendEnvironment, token: String?) {
        self.baseURL = environment.baseURL
        self.bearerToken = token
    }

    func updateToken(_ token: String?) {
        self.bearerToken = token
    }

    func request<Response: Decodable>(
        _ path: String,
        method: String = "GET",
        query: [URLQueryItem] = [],
        body: (any Encodable)? = nil,
        retries: Int = 1,
        allowAutoRefresh: Bool = true
    ) async throws -> Response {
        guard var components = URLComponents(url: baseURL.appending(path: path), resolvingAgainstBaseURL: false) else {
            throw APIError.invalidURL
        }
        if !query.isEmpty {
            components.queryItems = query
        }
        guard let url = components.url else {
            throw APIError.invalidURL
        }

        let encodedBody: Data? = try body.map { try encoder.encode(AnyEncodable($0)) }

        var attempt = 0
        var didAttemptRefresh = false

        while true {
            try Task.checkCancellation()

            var request = URLRequest(url: url)
            request.httpMethod = method
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            request.setValue("ios-super-admin", forHTTPHeaderField: "X-VigilAMC-Client")

            if let bearerToken, !bearerToken.isEmpty {
                request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
            }

            if let encodedBody {
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
                request.httpBody = encodedBody
            }

            do {
                let (data, response) = try await session.data(for: request)
                guard let http = response as? HTTPURLResponse else {
                    throw APIError.network("No HTTP response received.")
                }

                if (200..<300).contains(http.statusCode) {
                    do {
                        return try decoder.decode(Response.self, from: data)
                    } catch {
                        logger.error("Decoding failed for \(path, privacy: .public): \(error.localizedDescription, privacy: .public)")
                        throw APIError.decoding(error.localizedDescription)
                    }
                }

                let envelope = try? decoder.decode(ServerErrorEnvelope.self, from: data)
                let serverMsg = envelope?.error ?? envelope?.message ?? "HTTP \(http.statusCode)"
                let serverCode = envelope?.code

                switch http.statusCode {
                case 401:
                    // Automatically refresh short-lived access token once if a trusted refresh token is available
                    if allowAutoRefresh, !didAttemptRefresh, !path.hasPrefix("/api/admin/auth/"), let refresher = tokenRefresher {
                        didAttemptRefresh = true
                        let refreshed = await refresher()
                        if refreshed {
                            continue
                        }
                    }
                    throw APIError.unauthorized(serverMsg, code: serverCode)
                case 403:
                    throw APIError.forbidden(serverMsg, code: serverCode)
                case 429:
                    throw APIError.rateLimited(serverMsg)
                case 500...599 where method == "GET" && attempt < retries:
                    attempt += 1
                    try await Task.sleep(for: .milliseconds(450 * attempt))
                    continue
                default:
                    throw APIError.serverError(http.statusCode, serverMsg, code: serverCode)
                }
            } catch let apiErr as APIError {
                throw apiErr
            } catch is CancellationError {
                throw CancellationError()
            } catch {
                if method == "GET" && attempt < retries {
                    attempt += 1
                    try await Task.sleep(for: .milliseconds(450 * attempt))
                    continue
                }
                throw APIError.network(error.localizedDescription)
            }
        }
    }

    func downloadData(
        _ path: String,
        query: [URLQueryItem] = []
    ) async throws -> Data {
        guard var components = URLComponents(url: baseURL.appending(path: path), resolvingAgainstBaseURL: false) else {
            throw APIError.invalidURL
        }
        if !query.isEmpty { components.queryItems = query }
        guard let url = components.url else { throw APIError.invalidURL }

        var didRefresh = false
        while true {
            var request = URLRequest(url: url)
            request.httpMethod = "GET"
            request.setValue("ios-super-admin", forHTTPHeaderField: "X-VigilAMC-Client")
            if let bearerToken, !bearerToken.isEmpty {
                request.setValue("Bearer \(bearerToken)", forHTTPHeaderField: "Authorization")
            }
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else {
                throw APIError.network("No HTTP response received.")
            }
            if (200..<300).contains(http.statusCode) { return data }
            if http.statusCode == 401, !didRefresh, let refresher = tokenRefresher {
                didRefresh = true
                if await refresher() { continue }
            }
            let env = try? decoder.decode(ServerErrorEnvelope.self, from: data)
            let msg = env?.error ?? env?.message ?? "HTTP \(http.statusCode)"
            if http.statusCode == 403 { throw APIError.forbidden(msg, code: env?.code) }
            if http.statusCode == 401 { throw APIError.unauthorized(msg, code: env?.code) }
            throw APIError.serverError(http.statusCode, msg, code: env?.code)
        }
    }
}

private struct AnyEncodable: Encodable {
    private let _encode: (Encoder) throws -> Void

    init(_ wrapped: any Encodable) {
        self._encode = wrapped.encode
    }

    func encode(to encoder: Encoder) throws {
        try _encode(encoder)
    }
}
