import SwiftUI

enum VigilTheme {
    // Brand Accents (VigilAMC FIRE Palette)
    static let flame = Color(red: 0.918, green: 0.345, blue: 0.047)       // #EA580C
    static let flameDeep = Color(red: 0.761, green: 0.255, blue: 0.047)   // #C2410C
    static let ember = Color(red: 1.000, green: 0.549, blue: 0.259)       // #FF8C42

    // Semantic Signals
    static let success = Color(red: 0.020, green: 0.588, blue: 0.412)     // #059669
    static let warning = Color(red: 0.851, green: 0.467, blue: 0.024)     // #D97706
    static let danger = Color(red: 0.863, green: 0.149, blue: 0.149)      // #DC2626
    static let neutral = Color(red: 0.392, green: 0.455, blue: 0.545)     // #64748B

    // Adaptive Canvas Backgrounds
    static func canvasBackground(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color(red: 0.067, green: 0.067, blue: 0.075)   // Deep Charcoal #111113
            : Color(red: 0.980, green: 0.973, blue: 0.961)   // Clean Off-White #FAF8F5
    }

    static func elevatedSurface(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color(red: 0.114, green: 0.114, blue: 0.125)   // #1D1D20
            : Color.white
    }

    static func hairlineBorder(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color.white.opacity(0.11)
            : Color.black.opacity(0.07)
    }

    static func specularHighlight(_ scheme: ColorScheme) -> Color {
        scheme == .dark
            ? Color.white.opacity(0.16)
            : Color.white.opacity(0.92)
    }

    // Layout & Radii Constants
    enum Spacing {
        static let xs: CGFloat = 6
        static let sm: CGFloat = 10
        static let md: CGFloat = 16
        static let lg: CGFloat = 20
        static let xl: CGFloat = 28
    }

    enum Radius {
        static let small: CGFloat = 12
        static let medium: CGFloat = 18
        static let large: CGFloat = 24
        static let pill: CGFloat = 999
    }

    // Motion Constants (Apple Fluid + Emil Kowalski critically damped springs)
    enum Motion {
        static let crispSpring = Animation.spring(duration: 0.32, bounce: 0.0)
        static let gentleSpring = Animation.spring(duration: 0.42, bounce: 0.08)
        static let pressEase = Animation.easeOut(duration: 0.14)
    }
}
