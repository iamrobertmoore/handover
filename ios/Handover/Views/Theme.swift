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

    /// Monospaced only where mono is the material: the 12-character review code.
    static let code = Font.system(.footnote, design: .monospaced)

    /// One corner radius per nesting level: cards are 16, controls are capsules.
    static let cardRadius: CGFloat = 16
    /// The smallest hit target for anything tappable.
    static let hit: CGFloat = 44

    private static func pair(_ light: UInt32, _ dark: UInt32, alpha: CGFloat = 1) -> Color {
        Color(UIColor { @Sendable in $0.userInterfaceStyle == .dark ? ui(dark, alpha) : ui(light, alpha) })
    }

    private static func ui(_ hex: UInt32, _ alpha: CGFloat) -> UIColor {
        UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: alpha)
    }
}

/// A field or group label: the body face a step smaller, sentence case, untracked.
struct FieldLabel: View {
    let text: String
    var color = Theme.soft
    var body: some View {
        Text(text).font(.footnote.weight(.semibold)).foregroundStyle(color)
    }
}

/// A room name, shown as a real section heading in whatever casing the data has.
struct RoomHeading: View {
    let text: String
    var body: some View {
        Text(text).font(.title3.weight(.semibold)).foregroundStyle(Theme.ink)
            .accessibilityAddTraits(.isHeader)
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
                let on = selected == value
                Button { onPick(value) } label: {
                    Text(label).font(.subheadline.weight(on ? .semibold : .regular)).lineLimit(1).fixedSize()
                        .padding(.horizontal, 16)
                        .frame(minHeight: Theme.hit - 8)
                        .foregroundStyle(textColor(on))
                        .background(Capsule().fill(on ? (disabled ? Theme.rule : Theme.ink) : .clear))
                        .contentShape(Capsule())
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier(idSuffix.map { "\(label.lowercased())-\($0)" } ?? label)
            }
        }
        .padding(4)
        .background(Capsule().fill(disabled ? Theme.paper : Theme.card))
        .overlay(Capsule().stroke(Theme.rule))
        .disabled(disabled)
    }

    /// Disabled reads through three channels: a muted fill, pencil text and the disabled modifier.
    private func textColor(_ on: Bool) -> Color {
        if disabled { return on ? Theme.soft : Theme.pencil }
        return on ? Theme.paper : Theme.soft
    }
}
