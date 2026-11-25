import SwiftUI

/// One claimed-new mark: the clerk's words, what Chrome found, what this iPhone found, and this party's view.
struct LineRow: View {
    let store: ReviewStore
    let review: SharedReview
    let line: SharedLine

    var body: some View {
        let party = store.party
        let mine = review.stance(line.key, party)
        let theirs = review.stance(line.key, party.other)
        let locked = review.bothSigned || review.signature(party) != nil
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                if let mark = line.mark {
                    Text(mark).font(Theme.mono).padding(.horizontal, 8).padding(.vertical, 1)
                        .overlay(Capsule().stroke(Theme.rule))
                }
                Text(line.item).font(.footnote).foregroundStyle(Theme.soft)
            }
            words
            if let amount = line.amount, amount != 0 {
                Text("Proposed deduction \(Format.pounds(amount, grouped: false))")
                    .font(Theme.mono)
                    .foregroundStyle(isAlready ? Theme.pencil : Theme.soft)
                    .strikethrough(isAlready, color: Theme.pencil)
                    .accessibilityIdentifier("amount-\(line.key)")
            }
            evidence
            Readings(store: store, review: review, line: line)
            HStack(alignment: .center) {
                Segmented(options: [(Stance.agree, "Agree"), (Stance.dispute, "Dispute")], selected: mine, disabled: locked, idSuffix: line.key) { store.take(line, $0) }
                Spacer()
                Text(theirs.map { "\(party.other.rawValue) \($0 == .agree ? "agrees" : "disputes")" } ?? "waiting for \(party.other.rawValue)")
                    .font(Theme.mono).foregroundStyle(Theme.pencil)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14).fill(isAlready ? Theme.card.opacity(0.45) : Theme.card))
        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Theme.rule))
        .overlay(alignment: .leading) {
            if let edge { UnevenRoundedRectangle(topLeadingRadius: 14, bottomLeadingRadius: 14).fill(edge).frame(width: 3) }
        }
    }

    private var isAlready: Bool { if case .already = line.state { true } else { false } }

    private var edge: Color? {
        switch line.state {
        case .new: Theme.stamp
        case .look, .worse: Theme.consent
        case .already: nil
        }
    }

    @ViewBuilder private var words: some View {
        switch line.state {
        case .already:
            Text(line.words).font(.body).foregroundStyle(Theme.pencil).strikethrough(true, color: Theme.pencil)
        case .new:
            Text(line.words).font(.body.weight(.semibold)).foregroundStyle(Theme.stamp)
        case .look, .worse:
            Text(line.words).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
        }
    }

    @ViewBuilder private var evidence: some View {
        switch line.state {
        case let .already(source, quote, _):
            VStack(alignment: .leading, spacing: 4) {
                Text("Already recorded").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.soft)
                Text("\u{201C}\(quote)\u{201D}").font(.subheadline).padding(.leading, 10)
                    .overlay(alignment: .leading) { Rectangle().fill(Theme.pencil).frame(width: 2) }
                Text(source).font(.footnote).foregroundStyle(Theme.soft)
            }
        case let .worse(source, quote, _, why):
            VStack(alignment: .leading, spacing: 4) {
                Text("Recorded before, but smaller").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.consent)
                Text("\u{201C}\(quote)\u{201D}").font(.subheadline).padding(.leading, 10)
                    .overlay(alignment: .leading) { Rectangle().fill(Theme.pencil).frame(width: 2) }
                Text(source).font(.footnote).foregroundStyle(Theme.soft)
                Text(Plain.worse(why)).font(.footnote).foregroundStyle(Theme.ink).padding(.top, 2)
                    .accessibilityIdentifier("why-\(line.key)")
            }
        case let .new(reason, _):
            VStack(alignment: .leading, spacing: 4) {
                Text("Not in any earlier record").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.stamp)
                Text(newReason(reason)).font(.footnote).foregroundStyle(Theme.soft)
            }
        case let .look(reason):
            VStack(alignment: .leading, spacing: 4) {
                Text("Needs a person to look").font(.subheadline.weight(.semibold)).foregroundStyle(Theme.consent)
                Text(Plain.reason(reason)).font(.footnote).foregroundStyle(Theme.soft)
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
        VStack(alignment: .leading, spacing: 6) {
            Text("\(Text("\(first.who): ").foregroundStyle(first.cloud ? Theme.consent : Theme.soft))\(Text(first.verdict).foregroundStyle(Theme.ink))")
                .font(Theme.mono)
            if let second {
                Text("\(Text("\(Plain.secondWho(second)): ").foregroundStyle(Theme.device))\(Text(Plain.secondVerdict(second)).foregroundStyle(Theme.ink))")
                    .font(Theme.mono)
                    .accessibilityIdentifier("second-\(line.key)")
                if let quote = second.quote { Text("\u{201C}\(quote)\u{201D} (\(second.source ?? ""))").font(.footnote).foregroundStyle(Theme.soft) }
                if second.verdict == "invalid" {
                    // A model error is not a reading: say so plainly, and never call it a disagreement.
                    Text("The iPhone's model gave no answer for this line, so there is no second reading yet.").font(.footnote).foregroundStyle(Theme.soft)
                } else if let reason = second.reason {
                    Text(second.isWorse ? Plain.worse(reason) : Plain.reason(reason)).font(.footnote)
                        .foregroundStyle(second.isWorse ? Theme.consent : Theme.soft)
                }
                if second.verdict != "invalid", Plain.secondVerdict(second) != first.verdict, first.verdict != "could not read" {
                    Text("The two readings differ: worth talking through.").font(.footnote.weight(.semibold)).foregroundStyle(Theme.consent)
                }
            }
            if line.mark != nil {
                Button {
                    Task { await store.check(line) }
                } label: {
                    HStack(spacing: 6) {
                        if busy { ProgressView().controlSize(.mini) }
                        Text(busy ? "Checking on this iPhone" : second == nil ? "Check on this iPhone" : "Check again on this iPhone")
                    }
                    .font(.footnote.weight(.semibold)).foregroundStyle(Theme.device)
                    .padding(.horizontal, 12).padding(.vertical, 5)
                    .overlay(Capsule().stroke(Theme.device.opacity(0.6)))
                }
                .buttonStyle(.plain)
                .disabled(!store.deviceStatus.isReady || busy)
                .opacity(store.deviceStatus.isReady ? 1 : 0.45)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 10).fill(Theme.paper.opacity(0.7)))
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
