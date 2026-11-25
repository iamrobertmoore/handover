// Snag Dots, the web app's world (src/app/styles.css): a snagging walk-round, after dark. A near-black ground, raised
// panels a step lighter, near-white ink, and a vinyl dot sticker on every mark whose colour is the verdict: red still
// charged, green already recorded, yellow recorded smaller or needs a look. Blue is kept for anything that leaves the
// device. The app is dark whatever the system setting, so every colour here is fixed.
import CoreText
import SwiftUI
import UIKit

// nonisolated: SwiftUI resolves colours on its render thread, not the main actor.
nonisolated enum Theme {
    // Ground, raised surfaces and ink.
    static let wall = fixed(0x0B0B0C)
    static let wall2 = fixed(0x161618)
    static let wall3 = fixed(0x1F1F22)
    static let ink = fixed(0xF4F4F2)
    static let ink2 = fixed(0xB9B9B4)
    static let ink3 = fixed(0x8A8A85)
    static let rule = fixed(0x2A2A2E)
    /// Text on a white capsule: the primary button and the chosen segment.
    static let onWhite = fixed(0x0B0B0C)
    static let white = fixed(0xFFFFFF)

    // Sticker vinyl: a sticker is a physical thing, so its colour never changes.
    static let red = fixed(0xFF3B1F)
    static let green = fixed(0x12B76A)
    static let yellow = fixed(0xFFC400)
    static let onSticker = fixed(0xFFFFFF)
    static let onYellow = fixed(0x111111)

    // The verdict colours as text on the dark ground.
    static let redInk = fixed(0xFF7A63)
    static let greenInk = fixed(0x4FD696)
    static let yellowInk = fixed(0xFFD34D)
    /// A closed, signed review: green mixed 14% into the ground.
    static let greenWash = fixed(0x142B20)

    // Blue: only for text leaving a device, and the consent behind it.
    static let blue = fixed(0x5B7CFF)
    static let blueInk = fixed(0x8AA2FF)
    /// The scan ring that turns round a line still being checked: blue at 55%.
    static let scanRing = Color(ui(0x5B7CFF).withAlphaComponent(0.55))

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

    static func fixed(_ hex: UInt32) -> Color { Color(ui(hex)) }

    static func ui(_ hex: UInt32) -> UIColor {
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
            // On the dark ground a sticker glows softly in its own colour, over a tight contact shadow.
            Circle().fill(kind.fill)
                .shadow(color: .black.opacity(kind == .checking ? 0 : 0.5), radius: 1, x: 0, y: 1)
                .shadow(color: kind.fill.opacity(kind == .checking ? 0 : 0.38), radius: max(3, size * 0.2), x: 0, y: size * 0.04)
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

/// The open screen's dot field: a 24pt grid of faint white dots, seen through a soft spotlight tinted a little green,
/// whose centre drifts between three points over 18 s each way, eased, back and forth (the web hero's `drift`). The
/// grid is drawn once; only the mask and the tint move. With Reduce Motion, or while `paused` (the code field has
/// the keyboard), the spotlight stays put. It never takes a touch.
struct DotField: View {
    var paused = false

    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private static let stops: [UnitPoint] = [UnitPoint(x: 0.2, y: 0.3), UnitPoint(x: 0.7, y: 0.6), UnitPoint(x: 0.45, y: 0.2)]

    var body: some View {
        GeometryReader { geo in
            let reach = 0.55 * max(geo.size.width, geo.size.height)
            ZStack {
                // The green in the spotlight, under the dots.
                TimelineView(.animation(minimumInterval: 1.0 / 30, paused: reduceMotion || paused)) { context in
                    RadialGradient(colors: [Theme.green.opacity(0.16), Theme.green.opacity(0.05), .clear],
                                   center: spot(context.date), startRadius: 0, endRadius: reach * 0.9)
                }
                dots(reach: reach)
            }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    private func spot(_ date: Date) -> UnitPoint {
        reduceMotion ? UnitPoint(x: 0.45, y: 0.4) : Self.centre(at: date.timeIntervalSinceReferenceDate)
    }

    private func dots(reach: CGFloat) -> some View {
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
            context.fill(dots, with: .color(Color.white.opacity(0.2)))
        }
        .mask {
            TimelineView(.animation(minimumInterval: 1.0 / 30, paused: reduceMotion || paused)) { context in
                // Full strength at the centre is 20% white dots fading out; over most of the field about 10%.
                RadialGradient(colors: [.black, .black.opacity(0.5), .clear], center: spot(context.date), startRadius: 0, endRadius: reach)
            }
        }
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
    /// The primary button: a white capsule with black text and a faint white glow. Disabled is a rule-coloured
    /// capsule with ink-3 text, a step lighter than the panels it sits on.
    func primaryCapsule(_ enabled: Bool) -> some View {
        foregroundStyle(enabled ? Theme.onWhite : Theme.ink3)
            .background(Capsule().fill(enabled ? Theme.white : Theme.rule)
                .shadow(color: .white.opacity(enabled ? 0.12 : 0), radius: 12, x: 0, y: 0))
            .contentShape(Capsule())
    }

    /// A raised panel on the dark ground: a fill a step lighter, a 1pt inner border brighter at the top than the
    /// bottom, and a faint highlight along the top edge, like the edge of a pane of glass.
    func raisedPanel(_ fill: Color = Theme.wall2, cornerRadius: CGFloat = Theme.cardRadius) -> some View {
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        return background {
            ZStack {
                shape.fill(fill)
                shape.fill(LinearGradient(colors: [.white.opacity(0.06), .white.opacity(0)], startPoint: .top, endPoint: UnitPoint(x: 0.5, y: 0.35)))
            }
        }
        .overlay {
            shape.strokeBorder(LinearGradient(colors: [.white.opacity(0.18), .white.opacity(0.06), .white.opacity(0.04)], startPoint: .top, endPoint: .bottom), lineWidth: 1)
                .allowsHitTesting(false)
        }
    }

    /// A button that leads to the cloud: a blue outline, since blue is only for what may leave a device.
    func cloudCapsule(_ enabled: Bool) -> some View {
        foregroundStyle(enabled ? Theme.blueInk : Theme.ink3)
            .background(Capsule().fill(enabled ? Color.clear : Theme.wall3))
            .overlay(Capsule().strokeBorder(enabled ? Theme.blue : Color.clear, lineWidth: 2))
            .contentShape(Capsule())
    }

    /// The secondary button: an ink outline on the ground. Disabled is a wall-3 capsule with ink-3 text.
    func secondaryCapsule(_ enabled: Bool) -> some View {
        foregroundStyle(enabled ? Theme.ink : Theme.ink3)
            .background(Capsule().fill(enabled ? Color.clear : Theme.wall3))
            .overlay(Capsule().strokeBorder(enabled ? Theme.ink : Color.clear, lineWidth: 2))
            .contentShape(Capsule())
    }
}

/// Agree or dispute, as the web app's pill-shaped segmented control: the chosen side is a white pill with black text,
/// and the pill slides across when the choice changes, with a light tick of haptics.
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
                    Text(label).font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
                        .padding(.horizontal, 14)
                        .frame(minHeight: Theme.hit - 6)
                        .foregroundStyle(textColor(on))
                        .background {
                            if on { Capsule().fill(disabled ? Theme.wall3 : Theme.white).matchedGeometryEffect(id: "pill", in: pill) }
                        }
                        .contentShape(Capsule())
                }
                .buttonStyle(PressStyle())
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier(idSuffix.map { "\(Self.idWord(value))-\($0)" } ?? label)
            }
        }
        .padding(3)
        .background(Capsule().fill(disabled ? Theme.wall : Theme.wall2))
        .overlay(Capsule().strokeBorder(Theme.rule))
        .animation(reduceMotion ? nil : .spring(response: 0.32, dampingFraction: 0.8), value: selected)
        .sensoryFeedback(.selection, trigger: selected)
        .disabled(disabled)
    }

    /// The identifier word for an option: the stored value ("agree", "dispute") when it has one, so a label can
    /// change without breaking UI tests.
    private static func idWord(_ value: T) -> String {
        (value as? any RawRepresentable<String>)?.rawValue ?? String(describing: value).lowercased()
    }

    /// Disabled reads through its own colours, not dimming: a wall-3 fill behind the locked choice, ink-3 text
    /// elsewhere.
    private func textColor(_ on: Bool) -> Color {
        if disabled { return on ? Theme.ink2 : Theme.ink3 }
        return on ? Theme.onWhite : Theme.ink2
    }
}

// MARK: Logo

/// The mark: a green verdict sticker whose top-right corner has peeled back over itself, carrying a white check. It is
/// drawn from the 64-unit box of the logo SVG, the same shape as the app icon. `peel` runs from 0, the flap lying
/// flat on its crease, to 1, lifted a little: the flap stretches away from the crease and its shadow deepens.
struct LogoMark: View, Animatable {
    var size: CGFloat
    var peel: Double = 0

    var animatableData: Double {
        get { peel }
        set { peel = newValue }
    }

    var body: some View {
        Canvas { ctx, canvas in
            let k = canvas.width / 64
            let scale = CGAffineTransform(scaleX: k, y: k)
            ctx.fill(LogoGeometry.sticker.applying(scale), with: .color(Theme.green))

            var check = Path()
            check.move(to: CGPoint(x: 17, y: 36))
            check.addLine(to: CGPoint(x: 26, y: 45))
            check.addLine(to: CGPoint(x: 39, y: 32))
            ctx.stroke(check.applying(scale), with: .color(.white), style: StrokeStyle(lineWidth: 6.2 * k, lineCap: .round, lineJoin: .round))

            let p = max(-0.5, peel)
            let flap = LogoGeometry.flap(lift: 1 + 0.22 * p).applying(scale)
            let box = flap.boundingRect
            ctx.drawLayer { layer in
                layer.addFilter(.shadow(color: Color(Theme.ui(0x06301C)).opacity(0.45 + 0.15 * p),
                                        radius: max(0.5, (1.4 + 1.2 * p) * k), x: (-1.2 - 0.9 * p) * k, y: (1.6 + 1.3 * p) * k))
                layer.fill(flap, with: .linearGradient(Gradient(colors: [Theme.fixed(0xE9FBF1), Theme.fixed(0xA6E8C6)]),
                                                       startPoint: CGPoint(x: box.minX + 0.2 * box.width, y: box.minY + 0.9 * box.height),
                                                       endPoint: CGPoint(x: box.minX + 0.9 * box.width, y: box.minY + 0.1 * box.height)))
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

/// The mark's two shapes in its 64-unit box. The sticker is the circle at (32, 32), radius 27, less the segment past
/// the crease from A to B. The flap is that segment mirrored over the crease: the crease, closed by an arc of the same
/// radius centred on (56.04, 7.96), which bulges towards the sticker's centre.
nonisolated enum LogoGeometry {
    static let centre = CGPoint(x: 32, y: 32)
    static let mirrored = CGPoint(x: 56.04, y: 7.96)
    static let radius: CGFloat = 27
    static let a = CGPoint(x: 58.85, y: 34.81)
    static let b = CGPoint(x: 29.19, y: 5.15)

    /// The long way round from A to B, through the bottom and the left.
    static let sticker: Path = {
        let from = angle(of: a, around: centre)
        var to = angle(of: b, around: centre)
        if to < from { to += 2 * .pi }
        return arc(around: centre, from: from, to: to, closed: true)
    }()

    /// The flap, stretched by `lift` away from the crease (1 lies flat).
    static func flap(lift: CGFloat) -> Path {
        let from = angle(of: a, around: mirrored)
        var to = angle(of: b, around: mirrored)
        if to < from { to += 2 * .pi }
        let mid = CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2)
        let length = hypot(a.x - b.x, a.y - b.y)
        let along = CGPoint(x: (a.x - b.x) / length, y: (a.y - b.y) / length)
        // The normal that points from the crease towards the sticker's centre.
        var normal = CGPoint(x: -along.y, y: along.x)
        if (centre.x - mid.x) * normal.x + (centre.y - mid.y) * normal.y < 0 { normal = CGPoint(x: -normal.x, y: -normal.y) }
        var path = Path()
        let steps = 48
        for i in 0...steps {
            let t = from + (to - from) * CGFloat(i) / CGFloat(steps)
            let q = CGPoint(x: mirrored.x + radius * cos(t), y: mirrored.y + radius * sin(t))
            let u = (q.x - mid.x) * along.x + (q.y - mid.y) * along.y
            let v = ((q.x - mid.x) * normal.x + (q.y - mid.y) * normal.y) * lift
            let r = CGPoint(x: mid.x + u * along.x + v * normal.x, y: mid.y + u * along.y + v * normal.y)
            if i == 0 { path.move(to: r) } else { path.addLine(to: r) }
        }
        path.closeSubpath()
        return path
    }

    private static func angle(of p: CGPoint, around c: CGPoint) -> CGFloat { atan2(p.y - c.y, p.x - c.x) }

    private static func arc(around c: CGPoint, from: CGFloat, to: CGFloat, closed: Bool) -> Path {
        var path = Path()
        let steps = 120
        for i in 0...steps {
            let t = from + (to - from) * CGFloat(i) / CGFloat(steps)
            let q = CGPoint(x: c.x + radius * cos(t), y: c.y + radius * sin(t))
            if i == 0 { path.move(to: q) } else { path.addLine(to: q) }
        }
        if closed { path.closeSubpath() }
        return path
    }
}

/// The mark and the wordmark, "Handover" in wide Archivo. With `peelsOnAppear`, the first time it appears the flap
/// lifts a little and settles back on a spring. With Reduce Motion it lies still.
struct Logo: View {
    var markSize: CGFloat = 32
    var textSize: CGFloat = 22
    var peelsOnAppear = false

    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var peel = 0.0
    @State private var peeled = false

    var body: some View {
        HStack(spacing: markSize * 0.28) {
            LogoMark(size: markSize, peel: peel)
            Text("Handover").font(Theme.display(size: textSize)).tracking(Theme.displayTracking(textSize))
                .foregroundStyle(Theme.ink)
                .lineLimit(1)
                .fixedSize()
        }
        .accessibilityElement(children: .combine)
        .onAppear {
            guard peelsOnAppear, !peeled, !reduceMotion else { return }
            peeled = true
            withAnimation(.easeOut(duration: 0.42).delay(0.45)) { peel = 1 } completion: {
                withAnimation(.spring(response: 0.55, dampingFraction: 0.42)) { peel = 0 }
            }
        }
    }
}
