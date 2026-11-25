// Compares the Swift port with answers the web app's own TypeScript gave (Parity.json, made by
// ios/scripts/make-parity.mjs). Any drift between text.ts and EarlierCheck.swift fails here, the place check included.
@testable import Handover
import XCTest

final class ParityTests: XCTestCase {
    private var fixture: [String: Any] = [:]

    override func setUpWithError() throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "Parity", withExtension: "json"))
        fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
    }

    private func records(_ a: Any?) -> [EarlierRecord] {
        (a as? [[String: String]] ?? []).map { EarlierRecord(source: $0["source"]!, text: $0["text"]!) }
    }

    private func expected(_ r: [String: Any]) -> EarlierVerdict {
        switch r["verdict"] as! String {
        case "already recorded":
            if let why = r["worse"] as? String { .worse(source: r["source"] as! String, quote: r["quote"] as! String, why: why) }
            else { .already(source: r["source"] as! String, quote: r["quote"] as! String) }
        case "not recorded": .notRecorded(reason: r["reason"] as? String)
        case "unclear": .unclear(reason: r["reason"] as? String)
        default: .invalid(error: r["error"] as! String)
        }
    }

    func testPromptIsByteForByteTheWebAppsPrompt() {
        let cases = fixture["prompts"] as! [[String: Any]]
        XCTAssertEqual(cases.count, 4)
        for c in cases {
            let p = EarlierCheck.prompt(claim: c["claim"] as! String, item: c["item"] as! String, earlier: records(c["earlier"]))
            XCTAssertEqual(p, c["prompt"] as! String)
        }
    }

    func testCheckEarlierGivesTheWebAppsAnswer() {
        let cases = fixture["checks"] as! [[String: Any]]
        XCTAssertEqual(cases.count, 30)
        for c in cases {
            let got = EarlierCheck.check(raw: c["raw"] as! String, earlier: records(c["earlier"]), mark: c["mark"] as? String, claim: c["claim"] as? String)
            XCTAssertEqual(got, expected(c["result"] as! [String: Any]), c["raw"] as! String)
        }
    }

    func testQuoteMentionsAgreesForEveryMarkAndPhrase() {
        let cases = fixture["mentions"] as! [[String: Any]]
        XCTAssertEqual(cases.count, 840)
        for c in cases {
            let mark = c["mark"] as! String, quote = c["quote"] as! String
            XCTAssertEqual(MarkWords.quoteMentions(mark, quote), c["result"] as! Bool, "\(mark): \(quote)")
        }
    }

    func testNoEarlierMentionAgrees() {
        for c in fixture["noMention"] as! [[String: Any]] {
            XCTAssertEqual(EarlierCheck.noEarlierMention(mark: c["mark"] as? String, earlier: records(c["earlier"])), c["result"] as! Bool)
        }
    }

    func testWorseThanAgrees() {
        let cases = fixture["worse"] as! [[String: Any]]
        XCTAssertEqual(cases.count, 33)
        for c in cases {
            let claim = c["claim"] as! String, earlier = c["earlier"] as! String
            XCTAssertEqual(EarlierCheck.worseThan(claim, earlier), c["result"] as? String, "\(claim) | \(earlier)")
        }
    }

    func testDifferentPlaceAgrees() {
        let cases = fixture["places"] as! [[String: Any]]
        XCTAssertEqual(cases.count, 17)
        for c in cases {
            let claim = c["claim"] as! String, earlier = c["earlier"] as! String
            XCTAssertEqual(EarlierCheck.differentPlace(claim, earlier), c["result"] as? String, "\(claim) | \(earlier)")
        }
    }

    func testSentenceWithAgrees() {
        let cases = fixture["sentences"] as! [[String: Any]]
        XCTAssertEqual(cases.count, 8)
        for c in cases {
            let text = c["text"] as! String, quote = c["quote"] as! String
            XCTAssertEqual(EarlierCheck.sentenceWith(text, quote), c["result"] as! String, "\(text) | \(quote)")
        }
    }
}
