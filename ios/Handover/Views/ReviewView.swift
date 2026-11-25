import SwiftUI

/// Screen 2: the shared review, live from Firestore. Lines grouped by room, each with Chrome's reading, the
/// iPhone's second reading, and this party's view. Sign once every line has a view.
struct ReviewView: View {
    @State private var store: ReviewStore
    @Environment(\.scenePhase) private var phase

    init(route: Route) {
        _store = State(initialValue: ReviewStore(code: route.code, party: route.party))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                if let review = store.review {
                    content(review)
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
        .background(Theme.wall.ignoresSafeArea())
        .navigationTitle(store.party == .tenant ? "Tenant" : "Landlord")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { store.start() }
        .onDisappear { store.stop() }
        .onChange(of: phase) { if phase == .active { store.refreshDeviceStatus() } }
    }

    @ViewBuilder private func content(_ r: SharedReview) -> some View {
        header(r)
        DevicePanel(store: store, review: r)
        SignaturesView(store: store, review: r)
        ForEach(r.rooms, id: \.room) { room in
            VStack(alignment: .leading, spacing: 0) {
                RoomHeading(text: room.room, kinds: room.lines.map { StickerKind($0.state) }).padding(.top, 28)
                ForEach(room.lines) { LineRow(store: store, review: r, line: $0) }
            }
        }
        LedgerView(review: r)
    }

    private func header(_ r: SharedReview) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("\(Text("\(r.stillToDiscuss)").foregroundStyle(Theme.redInk)) of \(r.lines.count) new marks still to discuss")
                .font(Theme.display(size: 36)).tracking(Theme.displayTracking(36))
                .foregroundStyle(Theme.ink)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.top, 8)
                .accessibilityIdentifier("title")
            Text(subtitle(r)).font(.subheadline).foregroundStyle(Theme.ink2)
            tally(r).padding(.top, 8)
            VStack(alignment: .leading, spacing: 4) {
                Text("You are the \(store.party.rawValue).")
                Text("Code \(Text(store.code).font(Theme.code))")
            }
            .font(.footnote).foregroundStyle(Theme.ink2)
        }
    }

    /// Where the deposit stands: the money, then the sticker counts, in one strip under a 2pt ink rule.
    private func tally(_ r: SharedReview) -> some View {
        let m = r.money
        let new = r.lines.filter { if case .new = $0.state { true } else { false } }.count
        let already = r.lines.filter { if case .already = $0.state { true } else { false } }.count
        let other = r.lines.count - new - already
        return VStack(alignment: .leading, spacing: 20) {
            if m.proposed > 0 {
                VStack(alignment: .leading, spacing: 8) {
                    // "Still claimed" sits above the figure so a narrow screen never strands "of" at a line end.
                    VStack(alignment: .leading, spacing: 0) {
                        Text("Still claimed")
                        Text("\(Text(Format.pounds(m.proposed - m.alreadyRecorded)).font(Theme.display(size: 48).monospacedDigit()).tracking(Theme.displayTracking(48))) of \(Format.pounds(m.proposed)) proposed")
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .font(.system(size: 19, weight: .semibold).monospacedDigit()).foregroundStyle(Theme.ink)
                    if m.alreadyRecorded > 0 {
                        Text("\(Text(Format.pounds(m.alreadyRecorded)).fontWeight(.semibold).strikethrough(true, color: Theme.green.opacity(0.6))) of it is for marks an earlier record already has")
                            .font(.subheadline.monospacedDigit()).foregroundStyle(Theme.ink2)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("moneySum")
            }
            VStack(alignment: .leading, spacing: 12) {
                count(.new, new, "still charged")
                count(.already, already, "already recorded")
                count(.worse, other, "smaller before or to look at")
            }
        }
        .padding(.vertical, 20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .top) { Rectangle().fill(Theme.ink).frame(height: 2) }
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.rule).frame(height: 1) }
    }

    private func count(_ kind: StickerKind, _ n: Int, _ label: String) -> some View {
        HStack(spacing: 12) {
            Sticker(kind: kind, size: 28)
            Text("\(n)").font(Theme.display(size: 28).monospacedDigit()).tracking(Theme.displayTracking(28)).foregroundStyle(Theme.ink)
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
        return s + "Shared by the \(r.shared.by): \(r.shared.chars) characters of report text, no photos."
    }
}

/// What this iPhone's own model can do here, and the button that runs it on every line.
private struct DevicePanel: View {
    let store: ReviewStore
    let review: SharedReview

    var body: some View {
        let pending = review.lines.filter { $0.mark != nil && review.secondOpinions[$0.key] == nil }.count
        let live = store.deviceStatus.isReady && pending > 0 && store.checking.isEmpty
        VStack(alignment: .leading, spacing: 12) {
            switch store.deviceStatus {
            case .ready:
                Text("Apple on-device model ready. Checks stay on this iPhone: 0 characters sent.")
                    .font(.footnote.weight(.semibold).monospacedDigit()).foregroundStyle(Theme.ink)
            case let .unavailable(why):
                Text(why).font(.footnote).foregroundStyle(Theme.ink2)
                    .accessibilityIdentifier("deviceUnavailable")
            }
            Button {
                Task { await store.checkAll() }
            } label: {
                HStack(spacing: 8) {
                    if !store.checking.isEmpty { ProgressView().controlSize(.small).tint(Theme.ink3) }
                    Text(pending == 0 ? "Every line checked on this iPhone" : "Check all on this iPhone (\(pending))")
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
        .background(RoundedRectangle(cornerRadius: Theme.cardRadius).fill(Theme.wall2))
    }
}

private struct SignaturesView: View {
    let store: ReviewStore
    let review: SharedReview

    var body: some View {
        let party = store.party
        let mine = review.signature(party)
        let ready = review.canSign(party)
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
            if disputed > 0 { Text("\(disputed) line\(disputed == 1 ? "" : "s") disputed.").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.redInk) }
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Party.allCases) { p in
                    HStack(spacing: 8) {
                        Image(systemName: review.signature(p) == nil ? "circle" : "checkmark.circle.fill")
                            .foregroundStyle(review.signature(p) == nil ? Theme.ink3 : Theme.green)
                        Text("\(p.title): \(review.signature(p).map { "signed on \($0.device == "iphone" ? "iPhone" : "Chrome"), \(Format.time($0.at))" } ?? "not signed")")
                            .font(.footnote).foregroundStyle(Theme.ink2)
                    }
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
        .background(RoundedRectangle(cornerRadius: Theme.cardRadius).fill(review.bothSigned ? Theme.greenWash : Theme.wall2))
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
