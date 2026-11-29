import SwiftUI

/// Screen 2: the shared review, live from Firestore. Lines grouped by room, each with the first check (made where the
/// review was shared), this iPhone's double-check, and this party's view. Sign once every line has a view.
struct ReviewView: View {
    @State private var store: ReviewStore
    @Environment(\.scenePhase) private var phase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    /// Goes up by one each time the count still to discuss changes, which swells its red number once.
    @State private var beat = 0.0

    init(route: Route) {
        _store = State(initialValue: ReviewStore(code: route.code, party: route.party))
    }

    var body: some View {
        ScrollViewReader { proxy in
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                if let review = store.review {
                    content(review, proxy)
                } else if store.missing {
                    Text("No review has the code \(store.code). Check the code or the link.").fontWeight(.semibold).foregroundStyle(Theme.redInk)
                } else {
                    Text("Opening the shared review").font(.footnote.weight(.semibold)).foregroundStyle(Theme.ink2)
                }
                if let error = store.error {
                    Text(error).font(.footnote.weight(.semibold)).foregroundStyle(Theme.redInk)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 32)
        }
        }
        .background(Theme.wall.ignoresSafeArea())
        .navigationTitle(store.party == .tenant ? "Tenant" : "Landlord")
        .navigationBarTitleDisplayMode(.inline)
        // The logo stands in for the title in the bar; the party is said in the header below it.
        .toolbar {
            ToolbarItem(placement: .principal) { Logo(markSize: 22, textSize: 17) }
        }
        .toolbarBackground(Theme.wall, for: .navigationBar)
        .preferredColorScheme(.dark)
        .onAppear { store.start() }
        .onDisappear { store.stop() }
        .onChange(of: phase) { if phase == .active { store.refreshDeviceStatus() } }
        // Swiping the sheet away is the same as "Keep it on this iPhone": nothing is sent.
        .sheet(item: Binding(get: { store.cloudRequest }, set: { if $0 == nil { store.keepOnPhone() } })) { request in
            CloudConsentSheet(request: request, party: store.party, deviceReady: store.deviceStatus.isReady,
                              onKeep: { store.keepOnPhone() },
                              onSend: {
                                  guard let line = store.review?.lines.first(where: { $0.key == request.lineKey }) else { store.keepOnPhone(); return }
                                  switch request.purpose {
                                  case .doubleCheck: Task { await store.sendToCloud(line) }
                                  case .writeCase: Task { await store.sendCaseToCloud(line) }
                                  }
                              })
        }
    }

    @ViewBuilder private func content(_ r: SharedReview, _ proxy: ScrollViewProxy) -> some View {
        header(r)
        DevicePanel(store: store, review: r)
        SignaturesView(store: store, review: r).id(Self.signID)
        // Each row's place in the whole review, so the rows rise in one stagger from top to bottom.
        let order = Dictionary(r.rooms.flatMap(\.lines).enumerated().map { ($1.key, $0) }, uniquingKeysWith: { a, _ in a })
        ForEach(r.rooms, id: \.room) { room in
            VStack(alignment: .leading, spacing: 0) {
                RoomHeading(text: room.room, kinds: room.lines.map { StickerKind($0.state) }).padding(.top, 28)
                ForEach(room.lines) { LineRow(store: store, review: r, line: $0, index: order[$0.key] ?? 0).id($0.key) }
            }
        }
        SignEnd(store: store, review: r) { id in
            if reduceMotion { proxy.scrollTo(id, anchor: .top) } else { withAnimation(.easeOut(duration: 0.5)) { proxy.scrollTo(id, anchor: .top) } }
        }
        .padding(.top, 12)
        LedgerView(review: r)
    }

    static let signID = "sign"


    private func header(_ r: SharedReview) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("\(Text("\(r.stillToDiscuss)").foregroundStyle(Theme.redInk).customAttribute(PulseRun())) of \(r.lines.count) new marks still to discuss")
                .font(Theme.display(size: 36)).tracking(Theme.displayTracking(36))
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)
                .textRenderer(PulseRenderer(beat: beat))
                .rollingNumber(Double(r.stillToDiscuss), reduceMotion: reduceMotion)
                .onChange(of: r.stillToDiscuss) {
                    guard !reduceMotion else { return }
                    withAnimation(.easeOut(duration: 0.5)) { beat += 1 }
                }
                .padding(.top, 8)
                .accessibilityIdentifier("title")
            Text(subtitle(r)).font(.subheadline).foregroundStyle(Theme.ink2)
            tally(r).padding(.top, 8)
            VStack(alignment: .leading, spacing: 4) {
                Text("You are the \(Text(store.party.rawValue).fontWeight(.bold).foregroundStyle(Theme.ink)).")
                Text("Code \(Text(store.code).font(Theme.code))")
            }
            .font(.footnote).foregroundStyle(Theme.ink2)
        }
    }

    /// Where the deposit stands: the money, then the sticker counts, in one raised strip with a glass edge.
    private func tally(_ r: SharedReview) -> some View {
        let m = r.money
        let new = r.lines.filter { if case .new = $0.state { true } else { false } }.count
        let already = r.lines.filter { if case .already = $0.state { true } else { false } }.count
        let worse = r.lines.filter { if case .worse = $0.state { true } else { false } }.count
        let look = r.lines.filter { if case .look = $0.state { true } else { false } }.count
        return VStack(alignment: .leading, spacing: 20) {
            if m.proposed > 0 {
                VStack(alignment: .leading, spacing: 8) {
                    // "Still claimed" sits above the figure so a narrow screen never strands "of" at a line end.
                    VStack(alignment: .leading, spacing: 0) {
                        Text("Still claimed")
                        Text("\(Text(Format.pounds(m.proposed - m.alreadyRecorded)).font(Theme.display(size: 48).monospacedDigit()).tracking(Theme.displayTracking(48))) of \(Format.pounds(m.proposed)) proposed")
                            .fixedSize(horizontal: false, vertical: true)
                            .rollingNumber(m.proposed - m.alreadyRecorded, reduceMotion: reduceMotion)
                    }
                    .font(.system(size: 19, weight: .semibold).monospacedDigit()).foregroundStyle(Theme.ink)
                    if m.alreadyRecorded > 0 {
                        Text("\(Text(Format.pounds(m.alreadyRecorded)).fontWeight(.semibold)) of it is for marks an earlier record already has")
                            .font(.subheadline.monospacedDigit()).foregroundStyle(Theme.ink2)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("moneySum")
            }
            VStack(alignment: .leading, spacing: 12) {
                count(.new, new, "still charged")
                count(.already, already, "already recorded")
                count(.worse, worse, "recorded smaller")
                count(.look, look, "to look at")
            }
        }
        .padding(20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .raisedPanel()
    }

    private func count(_ kind: StickerKind, _ n: Int, _ label: String) -> some View {
        HStack(spacing: 12) {
            Sticker(kind: kind, size: 28)
            Text("\(n)").font(Theme.display(size: 28).monospacedDigit()).tracking(Theme.displayTracking(28)).foregroundStyle(Theme.ink)
                .rollingNumber(Double(n), reduceMotion: reduceMotion)
                .frame(minWidth: 22, alignment: .leading)
            Text(label).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink2)
        }
        .accessibilityElement(children: .combine)
    }

    private func subtitle(_ r: SharedReview) -> String {
        let struck = r.lines.count - r.stillToDiscuss
        var s = "Shared review of the check-out of \(Format.day(r.checkOutDate)). "
        if struck > 0 { s += "\(struck) \(struck == 1 ? "was" : "were") already written down in an earlier record. " }
        if !r.checkedAgainst.isEmpty { s += "Checked against \(r.checkedAgainst.joined(separator: " and ")). " }
        s += "Shared by the \(r.shared.by). Text only, no photos."
        if r.isRecorded { s += " Made from the recorded run of the sample flat." }
        return s
    }
}

/// Whether this iPhone can double-check the marks itself, and the button that does it for every line.
private struct DevicePanel: View {
    let store: ReviewStore
    let review: SharedReview
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let pending = review.lines.filter { $0.mark != nil && review.secondOpinions[$0.key] == nil }.count
        let live = store.deviceStatus.isReady && pending > 0 && store.checking.isEmpty
        VStack(alignment: .leading, spacing: 12) {
            switch store.deviceStatus {
            case .ready:
                Text("Your iPhone can double-check every mark itself. The double-check never leaves your phone.")
                    .font(.footnote.weight(.semibold)).foregroundStyle(Theme.ink)
            case let .unavailable(why):
                Text(Self.plain(why)).font(.footnote).foregroundStyle(Theme.ink2)
                    .accessibilityIdentifier("deviceUnavailable")
            }
            Button {
                Task { await store.checkAll() }
            } label: {
                HStack(spacing: 8) {
                    if !store.checking.isEmpty { ScanIndicator(size: 10) }
                    Text(pending == 0 ? "Every mark double-checked" : store.checking.isEmpty ? "Double-check all \(pending)" : "Double-checking, \(pending) to go")
                        .rollingNumber(Double(pending), reduceMotion: reduceMotion)
                }
                .font(.subheadline.weight(.bold).monospacedDigit())
                .padding(.horizontal, 20)
                .frame(minHeight: Theme.hit)
                .primaryCapsule(live)
            }
            .buttonStyle(PressStyle())
            .disabled(!store.deviceStatus.isReady || pending == 0 || !store.checking.isEmpty)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .raisedPanel()
    }

    /// Why this iPhone cannot double-check or write a case itself, in the words of someone holding it. Said once here,
    /// for the whole review; each line only says what its cloud button would send.
    private static func plain(_ why: String) -> String {
        let cloud = " Until then, where a line needs a model (a double-check, or a sentence for your case), you can ask Gemini in the cloud "
            + "with your consent: you see the exact words first."
        if why.contains("Apple Intelligence") { return "To double-check on this iPhone, turn on Apple Intelligence in Settings." + cloud }
        if why.contains("downloading") { return "Apple Intelligence is still downloading on this iPhone. You can double-check once it has finished." + cloud }
        return "Apple\u{2019}s model is not available on this iPhone, so it cannot double-check marks or write your case itself. The first "
            + "check is still here for every mark. Where a line needs a model, you can ask Gemini in the cloud with your consent: you see "
            + "the exact words first."
    }
}

/// The end of the list: after the last line, the party can sign without scrolling back up, or go to a line still
/// waiting for their view. Signing here takes them up to the signing box, which shows the result.
private struct SignEnd: View {
    let store: ReviewStore
    let review: SharedReview
    let go: (String) -> Void

    var body: some View {
        let party = store.party
        if review.signature(party) == nil {
            let waiting = review.waiting(party)
            VStack(alignment: .leading, spacing: 12) {
                if let first = waiting.first {
                    Text("\(waiting.count) line\(waiting.count == 1 ? "" : "s") still need\(waiting.count == 1 ? "s" : "") your view")
                        .font(.system(size: 20, weight: .heavy)).tracking(-0.4).foregroundStyle(Theme.ink)
                    Button { go(first.key) } label: {
                        Text(waiting.count == 1 ? "Go to it" : "Go to the first one").font(.body.weight(.bold))
                            .padding(.horizontal, 24)
                            .frame(minHeight: Theme.hit)
                            .primaryCapsule(true)
                    }
                    .buttonStyle(PressStyle())
                    .accessibilityIdentifier("goToWaiting")
                    Text("Agree or dispute each one, then sign here.").font(.footnote).foregroundStyle(Theme.ink2)
                } else {
                    Text("Every line has your view")
                        .font(.system(size: 20, weight: .heavy)).tracking(-0.4).foregroundStyle(Theme.ink)
                    Button {
                        store.sign()
                        go(ReviewView.signID)
                    } label: {
                        Text("Sign as \(party.rawValue)").font(.body.weight(.bold))
                            .padding(.horizontal, 24)
                            .frame(minHeight: Theme.hit)
                            .primaryCapsule(true)
                    }
                    .buttonStyle(PressStyle())
                    .accessibilityIdentifier("signAtEnd")
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .raisedPanel()
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("signEnd")
        }
    }
}

/// The signing box. Each signature that lands ticks its circle with a spring and a success haptic, and when both
/// are in the box turns green with a small spring.
private struct SignaturesView: View {
    let store: ReviewStore
    let review: SharedReview
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private struct Pop {
        var scale = 1.0
        var tilt = 0.0
    }

    var body: some View {
        let party = store.party
        let mine = review.signature(party)
        let ready = review.canSign(party)
        let signed = Party.allCases.filter { review.signature($0) != nil }.count
        let disputed = review.lines.filter { l in Party.allCases.contains { review.stance(l.key, $0) == .dispute } }.count
        VStack(alignment: .leading, spacing: 12) {
            Text(review.bothSigned ? "Signed by both parties. This review is closed." : "Sign when every line has your view")
                .font(.system(size: 20, weight: .heavy)).tracking(-0.4)
                .foregroundStyle(review.bothSigned ? Theme.greenInk : Theme.ink)
                .accessibilityIdentifier("signStatus")
            let m = review.money
            if m.proposed > 0 {
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(review.bothSigned ? "Deduction agreed" : "Agreed so far"): \(Text(Format.pounds(m.agreed)).fontWeight(.heavy)) of \(Format.pounds(m.proposed)) proposed")
                        .font(.body.weight(.semibold).monospacedDigit()).foregroundStyle(Theme.ink)
                        .rollingNumber(m.agreed, reduceMotion: reduceMotion)
                    if m.dropped != 0 {
                        Text("\(Format.pounds(m.dropped)) dropped as already recorded")
                            .font(.subheadline.monospacedDigit()).foregroundStyle(Theme.ink2)
                    }
                    if m.disputed != 0 {
                        Text("\(Format.pounds(m.disputed)) disputed, for the deposit scheme to decide")
                            .font(.subheadline.monospacedDigit()).foregroundStyle(Theme.ink2)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("moneyResult")
            }
            if let d = review.depositSplit {
                // Where the deposit goes once both have signed; before that, where it would go on the views so far.
                // Disputed money and money without both views yet are said apart, as the web app does: undecided is not disputed.
                let held = (d.disputed != 0 ? ", \(Format.pounds(d.disputed)) disputed, for the deposit scheme" : "")
                    + (d.open != 0 ? ", \(Format.pounds(d.open)) not yet agreed" : "")
                Text("Deposit \(Format.pounds(d.deposit)): \(Text(Format.pounds(d.toTenant)).fontWeight(.heavy).foregroundStyle(Theme.greenInk)) \(review.bothSigned ? "back" : "would go back") to the tenant, \(Format.pounds(d.toLandlord)) to the landlord\(held).")
                    .font(.subheadline.weight(.semibold).monospacedDigit()).foregroundStyle(Theme.ink)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("depositSplit")
            }
            if disputed > 0 { Text("\(disputed) line\(disputed == 1 ? "" : "s") disputed.").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.redInk) }
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Party.allCases) { p in
                    VStack(alignment: .leading, spacing: 2) {
                        HStack(spacing: 8) {
                            Image(systemName: review.signature(p) == nil ? "circle" : "checkmark.circle.fill")
                                .foregroundStyle(review.signature(p) == nil ? Theme.ink3 : Theme.green)
                                .contentTransition(reduceMotion ? .identity : .symbolEffect(.replace))
                                .animation(reduceMotion ? nil : .spring(response: 0.35, dampingFraction: 0.6), value: review.signature(p) == nil)
                            Text("\(p.title): \(review.signature(p).map { "signed on \($0.device == "iphone" ? "iPhone" : "the web"), \(Format.time($0.at))" } ?? "not signed")")
                                .font(.footnote).foregroundStyle(Theme.ink2)
                        }
                        if review.signature(p) != nil { check(p).padding(.leading, 28) }
                    }
                }
                if signed > 0 {
                    Link(destination: URL(string: "https://gethandover.vercel.app/verify/\(store.code)")!) {
                        Text("Check it on the web").font(.footnote.weight(.semibold)).underline().foregroundStyle(Theme.ink)
                            .frame(minHeight: Theme.hit, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .accessibilityIdentifier("verifyOnWeb")
                }
            }
            if mine == nil {
                Button { store.sign() } label: {
                    Text("Sign as \(party.rawValue)").font(.body.weight(.bold))
                        .padding(.horizontal, 24)
                        .frame(minHeight: Theme.hit)
                        .primaryCapsule(ready)
                }
                .buttonStyle(PressStyle())
                .disabled(!ready)
                .accessibilityIdentifier("sign")
                if !ready { Text("Agree or dispute every line first.").font(.footnote).foregroundStyle(Theme.ink2) }
            } else if review.signature(party.other) == nil {
                Text("Waiting for the \(party.other.rawValue) to sign.").font(.footnote).foregroundStyle(Theme.ink2)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .raisedPanel(review.bothSigned ? Theme.greenWash : Theme.wall2)
        .animation(reduceMotion ? nil : .spring(response: 0.45, dampingFraction: 0.7), value: review.bothSigned)
        .keyframeAnimator(initialValue: Pop(), trigger: reduceMotion ? 0 : signed) { box, pop in
            box.scaleEffect(pop.scale).rotation3DEffect(.degrees(pop.tilt), axis: (x: 1, y: 0, z: 0), perspective: 0.5)
        } keyframes: { _ in
            KeyframeTrack(\.scale) {
                SpringKeyframe(1.025, duration: 0.16, spring: .snappy)
                SpringKeyframe(1, duration: 0.5, spring: .bouncy)
            }
            KeyframeTrack(\.tilt) {
                SpringKeyframe(-8, duration: 0.16, spring: .snappy)
                SpringKeyframe(0, duration: 0.5, spring: .bouncy)
            }
        }
        .sensoryFeedback(.success, trigger: signed) { old, new in new > old }
    }

    /// Whether a party's signature still matches the review as it stands, checked here on the phone.
    private func check(_ p: Party) -> some View {
        let verdict = Statement.verify(review, code: store.code, party: p, signature: review.signature(p))
        return Group {
            switch verdict {
            case let .ok(fingerprint, _):
                Text("Signature checked \u{00B7} key \(fingerprint)").foregroundStyle(Theme.greenInk)
            case let .failed(reason):
                Text(reason.prefix(1).uppercased() + reason.dropFirst() + ".").foregroundStyle(Theme.ink2)
            }
        }
        .font(.footnote)
        .fixedSize(horizontal: false, vertical: true)
        .accessibilityIdentifier("signatureCheck-\(p.rawValue)")
    }
}

enum Format {
    static func day(_ iso: String?) -> String {
        guard let iso, let d = DateFormatter.ymd.date(from: iso) else { return "unknown date" }
        return d.formatted(.dateTime.day().month(.abbreviated).year().locale(Locale(identifier: "en_GB")))
    }

    static func time(_ iso: String) -> String {
        guard let d = Clock.date(iso) else { return iso }
        return d.formatted(.dateTime.day().month(.abbreviated).hour().minute().locale(Locale(identifier: "en_GB")))
    }

    /// Pounds as the web app prints them: grouped like toLocaleString('en-GB') in the totals, plain like a
    /// JavaScript number on a line.
    static func pounds(_ n: Double, grouped: Bool = true) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "en_GB")
        f.numberStyle = .decimal
        f.usesGroupingSeparator = grouped
        f.minimumFractionDigits = 0
        f.maximumFractionDigits = grouped ? 3 : 15
        return "\u{00A3}" + (f.string(from: NSNumber(value: n)) ?? String(n))
    }

    static func seconds(_ ms: Int) -> String { String(format: "%.1f s", Double(ms) / 1000) }
}

extension DateFormatter {
    static let ymd: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f
    }()
}
