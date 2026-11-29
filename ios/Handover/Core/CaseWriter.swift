// "Write my case": a short statement for the deposit scheme about one line. This is a port of src/ai/case.ts and must
// ask the same prompts, pass and fail the same sentences with the same problem words, and write the same statements,
// byte for byte (fixtures/case-checks.json, checked by CaseWriterTests). Code writes the statement: the clerk's
// words, the earlier record, the party's position and the amount. The model writes at most two sentences code can't:
// why two clerks' different words describe the same mark, and, when the party gives a reason of their own, that
// reason as one clear sentence. Code checks each sentence before it is used: its quotes must be in the reports, its
// numbers in the facts, it must use words from both descriptions, and it must not take a side or mention money. A
// sentence that fails twice is left out, and the statement still stands.
//
// The regular expressions run on NSString, so they see UTF-16 code units as JavaScript does. JavaScript's \b, \w, \d
// and \s are spelt out as ASCII classes, since ICU's versions of them also match non-ASCII letters, digits and spaces.
import Foundation

nonisolated enum SentenceKind: String, CaseIterable, Sendable {
    case sameMark = "same mark"
    case ownReason = "own reason"
}

/// Where the words of a statement came from: the model on the device, the model in the cloud with consent, or code.
nonisolated enum CaseSource: String, Equatable, Sendable {
    case onDevice = "on_device"
    case inCloud = "in_cloud"
    case code
}

/// What the party is arguing. Code decides this from their view; the model never does.
nonisolated enum CasePosition: String, Equatable, Sendable {
    case dispute, accept, drop, claim
}

nonisolated struct CaseFacts: Equatable, Sendable {
    struct Earlier: Equatable, Sendable {
        var source: String
        var quote: String
    }

    var party: Party
    var stance: Stance
    var room: String
    var item: String
    /// The check-out report's words for the mark.
    var words: String
    /// The line's verdict word: "already", "worse", "new" or "look".
    var kind: String
    /// The earlier record that has the mark, when one does.
    var earlier: Earlier?
    var amount: Double?
    /// On a line kept open because the earlier record was milder: code's own words for the difference.
    var why: String?
    /// The party's own reason, typed by them.
    var note: String?

    /// As caseFacts() in case.ts.
    init(line: SharedLine, party: Party, stance: Stance, note: String? = nil) {
        self.party = party
        self.stance = stance
        room = line.room
        item = line.item
        words = line.words
        kind = line.state.kind
        switch line.state {
        case let .already(source, quote, _): earlier = Earlier(source: source, quote: quote)
        case let .worse(source, quote, _, why): earlier = Earlier(source: source, quote: quote); self.why = why
        case .new, .look: earlier = nil
        }
        if let a = line.amount, a != 0, !a.isNaN { amount = a }
        let t = Statement.jsTrim(note ?? "")
        if !t.isEmpty { self.note = String(t.utf16.prefix(300)) ?? String(t.prefix(300)) }
    }
}

nonisolated struct CaseCheck: Equatable, Sendable {
    var ok: Bool
    var problems: [String]
}

/// A drafted statement before the party saves it.
nonisolated struct DraftedCase: Equatable, Sendable {
    struct Try: Equatable, Sendable {
        var kind: SentenceKind
        var problems: [String]
        var ms: Int
        /// Where the try ran, as the SDK's response reported it, or where a failed call is counted.
        var `where`: ModelWhere
        /// Characters that left the phone for this try: the prompt when it reached the cloud, else 0.
        var sent: Int
    }

    var text: String
    /// Where the words came from: code when no model sentence passed (or none was needed).
    var src: CaseSource
    /// The model's sentences that passed, so the screen can show which words the model wrote.
    var sentences: [SentenceKind: String]
    /// Each model try, and what code found wrong with it.
    var tries: [Try]
    var ms: Int

    /// The model's sentences in the order they appear in the statement.
    var modelSentences: [String] { SentenceKind.allCases.compactMap { sentences[$0] } }
}

nonisolated enum CaseWriter {
    static let timeoutMs = 30_000

    // MARK: Who argues what

    static func position(_ f: CaseFacts) -> CasePosition {
        if f.party == .tenant { return f.stance == .dispute ? .dispute : .accept }
        // The landlord's "agree" on a line struck as already recorded means dropping it; otherwise it means keeping it.
        if f.kind == "already" { return f.stance == .agree ? .drop : .claim }
        return f.stance == .agree ? .claim : .drop
    }

    /// Where an earlier record comes from, in words that make clear who wrote it and when.
    static func sourceWords(_ source: String) -> String {
        if let own = first(#"^this tenancy's check-in(?: \(([0-9]{4})\))?"#, in: source, caseInsensitive: true) {
            let year = own.groups[0].map { " (\($0))" } ?? ""
            return "the clerk's check-in report at the start of this tenancy\(year)"
        }
        if let before = first(#"^earlier tenancy \(([^)]+)\)"#, in: source, caseInsensitive: true), let years = before.groups[0] {
            return "the clerk's report from an earlier tenancy (\(years))"
        }
        return source
    }

    private static func fromThisTenancy(_ source: String) -> Bool { first(#"^this tenancy's check-in"#, in: source, caseInsensitive: true) != nil }

    /// The sentences the model is asked for on this line, in the order they appear in the statement.
    static func sentencesFor(_ f: CaseFacts) -> [SentenceKind] {
        var out: [SentenceKind] = []
        // What changed on a line kept open is code's own finding (the earlier record was milder), so no model is asked.
        // The same describing words in both reports: nothing for a model to explain, so none is asked.
        if let e = f.earlier, !(f.kind == "worse" && position(f) == .claim), !nothingToExplain(f.words, e.quote) { out.append(.sameMark) }
        if f.note != nil { out.append(.ownReason) }
        return out
    }

    // MARK: Prompts

    /// The neutral question: why do two clerks' different words describe the same mark? It names no party.
    static func sameMarkPrompt(room: String, item: String, words: String, quote: String) -> String {
        "Two inventory reports describe the \(item.lowercased()) in the \(room.lowercased()), years apart.\n"
            + "Check-out report: \"\(words)\".\n"
            + "Earlier report: \"\(quote)\".\n"
            + "In one plain sentence, say which words in the earlier report mean the same as which words in the check-out report: "
            + "first for the kind of mark, then for the place. Quote words from both reports, in this form: \"Blu-tack marks\" is the "
            + "\"adhesive residue\", and \"left door\" is the \"left-hand door\". Do not compare how big or bad the mark is, do not "
            + "take a side, and do not mention money, dates or people. Pair only words that differ: never say a word is the same as itself."
    }

    static func sentencePrompt(_ f: CaseFacts, _ kind: SentenceKind) -> String {
        switch kind {
        case .ownReason:
            "A \(f.party.rawValue) is writing to a tenancy deposit scheme about the \(f.item.lowercased()) in the \(f.room.lowercased()). "
                + "Their reason, in their own words: \"\(f.note ?? "")\".\n"
                + "Rewrite it as one clear sentence in the first person, keeping exactly its meaning. Do not add any fact, date, "
                + "number or amount. Do not mention money."
        case .sameMark:
            sameMarkPrompt(room: f.room, item: f.item, words: f.words, quote: f.earlier?.quote ?? "")
        }
    }

    // MARK: Code's check of one model sentence

    /// JavaScript's \w, \b (on either side of a word) and \s, spelt out.
    private static let w = "[A-Za-z0-9_]"
    private static let before = "(?<![A-Za-z0-9_])"
    private static let after = "(?![A-Za-z0-9_])"
    private static let space = #"[\t\n\u000B\f\r    -     　﻿]"#

    /// Things a sentence may only say if the facts do: law, papers, people, money and sides.
    private static let invented = before
        + #"(regulations?|legislation|the law|legally|tenancy agreement|contract|invoices?|receipts?|photos?|photographs?|wear and tear|adjudicat"#
        + w + #"*|inspect"# + w + #"*|my records)"# + after + #"|\[[^\]]*\]"#
    // "Deposit" alone is allowed: limescale is a mineral deposit. The tenancy deposit is not.
    private static let sides = before + "(dispute\(w)*|disagree\(w)*|agree\(w)*|deduct\(w)*|charg\(w)*|unfair|unjust\(w)*|justif\(w)*|(?:tenancy|the|your|my|their) deposit|pay|owe)"
        + after + "|\u{00A3}"
    /// A "same mark" sentence says why two descriptions are one mark; whether it got worse is code's finding, never
    /// the model's.
    private static let compares = before
        + "(sever\(w)*|differ\(w)*|worse|worsen\(w)*|bigger|larger|smaller|milder|grown|grew|escalat\(w)*|spread|deteriorat\(w)*)" + after
    private static let tool = before + "(as an ai|language model|gemini|nano|handover)" + after
    private static let doubleQuoted = "[\"\u{201C}]([^\"\u{201D}]{2,}?)[\"\u{201D}]"
    private static let singleQuoted = "(?:^|\(space)|[(])['\u{2018}]([^'\u{2018}\u{2019}]{2,}?)['\u{2019}](?=\(space)|[.,;:)!?]|$)"

    static func checkSentence(_ sentence: String, _ f: CaseFacts, _ kind: SentenceKind) -> CaseCheck {
        var problems: [String] = []
        let t = Statement.jsTrim(sentence)
        let length = t.utf16.count
        if length < 25 { problems.append("too short") }
        if length > 360 { problems.append("too long") }
        if first("[.!][\"\u{201D}']?$", in: t) == nil { problems.append("ends mid-sentence") }
        // A quote counts if it is in the reports word for word, ignoring "a", "an" and "the"; "x/y" is two quotes.
        let sources = bare([f.words, f.earlier?.quote ?? "", f.note ?? ""].joined(separator: " | "))
        let quotes = all(doubleQuoted, in: t) + all(singleQuoted, in: t)
        for m in quotes {
            let said = m.groups[0] ?? ""
            let parts = said.components(separatedBy: "/").map(bare).filter { !Statement.jsTrim($0).isEmpty }
            if parts.contains(where: { !sources.contains($0) }) { problems.append("quote not in the reports: \"\(said)\"") }
        }
        let allowed = allowedNumbers(f)
        for n in all("[0-9]+(?:,[0-9]{3})*(?:\\.[0-9]+)?", in: t).map(\.whole) {
            if !allowed.contains(jsNumber(n.replacingOccurrences(of: ",", with: ""))) { problems.append("number not in the facts: \(n)") }
        }
        let facts = [f.words, f.earlier?.quote ?? "", f.note ?? ""].joined(separator: " ")
        if let found = first(invented, in: t, caseInsensitive: true)?.whole, !facts.lowercased().contains(found.lowercased()) {
            problems.append("adds something not in the facts: \"\(found)\"")
        }
        if first(tool, in: t, caseInsensitive: true) != nil { problems.append("mentions the tool") }
        switch kind {
        case .ownReason:
            let mine = Set(contentWords(f.note ?? ""))
            if !contentWords(t).contains(where: mine.contains) { problems.append("doesn't keep the party's words") }
            if t.contains("\u{00A3}") { problems.append("mentions money") }
        case .sameMark:
            if let side = first(sides, in: t, caseInsensitive: true)?.whole { problems.append("takes a side: \"\(side)\"") }
            if let word = first(compares, in: t, caseInsensitive: true)?.whole { problems.append("compares the marks: \"\(word)\"") }
            // Grounded in both descriptions: it must quote words from each, compared as the quote rule above compares them.
            let quoted = quotes.map { bare($0.groups[0] ?? "") }
            let inWords = bare(f.words), inEarlier = bare(f.earlier?.quote ?? "")
            if !quoted.contains(where: { !Statement.jsTrim($0).isEmpty && inWords.contains($0) }) { problems.append("doesn't quote the check-out's words") }
            if !quoted.contains(where: { !Statement.jsTrim($0).isEmpty && inEarlier.contains($0) }) { problems.append("doesn't quote the earlier words") }
            if onlyMatchesItself(t, words: f.words, quote: f.earlier?.quote ?? "") { problems.append("only matches words to themselves") }
            else { problems.append(contentsOf: pairProblems(t)) }
        }
        return CaseCheck(ok: problems.isEmpty, problems: problems)
    }

    /// Lower case, curly apostrophes made straight, anything but letters, digits, the pound sign, apostrophes, full
    /// stops and spaces made a space, runs of spaces made one, and trimmed.
    static func norm(_ s: String) -> String {
        var out = String.UnicodeScalarView()
        var lastSpace = true
        for u in s.lowercased().unicodeScalars {
            let c: Unicode.Scalar
            switch u {
            case "\u{2018}", "\u{2019}": c = "'"
            case "a"..."z", "0"..."9", "\u{00A3}", "'", ".": c = u
            default: c = " "
            }
            if c == " " {
                if !lastSpace { out.append(" ") }
                lastSpace = true
            } else {
                out.append(c)
                lastSpace = false
            }
        }
        if out.last == " " { out.removeLast() }
        return String(out)
    }

    /// Words as `bare` in case.ts: normalised, full stops and commas made spaces, "a", "an" and "the" dropped, spaces
    /// squashed, with one space at each end so a match is always of whole words.
    static func bare(_ s: String) -> String {
        let words = norm(s).replacingOccurrences(of: "[.,]", with: " ", options: .regularExpression)
            .replacingOccurrences(of: before + "(a|an|the)" + after, with: " ", options: .regularExpression)
            .replacingOccurrences(of: space + "+", with: " ", options: .regularExpression)
        return " \(Statement.jsTrim(words)) "
    }

    private static let stopWords: Set<String> = Set(
        "the a an to of on in at by and or with for is was are were this that these those its it from as be has have had some".split(separator: " ").map(String.init))

    /// As nothingToExplain in case.ts: the describing words of one report all appear in the other's ("Crack to ceiling
    /// at corner above window" and "Hairline crack to ceiling at corner above window"), so there is no pair of
    /// different words for a model to explain and code doesn't ask.
    static func nothingToExplain(_ words: String, _ quote: String) -> Bool {
        let a = Set(contentWords(words)), b = Set(contentWords(quote))
        guard !a.isEmpty, !b.isEmpty else { return false }
        return a.isSubset(of: b) || b.isSubset(of: a)
    }

    /// Every phrase the sentence quotes is in both reports: it says "crack" is "crack" and names no different words.
    static func onlyMatchesItself(_ sentence: String, words: String, quote: String) -> Bool {
        let inWords = bare(words), inEarlier = bare(quote)
        let quoted = (all(doubleQuoted, in: sentence) + all(singleQuoted, in: sentence))
            .map { bare($0.groups[0] ?? "") }.filter { !Statement.jsTrim($0).isEmpty }
        return !quoted.isEmpty && quoted.allSatisfy { inWords.contains($0) && inEarlier.contains($0) }
    }

    /// As pairProblems in case.ts: a sentence that quotes the same words twice sets a word against itself ("wall" is
    /// the same as "wall"), which explains nothing, even when its other words differ.
    static func pairProblems(_ sentence: String) -> [String] {
        let quoted = (all(doubleQuoted, in: sentence) + all(singleQuoted, in: sentence)).sorted { $0.at < $1.at }
        var seen = Set<String>(), twice: [String] = []
        for m in quoted {
            let q = m.groups[0] ?? ""
            let b = bare(q)
            if Statement.jsTrim(b).isEmpty { continue }
            if seen.contains(b) && !twice.contains(q) { twice.append(q) }
            seen.insert(b)
        }
        return twice.map { "says a word is itself: \"\($0)\"" }
    }

    /// As shownMatch in case.ts: whether a stored "same mark" sentence is still shown. One that only says a word is
    /// itself (shared before that check existed) is left out, on the review and in the case.
    static func shows(_ sentence: String, words: String, quote: String) -> Bool {
        !nothingToExplain(words, quote) && !onlyMatchesItself(sentence, words: words, quote: quote) && pairProblems(sentence).isEmpty
    }

    static func contentWords(_ s: String) -> [String] {
        norm(s).split(whereSeparator: { $0 == " " || $0 == "." }).map { word in
            var w = Substring(word)
            while w.first == "'" { w.removeFirst() }
            while w.last == "'" { w.removeLast() }
            return String(w)
        }
        .filter { $0.utf16.count > 2 && !stopWords.contains($0) }
    }

    /// Every number the facts contain: amounts, years in report names, counts in the clerk's words.
    private static func allowedNumbers(_ f: CaseFacts) -> Set<String> {
        let text = [f.room, f.item, f.words, f.earlier?.source ?? "", f.earlier?.quote ?? "", f.amount.map(Statement.jsNumber) ?? "", f.note ?? ""]
            .joined(separator: " ")
        return Set(all("[0-9]+(?:\\.[0-9]+)?", in: text).map { jsNumber($0.whole) })
    }

    /// A run of digits as JavaScript's String(Number(n)) prints it: "007" is "7", "1.50" is "1.5".
    private static func jsNumber(_ digits: String) -> String { Double(digits).map(Statement.jsNumber) ?? "NaN" }

    // MARK: The statement

    private static func cap(_ s: String) -> String { s.prefix(1).uppercased() + s.dropFirst() }

    private static func stop(_ s: String) -> String {
        let t = Statement.jsTrim(s)
        return first("[.!?][\"\u{201D}']?$", in: t) != nil ? t : "\(t)."
    }

    private static func dropFinalStop(_ s: String) -> String { s.hasSuffix(".") ? String(s.dropLast()) : s }

    /// The statement, written by code around the model's sentences (if any passed).
    static func assemble(_ f: CaseFacts, sentences: [SentenceKind: String] = [:]) -> String {
        let money = f.amount.map { "the \u{00A3}\(Statement.jsNumber($0)) deduction" } ?? "this charge"
        var parts = ["The check-out report records \"\(dropFinalStop(stop(f.words)))\" for \(f.room), \(f.item.lowercased())."]
        if let e = f.earlier { parts.append("\(cap(sourceWords(e.source))) recorded \"\(dropFinalStop(stop(e.quote)))\".") }
        else { parts.append("No earlier report records this mark.") }
        if let s = sentences[.sameMark] { parts.append(stop(s)) }
        let p = position(f)
        let kept = f.kind == "worse" && !(f.why ?? "").isEmpty && p == .claim
        if let s = sentences[.ownReason] { parts.append(stop(s)) }
        switch p {
        case .dispute:
            if let e = f.earlier, f.kind == "already" {
                parts.append("So the mark was there \(fromThisTenancy(e.source) ? "when this tenancy began" : "before this tenancy began"), and I dispute \(money).")
            } else {
                parts.append("I dispute \(money).")
            }
        case .accept: parts.append("I accept \(money).")
        case .drop: parts.append(f.kind == "already" ? "As it was already recorded, I have dropped \(money)." : "I have dropped \(money).")
        case .claim: parts.append(kept ? "\(cap(f.why ?? "")), and the check-out doesn't, so I am claiming \(money)." : "I am claiming \(money).")
        }
        return parts.joined(separator: " ")
    }

    // MARK: Drafting

    private struct NoSentence: Error {}

    /// The model's answer as one plain sentence: the `sentence` field of its JSON, with Markdown emphasis removed
    /// (formatting, not words) and spaces squashed. Throws when the answer is not JSON.
    static func sentence(fromRaw raw: String) throws -> String {
        let parsed = try JSONSerialization.jsonObject(with: Data(raw.utf8), options: [.fragmentsAllowed])
        if parsed is NSNull { throw NoSentence() }
        let value: String
        switch (parsed as? [String: Any])?["sentence"] {
        case let s as String: value = s
        case let n as NSNumber: value = Statement.jsNumber(n.doubleValue)
        default: value = ""
        }
        let plain = value.replacingOccurrences(of: #"\*\*|__|`"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: space + "+", with: " ", options: .regularExpression)
        return Statement.jsTrim(plain)
    }

    /// Asks the model for each sentence this line needs (two tries each), keeps those that pass, and lets code write
    /// the rest. A "same mark" sentence already written for the line (the review's "Why it's the same mark") is
    /// reused if it still passes the check, with no new model call. With no model (`ask` nil), code writes it all.
    /// `ifFailed` is where a failed call is counted: a consented ask that throws may already have sent the words.
    static func draft(_ f: CaseFacts, known: SharedLine.Match? = nil, timeoutMs: Int = timeoutMs, ifFailed: ModelWhere = .onDevice,
                      ask: DeviceAsk?) async -> DraftedCase {
        let started = Date()
        let since = { (t: Date) in Int(Date().timeIntervalSince(t) * 1000) }
        var tries: [DraftedCase.Try] = []
        var sentences: [SentenceKind: String] = [:]
        var src = CaseSource.code
        for kind in sentencesFor(f) {
            if kind == .sameMark, let known, checkSentence(known.sentence, f, kind).ok {
                sentences[kind] = known.sentence
                src = known.isCloud ? .inCloud : .onDevice
                continue
            }
            guard let ask else { continue }
            let prompt = sentencePrompt(f, kind)
            for _ in 0..<2 {
                let t0 = Date()
                do {
                    let answer = try await withTimeout(ms: timeoutMs) { try await ask(prompt) }
                    let s = try sentence(fromRaw: answer.raw)
                    let c = checkSentence(s, f, kind)
                    tries.append(.init(kind: kind, problems: c.problems, ms: since(t0), where: answer.where,
                                       sent: answer.where == .cloud ? prompt.count : 0))
                    if c.ok {
                        sentences[kind] = s
                        src = answer.where == .cloud ? .inCloud : .onDevice
                        break
                    }
                } catch {
                    tries.append(.init(kind: kind, problems: ["no answer"], ms: since(t0), where: ifFailed, sent: ifFailed == .cloud ? prompt.count : 0))
                }
            }
        }
        return DraftedCase(text: assemble(f, sentences: sentences), src: src, sentences: sentences, tries: tries, ms: since(started))
    }

    /// The ledger entry for one draft, as CaseBox.tsx writes it: only when a model was asked. A draft that reached the
    /// cloud is recorded as the cloud, with the characters sent and the party who consented.
    static func ledger(_ d: DraftedCase, by party: Party, at: String) -> LedgerEntry? {
        guard !d.tries.isEmpty else { return nil }
        let cloud = d.tries.contains { $0.where == .cloud }
        let kept = d.sentences.count
        let outcome = kept > 0 ? "\(kept) sentence\(kept == 1 ? "" : "s") passed the check" : "no sentence passed the check; code wrote the statement"
        return LedgerEntry(where: cloud ? ModelWhere.cloud.rawValue : ModelWhere.onDevice.rawValue, step: "write case", ms: d.ms,
                           sent: d.tries.reduce(0) { $0 + $1.sent }, outcome: outcome, consentBy: cloud ? party.rawValue : nil, at: at, device: "iphone")
    }

    // MARK: Regular expressions on UTF-16, as JavaScript runs them

    struct Match {
        var whole: String
        /// Each capture group, nil when it took no part in the match.
        var groups: [String?]
        /// Where the first capture group starts, in UTF-16 units, as JavaScript counts.
        var at: Int = 0
    }

    private static func regex(_ pattern: String, _ caseInsensitive: Bool) -> NSRegularExpression {
        // The patterns are constants in this file; a bad one is a programming error caught by the tests.
        try! NSRegularExpression(pattern: pattern, options: caseInsensitive ? [.caseInsensitive] : [])
    }

    private static func match(_ r: NSTextCheckingResult, in s: NSString) -> Match {
        Match(whole: s.substring(with: r.range), groups: (1..<max(r.numberOfRanges, 1)).map { i in
            let g = r.range(at: i)
            return g.location == NSNotFound ? nil : s.substring(with: g)
        }, at: r.numberOfRanges > 1 && r.range(at: 1).location != NSNotFound ? r.range(at: 1).location : r.range.location)
    }

    static func first(_ pattern: String, in text: String, caseInsensitive: Bool = false) -> Match? {
        let s = text as NSString
        return regex(pattern, caseInsensitive).firstMatch(in: text, range: NSRange(location: 0, length: s.length)).map { match($0, in: s) }
    }

    static func all(_ pattern: String, in text: String, caseInsensitive: Bool = false) -> [Match] {
        let s = text as NSString
        return regex(pattern, caseInsensitive).matches(in: text, range: NSRange(location: 0, length: s.length)).map { match($0, in: s) }
    }
}
