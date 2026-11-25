// The web app's light table (src/app/styles.css): paper, pencil for what is already recorded, one stamp colour for
// what still counts, amber for anything that leaves a device, green for what stays on it.
import SwiftUI
import UIKit

// nonisolated: SwiftUI resolves dynamic colours on its render thread, not the main actor.
nonisolated enum Theme {
    static let paper = pair(0xF7F3EA, 0x141311)
    static let card = pair(0xFFFFFF, 0x23211C, alpha: 0.8)
    static let ink = pair(0x1F1F1F, 0xF1EDE4)
    static let soft = pair(0x55524B, 0xC3BDB0)
    static let pencil = pair(0x8A8578, 0x8F8A7E)
    static let rule = pair(0xE0D5BB, 0x38342B)
    static let stamp = pair(0xC42700, 0xFF6A3D)
    static let consent = pair(0xB37A00, 0xFFC400)
    static let consentBg = pair(0xFFF4CC, 0x3A2F0C)
    static let device = pair(0x1E7F3D, 0x5CCF7D)

    static let mono = Font.system(.caption, design: .monospaced)

    private static func pair(_ light: UInt32, _ dark: UInt32, alpha: CGFloat = 1) -> Color {
        Color(UIColor { @Sendable in $0.userInterfaceStyle == .dark ? ui(dark, alpha) : ui(light, alpha) })
    }

    private static func ui(_ hex: UInt32, _ alpha: CGFloat) -> UIColor {
        UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
    }
}

/// Small mono capitals, like the web app's eyebrows and room headings.
struct Eyebrow: View {
    let text: String
    var color = Theme.pencil
    var body: some View {
        Text(text.uppercased()).font(Theme.mono).tracking(0.8).foregroundStyle(color)
    }
}

struct Dot: View {
    let color: Color
    var body: some View {
        Circle().fill(color).frame(width: 8, height: 8)
            .background(Circle().fill(color.opacity(0.2)).frame(width: 14, height: 14))
    }
}

/// Agree or dispute, as the web app's pill-shaped segmented control.
struct Segmented<T: Hashable>: View {
    let options: [(T, String)]
    let selected: T?
    var disabled = false
    /// Gives each button an identifier like "agree-2_1-0" for UI tests.
    var idSuffix: String?
    let onPick: (T) -> Void

    var body: some View {
        HStack(spacing: 0) {
            ForEach(options, id: \.0) { value, label in
                Button { onPick(value) } label: {
                    Text(label).font(.subheadline.weight(selected == value ? .semibold : .regular))
                        .padding(.horizontal, 14).padding(.vertical, 6)
                        .foregroundStyle(selected == value ? Theme.paper : Theme.soft)
                        .background(Capsule().fill(selected == value ? Theme.ink : .clear))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(selected == value ? .isSelected : [])
                .accessibilityIdentifier(idSuffix.map { "\(label.lowercased())-\($0)" } ?? label)
            }
        }
        .padding(2)
        .background(Capsule().fill(Theme.card))
        .overlay(Capsule().stroke(Theme.rule))
        .opacity(disabled ? 0.5 : 1)
        .disabled(disabled)
    }
}
