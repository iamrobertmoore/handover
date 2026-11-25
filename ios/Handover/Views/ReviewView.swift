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
            VStack(alignment: .leading, spacing: 16) {
                if let review = store.review {
                    content(review)
                } else if store.missing {
                    Text("No review has the code \(store.code). Check the code or the link.").foregroundStyle(Theme.stamp)
                } else {
                    Text("Opening the shared review").font(.footnote).foregroundStyle(Theme.device)
                }
                if let error = store.error {
                    Text(error).font(.footnote).foregroundStyle(Theme.stamp)
                }
            }
            .padding(.horizontal, 16).padding(.bottom, 32)
        }
        .background(Theme.paper.ignoresSafeArea())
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
            VStack(alignment: .leading, spacing: 12) {
                RoomHeading(text: room.room).padding(.top, 16)
                ForEach(room.lines) { LineRow(store: store, review: r, line: $0) }
            }
        }
        LedgerView(review: r)
    }

    private func header(_ r: SharedReview) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            FieldLabel(text: "Shared review, check-out of \(Format.day(r.checkOutDate))").padding(.top, 8)
            Text("\(Text("\(r.stillToDiscuss)").foregroundStyle(Theme.stamp)) of \(r.lines.count) new marks still to discuss")
                .font(.system(size: 30, weight: .semibold)).tracking(-0.6)
                .accessibilityIdentifier("title")
            Text(subtitle(r)).font(.subheadline).foregroundStyle(Theme.soft)
            let m = r.money
            if m.proposed > 0 {
                VStack(alignment: .leading, spacing: 4) {
                    Text("Proposed deductions \(Text(Format.pounds(m.proposed)).fontWeight(.semibold))")
                        .font(.body.monospacedDigit()).foregroundStyle(Theme.ink)
                    if m.alreadyRecorded > 0 {
                        Text("\(Text(Format.pounds(m.alreadyRecorded)).fontWeight(.semibold).strikethrough(true, color: Theme.pencil)) of it is for marks an earlier record already has")
                            .font(.subheadline.monospacedDigit()).foregroundStyle(Theme.soft)
                    }
                }
                .padding(.top, 4)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("moneySum")
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("You are the \(store.party.rawValue).")
                Text("Code \(Text(store.code).font(Theme.code))")
            }
            .font(.footnote).foregroundStyle(Theme.soft)
            .padding(.top, 4)
        }
    }

    private func subtitle(_ r: SharedReview) -> String {
        let struck = r.lines.count - r.stillToDiscuss
        var s = ""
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
        let live = store.deviceStatus.isReady && pending > 0
        VStack(alignment: .leading, spacing: 12) {
            switch store.deviceStatus {
            case .ready:
                Text("Apple on-device model ready. Checks stay on this iPhone: 0 characters sent.")
                    .font(.footnote.monospacedDigit()).foregroundStyle(Theme.device)
            case let .unavailable(why):
                Text(why).font(.footnote).foregroundStyle(Theme.soft)
                    .accessibilityIdentifier("deviceUnavailable")
            }
            Button {
                Task { await store.checkAll() }
            } label: {
                HStack {
                    if !store.checking.isEmpty { ProgressView().controlSize(.small) }
                    Text(pending == 0 ? "Every line checked on this iPhone" : "Check all on this iPhone (\(pending))")
                }
                .font(.subheadline.weight(.semibold).monospacedDigit())
                .padding(.horizontal, 16)
                .frame(minHeight: Theme.hit)
                .foregroundStyle(live ? Theme.device : Theme.pencil)
                .background(Capsule().fill(live ? Color.clear : Theme.paper))
                .overlay(Capsule().stroke(live ? Theme.device : Theme.rule))
                .contentShape(Capsule())
            }
            .buttonStyle(.plain)
            .disabled(!store.deviceStatus.isReady || pending == 0 || !store.checking.isEmpty)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Theme.cardRadius).fill(Theme.card))
        .overlay(RoundedRectangle(cornerRadius: Theme.cardRadius).stroke(Theme.rule))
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
                .font(.headline).foregroundStyle(review.bothSigned ? Theme.device : Theme.ink)
                .accessibilityIdentifier("signStatus")
            let m = review.money
            if m.proposed > 0 {
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(review.bothSigned ? "Deduction agreed" : "Agreed so far"): \(Text(Format.pounds(m.agreed)).fontWeight(.semibold)) of \(Format.pounds(m.proposed)) proposed")
                        .font(.body.monospacedDigit()).foregroundStyle(Theme.ink)
                    if m.dropped != 0 {
                        Text("\(Format.pounds(m.dropped)) dropped as already recorded")
                            .font(.subheadline.monospacedDigit()).foregroundStyle(Theme.soft)
                    }
                    if m.disputed != 0 {
                        Text("\(Format.pounds(m.disputed)) disputed, for the deposit scheme to decide")
                            .font(.subheadline.monospacedDigit()).foregroundStyle(Theme.soft)
                    }
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("moneyResult")
            }
            if disputed > 0 { Text("\(disputed) line\(disputed == 1 ? "" : "s") disputed.").font(.subheadline).foregroundStyle(Theme.stamp) }
            VStack(alignment: .leading, spacing: 8) {
                ForEach(Party.allCases) { p in
                    HStack(spacing: 8) {
                        Image(systemName: review.signature(p) == nil ? "circle" : "checkmark.circle.fill")
                            .foregroundStyle(review.signature(p) == nil ? Theme.pencil : Theme.device)
                        Text("\(p.title): \(review.signature(p).map { "signed on \($0.device == "iphone" ? "iPhone" : "Chrome"), \(Format.time($0.at))" } ?? "not signed")")
                            .font(.footnote).foregroundStyle(Theme.soft)
                    }
                }
            }
            if mine == nil {
                Button { store.sign() } label: {
                    Text("Sign as \(party.rawValue)").font(.body.weight(.semibold))
                        .padding(.horizontal, 24)
                        .frame(minHeight: Theme.hit)
                        .foregroundStyle(ready ? Theme.paper : Theme.pencil)
                        .background(Capsule().fill(ready ? Theme.ink : Theme.rule))
                }
                .buttonStyle(.plain)
                .disabled(!ready)
                .accessibilityIdentifier("sign")
                if !ready { Text("Agree or dispute every line first.").font(.footnote).foregroundStyle(Theme.soft) }
            } else if review.signature(party.other) == nil {
                Text("Waiting for the \(party.other.rawValue) to sign.").font(.footnote).foregroundStyle(Theme.soft)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: Theme.cardRadius).fill(Theme.card))
        .overlay(RoundedRectangle(cornerRadius: Theme.cardRadius).stroke(review.bothSigned ? Theme.device : Theme.rule, lineWidth: review.bothSigned ? 1.5 : 1))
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
