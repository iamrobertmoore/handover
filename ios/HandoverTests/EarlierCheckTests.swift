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

    // worseThan: an earlier record that names the mark smaller, lighter or fewer keeps a line open
    func testFlagsAnEarlierRecordThatCalledTheMarkSmallLightOrSlight() {
        XCTAssertEqual(EarlierCheck.worseThan("Crack to ceiling at corner above window", "Hairline crack to ceiling at corner above window"), #"the earlier record says "hairline""#)
        XCTAssertEqual(EarlierCheck.worseThan("Grease to inner door glass", "Light grease to inner door glass"), #"the earlier record says "light""#)
        XCTAssertEqual(EarlierCheck.worseThan("mould to sealant by bath", "Slight mould spotting to corner by bath"), #"the earlier record says "slight""#)
    }

    func testAcceptsTheSameSizeOnBothDates() {
        XCTAssertNil(EarlierCheck.worseThan("light scratches by window", "Light scratches by window"))
        XCTAssertNil(EarlierCheck.worseThan("scuffing to wall by socket", "Rub marks to paintwork beside power point"))
        XCTAssertNil(EarlierCheck.worseThan("2x screw holes", "3x screw holes"))
    }

    func testDoesNotReadTheLightSwitchAsASize() {
        XCTAssertNil(EarlierCheck.worseThan("dirt marks to wall below switch", "Dirt marks to wall below light switch"))
        XCTAssertNil(EarlierCheck.worseThan("marks to light fitting", "Marks to light fitting"))
    }

    func testFlagsAHeavierWordOrAHigherCountAtCheckOut() {
        XCTAssertEqual(EarlierCheck.worseThan("Heavy staining to carpet", "Staining to carpet"), #"the check-out says "heavy""#)
        XCTAssertEqual(EarlierCheck.worseThan("3x screw holes above skirting", "2x plug holes at high level"), "the earlier record counts 2, the check-out 3")
    }

    func testReadsTheWholeEarlierSentenceSoAQuoteThatDropsHairlineStillCountsAsSmaller() {
        let earlier = [EarlierRecord(source: "2024 check-out, Bedroom One, Ceiling", text: "Good. | Hairline crack to ceiling at corner above window.")]
        let raw = json(["verdict": "already recorded", "source": earlier[0].source, "quote": "crack to ceiling at corner above window"])
        XCTAssertEqual(EarlierCheck.sentenceWith(earlier[0].text, "crack to ceiling at corner above window"), "Hairline crack to ceiling at corner above window")
        XCTAssertEqual(EarlierCheck.check(raw: raw, earlier: earlier, mark: "crack", claim: "Crack to ceiling at corner above window"),
                       .worse(source: earlier[0].source, quote: "crack to ceiling at corner above window", why: #"the earlier record says "hairline""#))
        XCTAssertEqual(EarlierCheck.check(raw: raw, earlier: earlier, mark: "crack", claim: "Hairline crack to ceiling"),
                       .already(source: earlier[0].source, quote: "crack to ceiling at corner above window"))
        XCTAssertEqual(EarlierCheck.check(raw: raw, earlier: earlier, mark: "crack"), .already(source: earlier[0].source, quote: "crack to ceiling at corner above window"), "no claim, no size check")
    }

    // differentPlace, as src/ai/place.test.ts
    func testSendsAMarkToAPersonWhenTheEarlierRecordNamesAnotherPlace() {
        XCTAssertEqual(EarlierCheck.differentPlace("3x screw holes above skirting.", "2x plug holes at high level"),
                       "the earlier record is at high level, the check-out above the skirting")
        let raw = json(["verdict": "already recorded", "source": "s", "quote": "2x plug holes at high level"])
        let v = EarlierCheck.check(raw: raw, earlier: [EarlierRecord(source: "s", text: "Rub marks to paintwork. 2x plug holes at high level.")],
                                   mark: "fixing hole", claim: "3x screw holes above skirting.")
        XCTAssertEqual(v, .unclear(reason: "a different place: the earlier record is at high level, the check-out above the skirting"),
                       "the place check runs before the size check, which would otherwise say the count went up")
    }

    func testLetsTheSamePlaceThroughUnderOtherWordsOrWhenEitherSideNamesNoPlace() {
        XCTAssertNil(EarlierCheck.differentPlace("scuffing to wall by socket", "Rub marks to paintwork beside power point"))
        XCTAssertNil(EarlierCheck.differentPlace("dirt marks to wall below switch", "Grime to wall beneath switch"))
        XCTAssertNil(EarlierCheck.differentPlace("Crack to ceiling at corner above window", "Hairline crack to ceiling at corner above window"))
        XCTAssertNil(EarlierCheck.differentPlace("scuffing", "Rubbing to paintwork above bed head"))
        XCTAssertNil(EarlierCheck.differentPlace("chip by the door", "chip to plaster"))
    }

    func testAcceptsAMatchWhenAnyNamedPlaceIsShared() {
        XCTAssertNil(EarlierCheck.differentPlace("mark by window and radiator", "mark beside the radiator"))
    }

    @MainActor func testSaysADifferentPlaceInPlainWords() {
        XCTAssertEqual(Plain.reason("a different place: the earlier record is at high level, the check-out above the skirting"),
                       "An earlier record has this kind of mark, but somewhere else: the earlier record is at high level, the check-out above the skirting. A person should look.")
    }

    func testAWorseLineIsStoredAsAlreadyRecordedWithTheReason() {
        let v = EarlierVerdict.worse(source: "s", quote: "q", why: #"the earlier record says "hairline""#)
        XCTAssertEqual(v.word, "already recorded")
        XCTAssertEqual(v.outcome, "recorded before, may be worse")
        let o = SecondOpinion(v, ms: 900, at: "t")
        XCTAssertEqual(o.data["verdict"] as? String, "already recorded")
        XCTAssertEqual(o.data["reason"] as? String, #"the earlier record says "hairline""#)
        XCTAssertTrue(o.isWorse)
        XCTAssertFalse(SecondOpinion(.already(source: "s", quote: "q"), ms: 900, at: "t").isWorse)
    }
}
