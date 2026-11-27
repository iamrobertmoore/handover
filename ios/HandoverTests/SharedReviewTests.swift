@testable import Handover
import XCTest

final class SharedReviewTests: XCTestCase {
    func testParsesCodesAndLinks() {
        XCTAssertEqual(ReviewCode.parse("k7m2q9xr4tpa")?.code, "k7m2q9xr4tpa")
        XCTAssertEqual(ReviewCode.parse("  K7M2Q9XR4TPA \n")?.code, "k7m2q9xr4tpa")
        XCTAssertEqual(ReviewCode.parse("https://gethandover.vercel.app/r/k7m2q9xr4tpa")?.code, "k7m2q9xr4tpa")
        XCTAssertEqual(ReviewCode.parse("handover://r/k7m2q9xr4tpa")?.code, "k7m2q9xr4tpa")
        XCTAssertEqual(ReviewCode.parse("handover://r/k7m2q9xr4tpa?party=landlord")?.party, .landlord)
        XCTAssertNil(ReviewCode.parse("k7m2q9xr4tp"), "too short")
        XCTAssertNil(ReviewCode.parse("k7m2q9xr4tp1"), "1 is not in the alphabet")
        XCTAssertNil(ReviewCode.parse("https://gethandover.vercel.app/x/k7m2q9xr4tpa"))
    }

    func testParsesCodesTypedInGroups() {
        XCTAssertEqual(ReviewCode.parse("y3ma jqk4 t6hv")?.code, "y3majqk4t6hv")
        XCTAssertEqual(ReviewCode.parse("Y3MA-JQK4-T6HV")?.code, "y3majqk4t6hv")
        XCTAssertEqual(ReviewCode.parse(" y3ma - jqk4 - t6hv ")?.code, "y3majqk4t6hv")
        XCTAssertEqual(ReviewCode.parse("y3ma\u{2011}jqk4\u{2011}t6hv")?.code, "y3majqk4t6hv", "a non-breaking hyphen")
        XCTAssertNil(ReviewCode.parse("y3ma-jqk4-t6hv")?.party)
        XCTAssertNil(ReviewCode.parse("y3ma jqk4 t6h"), "too short once grouped")
        XCTAssertNil(ReviewCode.parse("y3ma_jqk4_t6hv"), "only spaces and hyphens are dropped")
    }

    private let doc: [String: Any] = [
        "v": 1, "createdAt": "2026-11-25T10:00:00.000Z", "sharedBy": "landlord", "checkOutDate": "2026-09-18",
        "checkedAgainst": ["the 2024 report", "the check-in column"],
        "lines": [
            ["key": "2_1-0", "room": "Hall", "item": "Walls", "mark": "scuff", "words": "scuffing to wall by socket",
             "earlier": [["source": "2024 report, hall, walls", "text": "Scuffing to wall by socket."]],
             "state": ["kind": "already", "source": "2024 report, hall, walls", "quote": "Scuffing to wall by socket", "by": "on_device"]],
            ["key": "4_1-0", "room": "Kitchen", "item": "Worktops", "mark": "burn", "words": "burn mark", "earlier": [],
             "state": ["kind": "new", "reason": "no earlier record for this item", "by": "code"]],
            ["key": "9_1-0", "room": "Hall", "item": "Ceiling", "mark": NSNull(), "words": "As Check In + something", "earlier": [],
             "state": ["kind": "look", "reason": "the on-device model could not read this note"]],
        ],
        "stances": ["2_1-0": ["tenant": "agree", "landlord": "agree"], "4_1-0": ["tenant": "dispute"]],
        "secondOpinions": ["2_1-0": ["device": "iphone", "verdict": "already recorded", "quote": "Scuffing", "source": "s", "ms": 812, "at": "x"]],
        "signatures": ["landlord": ["at": "2026-11-25T10:05:00.000Z", "device": "chrome"]],
        "ledger": [["where": "on_device", "step": "read note", "ms": 1200, "sent": 0, "outcome": "1 marks", "at": "x", "device": "chrome"]],
        "shared": ["chars": 420, "by": "landlord", "at": "2026-11-25T10:00:00.000Z"],
    ]

    func testReadsTheWebAppsDocument() throws {
        let r = try XCTUnwrap(SharedReview(data: doc))
        XCTAssertEqual(r.lines.count, 3)
        XCTAssertNil(r.lines[2].mark)
        XCTAssertEqual(r.stillToDiscuss, 2)
        XCTAssertEqual(r.rooms.map(\.room), ["Hall", "Kitchen"])
        XCTAssertEqual(r.stance("4_1-0", .tenant), .dispute)
        XCTAssertEqual(r.secondOpinions["2_1-0"]?.ms, 812)
        XCTAssertEqual(r.ledger.first?.where, "on_device")
        XCTAssertEqual(r.shared.chars, 420)
        XCTAssertFalse(r.canSign(.tenant), "no view yet on the third line")
        XCTAssertFalse(r.bothSigned)
    }

    func testListsTheLinesStillWaitingForAViewInTheOrderShown() throws {
        let r = try XCTUnwrap(SharedReview(data: doc))
        let shown = r.rooms.flatMap(\.lines).map(\.key)
        XCTAssertEqual(r.waiting(.tenant).map(\.key), shown.filter { r.stance($0, .tenant) == nil })
        XCTAssertFalse(r.waiting(.tenant).isEmpty)
        var d = doc
        d["stances"] = ["2_1-0": ["tenant": "agree"], "4_1-0": ["tenant": "dispute"], "9_1-0": ["tenant": "agree"]]
        XCTAssertEqual(try XCTUnwrap(SharedReview(data: d)).waiting(.tenant).count, 0)
        XCTAssertEqual(try XCTUnwrap(SharedReview(data: d)).waiting(.landlord).map(\.key), shown)
    }

    func testSignOnlyWithAViewOnEveryLineAndClosedWhenBothSigned() throws {
        var d = doc
        d["stances"] = ["2_1-0": ["tenant": "agree"], "4_1-0": ["tenant": "dispute"], "9_1-0": ["tenant": "agree"]]
        var r = try XCTUnwrap(SharedReview(data: d))
        XCTAssertTrue(r.canSign(.tenant))
        XCTAssertFalse(r.canSign(.landlord))
        r.signatures["tenant"] = Signature(at: "x", device: "iphone")
        XCTAssertTrue(r.bothSigned)
    }

    func testSecondOpinionLeavesOutEmptyFieldsAsFirestoreNeeds() {
        let o = SecondOpinion(.notRecorded(reason: nil), ms: 0, at: "t")
        XCTAssertEqual(Set(o.data.keys), ["device", "verdict", "ms", "at"])
        XCTAssertEqual(o.data["verdict"] as? String, "not recorded")
        let a = SecondOpinion(.already(source: "s", quote: "q"), ms: 5, at: "t")
        XCTAssertEqual(a.data["quote"] as? String, "q")
        XCTAssertEqual(a.device, "iphone")
    }

    func testTimesLookLikeJavaScriptISOStrings() {
        let s = Clock.iso(Date(timeIntervalSince1970: 1_790_000_000.123))
        XCTAssertTrue(s.hasSuffix(".123Z"), s)
    }

    // A line an earlier record has only in a smaller form, and the money from the stances (money() in shared.ts)
    private let moneyDoc: [String: Any] = [
        "createdAt": "x", "sharedBy": "landlord", "checkedAgainst": [],
        "lines": [
            ["key": "a", "room": "Hall", "item": "Walls", "mark": "scuff", "words": "scuffing", "earlier": [], "amount": 40,
             "state": ["kind": "already", "source": "s", "quote": "Scuffing", "by": "on_device"]],
            ["key": "b", "room": "Hall", "item": "Ceiling", "mark": "crack", "words": "Crack to ceiling", "earlier": [], "amount": 120,
             "state": ["kind": "worse", "source": "2024 report", "quote": "crack to ceiling", "by": "on_device", "why": #"the earlier record says "hairline""#]],
            ["key": "c", "room": "Kitchen", "item": "Worktops", "mark": "burn", "words": "burn mark", "earlier": [], "amount": 1250.5,
             "state": ["kind": "new", "reason": "no earlier record for this item", "by": "code"]],
            ["key": "d", "room": "Kitchen", "item": "Oven", "mark": "dirt", "words": "grease", "earlier": [], "amount": 60,
             "state": ["kind": "new", "reason": "not in any earlier record", "by": "on_device"]],
            ["key": "e", "room": "Kitchen", "item": "Floor", "mark": "stain", "words": "stain", "earlier": [],
             "state": ["kind": "look", "reason": "an earlier record may cover it"]],
        ],
        "stances": ["a": ["tenant": "agree", "landlord": "agree"], "b": ["tenant": "agree", "landlord": "agree"],
                    "c": ["tenant": "dispute", "landlord": "agree"], "d": ["landlord": "agree"]],
    ]

    func testReadsAWorseLineAndCountsItAsStillToDiscuss() throws {
        let r = try XCTUnwrap(SharedReview(data: moneyDoc))
        XCTAssertEqual(r.lines[1].state, .worse(source: "2024 report", quote: "crack to ceiling", by: "on_device", why: #"the earlier record says "hairline""#))
        XCTAssertEqual(r.stillToDiscuss, 4, "only the plain already-recorded line is struck")
        XCTAssertEqual(r.lines.map(\.amount), [40, 120, 1250.5, 60, nil])
    }

    @MainActor func testMoneyFollowsTheStances() throws {
        let m = try XCTUnwrap(SharedReview(data: moneyDoc)).money
        XCTAssertEqual(m, SharedReview.Money(proposed: 1470.5, alreadyRecorded: 40, agreed: 120, dropped: 40, disputed: 1250.5, open: 60))
        XCTAssertEqual(Format.pounds(m.proposed), "\u{00A3}1,470.5")
        XCTAssertEqual(Format.pounds(1250, grouped: false), "\u{00A3}1250")
    }

    // The deposit and how the first check ran (depositSplit() and run in shared.ts)
    func testReadsTheDepositAndTheRun() throws {
        var d = moneyDoc
        XCTAssertNil(try XCTUnwrap(SharedReview(data: d)).depositSplit, "no deposit, no split")
        XCTAssertFalse(try XCTUnwrap(SharedReview(data: d)).isRecorded)
        d["deposit"] = 0
        XCTAssertNil(try XCTUnwrap(SharedReview(data: d)).depositSplit, "a deposit of 0 is no deposit, as in JavaScript")
        d["deposit"] = 2000
        d["run"] = "recorded"
        let r = try XCTUnwrap(SharedReview(data: d))
        XCTAssertTrue(r.isRecorded)
        XCTAssertEqual(r.deposit, 2000)
        // Agreed 120 to the landlord; disputed 1250.5 and open 60 held; the rest back to the tenant.
        XCTAssertEqual(r.depositSplit, SharedReview.DepositSplit(deposit: 2000, toLandlord: 120, held: 1310.5, disputed: 1250.5, open: 60, toTenant: 569.5))
    }

    func testTheTenantNeverGetsLessThanNothing() throws {
        var d = moneyDoc
        d["deposit"] = 1000
        let s = try XCTUnwrap(try XCTUnwrap(SharedReview(data: d)).depositSplit)
        XCTAssertEqual(s.toTenant, 0)
        XCTAssertEqual(s.toLandlord, 120)
        XCTAssertEqual(s.held, 1310.5)
    }

    @MainActor func testTheExampleSplit() throws {
        let d: [String: Any] = [
            "createdAt": "x", "sharedBy": "landlord", "checkedAgainst": [], "deposit": 1200,
            "lines": [
                ["key": "a", "room": "Hall", "item": "Walls", "mark": "scuff", "words": "scuffing", "earlier": [], "amount": 505,
                 "state": ["kind": "new", "reason": "", "by": "on_device"]],
                ["key": "b", "room": "Hall", "item": "Ceiling", "mark": "crack", "words": "crack", "earlier": [], "amount": 90,
                 "state": ["kind": "new", "reason": "", "by": "on_device"]],
            ],
            "stances": ["a": ["tenant": "agree", "landlord": "agree"], "b": ["tenant": "dispute", "landlord": "agree"]],
        ]
        let s = try XCTUnwrap(try XCTUnwrap(SharedReview(data: d)).depositSplit)
        XCTAssertEqual(s, SharedReview.DepositSplit(deposit: 1200, toLandlord: 505, held: 90, disputed: 90, open: 0, toTenant: 605))
        XCTAssertEqual(Format.pounds(s.deposit), "\u{00A3}1,200")
    }
}
