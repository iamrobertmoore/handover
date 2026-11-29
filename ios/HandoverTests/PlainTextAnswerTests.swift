// When Apple's model refuses a typed ask as unsafe, the iPhone asks again for plain text. The text answer goes through
// the same code check as a typed one, so these tests cover reading it and spotting a refusal.
@testable import Handover
import FoundationModels
import XCTest

final class PlainTextAnswerTests: XCTestCase {
    private let earlier = [EarlierRecord(source: "earlier tenancy (2022 to 2024), bedroom one, ceiling",
                                         text: "Hairline crack to ceiling at corner above window")]

    func testThePlainTextPromptKeepsTheQuestionAndNamesEveryVerdict() {
        let p = EarlierCheck.plainTextPrompt("Is it already recorded?")
        XCTAssertTrue(p.hasPrefix("Is it already recorded?"))
        for v in EarlierCheck.verdicts { XCTAssertTrue(p.contains("\"\(v)\""), v) }
    }

    func testReadsTheJSONOutOfATextAnswer() {
        let fenced = "```json\n{\"verdict\": \"not recorded\", \"source\": \"\", \"quote\": \"\"}\n```"
        XCTAssertEqual(EarlierCheck.jsonObject(in: fenced), "{\"verdict\": \"not recorded\", \"source\": \"\", \"quote\": \"\"}")
        XCTAssertEqual(EarlierCheck.jsonObject(in: "Here it is: {\"a\": {\"b\": 1}} done"), "{\"a\": {\"b\": 1}}")
        XCTAssertNil(EarlierCheck.jsonObject(in: "I can't help with that."))
        XCTAssertNil(EarlierCheck.jsonObject(in: "} backwards {"))
    }

    func testATextAnswerIsCheckedLikeATypedOne() throws {
        let text = "Sure.\n{\"verdict\": \"already recorded\", \"source\": \"earlier tenancy (2022 to 2024), bedroom one, ceiling\", "
            + "\"quote\": \"Hairline crack to ceiling at corner above window\"}"
        let raw = try XCTUnwrap(EarlierCheck.jsonObject(in: text))
        let v = EarlierCheck.check(raw: raw, earlier: earlier, mark: "crack", claim: "Crack to ceiling at corner above window")
        guard case .worse = v else { return XCTFail("expected recorded before but smaller, got \(v)") }
        // A quote that isn't in the record never strikes the line: it goes to a person.
        let made = "{\"verdict\": \"already recorded\", \"source\": \"x\", \"quote\": \"large crack across the ceiling\"}"
        XCTAssertEqual(EarlierCheck.check(raw: made, earlier: earlier, mark: "crack").word, "unclear")
        // Text with no JSON in it is an invalid answer, never a verdict.
        XCTAssertEqual(EarlierCheck.check(raw: "I can't help with that.", earlier: earlier).word, "invalid")
    }

    func testSpotsARefusalAndNothingElse() {
        let refused = LanguageModelSession.GenerationError.guardrailViolation(.init(debugDescription: "unsafe"))
        XCTAssertTrue(OnDeviceModel.isRefusal(refused))
        XCTAssertTrue(OnDeviceModel.isRefusal(NSError(domain: "x", code: 1,
                                                       userInfo: [NSLocalizedDescriptionKey: "Response may contain sensitive or unsafe content"])))
        XCTAssertFalse(OnDeviceModel.isRefusal(TimeoutError(message: "no answer within 20000 ms")))
        XCTAssertFalse(OnDeviceModel.isRefusal(CloudModel.NotConsented()))
    }

    func testAnOnDeviceAskRefusesAnAnswerFromTheCloud() throws {
        let apple = ModelAnswer(raw: "{}", modelVersion: CloudModel.onDeviceVersion)
        XCTAssertEqual(try OnDeviceModel.onDeviceOnly(apple), apple)
        XCTAssertThrowsError(try OnDeviceModel.onDeviceOnly(ModelAnswer(raw: "{}", modelVersion: "gemini-3.5-flash-lite")))
    }

    func testAVagueEarlierRecordGoesToAPersonAsOnTheWeb() {
        XCTAssertNotNil(EarlierCheck.vagueRecord("Scratch to left cupboard door", "Usual scratches to cupboard fronts"))
        XCTAssertNil(EarlierCheck.vagueRecord("scuffing to wall by socket", "Rub marks to paintwork beside power point"))
        XCTAssertNil(EarlierCheck.vagueRecord("Marks throughout", "Some marking throughout"))
        let raw = #"{"verdict": "already recorded", "source": "earlier", "quote": "Various fixing holes to walls"}"#
        let v = EarlierCheck.check(raw: raw, earlier: [EarlierRecord(source: "earlier", text: "Various fixing holes to walls.")],
                                   mark: "fixing hole", claim: "3x screw holes to wall by door")
        XCTAssertEqual(v.word, "unclear")
    }
}
