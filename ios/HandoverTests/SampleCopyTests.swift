// "No code? Try the sample flat": the copy keeps what the sharer put in the template and nothing anyone added later,
// and has only the fields the Firestore rules let a new review have.
@testable import Handover
import XCTest

final class SampleCopyTests: XCTestCase {
    private let template: [String: Any] = [
        "v": NSNumber(value: 1), "createdAt": "2026-11-26T18:40:00.000Z", "sharedBy": "landlord", "checkOutDate": "2026-09-18",
        "checkedAgainst": ["this tenancy's check-in"], "lines": [["key": "a", "words": "scuffing"], ["key": "b", "words": "burn mark"]],
        "stances": ["a": ["landlord": "agree", "tenant": "dispute"], "b": ["tenant": "agree"]],
        "secondOpinions": ["a": ["verdict": "already"]],
        "signatures": ["tenant": ["at": "x", "device": "iphone", "publicKey": "k", "sig": "s", "digest": "d"]],
        "cases": ["tenant": ["a": ["text": "mine"]]],
        "ledger": [["step": "check", "device": "chrome"], ["step": "double-check", "device": "iphone"]],
        "shared": ["chars": NSNumber(value: 5699), "by": "landlord", "at": "2026-11-26T18:40:00.000Z"],
        "run": "recorded", "deposit": NSNumber(value: 1200),
    ]

    func testCopiesOnlyWhatTheSharerPutThere() throws {
        let d = try XCTUnwrap(SampleCopy.fresh(from: template, at: "2026-11-27T09:00:00.000Z"))
        XCTAssertEqual(d["createdAt"] as? String, "2026-11-27T09:00:00.000Z")
        XCTAssertEqual((d["lines"] as? [Any])?.count, 2)
        XCTAssertEqual(d["stances"] as? [String: [String: String]], ["a": ["landlord": "agree"]])
        XCTAssertEqual((d["secondOpinions"] as? [String: Any])?.count, 0)
        XCTAssertEqual((d["signatures"] as? [String: Any])?.count, 0)
        XCTAssertNil(d["cases"])
        XCTAssertEqual((d["ledger"] as? [[String: String]])?.map { $0["device"] }, ["chrome"])
        XCTAssertEqual((d["shared"] as? [String: Any])?["at"] as? String, "2026-11-27T09:00:00.000Z")
        XCTAssertEqual(d["run"] as? String, "recorded")
        XCTAssertEqual((d["deposit"] as? NSNumber)?.intValue, 1200)
    }

    func testHasOnlyTheFieldsTheRulesAllowOnCreate() throws {
        let d = try XCTUnwrap(SampleCopy.fresh(from: template, at: "2026-11-27T09:00:00.000Z"))
        let allowed: Set<String> = ["v", "createdAt", "sharedBy", "checkOutDate", "checkedAgainst", "lines", "stances", "secondOpinions",
                                    "signatures", "ledger", "shared", "run", "deposit"]
        XCTAssertTrue(Set(d.keys).isSubset(of: allowed), "\(Set(d.keys).subtracting(allowed))")
    }

    func testRefusesSomethingThatIsNotASharedReview() {
        XCTAssertNil(SampleCopy.fresh(from: [:], at: "x"))
        XCTAssertNil(SampleCopy.fresh(from: ["v": NSNumber(value: 1), "sharedBy": "someone", "lines": [["key": "a"]]], at: "x"))
        XCTAssertNil(SampleCopy.fresh(from: ["v": NSNumber(value: 1), "sharedBy": "landlord", "lines": [Any]()], at: "x"))
    }

    func testNewCodesAreValidAndDiffer() {
        let codes = (0..<50).map { _ in ReviewCode.make() }
        XCTAssertTrue(codes.allSatisfy(ReviewCode.isValid))
        XCTAssertEqual(Set(codes).count, codes.count)
    }
}
