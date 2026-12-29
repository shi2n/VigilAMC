import SwiftUI

struct LiquidGlassModifier: ViewModifier {
    let cornerRadius: CGFloat
    let interactive: Bool
    let tinted: Bool

    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

    func body(content: Content) -> some View {
        if reduceTransparency {
            content
                .background(
                    RoundedRectangle(cornerRadius: cornerRadius)
                        .fill(VigilTheme.elevatedSurface(colorScheme))
                        .stroke(VigilTheme.hairlineBorder(colorScheme), lineWidth: 1)
                )
        } else if #available(iOS 26.0, *) {
            content
                .background {
                    RoundedRectangle(cornerRadius: cornerRadius)
                        .fill(
                            colorScheme == .dark
                                ? Color.white.opacity(tinted ? 0.06 : 0.04)
                                : Color.white.opacity(tinted ? 0.72 : 0.65)
                        )
                        .stroke(
                            LinearGradient(
                                colors: [
                                    VigilTheme.specularHighlight(colorScheme),
                                    VigilTheme.hairlineBorder(colorScheme)
                                ],
                                startPoint: .topLeading,
                                endPoint: .bottomTrailing
                            ),
                            lineWidth: 0.8
                        )
                }
                .glassEffect(
                    tinted ? .regular.tint(VigilTheme.flame.opacity(0.08)) : .regular,
                    in: .rect(cornerRadius: cornerRadius)
                )
        } else {
            content
                .background {
                    RoundedRectangle(cornerRadius: cornerRadius)
                        .fill(.ultraThinMaterial)
                        .stroke(
                            LinearGradient(
                                colors: [
                                    VigilTheme.specularHighlight(colorScheme),
                                    VigilTheme.hairlineBorder(colorScheme)
                                ],
                                startPoint: .topLeading,
                                endPoint: .bottomTrailing
                            ),
                            lineWidth: 0.9
                        )
                        .overlay {
                            RoundedRectangle(cornerRadius: cornerRadius)
                                .fill(
                                    colorScheme == .dark
                                        ? Color.white.opacity(tinted ? 0.05 : 0.025)
                                        : Color.white.opacity(tinted ? 0.55 : 0.45)
                                )
                        }
                }
                .shadow(
                    color: colorScheme == .dark
                        ? Color.black.opacity(0.32)
                        : Color.black.opacity(0.06),
                    radius: 16,
                    x: 0,
                    y: 8
                )
        }
    }
}

extension View {
    func liquidGlassCard(
        cornerRadius: CGFloat = VigilTheme.Radius.large,
        interactive: Bool = false,
        tinted: Bool = false
    ) -> some View {
        modifier(LiquidGlassModifier(cornerRadius: cornerRadius, interactive: interactive, tinted: tinted))
    }
}
