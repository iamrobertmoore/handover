// "No code? Try the sample flat": each person who taps it gets their own copy of the made-up sample's shared review,
// to agree, dispute and sign without meeting anyone else's answers. The template is a review shared as the landlord
// from the web app's recorded run of the sample. Only what the sharer put there is copied: the lines, the sharer's
// stances and the ledger of the first check. Nobody else's stances, double-checks, cases or signatures come across.
import Foundation

nonisolated enum SampleCopy {
    /// The template review. Opening it by its code would work too, but every copy starts from it as first shared.
    static let templateCode = "7nzmzmtcesdf"

    /// The new review's fields, as the Firestore rules allow a review to be created, or nil if the template does not
    /// look like a shared review.
    static func fresh(from t: [String: Any], at: String) -> [String: Any]? {
        guard (t["v"] as? NSNumber)?.intValue == 1, let by = t["sharedBy"] as? String, Party(rawValue: by) != nil,
              let lines = t["lines"] as? [Any], !lines.isEmpty else { return nil }
        var d: [String: Any] = [
            "v": 1, "createdAt": at, "sharedBy": by, "lines": lines,
            "checkOutDate": t["checkOutDate"] ?? NSNull(),
            "checkedAgainst": t["checkedAgainst"] as? [Any] ?? [],
            "secondOpinions": [String: Any](), "signatures": [String: Any](),
        ]
        var stances: [String: Any] = [:]
        for (key, value) in t["stances"] as? [String: Any] ?? [:] {
            if let s = (value as? [String: Any])?[by] { stances[key] = [by: s] }
        }
        d["stances"] = stances
        // The first check ran in the sharer's browser; anything an iPhone added later is someone else's.
        d["ledger"] = (t["ledger"] as? [Any] ?? []).filter { (($0 as? [String: Any])?["device"] as? String) != "iphone" }
        if var shared = t["shared"] as? [String: Any] {
            shared["at"] = at
            d["shared"] = shared
        }
        if let run = t["run"] as? String { d["run"] = run }
        if let deposit = t["deposit"] as? NSNumber { d["deposit"] = deposit }
        return d
    }
}

extension ReviewCode {
    /// A new code from the same 31-letter alphabet the web app uses.
    nonisolated static func make() -> String {
        let letters = Array("abcdefghjkmnpqrstuvwxyz23456789")
        var rng = SystemRandomNumberGenerator()
        return String((0..<12).map { _ in letters[Int.random(in: 0..<letters.count, using: &rng)] })
    }
}
