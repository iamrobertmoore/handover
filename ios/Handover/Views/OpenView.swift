import SwiftUI

/// Screen 1: open a shared review by its 12-character code or link, as the tenant or the landlord.
struct OpenView: View {
    let configured: Bool
    @Binding var code: String
    let onOpen: (Route) -> Void
    @AppStorage("party") private var partyRaw = Party.tenant.rawValue
    @State private var problem: String?
    @State private var keyStart = Date()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var party: Party { Party(rawValue: partyRaw) ?? .tenant }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                VStack(alignment: .leading, spacing: 28) {
                    VStack(alignment: .leading, spacing: 16) {
                        HStack(spacing: 8) {
                            Circle().fill(Theme.red).frame(width: 14, height: 14)
                                .shadow(color: .black.opacity(0.18), radius: 1.5, x: 0, y: 2)
                                .accessibilityHidden(true)
                            Text("Handover").font(Theme.display(size: 20)).tracking(Theme.displayTracking(20)).foregroundStyle(Theme.ink)
                        }
                        Text("Was that mark already there?")
                            .font(Theme.display(size: 40)).tracking(Theme.displayTracking(40))
                            .foregroundStyle(Theme.ink)
                            .fixedSize(horizontal: false, vertical: true)
                        Text("Your landlord or tenant sent you a code. Open it to see every mark on the check-out, agree or dispute each one, and sign. Your iPhone double-checks each mark itself, and nothing leaves it.")
                            .font(.body).foregroundStyle(Theme.ink2)
                    }

                    key
                }
                // The dot field sits behind the hero only, bleeding out to the screen edges and into the top margin.
                .background { DotField().padding(.horizontal, -20).padding(.top, -48).padding(.bottom, -24) }

                VStack(alignment: .leading, spacing: 8) {
                    FieldLabel(text: "Code or link")
                    TextField("e.g. k7m2q9xr4tpa", text: $code)
                        .font(.system(.title3, design: .monospaced))
                        .foregroundStyle(Theme.ink)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        .submitLabel(.go)
                        .onSubmit(open)
                        .padding(.horizontal, 20).padding(.vertical, 12)
                        .frame(minHeight: Theme.hit + 8)
                        .background(Capsule().fill(Theme.wall2))
                        .overlay(Capsule().strokeBorder(Theme.rule))
                        .accessibilityIdentifier("code")
                }

                VStack(alignment: .leading, spacing: 8) {
                    FieldLabel(text: "I am the")
                    Segmented(options: Party.allCases.map { ($0, $0.title) }, selected: party) { partyRaw = $0.rawValue }
                }

                VStack(alignment: .leading, spacing: 12) {
                    Button(action: open) {
                        Text("Open the review").font(.system(size: 18, weight: .bold))
                            .frame(maxWidth: .infinity, minHeight: Theme.hit + 16)
                            .primaryCapsule(configured)
                    }
                    .buttonStyle(PressStyle())
                    .disabled(!configured)
                    .accessibilityIdentifier("open")

                    if let problem { Text(problem).foregroundStyle(Theme.redInk).font(.subheadline.weight(.semibold)) }
                    if !configured {
                        Text("This build has no GoogleService-Info.plist, so it cannot reach the shared review. See ios/README.md.")
                            .foregroundStyle(Theme.yellowInk).font(.subheadline.weight(.semibold))
                    }
                }
            }
            .padding(20)
        }
        .background(Theme.wall.ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
    }

    /// The sticker key: the three verdicts every line will carry, slapped on one after another. Then they float a
    /// little, each on its own slow swell, and every few seconds one of them is lifted and slapped down again, in
    /// turn. With Reduce Motion they stay where they landed.
    private var key: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 60, paused: reduceMotion)) { context in
            let t = reduceMotion ? 0 : context.date.timeIntervalSince(keyStart)
            HStack(alignment: .top, spacing: 12) {
                keyItem(.new, "Still charged", tilt: -8, delay: 0.12, motion: KeyMotion(index: 0, t: t))
                keyItem(.already, "Already recorded", tilt: 5, delay: 0.26, motion: KeyMotion(index: 1, t: t))
                keyItem(.worse, "Recorded smaller", tilt: -3, delay: 0.40, motion: KeyMotion(index: 2, t: t))
            }
        }
    }

    private func keyItem(_ kind: StickerKind, _ label: String, tilt: Double, delay: Double, motion: KeyMotion) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Sticker(kind: kind, size: 72, tilt: tilt, delay: delay)
                .scaleEffect(motion.scale)
                .rotationEffect(.degrees(motion.turn))
                .offset(y: motion.lift)
            Text(label).font(.system(size: 16, weight: .heavy)).tracking(-0.2).foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private func open() {
        guard let (c, linkParty) = ReviewCode.parse(code) else {
            problem = "That is not a review code. A code is 12 letters and digits, like the one under \"Code for the iPhone app\"."
            return
        }
        problem = nil
        code = c
        if let linkParty { partyRaw = linkParty.rawValue }
        onOpen(Route(code: c, party: linkParty ?? party))
    }
}

/// Where key sticker `index` is at `t` seconds after the screen opened: a slow float of about 2.5pt, each sticker on
/// its own period and phase, and, from 3.5 s on, a re-slap every 3 s that goes round the three in turn (lift a
/// little larger and turned, then press down and settle).
private struct KeyMotion {
    var lift: CGFloat = 0
    var scale: CGFloat = 1
    var turn: Double = 0

    init(index: Int, t: TimeInterval) {
        guard t > 0 else { return }
        let i = Double(index)
        // Float, eased in over the first 1.5 s so the stickers do not jump once they land.
        let ease = min(1, max(0, (t - 0.6) / 1.5))
        lift = CGFloat(2.5 * ease * sin(2 * .pi * t / (3.6 + 0.7 * i) + 2.1 * i))
        // Re-slap.
        let first = 3.5, every = 3.0, length = 0.6
        guard t > first else { return }
        let n = ((t - first) / every).rounded(.down)
        guard Int(n) % 3 == index else { return }
        let p = (t - first - n * every) / length
        guard p < 1 else { return }
        let wave = sin(2 * .pi * p) * exp(-2 * p)
        scale = CGFloat(1 + 0.2 * wave)
        turn = (index == 1 ? -9 : 9) * wave
    }
}
