import SwiftUI

/// One claimed-new mark, as a row on the wall led by its sticker: the clerk's words, the first check, this iPhone's
/// double-check, and this party's view. Rows are separated by a 1pt rule, never boxed. The first time the review
/// loads, the rows rise in one after another and each sticker slaps on as its row arrives.
struct LineRow: View {
    let store: ReviewStore
    let review: SharedReview
    let line: SharedLine
    /// The row's place in the whole review, for the staggered entrance.
    var index = 0

    var body: some View {
        let party = store.party
        let mine = review.stance(line.key, party)
        let theirs = review.stance(line.key, party.other)
        let locked = review.bothSigned || review.signature(party) != nil
        HStack(alignment: .top, spacing: 14) {
            Sticker(kind: StickerKind(line.state), size: 44, delay: RiseIn.delay(index) + 0.1)
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 8) {
                        if let mark = line.mark {
                            Text(mark).font(.caption.weight(.bold)).foregroundStyle(Theme.ink)
                                .padding(.horizontal, 8).padding(.vertical, 2)
                                .background(Capsule().fill(Theme.wall3))
                                .overlay(Capsule().strokeBorder(Theme.rule))
                        }
                        Text(line.item).font(.footnote).foregroundStyle(Theme.ink2)
                    }
                    words
                }
                if let amount = line.amount, amount != 0 {
                    Text("Proposed deduction \(Format.pounds(amount, grouped: false))")
                        .font(.footnote.weight(.semibold).monospacedDigit())
                        .foregroundStyle(Theme.ink2)
                        .strikethrough(isAlready, color: Theme.green.opacity(0.6))
                        .accessibilityIdentifier("amount-\(line.key)")
                }
                evidence
                Readings(store: store, review: review, line: line)
                VStack(alignment: .leading, spacing: 8) {
                    Segmented(options: StanceWords.options(struck: isAlready), selected: mine, disabled: locked, idSuffix: line.key) { store.take(line, $0) }
                    Text(StanceWords.status(party.other, theirs, struck: isAlready))
                        .font(.footnote).foregroundStyle(Theme.ink3)
                }
                .padding(.top, 4)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.rule).frame(height: 1) }
        .modifier(RiseIn(index: index))
    }

    private var isAlready: Bool { if case .already = line.state { true } else { false } }

    @ViewBuilder private var words: some View {
        let big = Font.system(size: 20, weight: .bold)
        switch line.state {
        case .already:
            Text(line.words).font(.system(size: 20, weight: .semibold)).tracking(-0.2)
                .foregroundStyle(Theme.ink2).strikethrough(true, color: Theme.green.opacity(0.6))
        case .new, .look, .worse:
            Text(line.words).font(big).tracking(-0.2).foregroundStyle(Theme.ink)
        }
    }

    private func verdict(_ text: String, _ color: Color) -> some View {
        Text(text).font(.subheadline.weight(.heavy)).foregroundStyle(color)
    }

    /// The earlier record's words, hung from a bar in the verdict's colour.
    private func quote(_ text: String, _ bar: Color) -> some View {
        Text("\u{201C}\(text)\u{201D}").font(.system(size: 17, weight: .medium)).foregroundStyle(Theme.ink)
            .padding(.leading, 12)
            .overlay(alignment: .leading) { Capsule().fill(bar.opacity(0.7)).frame(width: 3) }
            .fixedSize(horizontal: false, vertical: true)
    }

    /// Where the earlier record is from, and where it was found: on the device of whoever shared the review, in the
    /// recorded run of the sample when the review was made from it, or, said plainly in blue, in the cloud with
    /// their consent.
    private func found(_ source: String, _ by: String) -> some View {
        let whose = Plain.whose(review.shared.by, store.party)
        return VStack(alignment: .leading, spacing: 2) {
            Text(source)
            if by == "cloud" {
                Text("Checked in the cloud, with \(whose) consent").foregroundStyle(Theme.blueInk)
            } else if review.isRecorded {
                Text("From the recorded run of the sample")
            } else {
                Text(review.shared.by == store.party.rawValue ? "Found on your device" : "Found on the \(review.shared.by)\u{2019}s device")
            }
        }
        .font(.footnote).foregroundStyle(Theme.ink2)
    }

    @ViewBuilder private var evidence: some View {
        switch line.state {
        case let .already(source, quote, by):
            VStack(alignment: .leading, spacing: 6) {
                verdict("Already recorded", Theme.greenInk)
                self.quote(quote, Theme.green)
                found(source, by)
            }
        case let .worse(source, quote, by, why):
            VStack(alignment: .leading, spacing: 6) {
                verdict("Recorded before, but smaller", Theme.yellowInk)
                self.quote(quote, Theme.yellow)
                found(source, by)
                Text(Plain.worse(why)).font(.footnote).foregroundStyle(Theme.ink).padding(.top, 4)
                    .accessibilityIdentifier("why-\(line.key)")
            }
        case let .new(reason, _):
            VStack(alignment: .leading, spacing: 6) {
                verdict("Not in any earlier record", Theme.redInk)
                Text(newReason(reason)).font(.footnote).foregroundStyle(Theme.ink2)
            }
        case let .look(reason):
            VStack(alignment: .leading, spacing: 6) {
                verdict("Needs a person to look", Theme.yellowInk)
                Text(Plain.reason(reason)).font(.footnote).foregroundStyle(Theme.ink2)
            }
        }
    }

    private func newReason(_ reason: String) -> String {
        if reason == "no earlier record for this item" { return "No earlier report covers this item." }
        if reason.hasPrefix("no earlier record mentions") { return "None of the \(line.earlier.count) earlier records for this item mentions a \(line.mark ?? "mark")." }
        return "Checked \(line.earlier.count) earlier records."
    }
}

/// The first check beside this iPhone's double-check, and the button that asks for the double-check.
private struct Readings: View {
    let store: ReviewStore
    let review: SharedReview
    let line: SharedLine

    var body: some View {
        let first = Plain.firstReading(line.state, whose: Plain.whose(review.shared.by, store.party))
        let second = review.secondOpinions[line.key]
        let busy = store.checking.contains(line.key)
        let ready = store.canCheckOnPhone(line)
        VStack(alignment: .leading, spacing: 8) {
            // Separated from the evidence above by a thin rule and space, not a box inside the row.
            Rectangle().fill(Theme.rule).frame(height: 1).padding(.bottom, 4)
            Text("\(Text("\(first.who): ").fontWeight(.bold).foregroundStyle(first.cloud ? Theme.blueInk : Theme.ink2))\(Text(first.verdict).fontWeight(.semibold).foregroundStyle(Theme.ink))")
                .font(.footnote)
            if let second {
                Text("\(Text("\(Plain.secondWho(second)): ").fontWeight(.bold).foregroundStyle(second.isCloud ? Theme.blueInk : Theme.ink2))\(Text(Plain.secondVerdict(second)).fontWeight(.semibold).foregroundStyle(Theme.ink))")
                    .font(.footnote)
                    .accessibilityIdentifier("second-\(line.key)")
                SourceBadge(text: Plain.ranOn(second, line: line), cloud: second.isCloud)
                    .accessibilityIdentifier("source-\(line.key)")
                if let quote = second.quote { Text("\u{201C}\(quote)\u{201D} (\(second.source ?? ""))").font(.footnote).foregroundStyle(Theme.ink2) }
                if second.verdict == "invalid" {
                    // A model error is not a reading: say so plainly, and never call it a disagreement.
                    Text(Plain.noAnswer(second)).font(.footnote).foregroundStyle(Theme.ink2)
                } else if let reason = second.reason {
                    Text(second.isWorse ? Plain.worse(reason) : Plain.reason(reason)).font(.footnote)
                        .foregroundStyle(second.isWorse ? Theme.yellowInk : Theme.ink2)
                }
                if second.verdict != "invalid", Plain.secondVerdict(second) != first.verdict, first.verdict != "could not read" {
                    Text("The two checks differ: worth talking through.").font(.footnote.weight(.bold)).foregroundStyle(Theme.yellowInk)
                }
            }
            if line.mark != nil {
                let cloudBusy = busy && store.cloudSending == line.key
                Button {
                    Task { await store.check(line) }
                } label: {
                    HStack(spacing: 8) {
                        if busy && !cloudBusy { ScanIndicator(size: 8) }
                        Text(busy && !cloudBusy ? "Double-checking on my iPhone" : second == nil ? "Double-check on my iPhone" : "Double-check again")
                    }
                    .font(.footnote.weight(.bold))
                    .padding(.horizontal, 16)
                    .frame(minHeight: Theme.hit - 8)
                    .secondaryCapsule(ready && !busy)
                    // A 36pt capsule with a 44pt hit target.
                    .padding(.vertical, 4)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressStyle())
                .disabled(!ready || busy)
                .accessibilityIdentifier("check-\(line.key)")
                if store.canAskCloud(line) || cloudBusy {
                    // Never sends by itself: it opens the consent sheet, which shows the exact words first.
                    Button {
                        store.askCloud(line)
                    } label: {
                        HStack(spacing: 8) {
                            if cloudBusy { ScanIndicator(size: 8) }
                            Text(cloudBusy ? "Asking Gemini in the cloud" : "Ask Gemini in the cloud")
                        }
                        .font(.footnote.weight(.bold))
                        .padding(.horizontal, 16)
                        .frame(minHeight: Theme.hit - 8)
                        .cloudCapsule(!busy)
                        .padding(.vertical, 4)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(PressStyle())
                    .disabled(busy)
                    .accessibilityIdentifier("askCloud-\(line.key)")
                    if !busy {
                        Text(store.deviceStatus.isReady
                             ? "Your iPhone gave no answer here. With your consent, Gemini in the cloud can read this line."
                             : "Apple\u{2019}s model is not available on this iPhone. With your consent, Gemini in the cloud can read this line.")
                            .font(.footnote).foregroundStyle(Theme.ink2)
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Where a double-check ran, as the SDK reported it: green for this iPhone, blue for the cloud.
private struct SourceBadge: View {
    let text: String
    let cloud: Bool

    var body: some View {
        let ink = cloud ? Theme.blueInk : Theme.greenInk
        Text(text).font(.caption.weight(.semibold)).foregroundStyle(ink)
            .lineLimit(1).minimumScaleFactor(0.8)
            .padding(.horizontal, 8).padding(.vertical, 2)
            .background(Capsule().fill(Theme.wall3))
            .overlay(Capsule().strokeBorder(ink.opacity(0.5)))
    }
}

/// The words on a line's Agree / Dispute control. On a struck line ("already recorded") agreeing drops the charge and
/// disputing keeps it; on any other line agreeing accepts the charge. The stored values stay "agree" and "dispute".
enum StanceWords {
    static func options(struck: Bool) -> [(Stance, String)] {
        struck ? [(.agree, "Agree: drop"), (.dispute, "Dispute: charge")] : [(.agree, "Agree: charge"), (.dispute, "Dispute")]
    }

    /// The other party's view in the same words, e.g. "landlord says drop" or "waiting for tenant".
    static func status(_ other: Party, _ stance: Stance?, struck: Bool) -> String {
        let who = other.rawValue
        switch stance {
        case nil: return "waiting for \(who)"
        case .agree: return "\(who) says \(struck ? "drop" : "charge")"
        case .dispute: return struck ? "\(who) says charge" : "\(who) disputes"
        }
    }
}

/// The check's reasons, in words a tenant or landlord would use. The verdicts here do not talk of models or code; the
/// one exception is the small badge saying where a double-check ran, and the ledger at the foot of the review is
/// where the full technical record lives.
enum Plain {
    static func reason(_ reason: String) -> String {
        if reason == "an earlier record may cover it" { return "An earlier record may cover it, but not clearly." }
        if reason.hasPrefix("the quote does not mention a") {
            let kind = reason.replacingOccurrences(of: #"^the quote does not mention an? "#, with: "", options: .regularExpression)
            return "The check pointed to an earlier record that does not mention \(kind), so that answer was set aside."
        }
        if reason.hasPrefix("the quoted words are not in") { return "The check quoted words that are not in any earlier record, so that answer was set aside." }
        if reason == "the on-device model could not read this note" { return "This note could not be read in time. Read the clerk\u{2019}s words above." }
        if reason.hasPrefix("no usable answer") || reason.hasPrefix("no answer within") { return "No clear answer came back in time." }
        if reason == "no earlier record for this item" { return "No earlier report covers this item." }
        if reason.hasPrefix("no earlier record mentions") { return "No earlier record uses a word for this kind of mark." }
        if reason.hasPrefix("a different place: "), !reason.contains("\n") {
            let place = String(reason.dropFirst("a different place: ".count))
            if !place.isEmpty { return "An earlier record has this kind of mark, but somewhere else: \(place). A person should look." }
        }
        return reason
    }

    /// "their" when the other party shared the review, "your" when this party did.
    static func whose(_ sharedBy: String, _ party: Party) -> String { sharedBy == party.rawValue ? "your" : "their" }

    static func firstReading(_ s: LineState, whose: String) -> (who: String, verdict: String, cloud: Bool) {
        switch s {
        case let .already(_, _, by): (who(by, whose), "already recorded", by == "cloud")
        case let .worse(_, _, by, _): (who(by, whose), smaller, by == "cloud")
        case let .new(_, by): (who(by, whose), "not recorded", by == "cloud")
        case let .look(reason): ("First check", reason == "the on-device model could not read this note" ? "could not read" : "unclear", false)
        }
    }

    /// Who made the first check. Anything that went to the cloud says so.
    private static func who(_ by: String, _ whose: String) -> String {
        by == "cloud" ? "First check, in the cloud with \(whose) consent" : "First check"
    }

    static let smaller = "recorded before, but smaller"

    /// Why a line stays open although an earlier record has the mark.
    static func worse(_ why: String) -> String { "Kept open because \(why), so the mark may have got worse." }

    /// The iPhone's verdict in the same words as the first check, so the two can be compared.
    static func secondVerdict(_ o: SecondOpinion) -> String { o.isWorse ? smaller : o.verdict }

    /// Where a double-check ran, from the `where` and `model` the SDK's response gave when it was written. A line
    /// settled by code asked no model, so it says so rather than naming one.
    static func ranOn(_ o: SecondOpinion, line: SharedLine) -> String {
        if o.isCloud {
            guard let model = o.model, !model.isEmpty else { return "Gemini in the cloud" }
            return "Gemini in the cloud (\(model))"
        }
        if !OnDeviceModel.needsModel(line) { return "Settled by code on this iPhone, no model asked" }
        return "Apple on-device model"
    }

    static func secondWho(_ o: SecondOpinion) -> String { o.isCloud ? "Gemini in the cloud, sent from this iPhone with your consent" : "Your iPhone" }

    /// A model error is not a reading: said plainly, and never called a disagreement.
    static func noAnswer(_ o: SecondOpinion) -> String {
        o.isCloud ? "Gemini in the cloud gave no answer for this mark, so there is no double-check yet."
            : "Your iPhone gave no answer for this mark, so there is no double-check yet."
    }
}
