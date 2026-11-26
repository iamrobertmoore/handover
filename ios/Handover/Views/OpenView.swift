import SwiftUI

/// Screen 1: open a shared review by its 12-character code or link, as the tenant or the landlord.
struct OpenView: View {
    let configured: Bool
    @Binding var code: String
    let onOpen: (Route) -> Void
    @AppStorage("party") private var partyRaw = Party.tenant.rawValue
    @State private var problem: String?
    /// True while "No code? Try the sample flat" makes this person's own copy of the sample.
    @State private var makingSample = false
    /// True while the code field has the keyboard. Every continuous animation on the screen holds still meanwhile,
    /// so each keystroke draws at once.
    @FocusState private var codeFocused: Bool

    private static let openButton = "openButton"

    private var party: Party { Party(rawValue: partyRaw) ?? .tenant }

    var body: some View {
        ScrollViewReader { scroller in
            ScrollView {
                VStack(alignment: .leading, spacing: 28) {
                    // A separate view, so a keystroke in the field below does not redraw the hero.
                    OpenHero(paused: codeFocused)

                    VStack(alignment: .leading, spacing: 8) {
                        FieldLabel(text: "Code or link")
                        TextField("e.g. k7m2q9xr4tpa", text: $code)
                            .font(.system(.title3, design: .monospaced))
                            .foregroundStyle(Theme.ink)
                            .tint(Theme.green)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .keyboardType(.URL)
                            .submitLabel(.go)
                            .onSubmit(open)
                            .focused($codeFocused)
                            .padding(.horizontal, 20).padding(.vertical, 12)
                            .frame(maxWidth: .infinity, minHeight: Theme.hit + 12, alignment: .leading)
                            // The whole capsule takes the keyboard, not only the line of text inside it.
                            .background {
                                Capsule().fill(Theme.wall2)
                                    .contentShape(Capsule())
                                    .onTapGesture { codeFocused = true }
                            }
                            .overlay {
                                Capsule().strokeBorder(codeFocused ? Theme.green : Theme.rule, lineWidth: codeFocused ? 1.5 : 1)
                                    .allowsHitTesting(false)
                            }
                            .animation(.easeOut(duration: 0.15), value: codeFocused)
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
                        .id(Self.openButton)

                        Button(action: openSample) {
                            Text(makingSample ? "Making your copy…" : "No code? Try the sample flat").font(.system(size: 17, weight: .bold))
                                .frame(maxWidth: .infinity, minHeight: Theme.hit + 8)
                                .secondaryCapsule(configured && !makingSample)
                        }
                        .buttonStyle(PressStyle())
                        .disabled(!configured || makingSample)
                        .accessibilityIdentifier("sample")
                        .accessibilityHint("Opens your own copy of a made-up flat, as the tenant.")
                        Text("A made-up flat with made-up reports. You get your own copy to agree, dispute and sign, as the tenant.")
                            .font(.footnote).foregroundStyle(Theme.ink2)
                            .fixedSize(horizontal: false, vertical: true)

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
            // Once the keyboard is up, lift the field and the Open button above it.
            .onChange(of: codeFocused) {
                guard codeFocused else { return }
                Task {
                    try? await Task.sleep(for: .milliseconds(350))
                    withAnimation(.easeOut(duration: 0.25)) { scroller.scrollTo(Self.openButton, anchor: .bottom) }
                }
            }
        }
        .toolbarBackground(Theme.wall, for: .navigationBar)
        .preferredColorScheme(.dark)
    }

    private func open() {
        guard let (c, linkParty) = ReviewCode.parse(code) else {
            problem = "That is not a review code. A code is 12 letters and digits, like the one under \"Code for the iPhone app\"."
            return
        }
        problem = nil
        codeFocused = false
        code = c
        if let linkParty { partyRaw = linkParty.rawValue }
        onOpen(Route(code: c, party: linkParty ?? party))
    }

    private func openSample() {
        guard !makingSample else { return }
        problem = nil
        codeFocused = false
        makingSample = true
        Task {
            defer { makingSample = false }
            do {
                let c = try await ReviewStore.copySample()
                code = c
                partyRaw = Party.tenant.rawValue
                onOpen(Route(code: c, party: .tenant))
            } catch {
                problem = (error as? LocalizedError)?.errorDescription ?? "The sample flat could not be copied. Check the connection and try again."
            }
        }
    }
}

/// The top of the open screen: the logo, which peels once as the screen appears, the headline, and the sticker key,
/// all over the dot field. While `paused` every continuous animation in it holds still.
private struct OpenHero: View {
    let paused: Bool
    @State private var keyStart = Date()
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(alignment: .leading, spacing: 28) {
            VStack(alignment: .leading, spacing: 18) {
                Logo(markSize: 32, textSize: 22, peelsOnAppear: true)
                    .padding(.bottom, 6)
                Text("Was that mark already there?")
                    .font(Theme.display(size: 40)).tracking(Theme.displayTracking(40))
                    .foregroundStyle(Theme.ink)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Your landlord or tenant sent you a code. Open it to see every mark on the check-out, agree or dispute each one, and sign. Your iPhone double-checks each mark itself, and the double-check never leaves it.")
                    .font(.body).foregroundStyle(Theme.ink2)
            }

            key
        }
        // The dot field sits behind the hero only, bleeding out to the screen edges and into the top margin.
        .background { DotField(paused: paused).padding(.horizontal, -20).padding(.top, -48).padding(.bottom, -24) }
    }

    /// The sticker key: the three verdicts every line will carry, slapped on one after another. Then they float a
    /// little, each on its own slow swell, and every few seconds one of them is lifted and slapped down again, in
    /// turn. It draws at 30 frames a second. With Reduce Motion, or while paused, they stay where they are.
    private var key: some View {
        TimelineView(.animation(minimumInterval: 1.0 / 30, paused: reduceMotion || paused)) { context in
            let t = reduceMotion ? 0 : context.date.timeIntervalSince(keyStart)
            HStack(alignment: .top, spacing: 12) {
                keyItem(.new, "Still charged", tilt: -8, delay: 0.12, motion: KeyMotion(index: 0, t: t))
                keyItem(.already, "Already recorded", tilt: 5, delay: 0.26, motion: KeyMotion(index: 1, t: t))
                keyItem(.worse, "Recorded smaller", tilt: -3, delay: 0.40, motion: KeyMotion(index: 2, t: t))
            }
        }
    }

    private func keyItem(_ kind: StickerKind, _ label: String, tilt: Double, delay: Double, motion: KeyMotion) -> some View {
        VStack(alignment: .leading, spacing: 12) {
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
