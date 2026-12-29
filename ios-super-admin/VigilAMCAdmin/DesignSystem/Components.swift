import SwiftUI

struct PressableButtonStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1.0)
            .opacity(configuration.isPressed ? 0.88 : 1.0)
            .animation(VigilTheme.Motion.pressEase, value: configuration.isPressed)
    }
}

struct StatusPill: View {
    let text: String
    let tint: Color

    var body: some View {
        Text(text)
            .font(.footnote)
            .bold()
            .foregroundStyle(tint)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(tint.opacity(0.14), in: Capsule())
    }
}

struct MetricTile: View {
    let title: String
    let value: String
    let subtitle: String?
    let systemImage: String
    let tint: Color

    init(
        title: String,
        value: String,
        subtitle: String? = nil,
        systemImage: String,
        tint: Color = VigilTheme.flame
    ) {
        self.title = title
        self.value = value
        self.subtitle = subtitle
        self.systemImage = systemImage
        self.tint = tint
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: systemImage)
                    .font(.footnote)
                    .foregroundStyle(tint)
                Text(title)
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            Text(value)
                .font(.title3)
                .bold()
                .monospacedDigit()
                .contentTransition(.numericText())
                .lineLimit(1)
                .minimumScaleFactor(0.75)

            if let subtitle {
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(14)
        .liquidGlassCard(cornerRadius: VigilTheme.Radius.medium)
        .accessibilityElement(children: .combine)
    }
}

struct SectionHeaderRow: View {
    let title: String
    let trailingText: String?
    let action: (() -> Void)?

    init(_ title: String, trailingText: String? = nil, action: (() -> Void)? = nil) {
        self.title = title
        self.trailingText = trailingText
        self.action = action
    }

    var body: some View {
        HStack {
            Text(title)
                .font(.headline)
            Spacer()
            if let trailingText, let action {
                Button(trailingText, action: action)
                    .font(.subheadline)
                    .foregroundStyle(VigilTheme.flame)
            }
        }
        .padding(.horizontal, 4)
    }
}

struct ToastBanner: View {
    let message: String
    let isError: Bool

    var body: some View {
        Label(message, systemImage: isError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
            .font(.subheadline)
            .bold()
            .foregroundStyle(.white)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(isError ? VigilTheme.danger : VigilTheme.success, in: Capsule())
            .shadow(color: .black.opacity(0.22), radius: 14, x: 0, y: 8)
            .padding(.horizontal, 20)
    }
}

struct SkeletonRow: View {
    @State private var pulse = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        RoundedRectangle(cornerRadius: VigilTheme.Radius.medium)
            .fill(.quaternary)
            .frame(height: 82)
            .opacity(pulse ? 0.45 : 0.85)
            .onAppear {
                guard !reduceMotion else { return }
                withAnimation(.easeInOut(duration: 0.9).repeatForever(autoreverses: true)) {
                    pulse = true
                }
            }
    }
}

struct QuotaProgressBar: View {
    let title: String
    let used: Int
    let limit: Int
    let systemImage: String

    private var isUnlimited: Bool { limit >= 999_999 }
    private var ratio: Double {
        guard !isUnlimited, limit > 0 else { return 0 }
        return min(1.0, Double(used) / Double(limit))
    }
    private var barTint: Color {
        if isUnlimited { return VigilTheme.success }
        if ratio >= 0.95 { return VigilTheme.danger }
        if ratio >= 0.80 { return VigilTheme.warning }
        return VigilTheme.flame
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack {
                Label(title, systemImage: systemImage)
                    .font(.subheadline)
                Spacer()
                Text(isUnlimited ? "\(used) / Unlimited" : "\(used) / \(limit)")
                    .font(.subheadline)
                    .monospacedDigit()
                    .foregroundStyle(ratio >= 0.80 && !isUnlimited ? barTint : .secondary)
            }
            if !isUnlimited {
                ProgressView(value: ratio)
                    .tint(barTint)
            }
        }
    }
}
