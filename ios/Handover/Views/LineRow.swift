import SwiftUI

/// One claimed-new mark, as a row on the wall led by its sticker: the clerk's words, the first check, this iPhone's
/// double-check, this party's view and, on a line going to the deposit scheme, each party's case. Rows are separated by a 1pt rule, never boxed. The first time the review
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
                    Segmented(options: StanceWords.options(struck: isAlready, party: party, state: line.state), selected: mine, disabled: locked, idSuffix: line.key) { store.take(line, $0) }
                    Text(StanceWords.status(party.other, theirs, struck: isAlready))
                        .font(.footnote).foregroundStyle(Theme.ink3)
                }
                .padding(.top, 4)
                CaseBox(store: store, review: review, line: line)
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

    /// The first check's evidence and, when the review has one, the model's sentence on why the two records describe
    /// the same mark.
    private var evidence: some View {
        VStack(alignment: .leading, spacing: 10) {
            verdictEvidence
            if let match = line.match { matchNote(match) }
        }
    }

    /// "Why it's the same mark": the model's one sentence, highlighted as the model's words, and where it ran.
    private func matchNote(_ m: SharedLine.Match) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Why it\u{2019}s the same mark").font(.footnote.weight(.bold)).foregroundStyle(Theme.ink)
            Text(ModelWords.highlighted(m.sentence, model: [m.sentence])).font(.footnote)
                .fixedSize(horizontal: false, vertical: true)
            Text(Plain.matchBy(m, review: review)).font(.caption).foregroundStyle(m.isCloud ? Theme.blueInk : Theme.ink2)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("match-\(line.key)")
    }

    @ViewBuilder private var verdictEvidence: some View {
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
                        // Why the cloud is offered at all is said once, at the top of the review; here only what it sends.
                        Text(store.deviceStatus.isReady
                             ? "Your iPhone gave no answer here. Sends this line\u{2019}s words after you see them."
                             : "Sends this line\u{2019}s words after you see them.")
                            .font(.footnote).foregroundStyle(Theme.ink2)
                            .accessibilityIdentifier("askCloudNote-\(line.key)")
                    }
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// "Write my case": on a line going to the deposit scheme, this party can have a short statement written from the
/// facts of that line. Code writes the statement and the party's position; Apple's model, on this iPhone, writes the
/// sentence on why two clerks' words describe the same mark (or the party's own reason in one sentence), and code
/// checks it. Saved, the statement is part of what this party signs. The other party's saved case shows read-only.
private struct CaseBox: View {
    let store: ReviewStore
    let review: SharedReview
    let line: SharedLine
    @State private var note = ""
    @State private var text = ""
    @State private var editing = false

    var body: some View {
        let party = store.party
        let mine = review.partyCase(party, line.key)
        let theirs = review.partyCase(party.other, line.key)
        let signed = review.signature(party) != nil
        let open = review.needsCase(line) && review.stance(line.key, party) != nil
        if open || theirs != nil {
            VStack(alignment: .leading, spacing: 16) {
                if let theirs {
                    saved(theirs, title: "The \(party.other.rawValue)\u{2019}s case",
                          byline: Plain.drafter(theirs, line: line, review: review) + (theirs.edited ? ", then edited by them" : "") + ".")
                        .caseSlab(outline: true)
                        .accessibilityIdentifier("theirCase-\(line.key)")
                }
                if open {
                    if let mine {
                        VStack(alignment: .leading, spacing: 8) {
                            saved(mine, title: "Your case for the deposit scheme",
                                  byline: Plain.drafter(mine, line: line, review: review) + (mine.edited ? ", then edited by you" : "") + ". "
                                      + (signed ? "Signed with your view." : "It is signed with your view when you sign."))
                                .accessibilityIdentifier("myCase-\(line.key)")
                            if !signed {
                                Button("Remove it") { Task { await store.removeCase(line) } }
                                    .font(.footnote.weight(.semibold)).underline().foregroundStyle(Theme.ink)
                                    .frame(minHeight: Theme.hit)
                                    .accessibilityIdentifier("removeCase-\(line.key)")
                            }
                        }
                        .caseSlab()
                    } else if let draft = store.drafts[line.key] {
                        drafted(draft, signed: signed).caseSlab()
                    } else if !signed {
                        ask.caseSlab()
                    }
                }
            }
            .padding(.top, 4)
            .frame(maxWidth: .infinity, alignment: .leading)
            .onAppear { if text.isEmpty, let d = store.drafts[line.key] { text = d.text } }
            .onChange(of: store.drafts[line.key]) { _, d in
                text = d?.text ?? ""
                editing = false
            }
        }
    }

    private func label(_ s: String) -> some View {
        Text(s).font(.footnote.weight(.bold)).foregroundStyle(Theme.ink)
    }

    private func saved(_ c: PartyCase, title: String, byline: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            label(title)
            Text(ModelWords.highlighted(c.text, model: c.modelSentences ?? [])).font(.subheadline)
                .fixedSize(horizontal: false, vertical: true)
                .textSelection(.enabled)
            Text(byline).font(.caption).foregroundStyle(c.src == CaseSource.inCloud.rawValue ? Theme.blueInk : Theme.ink2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// The draft, with the model's sentences highlighted, what code checked, and Save, Edit and Discard.
    private func drafted(_ d: DraftedCase, signed: Bool) -> some View {
        let reusedOnly = d.tries.isEmpty && line.match.map { d.sentences[.sameMark] == $0.sentence } == true
        return VStack(alignment: .leading, spacing: 10) {
            label("Your case for the deposit scheme")
            if editing {
                TextEditor(text: $text)
                    .font(.subheadline).foregroundStyle(Theme.ink)
                    .scrollContentBackground(.hidden)
                    .padding(8)
                    .frame(minHeight: 140)
                    .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Theme.wall))
                    .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Theme.rule))
                    .accessibilityLabel("Your case")
                    .accessibilityIdentifier("caseEditor-\(line.key)")
            } else {
                Text(ModelWords.highlighted(text, model: d.modelSentences)).font(.subheadline)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("caseDraft-\(line.key)")
            }
            Group {
                if !d.sentences.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(reusedOnly ? Plain.matchBy(line.match!, review: review)
                             : "\(d.src == .inCloud ? "Gemini in the cloud" : "Apple\u{2019}s on-device model, on this iPhone"), \(Format.seconds(d.ms))")
                            .font(.caption.weight(.semibold)).foregroundStyle(d.src == .inCloud ? Theme.blueInk : Theme.ink2)
                        Text(reusedOnly
                             ? "The highlighted sentence is this line\u{2019}s \u{201C}Why it\u{2019}s the same mark\u{201D}, checked again by code: its quotes are in the reports, it quotes words from both descriptions, and it adds no number, money or side. No new model call. Code wrote the rest, including your position."
                             : "The highlighted words are the model\u{2019}s. Code checked them: their quotes are in the reports, they use the reports\u{2019} or your own words, and they add no number, money or side. Code wrote the rest, including your position.")
                    }
                } else if !d.tries.isEmpty {
                    Text("The model\u{2019}s sentence didn\u{2019}t pass code\u{2019}s check (\(d.tries.flatMap(\.problems).prefix(2).joined(separator: "; "))), so code wrote the statement from the reports alone.")
                } else {
                    Text("Code wrote this from the reports. Add your own reason above to have it put in words.")
                }
            }
            .font(.footnote).foregroundStyle(Theme.ink2)
            .fixedSize(horizontal: false, vertical: true)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 16) { draftButtons(signed: signed) }
                VStack(alignment: .leading, spacing: 8) { draftButtons(signed: signed) }
            }
        }
    }

    @ViewBuilder private func draftButtons(signed: Bool) -> some View {
        let ok = !Statement.jsTrim(text).isEmpty && !signed
        Button { Task { await store.saveCase(line, text: text) } } label: {
            Text("Save to the review").font(.footnote.weight(.bold))
                .padding(.horizontal, 16).frame(minHeight: Theme.hit - 8)
                .primaryCapsule(ok)
                .padding(.vertical, 4)
                .contentShape(Rectangle())
        }
        .buttonStyle(PressStyle())
        .disabled(!ok)
        .accessibilityIdentifier("saveCase-\(line.key)")
        if !editing {
            Button("Edit it") { editing = true }
                .font(.footnote.weight(.semibold)).underline().foregroundStyle(Theme.ink)
                .frame(minHeight: Theme.hit)
                .accessibilityIdentifier("editCase-\(line.key)")
        }
        Button("Discard") { store.discardDraft(line) }
            .font(.footnote.weight(.semibold)).underline().foregroundStyle(Theme.ink)
            .frame(minHeight: Theme.hit)
            .accessibilityIdentifier("discardCase-\(line.key)")
    }

    /// The party's optional reason and the button that drafts the case: on this iPhone, or with Gemini in the cloud
    /// behind the consent sheet when Apple's model is not available and a sentence is needed.
    private var ask: some View {
        let party = store.party
        let asks = store.caseFacts(line, note: note).map(CaseWriter.sentencesFor) ?? []
        let needsModel = store.caseNeedsModel(line, note: note)
        let ready = store.deviceStatus.isReady
        let busy = store.drafting.contains(line.key)
        let cloudBusy = busy && store.cloudSending == line.key
        let isNew = if case .new = line.state { true } else { false }
        return VStack(alignment: .leading, spacing: 10) {
            label(isNew && party == .tenant ? "No earlier report has this mark. Why do you dispute it? A few words" : "Anything to add, in a few words (optional)")
            TextField("", text: $note, prompt: Text(party == .tenant ? "e.g. it was there when I moved in" : "e.g. the wall was repainted before this tenancy").foregroundStyle(Theme.ink3))
                .font(.subheadline).foregroundStyle(Theme.ink)
                .padding(.horizontal, 12).frame(minHeight: Theme.hit)
                .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Theme.wall))
                .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Theme.rule))
                .onChange(of: note) { if note.count > 300 { note = String(note.prefix(300)) } }
                .disabled(busy)
                .accessibilityIdentifier("caseNote-\(line.key)")
            if !needsModel || ready {
                Button { Task { await store.writeCase(line, note: note) } } label: {
                    HStack(spacing: 8) {
                        if busy { ScanIndicator(size: 8) }
                        Text(busy ? "Writing on this iPhone" : needsModel ? "Write my case on my iPhone" : "Write my case")
                    }
                    .font(.footnote.weight(.bold))
                    .padding(.horizontal, 16).frame(minHeight: Theme.hit - 8)
                    .primaryCapsule(!busy)
                    .padding(.vertical, 4)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressStyle())
                .disabled(busy)
                .accessibilityIdentifier("writeCase-\(line.key)")
            } else {
                // Never sends by itself: it opens the consent sheet, which shows the exact words first.
                Button { store.askCloudCase(line, note: note) } label: {
                    HStack(spacing: 8) {
                        if cloudBusy { ScanIndicator(size: 8) }
                        Text(cloudBusy ? "Asking Gemini in the cloud" : "Write my case with Gemini in the cloud")
                    }
                    .font(.footnote.weight(.bold))
                    .padding(.horizontal, 16).frame(minHeight: Theme.hit - 8)
                    .cloudCapsule(!busy)
                    .padding(.vertical, 4)
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressStyle())
                .disabled(busy)
                .accessibilityIdentifier("writeCaseCloud-\(line.key)")
            }
            Text(asks.isEmpty
                 ? "Code writes it from the reports; no model is needed for this line."
                 : !needsModel
                 ? "Code writes it from the reports and the explanation already on this line. No new model call."
                 : ready
                 ? "Apple\u{2019}s on-device model, on this iPhone, \(asks == [.ownReason] ? "puts your reason in one sentence" : "explains why the two clerks\u{2019} words describe the same mark"). Code writes the rest. Nothing leaves this iPhone until you save it."
                 : "Sends the words for your case after you see them.")
                .font(.footnote).foregroundStyle(Theme.ink2)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// A statement with the model's own sentences marked, so anyone can see which words the model wrote, as CaseText in
/// CaseBox.tsx: a neutral marker, a grey fill with a thin ink-3 underline. Never green, which means only "already
/// recorded", and never blue, which means only what leaves the device.
enum ModelWords {
    /// The web's dark wall-3 (#2A2A2E), which is Theme.rule here.
    static let highlight = Theme.rule

    static func highlighted(_ text: String, model: [String]) -> AttributedString {
        var out = AttributedString()
        var rest = Substring(text)
        for m in model where !m.isEmpty && text.contains(m) {
            guard let r = rest.range(of: m) else { continue }
            var plain = AttributedString(String(rest[..<r.lowerBound]))
            plain.foregroundColor = Theme.ink
            var marked = AttributedString(m)
            marked.foregroundColor = Theme.ink
            marked.backgroundColor = highlight
            marked.underlineStyle = Text.LineStyle(pattern: .solid, color: Theme.ink3)
            out += plain
            out += marked
            rest = rest[r.upperBound...]
        }
        var tail = AttributedString(String(rest))
        tail.foregroundColor = Theme.ink
        out += tail
        return out
    }
}

extension View {
    /// A case panel, as the web's: a flat wall-2 slab, rounded 14, with no bar down one side. The other party's case
    /// is a 2pt wall-3 outline with no fill.
    func caseSlab(outline: Bool = false) -> some View {
        let shape = RoundedRectangle(cornerRadius: Theme.cardRadius, style: .continuous)
        return padding(.horizontal, 16).padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(shape.fill(outline ? Color.clear : Theme.wall2))
            // The web's dark wall-3 (#2A2A2E), which is Theme.rule here.
            .overlay(shape.strokeBorder(outline ? Theme.rule : Color.clear, lineWidth: 2))
    }
}

/// Where a double-check ran, as the SDK reported it: ink-2 for this iPhone, blue for the cloud (blue is only for what
/// leaves the device, and green only for "already recorded").
private struct SourceBadge: View {
    let text: String
    let cloud: Bool

    var body: some View {
        let ink = cloud ? Theme.blueInk : Theme.ink2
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

    /// The buttons this party gets on a line: on a struck line the tenant only agrees to drop the charge.
    static func options(struck: Bool, party: Party, state: LineState) -> [(Stance, String)] {
        let allowed = SharedReview.stanceChoices(state, party)
        return options(struck: struck).filter { allowed.contains($0.0) }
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

    /// Where a line's "Why it's the same mark" sentence was written, as Shared.tsx says it.
    static func matchBy(_ m: SharedLine.Match, review: SharedReview) -> String {
        if m.isCloud { return "Gemini in the cloud, with consent" }
        if review.isRecorded { return "Gemini Nano, recorded answer replayed" }
        return "Gemini Nano, on the \(review.sharedBy)\u{2019}s device"
    }

    /// Who wrote a saved case, as drafter() in CaseBox.tsx. A sentence reused from the line's "Why it's the same mark"
    /// was written where that sentence was, not on the device that saved the case, so the byline names both.
    static func drafter(_ c: PartyCase, line: SharedLine, review: SharedReview) -> String {
        let sentences = c.modelSentences ?? []
        let reused = line.match.map { sentences.contains($0.sentence) } ?? false
        let own = sentences.contains { $0 != line.match?.sentence }
        let device = c.device == "iphone" ? "Apple\u{2019}s on-device model, on the iPhone" : "Gemini Nano, on the device"
        switch c.src {
        case CaseSource.onDevice.rawValue:
            let who = reused ? (own ? "\(matchBy(line.match!, review: review)) and \(device)" : matchBy(line.match!, review: review)) : device
            return "Highlighted words by \(who), checked by code; the rest written by code from the reports"
        case CaseSource.inCloud.rawValue:
            let who = reused && !line.match!.isCloud ? "\(matchBy(line.match!, review: review)) and Gemini in the cloud, with consent" : "Gemini in the cloud, with consent"
            return "Highlighted words by \(who); the rest by code from the reports"
        default:
            return "Written by code from the reports"
        }
    }

    static func secondWho(_ o: SecondOpinion) -> String { o.isCloud ? "Gemini in the cloud, sent from this iPhone with your consent" : "Your iPhone" }

    /// A model error is not a reading: said plainly, and never called a disagreement.
    static func noAnswer(_ o: SecondOpinion) -> String {
        o.isCloud ? "Gemini in the cloud gave no answer for this mark, so there is no double-check yet."
            : "Your iPhone gave no answer for this mark, so there is no double-check yet."
    }
}
