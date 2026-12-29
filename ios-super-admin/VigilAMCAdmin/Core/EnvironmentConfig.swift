import Foundation

enum BackendEnvironment: String, CaseIterable, Identifiable, Sendable {
    case production
    case staging
    case local

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .production: "Production"
        case .staging: "Staging"
        case .local: "Local Dev"
        }
    }

    var baseURL: URL {
        switch self {
        case .production:
            return URL(string: "https://www.vigilamc.com")!
        case .staging:
            return URL(string: "https://vigilamc.vercel.app")!
        case .local:
            return URL(string: "http://127.0.0.1:3000")!
        }
    }

    var badgeTintName: String {
        switch self {
        case .production: "flame"
        case .staging: "warning"
        case .local: "neutral"
        }
    }
}

enum AppAppearance: String, CaseIterable, Identifiable, Sendable {
    case system
    case light
    case dark

    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .system: "System"
        case .light: "Light"
        case .dark: "Dark"
        }
    }
}

enum AutoLockDuration: Int, CaseIterable, Identifiable, Sendable {
    case immediate = 0
    case oneMinute = 60
    case fiveMinutes = 300
    case fifteenMinutes = 900

    var id: Int { rawValue }

    var displayName: String {
        switch self {
        case .immediate: "Immediately"
        case .oneMinute: "After 1 minute"
        case .fiveMinutes: "After 5 minutes"
        case .fifteenMinutes: "After 15 minutes"
        }
    }
}
