@testable import Handover
import XCTest

/// The iPhone's cloud double-check: nothing is asked without the party's consent, what is sent is exactly what the
/// sheet showed, and a cloud answer is recorded as one, with who consented and how many characters left.
@MainActor
final class CloudConsentTests: XCTestCase {
    /// Every consented ask a fake model received.
    private actor Calls {
        var consents: [CloudConsent] = []
        var prompts: [String] = []
        func add(_ c: CloudConsent) { consents.append(c) }
        func add(_ p: String) { prompts.append(p) }
    }

    private struct Unavailable: Error {}

    /// Needs a model: the earlier record mentions a scuff.
    private let line = SharedLine(key: "2_1-0", room: "Hall", item: "Walls", mark: "scuff", words: "scuffing to wall by socket.",
                                  earlier: [EarlierRecord(source: "earlier tenancy, hall, walls", text: "Painted white. Rub marks to paintwork beside power point. Scuffing to wall by socket.")],
                                  state: .look(reason: ""))
    /// Settled by code: no earlier record mentions a burn.
    private let settled = SharedLine(key: "4_1-0", room: "Kitchen", item: "Worktops", mark: "burn", words: "burn mark",
                                     earlier: [EarlierRecord(source: "check-in, kitchen, worktops", text: "Laminate. Good.")], state: .look(reason: ""))

    private let cloudAnswer = #"{"verdict": "already recorded", "source": "earlier tenancy, hall, walls", "quote": "Scuffing to wall by socket."}"#

    private func store(ready: Bool, calls: Calls, answer: ModelAnswer? = nil, fails: Bool = false,
                       saved: @escaping (SecondOpinionRecord) -> Void) -> ReviewStore {
        let raw = cloudAnswer
        return ReviewStore(
            code: "testtesttest", party: .tenant,
            deviceAsk: { prompt in await calls.add(prompt); throw Unavailable() },
            consentedAsk: { consent in
                await calls.add(consent)
                if fails { throw Unavailable() }
                return answer ?? ModelAnswer(raw: raw, where: .cloud)
            },
            readStatus: { ready ? .ready : .unavailable("On-device model not available in the simulator") },
            save: { saved($0) })
    }

    func testNothingIsAskedOrWrittenWithoutConsent() async {
        let calls = Calls()
        var records: [SecondOpinionRecord] = []
        let s = store(ready: false, calls: calls) { records.append($0) }

        XCTAssertTrue(s.canAskCloud(line))
        XCTAssertFalse(s.canCheckOnPhone(line), "Apple's model is not ready and the line needs a model")
        await s.check(line)
        s.askCloud(line)
        XCTAssertEqual(s.cloudRequest?.lineKey, line.key, "the sheet is open with the line's words")
        let consentsWhileOpen = await calls.consents.count
        XCTAssertEqual(consentsWhileOpen, 0, "opening the sheet sends nothing")

        s.keepOnPhone()
        XCTAssertNil(s.cloudRequest)
        await s.sendToCloud(line)
        let consents = await calls.consents.count
        let prompts = await calls.prompts.count
        XCTAssertEqual(consents, 0, "after Keep it on this iPhone, Send has nothing to send")
        XCTAssertEqual(prompts, 0)
        XCTAssertTrue(records.isEmpty)
    }

    func testConsentForOneLineSendsNothingForAnother() async {
        let calls = Calls()
        var records: [SecondOpinionRecord] = []
        let s = store(ready: false, calls: calls) { records.append($0) }
        var other = line
        other.key = "8_1-0"
        s.askCloud(line)
        await s.sendToCloud(other)
        let consents = await calls.consents.count
        XCTAssertEqual(consents, 0)
        XCTAssertTrue(records.isEmpty)
    }

    func testSendAsksOnceWithExactlyTheWordsShownAndRecordsTheCloud() async throws {
        let calls = Calls()
        var records: [SecondOpinionRecord] = []
        let s = store(ready: false, calls: calls) { records.append($0) }
        s.askCloud(line)
        let shown = try XCTUnwrap(s.cloudRequest)
        await s.sendToCloud(line)

        let consents = await calls.consents
        XCTAssertEqual(consents.count, 1)
        XCTAssertEqual(consents.first?.request.prompt, shown.prompt, "exactly the words on the sheet")
        XCTAssertEqual(consents.first?.by, .tenant)
        XCTAssertNil(s.cloudRequest)
        XCTAssertTrue(s.checking.isEmpty)

        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(records.count, 1)
        XCTAssertEqual(r.key, line.key)
        XCTAssertEqual(r.opinion.verdict, "already recorded", "the cloud answer went through EarlierCheck.check")
        XCTAssertEqual(r.opinion.quote, "Scuffing to wall by socket.")
        XCTAssertEqual(r.opinion.device, "iphone")
        XCTAssertEqual(r.opinion.data["where"] as? String, "cloud")
        let ledger = try XCTUnwrap(r.ledger).data
        XCTAssertEqual(ledger["where"] as? String, "cloud")
        XCTAssertEqual(ledger["consentBy"] as? String, "tenant")
        XCTAssertEqual(ledger["sent"] as? Int, shown.characters)
        XCTAssertEqual(ledger["device"] as? String, "iphone")
        XCTAssertEqual(ledger["step"] as? String, "second opinion")
        XCTAssertEqual(ledger["outcome"] as? String, "already recorded")
    }

    func testAnAnswerFromApplesModelInsideAConsentedAskIsRecordedAsTheDevice() async throws {
        let calls = Calls()
        var records: [SecondOpinionRecord] = []
        let s = store(ready: true, calls: calls, answer: ModelAnswer(raw: cloudAnswer, where: .onDevice)) { records.append($0) }
        s.askCloud(line)
        await s.sendToCloud(line)
        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(r.opinion.data["where"] as? String, "on_device", "nothing left the iPhone")
        let ledger = try XCTUnwrap(r.ledger).data
        XCTAssertEqual(ledger["where"] as? String, "on_device")
        XCTAssertEqual(ledger["sent"] as? Int, 0)
        XCTAssertNil(ledger["consentBy"])
    }

    func testAFailedCloudAskIsStillRecordedAsSent() async throws {
        let calls = Calls()
        var records: [SecondOpinionRecord] = []
        let s = store(ready: false, calls: calls, fails: true) { records.append($0) }
        s.askCloud(line)
        let chars = try XCTUnwrap(s.cloudRequest).characters
        await s.sendToCloud(line)
        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(r.opinion.verdict, "invalid")
        XCTAssertEqual(r.opinion.where, "cloud", "the words may have left, so it is never recorded as kept on the phone")
        XCTAssertEqual(r.ledger?.sent, chars)
        XCTAssertEqual(r.ledger?.consentBy, "tenant")
    }

    func testOnDeviceCheckNeverReachesTheCloud() async throws {
        let calls = Calls()
        var records: [SecondOpinionRecord] = []
        let s = store(ready: true, calls: calls) { records.append($0) }
        await s.check(line)
        let consents = await calls.consents.count
        let prompts = await calls.prompts.count
        XCTAssertEqual(consents, 0)
        XCTAssertEqual(prompts, 1, "asked Apple's model once")
        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(r.opinion.verdict, "invalid", "the fake device model fails")
        XCTAssertEqual(r.opinion.where, "on_device")
        XCTAssertNil(r.opinion.model, "no response, so no model is named")
        XCTAssertEqual(r.ledger?.where, "on_device")
        XCTAssertEqual(r.ledger?.sent, 0)
        XCTAssertNil(r.ledger?.consentBy)
    }

    func testCloudIsOfferedOnlyWhereAModelIsNeededAndTheDeviceCannotAnswer() async {
        let calls = Calls()
        let ready = store(ready: true, calls: calls) { _ in }
        XCTAssertFalse(ready.canAskCloud(line), "Apple's model is ready and has not failed on this line")
        let off = store(ready: false, calls: calls) { _ in }
        XCTAssertFalse(off.canAskCloud(settled), "code settles this line, so no model is asked anywhere")
        XCTAssertTrue(off.canCheckOnPhone(settled), "and the iPhone can settle it without Apple's model")
        off.askCloud(settled)
        XCTAssertNil(off.cloudRequest)
    }

    func testCodeSettledLinesWriteNoLedgerEntry() async throws {
        var records: [SecondOpinionRecord] = []
        let s = store(ready: false, calls: Calls()) { records.append($0) }
        await s.check(settled)
        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(r.opinion.verdict, "not recorded")
        XCTAssertNil(r.ledger)
    }

    func testTheSDKReportsWhichModelAnswered() {
        XCTAssertEqual(CloudModel.answeredBy("apple-foundation-models-system-language-model"), .onDevice)
        XCTAssertEqual(CloudModel.answeredBy("gemini-3.5-flash-lite"), .cloud)
        XCTAssertEqual(CloudModel.answeredBy(""), .cloud, "unknown counts as sent")
        XCTAssertEqual(CloudModel.name, "gemini-3.5-flash-lite")
        XCTAssertEqual(CloudModel.location, "global")
    }

    func testReadsWhereFromTheSharedReview() throws {
        let cloud = try XCTUnwrap(SecondOpinion(data: ["device": "iphone", "verdict": "not recorded", "ms": 900, "at": "x", "where": "cloud"]))
        XCTAssertTrue(cloud.isCloud)
        let device = try XCTUnwrap(SecondOpinion(data: ["device": "iphone", "verdict": "not recorded", "ms": 900, "at": "x"]))
        XCTAssertFalse(device.isCloud)
        XCTAssertNil(device.data["where"])
    }

    func testPlainWording() throws {
        let cloud = try XCTUnwrap(SecondOpinion(data: ["verdict": "invalid", "ms": 1, "at": "x", "where": "cloud"]))
        let device = try XCTUnwrap(SecondOpinion(data: ["verdict": "invalid", "ms": 1, "at": "x"]))
        XCTAssertEqual(Plain.secondWho(cloud), "Gemini in the cloud, sent from this iPhone with your consent")
        XCTAssertEqual(Plain.secondWho(device), "Your iPhone")
        XCTAssertEqual(Plain.noAnswer(cloud), "Gemini in the cloud gave no answer for this mark, so there is no double-check yet.")
        XCTAssertEqual(Plain.noAnswer(device), "Your iPhone gave no answer for this mark, so there is no double-check yet.")
        for s in [Plain.secondWho(cloud), Plain.noAnswer(cloud), Plain.noAnswer(device)] {
            XCTAssertFalse(s.contains("\u{2014}"), "no em dashes")
            XCTAssertFalse(s.lowercased().contains("model"), "no talk of models in the row")
        }
    }

    // MARK: Where the SDK says it ran

    /// A fake hybrid model that reports a given `modelVersion`, as the SDK's response would, and goes through the same
    /// mapping as `CloudModel.ask`.
    private func reporting(_ modelVersion: String, calls: Calls, saved: @escaping (SecondOpinionRecord) -> Void) -> ReviewStore {
        let raw = cloudAnswer
        return ReviewStore(
            code: "testtesttest", party: .tenant,
            deviceAsk: { prompt in await calls.add(prompt); return ModelAnswer(raw: raw, modelVersion: modelVersion) },
            consentedAsk: { consent in await calls.add(consent); return ModelAnswer(raw: raw, modelVersion: modelVersion) },
            readStatus: { .ready }, save: { saved($0) })
    }

    func testAConsentedAskAnsweredByGeminiIsStoredAsTheCloudWithTheReportedModel() async throws {
        var records: [SecondOpinionRecord] = []
        let s = reporting("gemini-3.5-flash-lite", calls: Calls()) { records.append($0) }
        s.askCloud(line)
        let chars = try XCTUnwrap(s.cloudRequest).characters
        await s.sendToCloud(line)
        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(r.opinion.data["where"] as? String, "cloud")
        XCTAssertEqual(r.opinion.data["model"] as? String, "gemini-3.5-flash-lite")
        XCTAssertEqual(r.ledger?.where, "cloud")
        XCTAssertEqual(r.ledger?.sent, chars)
        XCTAssertEqual(r.ledger?.consentBy, "tenant")
        XCTAssertEqual(Plain.ranOn(r.opinion, line: line), "Gemini in the cloud (gemini-3.5-flash-lite)")
    }

    func testAConsentedAskAnsweredByApplesModelIsStoredAsOnDeviceWithNothingSent() async throws {
        var records: [SecondOpinionRecord] = []
        let s = reporting(CloudModel.onDeviceVersion, calls: Calls()) { records.append($0) }
        s.askCloud(line)
        await s.sendToCloud(line)
        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(r.opinion.data["where"] as? String, "on_device")
        XCTAssertEqual(r.opinion.data["model"] as? String, "apple-foundation-models-system-language-model")
        XCTAssertEqual(r.ledger?.where, "on_device")
        XCTAssertEqual(r.ledger?.sent, 0, "Apple's model answered, so no characters left the iPhone")
        XCTAssertNil(r.ledger?.consentBy)
        XCTAssertEqual(Plain.ranOn(r.opinion, line: line), "Apple on-device model")
    }

    func testAnOnDeviceCheckRecordsTheModelTheSDKReported() async throws {
        var records: [SecondOpinionRecord] = []
        let s = reporting(CloudModel.onDeviceVersion, calls: Calls()) { records.append($0) }
        await s.check(line)
        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(r.opinion.where, "on_device")
        XCTAssertEqual(r.opinion.model, CloudModel.onDeviceVersion)
        XCTAssertEqual(r.ledger?.sent, 0)
    }

    func testACodeSettledLineNamesNoModel() async throws {
        var records: [SecondOpinionRecord] = []
        let s = reporting("gemini-3.5-flash-lite", calls: Calls()) { records.append($0) }
        await s.check(settled)
        let r = try XCTUnwrap(records.first)
        XCTAssertEqual(r.opinion.data["where"] as? String, "on_device")
        XCTAssertNil(r.opinion.data["model"])
        XCTAssertEqual(Plain.ranOn(r.opinion, line: settled), "Settled by code on this iPhone, no model asked")
    }

    func testReadsTheModelAndBadgesOlderSecondOpinions() throws {
        let cloud = try XCTUnwrap(SecondOpinion(data: ["verdict": "not recorded", "ms": 1, "at": "x", "where": "cloud", "model": "gemini-3.5-flash-lite"]))
        XCTAssertEqual(cloud.model, "gemini-3.5-flash-lite")
        XCTAssertEqual(cloud.data["model"] as? String, "gemini-3.5-flash-lite")
        let oldCloud = try XCTUnwrap(SecondOpinion(data: ["verdict": "not recorded", "ms": 1, "at": "x", "where": "cloud"]))
        XCTAssertEqual(Plain.ranOn(oldCloud, line: line), "Gemini in the cloud")
        let oldDevice = try XCTUnwrap(SecondOpinion(data: ["verdict": "not recorded", "ms": 1, "at": "x"]))
        XCTAssertEqual(Plain.ranOn(oldDevice, line: line), "Apple on-device model")
        for s in [Plain.ranOn(cloud, line: line), Plain.ranOn(oldDevice, line: line), Plain.ranOn(oldDevice, line: settled)] {
            XCTAssertFalse(s.contains("\u{2014}"), "no em dashes")
        }
    }

    // MARK: Agree / Dispute words

    func testStanceWordsOnStruckAndOtherLines() {
        XCTAssertEqual(StanceWords.options(struck: true).map(\.1), ["Agree: drop", "Dispute: charge"])
        XCTAssertEqual(StanceWords.options(struck: false).map(\.1), ["Agree: charge", "Dispute"])
        XCTAssertEqual(StanceWords.options(struck: true).map(\.0.rawValue), ["agree", "dispute"], "stored values unchanged")
        XCTAssertEqual(StanceWords.options(struck: false).map(\.0.rawValue), ["agree", "dispute"])
        XCTAssertEqual(StanceWords.status(.landlord, .agree, struck: true), "landlord says drop")
        XCTAssertEqual(StanceWords.status(.tenant, .dispute, struck: true), "tenant says charge")
        XCTAssertEqual(StanceWords.status(.tenant, .agree, struck: false), "tenant says charge")
        XCTAssertEqual(StanceWords.status(.tenant, .dispute, struck: false), "tenant disputes")
        XCTAssertEqual(StanceWords.status(.tenant, nil, struck: true), "waiting for tenant")
    }
}
