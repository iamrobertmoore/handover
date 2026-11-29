// "Write my case" against the web app's own file (fixtures/case-checks.json, made by src/ai/case.ts): the same
// problems for the same sentences, word for word; the same statements; the same prompts. Then the drafting steps and
// the store's consent, with fake models only.
import FirebaseFirestore
@testable import Handover
import SwiftUI
import XCTest

/// Every prompt a fake model was asked.
private actor Asked {
    var prompts: [String] = []
    func add(_ p: String) { prompts.append(p) }
}

private let sameMarkSentence = "Both reports describe 'rub marks' on a 'wall' near a 'power point' or 'socket'."

final class CaseWriterTests: XCTestCase {
    private var lines: [String: SharedLine] = [:]
    private var fixture: [String: Any] = [:]

    override func setUpWithError() throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "case-checks", withExtension: "json"))
        fixture = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let raw = try XCTUnwrap(fixture["lines"] as? [[String: Any]])
        lines = Dictionary(uniqueKeysWithValues: raw.compactMap(SharedLine.init(data:)).map { ($0.key, $0) })
        XCTAssertEqual(lines.count, raw.count)
    }

    private func facts(_ c: [String: Any]) throws -> CaseFacts {
        let line = try XCTUnwrap(lines[try XCTUnwrap(c["line"] as? String)])
        let party = try XCTUnwrap(Party(rawValue: try XCTUnwrap(c["party"] as? String)))
        let stance = try XCTUnwrap(Stance(rawValue: try XCTUnwrap(c["stance"] as? String)))
        return CaseFacts(line: line, party: party, stance: stance, note: c["note"] as? String)
    }

    // MARK: The shared fixture

    func testEveryCheckMatchesTheWebApp() throws {
        let checks = try XCTUnwrap(fixture["checks"] as? [[String: Any]])
        XCTAssertFalse(checks.isEmpty)
        for c in checks {
            let sentence = try XCTUnwrap(c["sentence"] as? String)
            let kind = try XCTUnwrap(SentenceKind(rawValue: try XCTUnwrap(c["kind"] as? String)))
            let want = CaseCheck(ok: try XCTUnwrap(c["ok"] as? Bool), problems: try XCTUnwrap(c["problems"] as? [String]))
            XCTAssertEqual(CaseWriter.checkSentence(sentence, try facts(c), kind), want, sentence)
        }
    }

    func testEveryStatementMatchesTheWebAppByteForByte() throws {
        let statements = try XCTUnwrap(fixture["statements"] as? [[String: Any]])
        XCTAssertFalse(statements.isEmpty)
        for s in statements {
            let f = try facts(s)
            XCTAssertEqual(CaseWriter.sentencesFor(f).map(\.rawValue), try XCTUnwrap(s["asks"] as? [String]))
            let given = try XCTUnwrap(s["sentences"] as? [String: String])
            let sentences = Dictionary(uniqueKeysWithValues: given.map { (SentenceKind(rawValue: $0.key)!, $0.value) })
            let text = CaseWriter.assemble(f, sentences: sentences)
            let want = try XCTUnwrap(s["text"] as? String)
            XCTAssertEqual(text, want)
            XCTAssertEqual(Array(text.utf8), Array(want.utf8))
        }
    }

    func testThePromptsAreTheWebAppsStrings() throws {
        let prompts = try XCTUnwrap(fixture["prompts"] as? [String: String])
        let hall = try XCTUnwrap(lines["2_1-0"]), chip = try XCTUnwrap(lines["3_1-0"])
        let sameMark = CaseWriter.sentencePrompt(CaseFacts(line: hall, party: .tenant, stance: .dispute), .sameMark)
        XCTAssertEqual(Array(sameMark.utf8), Array(try XCTUnwrap(prompts["sameMark"]).utf8))
        XCTAssertEqual(sameMark, CaseWriter.sameMarkPrompt(room: hall.room, item: hall.item, words: hall.words, quote: "Rub marks to paintwork beside power point."),
                       "the review's \u{201C}Why it\u{2019}s the same mark\u{201D} asks the same question")
        let own = CaseWriter.sentencePrompt(CaseFacts(line: chip, party: .tenant, stance: .dispute, note: "  the chip was there when I moved in "), .ownReason)
        XCTAssertEqual(Array(own.utf8), Array(try XCTUnwrap(prompts["ownReason"]).utf8))
    }

    // MARK: As case.test.ts

    func testWhoArguesWhatIsDecidedByCode() throws {
        let hall = try XCTUnwrap(lines["2_1-0"]), ceiling = try XCTUnwrap(lines["7_1-0"]), chip = try XCTUnwrap(lines["3_1-0"])
        XCTAssertEqual(CaseWriter.position(CaseFacts(line: hall, party: .tenant, stance: .dispute)), .dispute)
        XCTAssertEqual(CaseWriter.position(CaseFacts(line: hall, party: .landlord, stance: .agree)), .drop)
        XCTAssertEqual(CaseWriter.position(CaseFacts(line: ceiling, party: .landlord, stance: .agree)), .claim)
        XCTAssertEqual(CaseWriter.position(CaseFacts(line: chip, party: .landlord, stance: .dispute)), .drop)
        XCTAssertEqual(CaseWriter.sentencesFor(CaseFacts(line: chip, party: .tenant, stance: .dispute, note: "   ")), [], "a blank reason is no reason")
        XCTAssertEqual(CaseWriter.sourceWords("earlier tenancy (2022 to 2024), entrance hall, walls"), "the clerk's report from an earlier tenancy (2022 to 2024)")
        XCTAssertEqual(CaseWriter.sourceWords("this tenancy's check-in (2024), hall"), "the clerk's check-in report at the start of this tenancy (2024)")
        XCTAssertEqual(CaseWriter.sourceWords("This tenancy's check-in, hall"), "the clerk's check-in report at the start of this tenancy")
        XCTAssertEqual(CaseWriter.sourceWords("the 2024 report"), "the 2024 report")
    }

    func testMoreChecksLikeTheWebApp() throws {
        let f = CaseFacts(line: try XCTUnwrap(lines["2_1-0"]), party: .tenant, stance: .dispute)
        XCTAssertFalse(CaseWriter.checkSentence("Rub marks beside the power point are the scuffing, so it should cost \u{00A3}0.", f, .sameMark).ok)
        XCTAssertEqual(CaseWriter.checkSentence("Rub marks by the socket.", f, .sameMark).problems, ["too short", "doesn't quote the check-out's words", "doesn't quote the earlier words"])
        XCTAssertTrue(CaseWriter.checkSentence("Gemini Nano says rub marks are the scuffing by the socket.", f, .sameMark).problems.contains("mentions the tool"))
        XCTAssertTrue(CaseWriter.checkSentence("Both say \u{201C}rub marks\u{201D} and \u{2018}scuffing\u{2019} by the socket.", f, .sameMark).ok, "curly quotes count as quotes")
        XCTAssertEqual(CaseWriter.checkSentence("Both record \"rub marks\" and \"scuffing\" near the socket, 45 in all.", f, .sameMark).problems, [], "the amount is a fact")
        XCTAssertEqual(CaseWriter.checkSentence("Both record rub marks and scuffing near the socket, so they are one.", f, .sameMark).problems, ["doesn't quote the check-out's words", "doesn't quote the earlier words"],
                       "using the words without quoting them is not enough")
        // As bare() in case.ts: articles and full stops or commas aside, word for word; "x/y" is two quotes.
        XCTAssertEqual(CaseWriter.bare("The rub marks, to paintwork."), " rub marks to paintwork ")
        XCTAssertEqual(CaseWriter.checkSentence("Both name \"the rub marks\" and \"scuffing\" at the \"power point/socket\".", f, .sameMark).problems, [])
        XCTAssertEqual(CaseWriter.checkSentence("Both name \"rub marks/gouges\" and \"scuffing\" by the socket.", f, .sameMark).problems,
                       ["quote not in the reports: \"rub marks/gouges\"", "doesn't quote the earlier words"])
        XCTAssertEqual(CaseWriter.checkSentence("Both name \"marks to paint\" and \"scuffing\" by the socket.", f, .sameMark).problems,
                       ["quote not in the reports: \"marks to paint\"", "doesn't quote the earlier words"], "whole words only")
        XCTAssertEqual(CaseWriter.checkSentence("The rub marks by the socket are scuffing that has spread.", f, .sameMark).problems,
                       ["compares the marks: \"spread\"", "doesn't quote the check-out's words", "doesn't quote the earlier words"])
    }

    // MARK: Drafting

    private static let same = sameMarkSentence

    private func model(_ answers: [String], where w: ModelWhere = .onDevice, asked: Asked = Asked()) -> DeviceAsk {
        let box = Asked()
        return { prompt in
            await asked.add(prompt)
            await box.add(prompt)
            let i = await min(box.prompts.count - 1, answers.count - 1)
            let json = try JSONSerialization.data(withJSONObject: ["sentence": answers[i]])
            return ModelAnswer(raw: String(decoding: json, as: UTF8.self), where: w)
        }
    }

    func testKeepsTheModelsSentenceWhenItPasses() async throws {
        let f = CaseFacts(line: try XCTUnwrap(lines["2_1-0"]), party: .tenant, stance: .dispute)
        let d = await CaseWriter.draft(f, ask: model([Self.same]))
        XCTAssertEqual(d.src, .onDevice)
        XCTAssertEqual(d.sentences, [.sameMark: Self.same])
        XCTAssertEqual(d.modelSentences, [Self.same])
        XCTAssertTrue(d.text.contains(Self.same))
        XCTAssertEqual(d.tries.count, 1)
        let entry = try XCTUnwrap(CaseWriter.ledger(d, by: .tenant, at: "t"))
        XCTAssertEqual(entry, LedgerEntry(where: "on_device", step: "write case", ms: d.ms, sent: 0, outcome: "1 sentence passed the check",
                                          consentBy: nil, at: "t", device: "iphone"))
    }

    func testTriesTwiceThenLeavesTheSentenceOut() async throws {
        let f = CaseFacts(line: try XCTUnwrap(lines["2_1-0"]), party: .tenant, stance: .dispute)
        let asked = Asked()
        let d = await CaseWriter.draft(f, ask: model(["The deduction is unfair."], asked: asked))
        XCTAssertEqual(d.src, .code)
        XCTAssertEqual(d.tries.count, 2)
        XCTAssertEqual(d.text, CaseWriter.assemble(f))
        let prompts = await asked.prompts
        XCTAssertEqual(prompts, Array(repeating: CaseWriter.sentencePrompt(f, .sameMark), count: 2))
        XCTAssertEqual(CaseWriter.ledger(d, by: .tenant, at: "t")?.outcome, "no sentence passed the check; code wrote the statement")
    }

    func testRemovesMarkdownEmphasisBeforeChecking() async throws {
        let f = CaseFacts(line: try XCTUnwrap(lines["2_1-0"]), party: .tenant, stance: .dispute)
        let d = await CaseWriter.draft(f, ask: model([Self.same.replacingOccurrences(of: "'rub marks'", with: "**'rub marks'**")]))
        XCTAssertEqual(d.sentences[.sameMark], Self.same)
    }

    func testAModelErrorIsNoAnswerAndCodeWritesIt() async throws {
        let f = CaseFacts(line: try XCTUnwrap(lines["2_1-0"]), party: .tenant, stance: .dispute)
        let d = await CaseWriter.draft(f) { _ in throw CancellationError() }
        XCTAssertEqual(d.tries.map(\.problems), [["no answer"], ["no answer"]])
        XCTAssertEqual(d.src, .code)
    }

    func testReusesTheLinesMatchWhenItPassesWithNoModelCall() async throws {
        var hall = try XCTUnwrap(lines["2_1-0"])
        hall.match = SharedLine.Match(sentence: Self.same, src: "on_device")
        let f = CaseFacts(line: hall, party: .tenant, stance: .dispute)
        let d = await CaseWriter.draft(f, known: hall.match) { _ in XCTFail("no model call"); throw CancellationError() }
        XCTAssertEqual(d.sentences[.sameMark], Self.same)
        XCTAssertEqual(d.src, .onDevice)
        XCTAssertTrue(d.tries.isEmpty)
        XCTAssertNil(CaseWriter.ledger(d, by: .tenant, at: "t"), "no model asked, nothing for the ledger")

        let cloud = await CaseWriter.draft(f, known: SharedLine.Match(sentence: Self.same, src: "in_cloud"), ask: nil)
        XCTAssertEqual(cloud.src, .inCloud)

        let asked = Asked()
        let failing = await CaseWriter.draft(f, known: SharedLine.Match(sentence: "The deduction is unfair.", src: "on_device"), ask: model([Self.same], asked: asked))
        let prompts = await asked.prompts
        XCTAssertEqual(prompts.count, 1, "a match that fails the check is asked for again")
        XCTAssertEqual(failing.sentences[.sameMark], Self.same)
    }

    func testCallsNoModelWhenTheLineNeedsNoSentence() async throws {
        let f = CaseFacts(line: try XCTUnwrap(lines["3_1-0"]), party: .landlord, stance: .agree)
        let d = await CaseWriter.draft(f) { _ in XCTFail("no model call"); throw CancellationError() }
        XCTAssertEqual(d.src, .code)
        XCTAssertTrue(d.tries.isEmpty)
        let noModel = await CaseWriter.draft(CaseFacts(line: try XCTUnwrap(lines["2_1-0"]), party: .tenant, stance: .dispute), ask: nil)
        XCTAssertEqual(noModel.src, .code, "with no model on the phone, code writes it all")
        XCTAssertTrue(noModel.tries.isEmpty)
    }

    func testACloudAnswerIsRecordedWithTheCharactersSentAndWhoConsented() async throws {
        let f = CaseFacts(line: try XCTUnwrap(lines["3_1-0"]), party: .tenant, stance: .dispute, note: "the chip was there when I moved in")
        let d = await CaseWriter.draft(f, ifFailed: .cloud, ask: model(["The chip was already there when I moved in."], where: .cloud))
        XCTAssertEqual(d.src, .inCloud)
        let entry = try XCTUnwrap(CaseWriter.ledger(d, by: .tenant, at: "t"))
        XCTAssertEqual(entry.where, "cloud")
        XCTAssertEqual(entry.sent, CaseWriter.sentencePrompt(f, .ownReason).count)
        XCTAssertEqual(entry.consentBy, "tenant")
    }

}

/// The store: nothing reaches the cloud without consent, and a save writes the case. Then the words on screen.
@MainActor
final class CaseStoreTests: XCTestCase {
    private static let same = sameMarkSentence

    private static let reviewDoc: [String: Any] = [
        "v": 1, "createdAt": "2026-11-26T09:00:00.000Z", "sharedBy": "landlord", "checkOutDate": "2026-11-20", "checkedAgainst": [],
        "lines": [
            ["key": "2_1-0", "room": "Front Door and Entrance Hall", "item": "Walls", "mark": "scuff", "words": "scuffing to wall by socket", "earlier": [],
             "state": ["kind": "already", "source": "earlier tenancy (2022 to 2024), entrance hall, walls", "quote": "Rub marks to paintwork beside power point.", "by": "on_device"],
             "amount": 45],
            ["key": "4_1-0", "room": "Kitchen", "item": "Hob", "mark": "stain", "words": "Stain to hob", "earlier": [], "state": ["kind": "look", "reason": "r"]],
        ],
        "stances": ["2_1-0": ["tenant": "dispute", "landlord": "dispute"], "4_1-0": ["tenant": "dispute"]],
        "secondOpinions": [:], "signatures": [:], "ledger": [], "shared": ["chars": 100, "by": "landlord", "at": "x"],
    ]

    private final class Writes: @unchecked Sendable {
        var all: [[AnyHashable: Any]] = []
    }

    private func store(ready: Bool, asked: Asked, consents: Asked, writes: Writes) throws -> (ReviewStore, SharedLine) {
        let review = try XCTUnwrap(SharedReview(data: Self.reviewDoc))
        let same = Self.same
        let s = ReviewStore(code: "testtesttest", party: .tenant,
                            readStatus: { ready ? .ready : .unavailable("On-device model not available in the simulator") },
                            save: { _ in XCTFail("no double-check") },
                            sentenceAsk: { p in await asked.add(p); return ModelAnswer(raw: #"{"sentence":"\#(same)"}"#, where: .onDevice) },
                            consentedSentenceAsk: { consent, p in
                                await consents.add(p)
                                XCTAssertTrue(consent.request.parts.contains(p))
                                XCTAssertEqual(consent.by, .tenant)
                                return ModelAnswer(raw: #"{"sentence":"\#(same)"}"#, where: .cloud)
                            },
                            update: { writes.all.append($0) }, review: review)
        return (s, review.lines[0])
    }

    func testNeedsCaseOnlyWithMoneyAndADispute() throws {
        let review = try XCTUnwrap(SharedReview(data: Self.reviewDoc))
        XCTAssertTrue(review.needsCase(review.lines[0]))
        XCTAssertFalse(review.needsCase(review.lines[1]), "no amount proposed")
        var agreed = review
        agreed.stances["2_1-0"] = ["tenant": "agree", "landlord": "agree"]
        XCTAssertFalse(agreed.needsCase(review.lines[0]))
        var tenantOnly = review
        tenantOnly.stances["2_1-0"] = ["tenant": "dispute", "landlord": "agree"]
        XCTAssertFalse(tenantOnly.needsCase(review.lines[0]), "on a struck line only the landlord disputing counts")
        var newLine = review.lines[0]
        newLine.state = .new(reason: "", by: "code")
        XCTAssertTrue(tenantOnly.needsCase(newLine), "on any other line either party disputing counts")
        XCTAssertEqual(SharedReview.stanceChoices(review.lines[0].state, .tenant), [.agree])
        XCTAssertEqual(SharedReview.stanceChoices(review.lines[0].state, .landlord), [.agree, .dispute])
        XCTAssertEqual(SharedReview.stanceChoices(newLine.state, .tenant), [.agree, .dispute])
        XCTAssertEqual(StanceWords.options(struck: true, party: .tenant, state: review.lines[0].state).map(\.1), ["Agree: drop"])
        XCTAssertEqual(StanceWords.options(struck: true, party: .landlord, state: review.lines[0].state).map(\.1), ["Agree: drop", "Dispute: charge"])
    }

    func testTheCloudIsAskedOnlyAfterSendAndOnlyWithTheWordsShown() async throws {
        let asked = Asked(), consents = Asked(), writes = Writes()
        let (s, line) = try store(ready: false, asked: asked, consents: consents, writes: writes)
        XCTAssertTrue(s.caseNeedsModel(line, note: ""))
        s.askCloudCase(line, note: "")
        let request = try XCTUnwrap(s.cloudRequest)
        XCTAssertEqual(request.purpose, .writeCase)
        XCTAssertEqual(request.prompt, CaseWriter.sentencePrompt(CaseFacts(line: line, party: .tenant, stance: .dispute), .sameMark))
        var sent = await consents.prompts
        XCTAssertTrue(sent.isEmpty, "opening the sheet sends nothing")
        await s.sendToCloud(line)
        sent = await consents.prompts
        XCTAssertTrue(sent.isEmpty, "a case request is not a double-check")

        s.keepOnPhone()
        await s.sendCaseToCloud(line)
        sent = await consents.prompts
        XCTAssertTrue(sent.isEmpty, "after Keep it on this iPhone, Send has nothing to send")
        XCTAssertTrue(writes.all.isEmpty)

        s.askCloudCase(line, note: "")
        await s.sendCaseToCloud(line)
        sent = await consents.prompts
        XCTAssertEqual(sent, [request.prompt])
        let d = try XCTUnwrap(s.drafts[line.key])
        XCTAssertEqual(d.src, .inCloud)
        XCTAssertEqual(writes.all.count, 1)
        XCTAssertNotNil(writes.all[0]["ledger"])
        let onPhone = await asked.prompts
        XCTAssertTrue(onPhone.isEmpty)
    }

    func testOnThePhoneThenSavedAsTheParty() async throws {
        let asked = Asked(), consents = Asked(), writes = Writes()
        let (s, line) = try store(ready: true, asked: asked, consents: consents, writes: writes)
        await s.writeCase(line, note: "")
        let onPhone = await asked.prompts
        XCTAssertEqual(onPhone.count, 1)
        let d = try XCTUnwrap(s.drafts[line.key])
        XCTAssertEqual(d.src, .onDevice)
        XCTAssertEqual(writes.all.count, 1, "the ledger entry")

        await s.saveCase(line, text: d.text + "  ")
        XCTAssertNil(s.drafts[line.key])
        XCTAssertEqual(writes.all.count, 2)
        let path = FieldPath(["cases", "tenant", line.key])
        let saved = try XCTUnwrap(writes.all[1][AnyHashable(path)] as? [String: Any])
        XCTAssertEqual(saved["text"] as? String, d.text)
        XCTAssertEqual(saved["src"] as? String, "on_device")
        XCTAssertEqual(saved["device"] as? String, "iphone")
        XCTAssertEqual(saved["edited"] as? Bool, false)
        XCTAssertEqual(saved["modelSentences"] as? [String], [Self.same])
        let sent = await consents.prompts
        XCTAssertTrue(sent.isEmpty)
    }

    func testAnEditedCaseKeepsOnlyTheModelSentencesStillInIt() async throws {
        let asked = Asked(), consents = Asked(), writes = Writes()
        let (s, line) = try store(ready: true, asked: asked, consents: consents, writes: writes)
        await s.writeCase(line, note: "")
        await s.saveCase(line, text: "I dispute it.")
        let saved = try XCTUnwrap(writes.all.last?[AnyHashable(FieldPath(["cases", "tenant", line.key]))] as? [String: Any])
        XCTAssertEqual(saved["edited"] as? Bool, true)
        XCTAssertEqual(saved["modelSentences"] as? [String], [])
    }

    func testAMatchOnTheLineAndNoReasonNeedsNoModel() async throws {
        var doc = Self.reviewDoc
        var lines = doc["lines"] as! [[String: Any]]
        lines[0]["match"] = ["sentence": Self.same, "src": "on_device"]
        doc["lines"] = lines
        let review = try XCTUnwrap(SharedReview(data: doc))
        let line = review.lines[0]
        XCTAssertEqual(line.match?.sentence, Self.same)
        let s = ReviewStore(code: "testtesttest", party: .tenant, readStatus: { .unavailable("none") },
                            sentenceAsk: { _ in XCTFail("no model call"); throw CancellationError() },
                            consentedSentenceAsk: { _, _ in XCTFail("no cloud call"); throw CancellationError() },
                            update: { _ in }, review: review)
        XCTAssertFalse(s.caseNeedsModel(line, note: ""))
        XCTAssertTrue(s.caseNeedsModel(line, note: "it was there when I moved in"))
        await s.writeCase(line, note: "")
        XCTAssertEqual(s.drafts[line.key]?.sentences[.sameMark], Self.same)
    }

    func testTheBylinesSayWhoWroteTheWords() throws {
        let review = try XCTUnwrap(SharedReview(data: Self.reviewDoc))
        var line = review.lines[0]
        let mine = PartyCase(text: "x", src: "on_device", device: "iphone", edited: false, at: "t", modelSentences: ["own"])
        XCTAssertEqual(Plain.drafter(mine, line: line, review: review),
                       "Highlighted words by Apple\u{2019}s on-device model, on the iPhone, checked by code; the rest written by code from the reports")
        var web = mine
        web.device = "chrome"
        XCTAssertEqual(Plain.drafter(web, line: line, review: review),
                       "Highlighted words by Gemini Nano, on the device, checked by code; the rest written by code from the reports")
        var cloud = mine
        cloud.src = "in_cloud"
        XCTAssertEqual(Plain.drafter(cloud, line: line, review: review), "Highlighted words by Gemini in the cloud, with consent; the rest by code from the reports")
        var code = mine
        code.src = "code"
        XCTAssertEqual(Plain.drafter(code, line: line, review: review), "Written by code from the reports")

        line.match = SharedLine.Match(sentence: "own", src: "on_device")
        XCTAssertEqual(Plain.matchBy(line.match!, review: review), "Gemini Nano, on the landlord\u{2019}s device")
        XCTAssertEqual(Plain.drafter(mine, line: line, review: review),
                       "Highlighted words by Gemini Nano, on the landlord\u{2019}s device, checked by code; the rest written by code from the reports",
                       "a reused sentence is credited to where it was written")
        var recorded = review
        recorded.run = "recorded"
        XCTAssertEqual(Plain.matchBy(line.match!, review: recorded), "Gemini Nano, recorded answer replayed")
        XCTAssertEqual(Plain.matchBy(SharedLine.Match(sentence: "s", src: "in_cloud"), review: recorded), "Gemini in the cloud, with consent")
    }

    func testTheModelsWordsAreHighlighted() {
        let a = ModelWords.highlighted("One. Two. Three.", model: ["Two.", "Missing."])
        let runs = a.runs.map { (String(a[$0.range].characters), $0.backgroundColor != nil) }
        XCTAssertEqual(runs.map(\.0), ["One. ", "Two.", " Three."])
        XCTAssertEqual(runs.map(\.1), [false, true, false])
    }
    func testNoModelIsAskedWhenTheWordsAreTheSameAndAStoredSelfMatchIsHidden() throws {
        XCTAssertTrue(CaseWriter.nothingToExplain("Crack to ceiling at corner above window", "Hairline crack to ceiling at corner above window."))
        XCTAssertTrue(CaseWriter.nothingToExplain("Grease to inner door glass", "Light grease to inner door glass."))
        XCTAssertFalse(CaseWriter.nothingToExplain("scuffing to wall by socket", "Rub marks to paintwork beside power point."))
        let said = "The word \"crack\" in the check-out report is the same as the word \"crack\" in the earlier report, and the phrase "
            + "\"corner above window\" in the check-out report is the same as the phrase \"corner above window\" in the earlier report."
        let line: [String: Any] = [
            "key": "7_1-0", "room": "Bedroom One (Front)", "item": "Ceiling", "mark": "crack", "words": "Crack to ceiling at corner above window",
            "earlier": [["source": "earlier tenancy (2022 to 2024), bedroom one, ceiling", "text": "Hairline crack to ceiling at corner above window."]],
            "state": ["kind": "worse", "source": "earlier tenancy (2022 to 2024), bedroom one, ceiling",
                      "quote": "Hairline crack to ceiling at corner above window", "by": "on_device", "why": "the earlier record says \"hairline\""],
            "match": ["sentence": said, "src": "on_device"],
        ]
        XCTAssertNil(try XCTUnwrap(SharedLine(data: line)).match, "the ceiling's self-match is not shown or reused")
        var hall = line
        hall["words"] = "scuffing to wall by socket"
        hall["state"] = ["kind": "already", "source": "s", "quote": "Rub marks to paintwork beside power point.", "by": "on_device"]
        hall["match"] = ["sentence": "The words \"scuffing\" and \"rub marks\" both describe a type of mark, while \"wall\" is the same as \"wall\".", "src": "on_device"]
        XCTAssertNil(try XCTUnwrap(SharedLine(data: hall)).match, "\"wall\" set against itself: not shown, even with one pair that differs")
        hall["match"] = ["sentence": "\"Rub marks\" is the \"scuffing\", and \"beside power point\" is \"by socket\".", "src": "on_device"]
        XCTAssertNotNil(try XCTUnwrap(SharedLine(data: hall)).match, "the hall's sentence names different words and stays")
    }
}
