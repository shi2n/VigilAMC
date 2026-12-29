import Foundation

enum VigilFormatters {
    static let istTimeZone = TimeZone(identifier: "Asia/Kolkata") ?? .current
    static let indianLocale = Locale(identifier: "en_IN")

    private static let inrFormatter: NumberFormatter = {
        let f = NumberFormatter()
        f.numberStyle = .currency
        f.locale = indianLocale
        f.currencyCode = "INR"
        f.currencySymbol = "₹"
        f.maximumFractionDigits = 0
        f.minimumFractionDigits = 0
        return f
    }()

    private static let isoParserWithFraction: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f
    }()

    private static let isoParserBasic: ISO8601DateFormatter = {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime]
        return f
    }()

    private static let mediumDateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = indianLocale
        f.timeZone = istTimeZone
        f.dateFormat = "d MMM yyyy"
        return f
    }()

    private static let dateTimeFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = indianLocale
        f.timeZone = istTimeZone
        f.dateFormat = "d MMM, h:mm a"
        return f
    }()

    private static let headerDateFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = indianLocale
        f.timeZone = istTimeZone
        f.dateFormat = "EEEE, d MMMM"
        return f
    }()

    private static let shortDayFormatter: DateFormatter = {
        let f = DateFormatter()
        f.locale = indianLocale
        f.timeZone = istTimeZone
        f.dateFormat = "d MMM"
        return f
    }()

    private static let relativeFormatter: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.locale = indianLocale
        f.unitsStyle = .abbreviated
        return f
    }()

    static func inr(_ amount: Int) -> String {
        inrFormatter.string(from: NSNumber(value: amount)) ?? "₹\(amount)"
    }

    static func inr(_ amount: Double) -> String {
        inrFormatter.string(from: NSNumber(value: Int(amount.rounded()))) ?? "₹\(Int(amount))"
    }

    static func compactINR(_ amount: Int) -> String {
        if amount >= 10_000_000 {
            return String(format: "₹%.2f Cr", Double(amount) / 10_000_000.0)
        } else if amount >= 100_000 {
            return String(format: "₹%.2f L", Double(amount) / 100_000.0)
        }
        return inr(amount)
    }

    static func parseISO(_ value: String?) -> Date? {
        guard let value, !value.isEmpty else { return nil }
        return isoParserWithFraction.date(from: value) ?? isoParserBasic.date(from: value)
    }

    static func mediumDate(_ iso: String?) -> String {
        guard let date = parseISO(iso) else { return "—" }
        return mediumDateFormatter.string(from: date)
    }

    static func dateTime(_ iso: String?) -> String {
        guard let date = parseISO(iso) else { return "—" }
        return dateTimeFormatter.string(from: date)
    }

    static func shortDay(_ iso: String?) -> String {
        guard let date = parseISO(iso) else { return "" }
        return shortDayFormatter.string(from: date)
    }

    static func relative(_ iso: String?) -> String {
        guard let date = parseISO(iso) else { return "Never" }
        return relativeFormatter.localizedString(for: date, relativeTo: .now)
    }

    static func todayHeader() -> String {
        headerDateFormatter.string(from: .now)
    }

    static func istGreeting(date: Date = .now) -> String {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = istTimeZone
        let hour = cal.component(.hour, from: date)
        switch hour {
        case 5..<12: return "Good morning"
        case 12..<17: return "Good afternoon"
        default: return "Good evening"
        }
    }
}
