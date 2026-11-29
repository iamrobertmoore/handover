// The second reading, ported from src/ai/text.ts (earlierPrompt, earlierSchema, checkEarlier, worseThan,
// differentPlace) and
// src/core/review.ts (noEarlierMention). The iPhone asks its model exactly what Chrome asked, and code checks the
// answer the same way, so the two readings can be compared line by line.
import Foundation

nonisolated struct EarlierRecord: Equatable, Sendable {
    var source: String
    var text: String
}

nonisolated enum EarlierVerdict: Equatable, Sendable {
    case already(source: String, quote: String)
    /// An earlier record has the mark, but smaller, lighter or fewer. The web app keeps this as "already recorded"
    /// with a `worse` reason; it is never struck, since the mark may have got worse.
    case worse(source: String, quote: String, why: String)
    case notRecorded(reason: String?)
    case unclear(reason: String?)
    case invalid(error: String)

    /// The word the web app stores for this verdict.
    var word: String {
        switch self {
        case .already, .worse: "already recorded"
        case .notRecorded: "not recorded"
        case .unclear: "unclear"
        case .invalid: "invalid"
        }
    }

    /// What the ledger says, as checkLine in review.ts words it.
    var outcome: String {
        if case .worse = self { return "recorded before, may be worse" }
        return word
    }
}

nonisolated enum EarlierCheck {
    static let verdicts = ["already recorded", "not recorded", "unclear"]

    /// The JSON schema Chrome sends as its response constraint. On the iPhone the same shape is `EarlierAnswer`.
    static func schema() -> [String: Any] { [
        "type": "object",
        "properties": [
            "verdict": ["type": "string", "enum": verdicts],
            "source": ["type": "string"],
            "quote": ["type": "string"],
        ],
        "required": ["verdict", "source", "quote"],
    ] }

    static func prompt(claim: String, item: String, earlier: [EarlierRecord]) -> String {
        let records = earlier.enumerated()
            .map { i, r in "Record \(i + 1) (\(r.source)): \"\"\"\(r.text)\"\"\"" }
            .joined(separator: "\n")
        return """
        A check-out report says this defect on the \(item) is new: \"\"\"\(claim)\"\"\".
        Do any of the earlier records below already describe the same defect on the same item, at a compatible place?
        Answer "already recorded" only if one does, and copy the exact words from that record as the quote and its
        source label as the source. Answer "unclear" if a record is vague enough that it might cover it (for example
        "marks throughout"). Otherwise answer "not recorded" with an empty quote and source.
        \(records)
        """
    }

    /// The same question for a plain-text answer. Apple's permissive guardrails cover text answers only, so when the
    /// typed ask is refused as unsafe (a clerk note about a crack, say), the iPhone asks again this way and code reads
    /// the JSON out of the text. The fields and the checks are the same as the typed answer's.
    static func plainTextPrompt(_ prompt: String) -> String {
        prompt + "\n\nReply with only a JSON object and nothing else, in this shape: "
            + "{\"verdict\": \"already recorded\" or \"not recorded\" or \"unclear\", \"source\": \"\", \"quote\": \"\"}"
    }

    /// The JSON object in a text answer: from the first "{" to the last "}", so code fences or a lead-in line don't
    /// matter. Nil when there is none; the code check then calls the answer invalid.
    static func jsonObject(in text: String) -> String? {
        guard let start = text.firstIndex(of: "{"), let end = text.lastIndex(of: "}"), start < end else { return nil }
        return String(text[start...end])
    }

    /// Lower case, every run of anything but a-z and 0-9 turned into one space, ends trimmed.
    static func squash(_ s: String) -> String {
        var out = ""
        var gap = false
        for ch in s.lowercased().unicodeScalars {
            if ("a"..."z").contains(ch) || ("0"..."9").contains(ch) {
                if gap && !out.isEmpty { out.append(" ") }
                out.unicodeScalars.append(ch)
                gap = false
            } else {
                gap = true
            }
        }
        return out
    }

    private static let wrapping = CharacterSet(charactersIn: "\"'\u{201C}\u{201D}")

    /// Words a clerk uses to say a mark was small. "Light" in "light switch" or "light fitting" is the item, not a size.
    static let mild = try! NSRegularExpression(pattern: #"\b(hairline|slight|slightly|minor|small|faint|minimal|superficial|lightly|light(?!\s+(?:switch|fitting|bulb|pull|shade|fixture)))\b"#)
    /// Words a clerk uses to say a mark is large.
    static let strong = try! NSRegularExpression(pattern: #"\b(heavy|heavily|large|significant|extensive|severe|deep|major|badly)\b"#)
    /// "3x" or "3 x": how many. [0-9] rather than \d, since JavaScript's \d is ASCII only.
    private static let counted = try! NSRegularExpression(pattern: #"\b([0-9]+)\s*x\b"#)

    /// The first capture group of the first match, as JavaScript's `s.match(re)?.[1]`.
    private static func group(_ re: NSRegularExpression, _ s: String) -> String? {
        guard let m = re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)), let r = Range(m.range(at: 1), in: s) else { return nil }
        return String(s[r])
    }

    private static func count(_ s: String) -> Int? { group(counted, s).flatMap { Int($0) } }

    /// The sentence of an earlier record that holds the quote: a quote can leave out the word that says how big it was.
    static func sentenceWith(_ text: String, _ quote: String) -> String {
        let q = squash(quote)
        guard !q.isEmpty else { return quote }
        return text.components(separatedBy: CharacterSet(charactersIn: ".|"))
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .first { squash($0).contains(q) } ?? quote
    }

    /// Code check: an earlier record that names the same mark but smaller, lighter or fewer does not settle a line.
    /// Deterioration is what a deposit decision is about, so such a line is never struck. Returns why, or nil.
    static func worseThan(_ claim: String, _ earlier: String) -> String? {
        let c = claim.lowercased()
        let e = earlier.lowercased()
        if let m = group(mild, e), group(mild, c) == nil { return "the earlier record says \"\(m)\"" }
        if let s = group(strong, c), group(strong, e) == nil { return "the check-out says \"\(s)\"" }
        if let nc = count(c), let ne = count(e), nc > ne { return "the earlier record counts \(ne), the check-out \(nc)" }
        return nil
    }

    /// Places on an item a clerk names. Two words in one group are the same place ("socket" and "power point").
    static let places: [(name: String, re: NSRegularExpression)] = [
        ("by a socket", #"\b(socket|power point|plug socket|outlet)s?\b"#),
        ("by a switch", #"\bswitch(es)?\b"#),
        ("above the skirting", #"\bskirting"#),
        ("at high level", #"\bhigh level\b"#),
        ("at low level", #"\blow level\b"#),
        ("by the window", #"\bwindows?\b|\bsill\b"#),
        ("by the door", #"\bdoors?\b"#),
        ("by the radiator", #"\bradiators?\b"#),
        ("above the bed", #"\bbed ?head|\bheadboard|\babove (the )?bed\b"#),
        ("by the bath", #"\bbath\b"#),
        ("by the basin", #"\b(basin|sink|vanity unit)s?\b"#),
        ("on the bath panel", #"\bbath ?panel|\bside panel"#),
        ("on the bath enamel", #"\bbath enamel|\benamel\b"#),
    ].map { ($0.0, try! NSRegularExpression(pattern: $0.1)) }

    /// A place that is a part of a wider one: "bath panel" and "bath enamel" are both "by the bath", but not the same place.
    static let partOf = ["on the bath panel": "by the bath", "on the bath enamel": "by the bath"]

    private static func placesIn(_ s: String) -> [String] {
        let l = s.lowercased()
        let found = places.filter { $0.re.firstMatch(in: l, range: NSRange(l.startIndex..., in: l)) != nil }.map(\.name)
        return found.filter { n in !found.contains { partOf[$0] == n } }
    }

    /// Code check: when the check-out and the earlier record both say where a mark is, and name different places, the
    /// earlier record is about another mark ("screw holes above skirting" is not "plug holes at high level"). Such a
    /// line goes to a person. Returns why, or nil.
    static func differentPlace(_ claim: String, _ earlier: String) -> String? {
        let c = placesIn(claim)
        let e = placesIn(earlier)
        guard let cf = c.first, let ef = e.first, !c.contains(where: { e.contains($0) }) else { return nil }
        return "the earlier record is \(ef), the check-out \(cf)"
    }

    /// Words that make an earlier record vague about how many marks or where ("marks throughout", "chipped in places").
    static let vague = try! NSRegularExpression(pattern: #"\b(throughout|in (?:some )?(?:places|areas|parts)|various|variety of|general|generally|usual|typical|all over|overall|here and there|around the room)\b"#)

    /// Code check, as vagueRecord in text.ts: an earlier record vague about which marks or where might cover this mark
    /// or might not, so the line goes to a person. A check-out just as vague is left to the other checks.
    static func vagueRecord(_ claim: String, _ earlier: String) -> String? {
        guard let v = group(vague, earlier.lowercased()), group(vague, claim.lowercased()) == nil else { return nil }
        return "the earlier record is vague (\"\(v)\"), so it may or may not cover this mark"
    }

    /// Code check: "already recorded" stands only if the quote really is in an earlier record and names the mark.
    /// With the claim (the line's words), an earlier sentence that names another place makes it `.unclear`, and one
    /// that says the mark was smaller makes it `.worse`.
    static func check(raw: String, earlier: [EarlierRecord], mark: String? = nil, claim: String? = nil) -> EarlierVerdict {
        guard let data = raw.data(using: .utf8),
              let any = try? JSONSerialization.jsonObject(with: data, options: [.fragmentsAllowed])
        else { return .invalid(error: "not valid JSON") }
        let d = any as? [String: Any] ?? [:]
        let verdict = d["verdict"] as? String
        if verdict == "not recorded" { return .notRecorded(reason: nil) }
        if verdict == "unclear" { return .unclear(reason: nil) }
        if verdict != "already recorded" { return .invalid(error: "unknown verdict") }
        let quote = (d["quote"] as? String ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: wrapping)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let q = squash(quote)
        guard q.count >= 4, let hit = earlier.first(where: { squash($0.text).contains(q) }) else {
            return .unclear(reason: "the quoted words are not in any earlier record")
        }
        if let mark, !MarkWords.quoteMentions(mark, quote) {
            return .unclear(reason: "the quote does not mention a \(mark)")
        }
        let sentence = sentenceWith(hit.text, quote)
        if let claim, !claim.isEmpty, let elsewhere = differentPlace(claim, sentence) {
            return .unclear(reason: "a different place: \(elsewhere)")
        }
        if let claim, !claim.isEmpty, let why = vagueRecord(claim, sentence) {
            return .unclear(reason: why)
        }
        if let claim, !claim.isEmpty, let why = worseThan(claim, sentence) {
            return .worse(source: hit.source, quote: quote, why: why)
        }
        return .already(source: hit.source, quote: quote)
    }

    /// Code decides before any model is asked: a line stands when no earlier record uses a word for that kind of
    /// defect. A quote is the only way a line is struck, and there can be no quote here.
    static func noEarlierMention(mark: String?, earlier: [EarlierRecord]) -> Bool {
        guard let mark else { return false }
        return !earlier.isEmpty && !earlier.contains { MarkWords.quoteMentions(mark, $0.text) }
    }

    /// What code settles without a model, in the order review.ts checks it. Nil means the model must be asked.
    static func settledByCode(mark: String?, earlier: [EarlierRecord]) -> EarlierVerdict? {
        guard let mark else { return .unclear(reason: "the on-device model could not read this note") }
        if noEarlierMention(mark: mark, earlier: earlier) { return .notRecorded(reason: "no earlier record mentions a \(mark)") }
        if earlier.isEmpty { return .notRecorded(reason: "no earlier record for this item") }
        return nil
    }
}
