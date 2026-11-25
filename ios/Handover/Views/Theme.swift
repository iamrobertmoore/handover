// Snag Dots, the web app's world (src/app/styles.css): a snagging walk-round. White walls, ink type, and a vinyl
// dot sticker on every mark whose colour is the verdict: red still charged, green already recorded, yellow recorded
// smaller or needs a look. Blue is kept for anything that leaves the device.
import CoreText
import SwiftUI
import UIKit

// nonisolated: SwiftUI resolves dynamic colours on its render thread, not the main actor.
nonisolated enum Theme {
    // Walls and ink.
    static let wall = pair(0xFFFFFF, 0x141414)
    static let wall2 = pair(0xF3F3F1, 0x1C1C1C)
    static let wall3 = pair(0xE8E8E4, 0x2A2A2A)
    static let ink = pair(0x111111, 0xF4F4F2)
    static let ink2 = pair(0x4A4A47, 0xC4C4BE)
    static let ink3 = pair(0x75756F, 0x96968F)
    static let rule = pair(0xE3E3DE, 0x2C2C2A)

    // Sticker vinyl: the same in both modes, since a sticker is a physical thing.
    static let red = fixed(0xFF3B1F)
    static let green = fixed(0x12B76A)
    static let yellow = fixed(0xFFC400)
    static let onSticker = fixed(0xFFFFFF)
    static let onYellow = fixed(0x111111)

    // The verdict colours as text on a wall.
    static let redInk = pair(0xD42A10, 0xFF7A63)
    static let greenInk = pair(0x0B7A46, 0x4FD696)
    static let yellowInk = pair(0x8A6200, 0xFFD34D)
    /// A closed, signed review: green mixed 14% into the wall.
    static let greenWash = pair(0xDEF5EA, 0x142B20)

    // Blue: only for text leaving a device, and the consent behind it.
    static let blue = pair(0x2F5BFF, 0x5B7CFF)
    static let blueInk = pair(0x2448D6, 0x8AA2FF)
    /// The scan ring that turns round a line still being checked: blue at 35%, the same in both modes.
    static let scanRing = Color(ui(0x2F5BFF).withAlphaComponent(0.35))

    /// Monospaced only where mono is the material: the 12-character review code.
    static let code = Font.system(.footnote, design: .monospaced)

    /// Panels on the wall are 14; controls are capsules.
    static let cardRadius: CGFloat = 14
    /// The smallest hit target for anything tappable.
    static let hit: CGFloat = 44
    /// Archivo, wide and heavy, for display moments only: the open headline, the review count, the figure still
    /// claimed, the sticker counts and room names. Body, controls and labels stay in the system face.
    static func display(size: CGFloat) -> Font {
        _ = archivoRegistered
        let axes: [NSNumber: NSNumber] = [0x77676874: 800, 0x77647468: 120] // 'wght', 'wdth'
        let attributes: [CFString: Any] = [kCTFontFamilyNameAttribute: "Archivo", kCTFontVariationAttribute: axes]
        let descriptor = CTFontDescriptorCreateWithAttributes(attributes as CFDictionary)
        return Font(CTFontCreateWithFontDescriptor(descriptor, size, nil) as UIFont)
    }

    /// Display type is set a little tight: -0.02em.
    static func displayTracking(_ size: CGFloat) -> CGFloat { -0.02 * size }

    /// The bundled variable font, registered once for this process. Its licence, OFL.txt, ships beside it.
    private static let archivoRegistered: Bool = {
        guard let url = Bundle.main.url(forResource: "Archivo-Variable", withExtension: "ttf") else { return false }
        return CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }()

    private static func pair(_ light: UInt32, _ dark: UInt32) -> Color {
        Color(UIColor { @Sendable in $0.userInterfaceStyle == .dark ? ui(dark) : ui(light) })
    }

    private static func fixed(_ hex: UInt32) -> Color { Color(ui(hex)) }

    private static func ui(_ hex: UInt32) -> UIColor {
        UIColor(red: CGFloat((hex >> 16) & 0xFF) / 255, green: CGFloat((hex >> 8) & 0xFF) / 255, blue: CGFloat(hex & 0xFF) / 255, alpha: 1)
    }
}

// MARK: Stickers

/// A verdict, as the colour of the sticker on the mark.
nonisolated enum StickerKind: Sendable {
    case checking, already, worse, new, look

    init(_ state: LineState) {
        switch state {
        case .already: self = .already
        case .worse: self = .worse
        case .new: self = .new
        case .look: self = .look
        }
    }

    /// The vinyl colour for this verdict.
    var fill: Color {
        switch self {
        case .checking: Theme.wall3
        case .already: Theme.green
        case .worse, .look: Theme.yellow
        case .new: Theme.red
        }
    }
}

/// The verdict as a vinyl dot sticker, as a snagging inspector slaps one on each mark. Colour carries the verdict;
/// the drawn mark inside says the same thing for anyone who cannot tell the colours apart. It is hidden from
/// VoiceOver because the words beside every sticker already say the verdict.
struct Sticker: View {
    let kind: StickerKind
    var size: CGFloat = 44
    /// The angle it comes to rest at, in degrees.
    var tilt: Double = 0
    /// Seconds before it slaps on, to stagger a row of them.
    var delay: Double = 0

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var landed = false

    var body: some View {
        let on = landed || reduceMotion || kind == .checking
        ZStack {
            Circle().fill(kind.fill)
                .shadow(color: .black.opacity(kind == .checking ? 0 : 0.18), radius: 1.5, x: 0, y: 2)
            if kind != .checking {
                Image(systemName: symbol)
                    .font(.system(size: size * 0.44, weight: .heavy))
                    .foregroundStyle(kind == .worse || kind == .look ? Theme.onYellow : Theme.onSticker)
            }
        }
        .frame(width: size, height: size)
        .overlay {
            // A line still being checked carries a turning scan ring just outside its edge.
            if kind == .checking { ScanRing(lineWidth: max(1.5, 0.18 * (size / 2 + 4))).frame(width: size + 8, height: size + 8) }
        }
        .scaleEffect(on ? 1 : 1.45)
        .rotationEffect(.degrees(on ? tilt : tilt - 14))
        .opacity(on ? 1 : 0)
        .accessibilityHidden(true)
        .onAppear {
            guard !landed, !reduceMotion else { return }
            withAnimation(.spring(response: 0.34, dampingFraction: 0.78).delay(delay)) { landed = true }
        }
    }

    private var symbol: String {
        switch kind {
        case .checking: ""
        case .already: "checkmark"
        case .worse: "arrow.up"
        case .new: "plus"
        case .look: "exclamationmark"
        }
    }
}

// MARK: Motion

/// A thin conic arc that turns once every 1.1 s round whatever it frames, the web app's scan ring. With Reduce
/// Motion it holds still.
struct ScanRing: View {
    var lineWidth: CGFloat = 2

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 60, paused: reduceMotion)) { context in
            let turn = reduceMotion ? 0 : context.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.1) / 1.1
            Circle()
                .strokeBorder(
                    AngularGradient(stops: [.init(color: .clear, location: 0), .init(color: .clear, location: 0.7), .init(color: Theme.scanRing, location: 1)],
                                    center: .center),
                    lineWidth: lineWidth)
                .rotationEffect(.degrees(turn * 360))
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// The small busy mark beside "Double-checking on my iPhone": a blank sticker with the scan ring turning round it, in
/// place of the system spinner.
struct ScanIndicator: View {
    var size: CGFloat = 10
    var body: some View {
        Circle().fill(Theme.wall)
            .frame(width: size, height: size)
            .overlay { ScanRing(lineWidth: 2).frame(width: size + 8, height: size + 8) }
            .frame(width: size + 8, height: size + 8)
            .accessibilityHidden(true)
    }
}

/// The open screen's dot field: a 24pt grid of small ink dots, seen through a soft spotlight whose centre drifts
/// between three points over 18 s each way, eased, back and forth (the web hero's `drift`). The grid is drawn once;
/// only the mask moves. With Reduce Motion the spotlight stays put. It never takes a touch.
struct DotField: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let stops: [UnitPoint] = [UnitPoint(x: 0.2, y: 0.3), UnitPoint(x: 0.7, y: 0.6), UnitPoint(x: 0.45, y: 0.2)]

    var body: some View {
        GeometryReader { geo in
            let reach = 0.55 * max(geo.size.width, geo.size.height)
            Canvas { context, size in
                var dots = Path()
                let r: CGFloat = 1.3
                var y: CGFloat = 12
                while y < size.height {
                    var x: CGFloat = 12
                    while x < size.width {
                        dots.addEllipse(in: CGRect(x: x - r, y: y - r, width: 2 * r, height: 2 * r))
                        x += 24
                    }
                    y += 24
                }
                context.fill(dots, with: .color(scheme == .dark ? Color.white.opacity(0.14) : Color(red: 17 / 255, green: 17 / 255, blue: 17 / 255).opacity(0.16)))
            }
            .mask {
                TimelineView(.animation(minimumInterval: 1.0 / 30, paused: reduceMotion)) { context in
                    let centre = reduceMotion ? UnitPoint(x: 0.45, y: 0.4) : Self.centre(at: context.date.timeIntervalSinceReferenceDate)
                    RadialGradient(colors: [.black, .clear], center: centre, startRadius: 0, endRadius: reach)
                }
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    /// Where the spotlight is at time `t`: 18 s from the first point through the second to the third, then back.
    private static func centre(at t: TimeInterval) -> UnitPoint {
        var p = t.truncatingRemainder(dividingBy: 36)
        if p > 18 { p = 36 - p }
        let (from, to, f) = p < 9 ? (stops[0], stops[1], p / 9) : (stops[1], stops[2], (p - 9) / 9)
        let e = f * f * (3 - 2 * f) // ease-in-out
        return UnitPoint(x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e)
    }
}

/// A row's first entrance: it rises 8pt and fades in, `index` steps of 40 ms after the first, once. With Reduce
/// Motion it is simply there.
struct RiseIn: ViewModifier {
    let index: Int

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false

    /// The delay before row `index` starts to rise. Rows past the first screenful share the last step.
    static func delay(_ index: Int) -> Double { 0.04 * Double(min(index, 14)) }

    func body(content: Content) -> some View {
        let on = shown || reduceMotion
        content
            .opacity(on ? 1 : 0)
            .offset(y: on ? 0 : 8)
            .onAppear {
                guard !shown, !reduceMotion else { return }
                withAnimation(.easeOut(duration: 0.32).delay(Self.delay(index))) { shown = true }
            }
    }
}

/// Marks the run of a `Text` that `PulseRenderer` swells, such as the red count in the review headline.
nonisolated struct PulseRun: TextAttribute {}

/// Draws text as usual, except the runs marked `PulseRun`, which swell and settle once each time `beat` animates
/// up by one. At rest on a whole number nothing moves.
nonisolated struct PulseRenderer: TextRenderer, Animatable {
    var beat: Double

    var animatableData: Double {
        get { beat }
        set { beat = newValue }
    }

    func draw(layout: Text.Layout, in ctx: inout GraphicsContext) {
        let f = beat - beat.rounded(.down)
        let s = 1 + 0.22 * sin(.pi * f)
        for line in layout {
            for run in line {
                guard run[PulseRun.self] != nil, s > 1.0001 else {
                    ctx.draw(run)
                    continue
                }
                let b = run.typographicBounds.rect
                var c = ctx
                c.translateBy(x: b.midX, y: b.midY)
                c.scaleBy(x: s, y: s)
                c.translateBy(x: -b.midX, y: -b.midY)
                c.draw(run)
            }
        }
    }
}

extension View {
    /// Digits that roll to their new value on a spring when `value` changes. With Reduce Motion they just change.
    func rollingNumber(_ value: Double, reduceMotion: Bool) -> some View {
        contentTransition(reduceMotion ? .identity : .numericText(value: value))
            .animation(reduceMotion ? nil : .spring(response: 0.45, dampingFraction: 0.82), value: value)
    }
}

// MARK: Type and controls

/// A field or group label: the body face a step smaller, sentence case, untracked.
struct FieldLabel: View {
    let text: String
    var color = Theme.ink2
    var body: some View {
        Text(text).font(.footnote.weight(.semibold)).foregroundStyle(color)
    }
}

/// A room name: a large heavy heading on a 2pt ink rule, with the room's rows hanging below it. Beside the name,
/// one small sticker per row, in row order, so a room can be scanned before reading. Each carries its drawn mark,
/// so colour is never the only signal, and VoiceOver hears the cluster as one sentence of counts.
struct RoomHeading: View {
    let text: String
    var kinds: [StickerKind] = []
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .firstTextBaseline, spacing: 12) {
                Text(text).font(Theme.display(size: 24)).tracking(Theme.displayTracking(24)).foregroundStyle(Theme.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                if !kinds.isEmpty {
                    HStack(spacing: 4) {
                        ForEach(Array(kinds.enumerated()), id: \.offset) { i, kind in
                            Sticker(kind: kind, size: 18, delay: Double(i) * 0.04)
                        }
                    }
                    .alignmentGuide(.firstTextBaseline) { $0[VerticalAlignment.center] + 8 }
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(summary)
                }
            }
            Rectangle().fill(Theme.ink).frame(height: 2)
        }
    }

    /// The counts in words, like "2 still charged, 1 already recorded".
    private var summary: String {
        let names: [(StickerKind, String)] = [(.new, "still charged"), (.already, "already recorded"), (.worse, "recorded smaller"), (.look, "to look at")]
        return names.compactMap { kind, name in
            let n = kinds.filter { $0 == kind }.count
            return n == 0 ? nil : "\(n) \(name)"
        }.joined(separator: ", ")
    }
}

/// A button that presses in a little and never dims: a disabled button says so with its own fill and text colour.
struct PressStyle: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed && !reduceMotion ? 0.97 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

extension View {
    /// The primary button: an ink capsule with wall-coloured text (inverted in dark mode). Disabled is a wall-3
    /// capsule with ink-3 text.
    func primaryCapsule(_ enabled: Bool) -> some View {
        foregroundStyle(enabled ? Theme.wall : Theme.ink3)
            .background(Capsule().fill(enabled ? Theme.ink : Theme.wall3))
            .contentShape(Capsule())
    }

    /// The secondary button: an ink outline on the wall. Disabled is a wall-3 capsule with ink-3 text.
    func secondaryCapsule(_ enabled: Bool) -> some View {
        foregroundStyle(enabled ? Theme.ink : Theme.ink3)
            .background(Capsule().fill(enabled ? Color.clear : Theme.wall3))
            .overlay(Capsule().strokeBorder(enabled ? Theme.ink : Color.clear, lineWidth: 2))
            .contentShape(Capsule())
    }
}

/// Agree or dispute, as the web app's pill-shaped segmented control: the chosen side is filled with ink, and the
/// ink pill slides across when the choice changes, with a light tick of haptics.
struct Segmented<T: Hashable>: View {
    let options: [(T, String)]
    let selected: T?
    var disabled = false
    /// Gives each button an identifier like "agree-2_1-0" for UI tests.
    var idSuffix: String?
    let onPick: (T) -> Void

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Namespace private var pill

    var body: some View {
        HStack(spacing: 0) {
            ForEach(options, id: \.0) { value, label in
                let on = selected == value
                Button { onPick(value) } label: {
                    Text(label).font(.subheadline.weight(.semibold)).lineLimit(1).fixedSize()
                        .padding(.horizontal, 18)
                        .frame(minHeight: Theme.hit - 6)
                        .foregroundStyle(textColor(on))
                        .background {
                            if on { Capsule().fill(disabled ? Theme.wall3 : Theme.ink).matchedGeometryEffect(id: "pill", in: pill) }
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(PressStyle())
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier(idSuffix.map { "\(label.lowercased())-\($0)" } ?? label)
            }
        }
        .padding(3)
        .background(Capsule().fill(disabled ? Theme.wall2 : Theme.wall))
        .overlay(Capsule().strokeBorder(Theme.rule))
        .animation(reduceMotion ? nil : .spring(response: 0.32, dampingFraction: 0.8), value: selected)
        .sensoryFeedback(.selection, trigger: selected)
        .disabled(disabled)
    }

    /// Disabled reads through its own colours, not dimming: a wall-3 fill behind the locked choice, ink-3 text
    /// elsewhere.
    private func textColor(_ on: Bool) -> Color {
        if disabled { return on ? Theme.ink2 : Theme.ink3 }
        return on ? Theme.wall : Theme.ink2
    }
}
