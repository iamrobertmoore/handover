// The shared review document, reviews/{code} in Firestore. The contract is src/core/shared.ts: this file only reads
// it and builds the five kinds of change the rules allow (stances, signatures, second opinions, ledger entries and
// each party's own case for the deposit scheme).
import Foundation

nonisolated enum Party: String, CaseIterable, Identifiable, Sendable {
    case tenant, landlord
    var id: String { rawValue }
    var other: Party { self == .tenant ? .landlord : .tenant }
    var title: String { rawValue.capitalized }
}

nonisolated enum Stance: String, Sendable { case agree, dispute }

nonisolated enum LineState: Equatable, Sendable {
    case already(source: String, quote: String, by: String)
    /// An earlier record has the mark, but smaller, lighter or fewer: never struck, since it may have got worse.
    case worse(source: String, quote: String, by: String, why: String)
    case new(reason: String, by: String)
    case look(reason: String)

    /// The verdict word the web app stores as `state.kind`.
    var kind: String {
        switch self {
        case .already: "already"
        case .worse: "worse"
        case .new: "new"
        case .look: "look"
        }
    }
}

nonisolated struct SharedLine: Identifiable, Equatable, Sendable {
    var key: String
    var room: String
    var item: String
    var mark: String?
    var words: String
    var earlier: [EarlierRecord]
    var state: LineState
    /// The deduction proposed for this mark, in pounds. Nil when none was given.
    var amount: Double?
    /// Why the two records describe the same mark, in the model's one sentence, checked by code where the review was
    /// made. Nil on lines without one and on older reviews.
    var match: Match? = nil
    var id: String { key }

    struct Match: Equatable, Sendable {
        var sentence: String
        /// Where the answer came from, as Firebase AI Logic reported it ("on_device" or "in_cloud").
        var src: String

        var isCloud: Bool { src.contains("in_cloud") }
    }
}

/// A party's statement for the deposit scheme about one line: drafted on their device, checked by code, then theirs.
/// Signed with that party's statement (Statement.swift) as a "case" row.
nonisolated struct PartyCase: Equatable, Sendable {
    var text: String
    /// Who drafted the words that were saved: "on_device", "in_cloud" or "code".
    var src: String
    /// "chrome" or "iphone".
    var device: String
    /// True when the party changed the draft before saving it.
    var edited: Bool
    var at: String
    /// The sentences the model wrote, so a page can show which words are the model's. Not part of the signature.
    var modelSentences: [String]? = nil
}

nonisolated struct SecondOpinion: Equatable, Sendable {
    var device: String
    var verdict: String
    var source: String?
    var quote: String?
    var reason: String?
    var ms: Int
    var at: String
    /// Where the double-check ran, as the SDK's response reported it: "on_device" or "cloud". Absent on second
    /// opinions written before the app stored it, which were all on the iPhone unless marked "cloud".
    var `where`: String? = nil
    /// The model the SDK reported as answering (its `modelVersion`), e.g. "apple-foundation-models-system-language-model"
    /// or "gemini-3.5-flash-lite". Absent when code settled the line, no answer came back, or on older second opinions.
    var model: String? = nil

    var isCloud: Bool { `where` == ModelWhere.cloud.rawValue }
}

/// What one double-check writes: the line's second opinion and, when a model was asked, its ledger entry. A cloud
/// answer is recorded with who consented and how many characters were sent.
nonisolated struct SecondOpinionRecord: Equatable, Sendable {
    var key: String
    var opinion: SecondOpinion
    var ledger: LedgerEntry?

    init(key: String, _ check: DoubleCheck, at: String, consent: CloudConsent? = nil) {
        self.key = key
        let cloud = check.askedModel && check.where == .cloud
        var opinion = SecondOpinion(check.verdict, ms: check.ms, at: at)
        opinion.where = cloud ? ModelWhere.cloud.rawValue : ModelWhere.onDevice.rawValue
        opinion.model = check.askedModel ? check.model : nil
        self.opinion = opinion
        ledger = check.askedModel
            ? LedgerEntry(where: cloud ? ModelWhere.cloud.rawValue : ModelWhere.onDevice.rawValue, step: "second opinion", ms: check.ms,
                          sent: cloud ? consent?.request.characters ?? 0 : 0, outcome: check.verdict.outcome,
                          consentBy: cloud ? consent?.by.rawValue : nil, at: at, device: "iphone")
            : nil
    }
}

nonisolated struct Signature: Equatable, Sendable {
    var at: String
    var device: String
    /// The signed statement (Statement.swift), all base64url without padding: the raw uncompressed public key, the
    /// raw r||s signature, and the SHA-256 of the text in hex. Absent on signatures made before statements existed.
    var publicKey: String? = nil
    var sig: String? = nil
    var digest: String? = nil
    /// Where the key lives: "browser", "secure-enclave" or "keychain".
    var keyStore: String? = nil
}

nonisolated struct LedgerEntry: Equatable, Sendable {
    var `where`: String
    var step: String
    var ms: Int
    var sent: Int
    var outcome: String
    var consentBy: String?
    var at: String
    var device: String
}

nonisolated struct SharedReview: Equatable, Sendable {
    var createdAt: String
    var sharedBy: String
    var checkOutDate: String?
    var checkedAgainst: [String]
    var lines: [SharedLine]
    var stances: [String: [String: String]]
    var secondOpinions: [String: SecondOpinion]
    var signatures: [String: Signature]
    var ledger: [LedgerEntry]
    var shared: Upload
    /// How the first check ran: "live" (Gemini Nano on the sharer's device), "recorded" (Gemini Nano's recorded
    /// answers replayed, the sample only) or "cloud" (Gemini in the cloud with consent). Nil on older reviews.
    var run: String? = nil
    /// The deposit held, in pounds, when the party who shared gave it. Nil when none was given.
    var deposit: Double? = nil
    /// Each party's own statements for the deposit scheme, by party and then line key. Empty on older reviews.
    var cases: [String: [String: PartyCase]] = [:]

    /// The first check replayed Gemini Nano's recorded answers for the sample rather than running live.
    var isRecorded: Bool { run == "recorded" }

    /// The one upload that made this document: how many characters of report text, and who agreed to send them.
    struct Upload: Equatable, Sendable {
        var chars: Int
        var by: String
        var at: String
    }

    func stance(_ key: String, _ party: Party) -> Stance? { stances[key]?[party.rawValue].flatMap(Stance.init) }
    func signature(_ party: Party) -> Signature? { signatures[party.rawValue] }
    func partyCase(_ party: Party, _ key: String) -> PartyCase? { cases[party.rawValue]?[key] }

    /// A line goes to the deposit scheme when money is proposed for it and either party disputes it, as needsCase()
    /// in shared.ts. On a struck line the charge is already dropped: only the landlord disputing that (wanting to
    /// charge) is in dispute.
    func needsCase(_ line: SharedLine) -> Bool {
        guard let a = line.amount, a != 0, !a.isNaN else { return false }
        let s = stances[line.key] ?? [:]
        if case .already = line.state { return s[Party.landlord.rawValue] == Stance.dispute.rawValue }
        return s.values.contains(Stance.dispute.rawValue)
    }

    /// The views a party may take on a line, as stanceChoices() in shared.ts: on a struck line the tenant can only
    /// agree to drop the charge; everyone else gets both.
    static func stanceChoices(_ state: LineState, _ party: Party) -> [Stance] {
        if case .already = state, party == .tenant { return [.agree] }
        return [.agree, .dispute]
    }

    /// Lines the check-out still holds against the tenant: everything not struck by an earlier record. A line an
    /// earlier record has only in a smaller form is not struck, so it still counts.
    var stillToDiscuss: Int { lines.filter { if case .already = $0.state { false } else { true } }.count }

    /// A party may sign once they have taken a view on every line.
    func canSign(_ party: Party) -> Bool { !lines.isEmpty && lines.allSatisfy { stance($0.key, party) != nil } }

    /// The lines a party has not yet given a view on, room by room in the order the review shows them, as waitingFor
    /// in shared.ts.
    func waiting(_ party: Party) -> [SharedLine] { rooms.flatMap(\.lines).filter { stance($0.key, party) == nil } }

    var bothSigned: Bool { signature(.tenant) != nil && signature(.landlord) != nil }

    /// The money, from the stances, as money() in shared.ts: a deduction stands where both agree with a line that
    /// still counts; it falls where both agree a mark was already recorded; anything either party disputes is left
    /// for the deposit scheme.
    struct Money: Equatable, Sendable {
        var proposed = 0.0, alreadyRecorded = 0.0, agreed = 0.0, dropped = 0.0, disputed = 0.0, open = 0.0
    }

    var money: Money {
        var m = Money()
        for l in lines {
            let a = l.amount ?? 0
            m.proposed += a
            let struck = if case .already = l.state { true } else { false }
            if struck { m.alreadyRecorded += a }
            let s = Array((stances[l.key] ?? [:]).values)
            if s.contains(Stance.dispute.rawValue) { m.disputed += a }
            else if s.count == 2 { if struck { m.dropped += a } else { m.agreed += a } }
            else { m.open += a }
        }
        return m
    }

    /// Where the deposit goes, as depositSplit() in shared.ts: the landlord gets what both agreed, the scheme holds
    /// what either disputed and anything without both views, and the rest goes back to the tenant, never below zero.
    /// `held` is the two together; `disputed` and `open` (not yet agreed) are kept apart so the screen never calls
    /// undecided money disputed. Nil when no deposit was given.
    struct DepositSplit: Equatable, Sendable {
        var deposit: Double, toLandlord: Double, held: Double, disputed: Double, open: Double, toTenant: Double
    }

    var depositSplit: DepositSplit? {
        guard let deposit, deposit != 0, !deposit.isNaN else { return nil }
        let m = money
        let held = m.disputed + m.open
        return DepositSplit(deposit: deposit, toLandlord: m.agreed, held: held, disputed: m.disputed, open: m.open,
                            toTenant: max(0, deposit - m.agreed - held))
    }

    var rooms: [(room: String, lines: [SharedLine])] {
        var order: [String] = []
        var by: [String: [SharedLine]] = [:]
        for l in lines {
            if by[l.room] == nil { order.append(l.room) }
            by[l.room, default: []].append(l)
        }
        return order.map { ($0, by[$0]!) }
    }
}

// MARK: Reading the Firestore map

nonisolated extension SharedReview {
    init?(data d: [String: Any]) {
        guard let rawLines = d["lines"] as? [[String: Any]] else { return nil }
        lines = rawLines.compactMap(SharedLine.init(data:))
        createdAt = d["createdAt"] as? String ?? ""
        sharedBy = d["sharedBy"] as? String ?? ""
        checkOutDate = d["checkOutDate"] as? String
        checkedAgainst = d["checkedAgainst"] as? [String] ?? []
        stances = (d["stances"] as? [String: Any] ?? [:]).compactMapValues { $0 as? [String: String] }
        secondOpinions = (d["secondOpinions"] as? [String: Any] ?? [:]).compactMapValues { ($0 as? [String: Any]).flatMap(SecondOpinion.init(data:)) }
        signatures = (d["signatures"] as? [String: Any] ?? [:]).compactMapValues { ($0 as? [String: Any]).flatMap(Signature.init(data:)) }
        ledger = (d["ledger"] as? [[String: Any]] ?? []).compactMap(LedgerEntry.init(data:))
        let shared = d["shared"] as? [String: Any] ?? [:]
        self.shared = Upload(chars: int(shared["chars"]), by: shared["by"] as? String ?? sharedBy, at: shared["at"] as? String ?? createdAt)
        run = d["run"] as? String
        deposit = (d["deposit"] as? NSNumber)?.doubleValue
        cases = (d["cases"] as? [String: Any] ?? [:]).compactMapValues { byKey in
            (byKey as? [String: Any])?.compactMapValues { ($0 as? [String: Any]).flatMap(PartyCase.init(data:)) }
        }
    }
}

nonisolated extension PartyCase {
    init?(data d: [String: Any]) {
        guard let text = d["text"] as? String else { return nil }
        self.init(text: text, src: d["src"] as? String ?? "code", device: d["device"] as? String ?? "chrome", edited: d["edited"] as? Bool ?? false,
                  at: d["at"] as? String ?? "", modelSentences: d["modelSentences"] as? [String])
    }

    /// Firestore refuses nil, so absent fields are left out, as the web app's JSON round trip does.
    var data: [String: Any] {
        var d: [String: Any] = ["text": text, "src": src, "device": device, "edited": edited, "at": at]
        if let modelSentences { d["modelSentences"] = modelSentences }
        return d
    }
}

nonisolated private func int(_ v: Any?) -> Int { (v as? NSNumber)?.intValue ?? 0 }

nonisolated extension SharedLine {
    init?(data d: [String: Any]) {
        guard let key = d["key"] as? String, let s = d["state"] as? [String: Any], let kind = s["kind"] as? String else { return nil }
        self.key = key
        room = d["room"] as? String ?? ""
        item = d["item"] as? String ?? ""
        mark = d["mark"] as? String
        words = d["words"] as? String ?? ""
        amount = (d["amount"] as? NSNumber)?.doubleValue
        earlier = (d["earlier"] as? [[String: Any]] ?? []).map { EarlierRecord(source: $0["source"] as? String ?? "", text: $0["text"] as? String ?? "") }
        switch kind {
        case "already": state = .already(source: s["source"] as? String ?? "", quote: s["quote"] as? String ?? "", by: s["by"] as? String ?? "on_device")
        case "worse": state = .worse(source: s["source"] as? String ?? "", quote: s["quote"] as? String ?? "", by: s["by"] as? String ?? "on_device",
                                     why: s["why"] as? String ?? "")
        case "new": state = .new(reason: s["reason"] as? String ?? "", by: s["by"] as? String ?? "code")
        default: state = .look(reason: s["reason"] as? String ?? "")
        }
        if let m = d["match"] as? [String: Any], let sentence = m["sentence"] as? String {
            // A sentence that only says a word is itself is not shown or reused, as withShownMatch in Shared.tsx. The
            // signed statement doesn't include it, so leaving it out changes no signature.
            let quote: String? = switch state {
            case let .already(_, q, _), let .worse(_, q, _, _): q
            default: nil
            }
            if quote.map({ CaseWriter.shows(sentence, words: words, quote: $0) }) ?? true {
                match = Match(sentence: sentence, src: m["src"] as? String ?? "on_device")
            }
        }
    }
}

nonisolated extension SecondOpinion {
    /// The iPhone found the mark in an earlier record, but smaller: the web app's verdict word stays "already
    /// recorded" and the reason says why the line stays open.
    var isWorse: Bool { verdict == "already recorded" && reason != nil }

    init?(data d: [String: Any]) {
        guard let verdict = d["verdict"] as? String else { return nil }
        self.init(device: d["device"] as? String ?? "iphone", verdict: verdict, source: d["source"] as? String, quote: d["quote"] as? String,
                  reason: d["reason"] as? String, ms: int(d["ms"]), at: d["at"] as? String ?? "", where: d["where"] as? String,
                  model: d["model"] as? String)
    }

    init(_ v: EarlierVerdict, ms: Int, at: String) {
        var source: String?, quote: String?, reason: String?
        switch v {
        case let .already(s, q): source = s; quote = q
        case let .worse(s, q, why): source = s; quote = q; reason = why
        case let .notRecorded(r), let .unclear(r): reason = r
        case let .invalid(e): reason = e
        }
        self.init(device: "iphone", verdict: v.word, source: source, quote: quote, reason: reason, ms: ms, at: at)
    }

    /// Firestore refuses nil, so absent fields are left out, as the web app's JSON round trip does.
    var data: [String: Any] {
        var d: [String: Any] = ["device": device, "verdict": verdict, "ms": ms, "at": at]
        if let source { d["source"] = source }
        if let quote { d["quote"] = quote }
        if let reason { d["reason"] = reason }
        if let `where` { d["where"] = `where` }
        if let model { d["model"] = model }
        return d
    }
}

nonisolated extension Signature {
    init?(data d: [String: Any]) {
        guard let at = d["at"] as? String else { return nil }
        self.init(at: at, device: d["device"] as? String ?? "chrome", publicKey: d["publicKey"] as? String, sig: d["sig"] as? String,
                  digest: d["digest"] as? String, keyStore: d["keyStore"] as? String)
    }
}

nonisolated extension LedgerEntry {
    init?(data d: [String: Any]) {
        guard let w = d["where"] as? String else { return nil }
        self.init(where: w, step: d["step"] as? String ?? "", ms: int(d["ms"]), sent: int(d["sent"]), outcome: d["outcome"] as? String ?? "",
                  consentBy: d["consentBy"] as? String, at: d["at"] as? String ?? "", device: d["device"] as? String ?? "chrome")
    }

    var data: [String: Any] {
        var d: [String: Any] = ["where": `where`, "step": step, "ms": ms, "sent": sent, "outcome": outcome, "at": at, "device": device]
        if let consentBy { d["consentBy"] = consentBy }
        return d
    }
}

// MARK: Codes and links

nonisolated enum ReviewCode {
    static let alphabet = Set("abcdefghjkmnpqrstuvwxyz23456789")

    static func isValid(_ s: String) -> Bool { s.count == 12 && s.allSatisfy(alphabet.contains) }

    /// Hyphens a code may be typed with: the plain one and the Unicode hyphens a keyboard or a paste can bring.
    private static let separators: Set<Character> = ["-", "\u{2010}", "\u{2011}", "\u{2012}", "\u{2013}", "\u{2212}"]

    /// Accepts a bare code, a https://gethandover.vercel.app/r/CODE link or a handover://r/CODE link.
    /// A bare code may be typed in groups, with spaces or hyphens inside it, like "y3ma jqk4 t6hv" or
    /// "Y3MA-JQK4-T6HV". Returns the code and, if the link names one, the party.
    static func parse(_ input: String) -> (code: String, party: Party?)? {
        let t = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let compact = String(t.lowercased().filter { !$0.isWhitespace && !separators.contains($0) })
        if isValid(compact) { return (compact, nil) }
        guard let url = URL(string: t), let comps = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        var parts = url.pathComponents.filter { $0 != "/" }
        if url.scheme == "handover", let host = url.host { parts.insert(host, at: 0) }
        guard let i = parts.firstIndex(of: "r"), i + 1 < parts.count else { return nil }
        let code = parts[i + 1].lowercased()
        guard isValid(code) else { return nil }
        let party = comps.queryItems?.first { $0.name == "party" }?.value.flatMap(Party.init(rawValue:))
        return (code, party)
    }
}

nonisolated enum Clock {
    /// The same shape as JavaScript's toISOString, so both apps sort and print times alike.
    static func iso(_ date: Date = Date()) -> String {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: date)
    }

    static func date(_ iso: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }
}
