// What a party signs: the exact lines of the shared review and their own view of each, as plain text. This is a
// port of src/core/statement.ts and must build the same text byte for byte, so a signature made on an iPhone checks
// in Chrome and the other way round. The signature is ECDSA P-256 with SHA-256 over the UTF-8 bytes of that text.
// Stored on the review as base64url without padding: publicKey is the raw uncompressed point (65 bytes, 0x04 first),
// sig is raw r||s (64 bytes), digest is the SHA-256 of the text in lowercase hex.
import CryptoKit
import Foundation

nonisolated enum Statement {
    static let version = "handover-statement-v1"

    /// The statement text: a header block (with a fifth line for the deposit when the review has one), then one row per review line in the review's own order, with key, room,
    /// item, the clerk's words, the verdict, the earlier quote, the proposed deduction and this party's view. Then one
    /// row for each of this party's own cases for the deposit scheme, in the review's line order: "case", the line key,
    /// the words. A review without cases builds the same text as before, so older signatures still check.
    static func text(_ review: SharedReview, code: String, party: Party, signedAt: String) -> String {
        var head = [version, "review \(field(code))", "party \(party.rawValue)", "signed \(field(signedAt))"]
        // The deposit is signed too when one was given; a review without one keeps the original four header lines.
        if let deposit = review.deposit, deposit != 0, !deposit.isNaN { head.append("deposit \(field(jsNumber(deposit)))") }
        let rows = review.lines.map { l -> String in
            let (kind, quote): (String, String) = switch l.state {
            case let .already(_, q, _): ("already", q)
            case let .worse(_, q, _, _): ("worse", q)
            case .new: ("new", "")
            case .look: ("look", "")
            }
            let amount = l.amount.map(jsNumber) ?? ""
            let stance = review.stances[l.key]?[party.rawValue] ?? ""
            return [l.key, l.room, l.item, l.words, kind, quote, amount, stance].map(field).joined(separator: "\t")
        }
        let mine = review.cases[party.rawValue] ?? [:]
        let cases = review.lines.compactMap { l -> String? in
            guard let c = mine[l.key], !c.text.isEmpty else { return nil }
            return ["case", l.key, c.text].map(field).joined(separator: "\t")
        }
        return (head + rows + cases).joined(separator: "\n") + "\n"
    }

    /// A field as it appears in the statement: each run of tabs and line breaks becomes one space, then the ends are
    /// trimmed the way JavaScript's String.prototype.trim does. Runs of plain spaces inside stay as they are.
    static func field(_ s: String) -> String {
        jsTrim(flattened(s))
    }

    /// Each run of tabs and line breaks becomes one space.
    private static func flattened(_ s: String) -> String {
        var out = String.UnicodeScalarView()
        var inBreak = false
        for u in s.unicodeScalars {
            if u == "\t" || u == "\r" || u == "\n" {
                if !inBreak { out.append(" ") }
                inBreak = true
            } else {
                out.append(u)
                inBreak = false
            }
        }
        return String(out)
    }

    /// JavaScript's String.prototype.trim.
    static func jsTrim(_ s: String) -> String {
        var scalars = Array(s.unicodeScalars)
        while let f = scalars.first, jsWhitespace.contains(f.value) { scalars.removeFirst() }
        while let l = scalars.last, jsWhitespace.contains(l.value) { scalars.removeLast() }
        var v = String.UnicodeScalarView()
        v.append(contentsOf: scalars)
        return String(v)
    }

    /// What JavaScript's trim removes: WhiteSpace (tab, VT, FF, space, NBSP, BOM and the Zs spaces) and
    /// LineTerminator (LF, CR, LS, PS). Not the same set as Foundation's whitespacesAndNewlines.
    static let jsWhitespace: Set<UInt32> = [
        0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x20, 0xA0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003, 0x2004, 0x2005, 0x2006,
        0x2007, 0x2008, 0x2009, 0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF,
    ]

    /// A number as JavaScript's String(number) prints it: 45 is "45", 90.5 is "90.5", 1e21 is "1e+21".
    static func jsNumber(_ d: Double) -> String {
        if d.isNaN { return "NaN" }
        if d.isInfinite { return d < 0 ? "-Infinity" : "Infinity" }
        if d == 0 { return "0" }
        // Swift's description is the shortest decimal that round-trips, the same digits JavaScript picks.
        var desc = "\(abs(d))"
        var exp = 0
        if let e = desc.firstIndex(where: { $0 == "e" || $0 == "E" }) {
            exp = Int(desc[desc.index(after: e)...].replacingOccurrences(of: "+", with: "")) ?? 0
            desc = String(desc[..<e])
        }
        let parts = desc.split(separator: ".", omittingEmptySubsequences: false)
        let intPart = String(parts[0]), fracPart = parts.count > 1 ? String(parts[1]) : ""
        var digits = Array(intPart + fracPart)
        var n = intPart.count + exp // value = 0.digits x 10^n
        while digits.first == "0" { digits.removeFirst(); n -= 1 }
        while digits.last == "0" { digits.removeLast() }
        let k = digits.count
        let s = String(digits)
        let body: String
        if k <= n && n <= 21 {
            body = s + String(repeating: "0", count: n - k)
        } else if 0 < n && n <= 21 {
            body = String(digits[0..<n]) + "." + String(digits[n...])
        } else if -6 < n && n <= 0 {
            body = "0." + String(repeating: "0", count: -n) + s
        } else {
            let e = n - 1
            let sign = e < 0 ? "-" : "+"
            body = (k == 1 ? s : String(digits[0]) + "." + String(digits[1...])) + "e" + sign + String(abs(e))
        }
        return (d < 0 ? "-" : "") + body
    }

    // MARK: Hashes and keys

    /// SHA-256 of the statement, in lowercase hex: the short form printed in the evidence pack.
    static func digest(_ text: String) -> String { hex(Data(SHA256.hash(data: Data(text.utf8)))) }

    /// A readable fingerprint of a public key: the first 8 bytes of the SHA-256 of its raw bytes, in four groups.
    static func fingerprint(_ publicKey: Data) -> String {
        let h = hex(Data(SHA256.hash(data: publicKey).prefix(8))).uppercased()
        return stride(from: 0, to: h.count, by: 4).map { i in
            let a = h.index(h.startIndex, offsetBy: i)
            return String(h[a..<h.index(a, offsetBy: 4)])
        }.joined(separator: " ")
    }

    static func hex(_ d: Data) -> String { d.map { String(format: "%02x", $0) }.joined() }

    static func b64url(_ d: Data) -> String {
        d.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    static func fromB64url(_ s: String) -> Data? {
        var b = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        b += String(repeating: "=", count: (4 - b.count % 4) % 4)
        return Data(base64Encoded: b)
    }

    // MARK: Signing and checking

    /// The fields stored on the review beside `at` and `device`.
    struct Signed: Equatable, Sendable {
        var publicKey: String
        var sig: String
        var digest: String
    }

    static func sign(_ text: String, with key: DeviceKey) throws -> Signed {
        let sig = try key.signature(for: Data(text.utf8))
        return Signed(publicKey: b64url(key.publicKey.x963Representation), sig: b64url(sig.rawRepresentation), digest: digest(text))
    }

    enum Verdict: Equatable, Sendable {
        case ok(fingerprint: String, digest: String)
        case failed(reason: String)

        var ok: Bool { if case .ok = self { true } else { false } }
    }

    /// Checks one party's signature against the review as it stands now.
    static func verify(_ review: SharedReview, code: String, party: Party, signature s: Signature?) -> Verdict {
        guard let s else { return .failed(reason: "not signed yet") }
        guard let pk = s.publicKey, let sg = s.sig else { return .failed(reason: "signed before signatures were added") }
        guard let keyData = fromB64url(pk), let sigData = fromB64url(sg),
              let key = try? P256.Signing.PublicKey(x963Representation: keyData),
              let sig = try? P256.Signing.ECDSASignature(rawRepresentation: sigData)
        else { return .failed(reason: "the signature could not be read") }
        let text = text(review, code: code, party: party, signedAt: s.at)
        guard key.isValidSignature(sig, for: Data(text.utf8)) else {
            return .failed(reason: "the signature does not match the review as it stands now")
        }
        return .ok(fingerprint: fingerprint(keyData), digest: digest(text))
    }
}
