// The cases from src/ai/text.test.ts and src/core/review.test.ts that apply to the iPhone's second reading.
@testable import Handover
import XCTest

final class EarlierCheckTests: XCTestCase {
    private func json(_ o: [String: Any]) -> String { String(data: try! JSONSerialization.data(withJSONObject: o), encoding: .utf8)! }

    // checkEarlier
    let earlier = [EarlierRecord(source: "2024 check-out, Bedroom One, Walls", text: "Light scuffs. Small dent behind door to high level.")]

    func testAcceptsAlreadyRecordedWhenQuoteIsInEarlierRecord() {
        let raw = json(["verdict": "already recorded", "source": "x", "quote": "Small dent behind door to high level"])
        XCTAssertEqual(EarlierCheck.check(raw: raw, earlier: earlier), .already(source: "2024 check-out, Bedroom One, Walls", quote: "Small dent behind door to high level"))
    }

    func testDropsQuoteMarksTheModelWrapsAroundItsQuote() {
        let raw = json(["verdict": "already recorded", "source": "x", "quote": "\"Small dent behind door.\""])
        XCTAssertEqual(EarlierCheck.check(raw: raw, earlier: earlier), .already(source: "2024 check-out, Bedroom One, Walls", quote: "Small dent behind door."))
    }

    func testDowngradesToUnclearWhenQuoteIsNotReallyThere() {
        let raw = json(["verdict": "already recorded", "source": "x", "quote": "dent noted by the door frame"])
        XCTAssertEqual(EarlierCheck.check(raw: raw, earlier: earlier), .unclear(reason: "the quoted words are not in any earlier record"))
    }

    func testPassesNotRecordedAndUnclearThrough() {
        XCTAssertEqual(EarlierCheck.check(raw: json(["verdict": "not recorded", "source": "", "quote": ""]), earlier: earlier), .notRecorded(reason: nil))
        XCTAssertEqual(EarlierCheck.check(raw: json(["verdict": "unclear", "source": "", "quote": ""]), earlier: earlier), .unclear(reason: nil))
    }

    func testRejectsUnknownVerdictOrBrokenJSON() {
        XCTAssertEqual(EarlierCheck.check(raw: #"{"verdict":"maybe"}"#, earlier: earlier), .invalid(error: "unknown verdict"))
        XCTAssertEqual(EarlierCheck.check(raw: "nope", earlier: earlier), .invalid(error: "not valid JSON"))
    }

    // The quote must mention the same kind of defect
    let hall = [EarlierRecord(source: "2023 report, hall, walls", text: "A few very minor rubs and transit marks. Hinges are secure.")]

    func testRejectsARealQuoteAboutADifferentDefect() {
        let raw = json(["verdict": "already recorded", "source": "", "quote": "Hinges are secure"])
        XCTAssertEqual(EarlierCheck.check(raw: raw, earlier: hall, mark: "wear"), .unclear(reason: "the quote does not mention a wear"))
    }

    func testRejectsRubMarksOfferedAsProofOfARawlPlug() {
        let raw = json(["verdict": "already recorded", "source": "", "quote": "A few very minor rubs and transit marks"])
        guard case .unclear = EarlierCheck.check(raw: raw, earlier: hall, mark: "fixing hole") else { return XCTFail() }
    }

    func testAcceptsAQuoteThatUsesWordsForTheSameMark() {
        let raw = json(["verdict": "already recorded", "source": "", "quote": "minor rubs and transit marks"])
        guard case .already = EarlierCheck.check(raw: raw, earlier: hall, mark: "scuff") else { return XCTFail() }
    }

    func testKnowsTheClerkWordsForFixingsAndDents() {
        XCTAssertTrue(MarkWords.quoteMentions("fixing hole", "1x painted over rawl plug high level"))
        XCTAssertTrue(MarkWords.quoteMentions("dent", "Small dent behind door"))
        XCTAssertTrue(MarkWords.quoteMentions("dirt", "Light limescale to base of screen"))
        XCTAssertTrue(MarkWords.quoteMentions("fixing left on wall", "4 x white hooks to the left hand side"))
    }

    // checkLine, as far as the iPhone repeats it
    let line = [EarlierRecord(source: "2024 report, bedroom one, walls", text: "Good | Small dent behind door to high level")]

    func testStrikesALineWhoseQuoteIsReallyInAnEarlierRecord() {
        let raw = json(["verdict": "already recorded", "source": "", "quote": "Small dent behind door"])
        XCTAssertEqual(EarlierCheck.check(raw: raw, earlier: line, mark: "dent"), .already(source: "2024 report, bedroom one, walls", quote: "Small dent behind door"))
    }

    func testAsksForAPersonWhenTheQuoteIsInvented() {
        let raw = json(["verdict": "already recorded", "source": "", "quote": "dent by the window"])
        guard case .unclear = EarlierCheck.check(raw: raw, earlier: line, mark: "dent") else { return XCTFail() }
    }

    func testLetsALineStandWithoutAModelWhenNoEarlierRecordUsesAWordForThatDefect() {
        XCTAssertTrue(EarlierCheck.noEarlierMention(mark: "burn", earlier: line))
        XCTAssertEqual(EarlierCheck.settledByCode(mark: "burn", earlier: line), .notRecorded(reason: "no earlier record mentions a burn"))
    }

    func testAsksTheModelWhenAnEarlierRecordMentionsTheSameKindOfDefectEvenSomewhereElse() {
        XCTAssertFalse(EarlierCheck.noEarlierMention(mark: "hole", earlier: [EarlierRecord(source: "s", text: "2x plug holes at high level")]))
        XCTAssertNil(EarlierCheck.settledByCode(mark: "hole", earlier: [EarlierRecord(source: "s", text: "2x plug holes at high level")]))
    }

    func testNeverAsksAModelAboutANoteChromeCouldNotRead() {
        XCTAssertEqual(EarlierCheck.settledByCode(mark: nil, earlier: line), .unclear(reason: "the on-device model could not read this note"))
    }

    func testLetsALineWithNoEarlierRecordStandWithoutAskingAModel() {
        XCTAssertEqual(EarlierCheck.settledByCode(mark: "dent", earlier: []), .notRecorded(reason: "no earlier record for this item"))
    }

    // The prompt
    func testPromptListsEveryEarlierRecordWithItsSource() {
        let p = EarlierCheck.prompt(claim: "small indent behind door", item: "walls", earlier: line + hall)
        XCTAssertTrue(p.hasPrefix(#"A check-out report says this defect on the walls is new: """small indent behind door""".\#n"#))
        XCTAssertTrue(p.hasSuffix(#"Record 1 (2024 report, bedroom one, walls): """Good | Small dent behind door to high level"""\#nRecord 2 (2023 report, hall, walls): """A few very minor rubs and transit marks. Hinges are secure.""""#))
    }

    func testSchemaMatchesTheWebApp() {
        let s = EarlierCheck.schema()
        XCTAssertEqual(s["required"] as? [String], ["verdict", "source", "quote"])
        let verdict = (s["properties"] as? [String: Any])?["verdict"] as? [String: Any]
        XCTAssertEqual(verdict?["enum"] as? [String], ["already recorded", "not recorded", "unclear"])
    }
}
