import SwiftUI

/// One claimed-new mark, as a row on the wall led by its sticker: the clerk's words, what Chrome found, what this
/// iPhone found, and this party's view. Rows are separated by a 1pt rule, never boxed.
struct LineRow: View {
    let store: ReviewStore
    let review: SharedReview
    let line: SharedLine

    var body: some View {
        let party = store.party
        let mine = review.stance(line.key, party)
        let theirs = review.stance(line.key, party.other)
        let locked = review.bothSigned || review.signature(party) != nil
        HStack(alignment: .top, spacing: 14) {
            Sticker(kind: StickerKind(line.state), size: 44)
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    HStack(spacing: 8) {
                        if let mark = line.mark {
                            Text(mark).font(.caption.weight(.bold)).foregroundStyle(Theme.ink)
                                .padding(.horizontal, 8).padding(.vertical, 2)
                                .background(Capsule().fill(Theme.wall2))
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
                    Segmented(options: [(Stance.agree, "Agree"), (Stance.dispute, "Dispute")], selected: mine, disabled: locked, idSuffix: line.key) { store.take(line, $0) }
                    Text(theirs.map { "\(party.other.rawValue) \($0 == .agree ? "agrees" : "disputes")" } ?? "waiting for \(party.other.rawValue)")
                        .font(.footnote).foregroundStyle(Theme.ink3)
                }
                .padding(.top, 4)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.vertical, 20)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.rule).frame(height: 1) }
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

    private func quote(_ text: String) -> some View {
        Text("\u{201C}\(text)\u{201D}").font(.system(size: 17, weight: .medium)).foregroundStyle(Theme.ink)
            .padding(.leading, 12)
            .overlay(alignment: .leading) { Rectangle().fill(Theme.wall3).frame(width: 3) }
            .fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder private var evidence: some View {
        switch line.state {
        case let .already(source, quote, _):
            VStack(alignment: .leading, spacing: 6) {
                verdict("Already recorded", Theme.greenInk)
                self.quote(quote)
                Text(source).font(.footnote).foregroundStyle(Theme.ink2)
            }
        case let .worse(source, quote, _, why):
            VStack(alignment: .leading, spacing: 6) {
                verdict("Recorded before, but smaller", Theme.yellowInk)
                self.quote(quote)
                Text(source).font(.footnote).foregroundStyle(Theme.ink2)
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

/// Chrome's reading beside this iPhone's, and the button that asks for the iPhone's.
private struct Readings: View {
    let store: ReviewStore
    let review: SharedReview
    let line: SharedLine

    var body: some View {
        let first = Plain.firstReading(line.state)
        let second = review.secondOpinions[line.key]
        let busy = store.checking.contains(line.key)
        let ready = store.deviceStatus.isReady
        VStack(alignment: .leading, spacing: 8) {
            // Separated from the evidence above by a thin rule and space, not a box inside the row.
            Rectangle().fill(Theme.rule).frame(height: 1).padding(.bottom, 4)
            Text("\(Text("\(first.who): ").fontWeight(.bold).foregroundStyle(first.cloud ? Theme.blueInk : Theme.ink2))\(Text(first.verdict).fontWeight(.semibold).foregroundStyle(Theme.ink))")
                .font(.footnote)
            if let second {
                Text("\(Text("\(Plain.secondWho(second)): ").fontWeight(.bold).foregroundStyle(Theme.ink2))\(Text(Plain.secondVerdict(second)).fontWeight(.semibold).foregroundStyle(Theme.ink))")
                    .font(.footnote)
                    .accessibilityIdentifier("second-\(line.key)")
                if let quote = second.quote { Text("\u{201C}\(quote)\u{201D} (\(second.source ?? ""))").font(.footnote).foregroundStyle(Theme.ink2) }
                if second.verdict == "invalid" {
                    // A model error is not a reading: say so plainly, and never call it a disagreement.
                    Text("The iPhone's model gave no answer for this line, so there is no second reading yet.").font(.footnote).foregroundStyle(Theme.ink2)
                } else if let reason = second.reason {
                    Text(second.isWorse ? Plain.worse(reason) : Plain.reason(reason)).font(.footnote)
                        .foregroundStyle(second.isWorse ? Theme.yellowInk : Theme.ink2)
                }
                if second.verdict != "invalid", Plain.secondVerdict(second) != first.verdict, first.verdict != "could not read" {
                    Text("The two readings differ: worth talking through.").font(.footnote.weight(.bold)).foregroundStyle(Theme.yellowInk)
                }
            }
            if line.mark != nil {
                Button {
                    Task { await store.check(line) }
                } label: {
                    HStack(spacing: 8) {
                        if busy { ProgressView().controlSize(.mini).tint(Theme.ink3) }
                        Text(busy ? "Checking on this iPhone" : second == nil ? "Check on this iPhone" : "Check again on this iPhone")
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
                .disabled(!store.deviceStatus.isReady || busy)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// The code's reasons, in words a tenant or landlord would use (the same wording as the web app).
enum Plain {
    static func reason(_ reason: String) -> String {
        if reason == "an earlier record may cover it" { return "An earlier record may cover it, but not clearly." }
        if reason.hasPrefix("the quote does not mention a") {
            let kind = reason.replacingOccurrences(of: #"^the quote does not mention an? "#, with: "", options: .regularExpression)
            return "The model pointed to an earlier record that does not mention \(kind), so its answer was set aside."
        }
        if reason.hasPrefix("the quoted words are not in") { return "The model quoted words that are not in any earlier record, so its answer was set aside." }
        if reason == "the on-device model could not read this note" { return "The on-device model could not read this note in time. Read the clerk\u{2019}s words above." }
        if reason.hasPrefix("no usable answer") || reason.hasPrefix("no answer within") { return "The on-device model gave no usable answer in time." }
        if reason == "no earlier record for this item" { return "No earlier report covers this item, so code settled it without a model." }
        if reason.hasPrefix("no earlier record mentions") { return "No earlier record uses a word for this kind of mark, so code settled it without a model." }
        return reason
    }

    static func firstReading(_ s: LineState) -> (who: String, verdict: String, cloud: Bool) {
        switch s {
        case let .already(_, _, by): (who(by), "already recorded", by == "cloud")
        case let .worse(_, _, by, _): (who(by), smaller, by == "cloud")
        case let .new(_, by): (who(by), "not recorded", by == "cloud")
        case let .look(reason): ("Chrome (Gemini Nano)", reason == "the on-device model could not read this note" ? "could not read" : "unclear", false)
        }
    }

    private static func who(_ by: String) -> String {
        switch by {
        case "cloud": "Gemini in the cloud, with consent"
        case "code": "Chrome (code, no model needed)"
        default: "Chrome (Gemini Nano)"
        }
    }

    static let smaller = "recorded before, but smaller"

    /// Why code kept a line open although an earlier record has the mark (the web app's wording).
    static func worse(_ why: String) -> String { "Code kept this line open: \(why), so the mark may have got worse." }

    /// The iPhone's verdict in the same words as the first reading, so the two can be compared.
    static func secondVerdict(_ o: SecondOpinion) -> String { o.isWorse ? smaller : o.verdict }

    static func secondWho(_ o: SecondOpinion) -> String {
        let byCode = o.ms == 0 && (o.reason?.hasPrefix("no earlier record") ?? false)
        return byCode ? "iPhone (code, no model needed)" : "iPhone (\(OnDeviceModel.label))"
    }
}
