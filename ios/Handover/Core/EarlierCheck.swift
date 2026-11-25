// The second reading, ported from src/ai/text.ts (earlierPrompt, earlierSchema, checkEarlier) and
// src/core/review.ts (noEarlierMention). The iPhone asks its model exactly what Chrome asked, and code checks the
// answer the same way, so the two readings can be compared line by line.
import Foundation

nonisolated struct EarlierRecord: Equatable, Sendable {
    var source: String
    var text: String
}

nonisolated enum EarlierVerdict: Equatable, Sendable {
    case already(source: String, quote: String)
    case notRecorded(reason: String?)
    case unclear(reason: String?)
    case invalid(error: String)

    /// The word the web app stores for this verdict.
    var word: String {
        switch self {
        case .already: "already recorded"
        case .notRecorded: "not recorded"
        case .unclear: "unclear"
        case .invalid: "invalid"
        }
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

    /// Code check: "already recorded" stands only if the quote really is in an earlier record and names the mark.
    static func check(raw: String, earlier: [EarlierRecord], mark: String? = nil) -> EarlierVerdict {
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
