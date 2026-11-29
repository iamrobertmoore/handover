// Ported from src/ai/text.ts (MARK_WORDS, quoteMentions). Keep the two in step: the same quote must pass or fail
// on Chrome and on the iPhone.
import Foundation

nonisolated enum MarkWords {
    /// Plain words a clerk uses for each mark. An earlier quote only counts if it uses words for the same mark.
    static let patterns: [String: String] = [
        "crack": #"\bcrack"#,
        "hole": #"\bhole|\bholes\b"#,
        "chip": #"\bchip|\bnick|\bimpact damage"#,
        "dent": #"\bdent|\bindent|\bimpact damage"#,
        "broken glass": #"\bbroken\b.*\bglass|\bcracked\b.*\b(glass|pane)"#,
        "burn": #"\bburn|\bscorch"#,
        "tear": #"\btear|\btorn|\bfray|\bripped"#,
        "missing part": #"\bmissing|\bnot seen|\babsent"#,
        "water damage": #"\bwater damage|\bwater stain|\bwater mark"#,
        "mould": #"\bmould|\bmold|\bmildew|\bblack spot"#,
        "damp": #"\bdamp"#,
        "peeling paint": #"\bpeel|\bflak|\bshrinkage"#,
        "rust": #"\brust"#,
        "stain": #"\bstain|\bmarking|\bwater mark|\bdiscolou?r"#,
        "dirt": #"\bdust|\bdirt|\bresidue|\bgrease|\bgreasy|\bsplatter|\bsoil|\bgrime|\bcobweb|\bscale|limescale"#,
        "adhesive residue": #"\btape|\bblu.?tac|\badhesive|\bglue|\bsticker"#,
        "scuff": #"\bscuff|\brub|\btransit mark|\bmarks?\b|\babrasion|\bscrape"#,
        "scratch": #"\bscratch|\bscrape"#,
        "wear": #"\bwear|\bworn|\bshading|\bloose|\bperish|\bflatten|\busage|\bbald"#,
        "fixing hole": #"\bfit(ment|ting) hole|\bscrew hole|\bnail hole|\bpin hole|\brawl ?plug|\bplug|\bholes?\b|\bfixing"#,
        "fixing left on wall": #"\bhook|\bplug|\bbracket|\bfixture|\bfixing|\bnail"#,
    ]

    private static let compiled: [String: NSRegularExpression] = patterns.mapValues { try! NSRegularExpression(pattern: $0) }

    static func isMark(_ s: String) -> Bool { patterns[s] != nil }

    /// Code check that an earlier quote talks about the same kind of defect as the claim.
    static func quoteMentions(_ mark: String, _ quote: String) -> Bool {
        guard let re = compiled[mark] else { return false }
        let q = quote.lowercased()
        return re.firstMatch(in: q, range: NSRange(q.startIndex..., in: q)) != nil
    }
}
