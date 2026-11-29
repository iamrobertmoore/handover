// The only place the app talks to a model, through Firebase AI Logic.
//
// Two ways to ask, and the choice between them is the party's, never the SDK's:
// - `OnDeviceModel.ask` uses Apple's on-device model on its own (`.systemModel()`, the SDK's on-device-only mode).
//   Nothing it reads leaves the iPhone. This is what "Double-check on my iPhone" runs, and what "Write my case" asks
//   for its one or two sentences (`OnDeviceModel.askSentence`).
// - `CloudModel.ask(_:)` uses the SDK's hybrid model, Apple's model first and Gemini in the cloud second, on the
//   Agent Platform (Vertex AI) backend at `global`, as the web app does.
//
// Firebase's hybrid model falls back to its secondary model by itself whenever the primary is unavailable or throws.
// That fallback must never send a line silently, so the hybrid model is only ever built inside `CloudModel.ask`, and
// that function can only be called with a `CloudConsent`, which only the consent sheet's "Send these words" makes
// (ReviewStore.sendToCloud). Until then the app uses on-device-only mode, which never reaches the cloud.
// Inside a consented ask the hybrid order still keeps as much as it can on the phone: if Apple's model answers after
// all, nothing is sent, and the response's `modelVersion` says which model answered, so the ledger stays honest.
import FirebaseAILogic
import Foundation
import FoundationModels

/// The shape of `earlierSchema()` in src/ai/text.ts, as a type Apple's model is constrained to. Gemini in the cloud
/// is given the same schema as its response schema.
@Generable
nonisolated struct EarlierAnswer {
    @Guide(.anyOf(EarlierCheck.verdicts))
    var verdict: String
    var source: String
    var quote: String
}

/// The shape of `sentenceSchema()` in src/ai/case.ts: one sentence for "Write my case".
@Generable
nonisolated struct SentenceAnswer {
    var sentence: String
}

nonisolated enum DeviceModelStatus: Equatable, Sendable {
    case ready
    case unavailable(String)

    var isReady: Bool { self == .ready }
}

/// Where a model answered, in the words the shared review stores.
nonisolated enum ModelWhere: String, Equatable, Sendable {
    case onDevice = "on_device"
    case cloud
}

/// A model's raw JSON answer, where it ran and the model the SDK says answered, all from the SDK's response.
nonisolated struct ModelAnswer: Equatable, Sendable {
    var raw: String
    var `where`: ModelWhere
    /// The response's `modelVersion`, as reported: "apple-foundation-models-system-language-model" for Apple's model,
    /// the Gemini model's name for the cloud. Nil only where no response came back.
    var model: String? = nil

    /// Where an answer ran, read from the response itself rather than from which mode the app asked in.
    init(raw: String, modelVersion: String) {
        self.raw = raw
        `where` = CloudModel.answeredBy(modelVersion)
        model = modelVersion
    }

    init(raw: String, where: ModelWhere, model: String? = nil) {
        self.raw = raw
        self.where = `where`
        self.model = model
    }
}

/// What a cloud ask is for: a line's double-check, or the sentences of a party's case for the deposit scheme.
nonisolated enum CloudPurpose: String, Equatable, Sendable {
    case doubleCheck = "double-check"
    case writeCase = "write case"
}

/// The words a cloud ask would send for one line, shown in full on the consent sheet before anything leaves.
nonisolated struct CloudRequest: Identifiable, Equatable, Sendable {
    var lineKey: String
    var prompt: String
    var purpose: CloudPurpose = .doubleCheck
    /// For a case: each prompt that may be sent, in order. `prompt` is all of them, as the sheet shows them.
    var parts: [String] = []
    /// For a case: the party's own reason, as typed, that the prompts were built with.
    var note: String = ""
    var id: String { "\(purpose.rawValue) \(lineKey)" }
    /// The count the sheet shows and the ledger records as sent.
    var characters: Int { prompt.count }

    /// The sentences a case asks for, joined as the web app's consent dialog shows them.
    static func writeCase(lineKey: String, prompts: [String], note: String) -> CloudRequest {
        CloudRequest(lineKey: lineKey, prompt: prompts.joined(separator: "\n\n"), purpose: .writeCase, parts: prompts, note: note)
    }
}

/// A party's yes to sending one request. Only ReviewStore.sendToCloud makes one, from the request on the sheet.
nonisolated struct CloudConsent: Equatable, Sendable {
    let request: CloudRequest
    let by: Party
}

/// Asks a model for a raw answer to one prompt. The app's on-device model, or a fake in tests.
typealias DeviceAsk = @Sendable (String) async throws -> ModelAnswer
/// Asks with a party's consent: the only way to reach the cloud.
typealias ConsentedAsk = @Sendable (CloudConsent) async throws -> ModelAnswer
/// Asks for one of the prompts a party consented to, for a case: the only way a case's sentence reaches the cloud.
typealias ConsentedSentenceAsk = @Sendable (CloudConsent, String) async throws -> ModelAnswer

nonisolated enum OnDeviceModel {
    static let label = "Apple on-device"
    static let timeoutMs = 20_000

    static var status: DeviceModelStatus {
        #if targetEnvironment(simulator)
        // The simulator reports Apple's model as available, but it lacks the model Apple uses for its safety check, so
        // every answer fails. Saying so up front is more honest than a button that always ends in "no answer".
        .unavailable("On-device model not available in the simulator")
        #else
        switch FirebaseAI.SystemLanguageModel.default.availability {
        case .available: .ready
        case .unavailable(.appleIntelligenceNotEnabled): .unavailable("On-device model not available on this iPhone: turn on Apple Intelligence in Settings")
        case .unavailable(.modelNotReady): .unavailable("On-device model not available on this iPhone yet: Apple's model is still downloading")
        default: .unavailable("On-device model not available on this iPhone")
        }
        #endif
    }

    /// The task copies words out of clerk notes. With Apple's default guardrails, notes about cracks, burns or mould
    /// are refused as possibly unsafe before any answer comes back, so the permissive content-transformation setting
    /// is used; code still checks every quote against the record before it counts.
    static var systemModel: FirebaseAI.SystemLanguageModel { .systemModel(guardrails: .permissiveContentTransformations) }

    /// One question, one fresh session: the answer must not lean on an earlier line's. On-device only: no cloud model
    /// is named, so this can never leave the iPhone.
    static func ask(_ prompt: String) async throws -> ModelAnswer {
        do {
            let session = FirebaseAI.firebaseAI().generativeModelSession(model: systemModel)
            let response = try await session.respond(to: prompt, generating: EarlierAnswer.self)
            return try onDeviceOnly(ModelAnswer(raw: response.rawContent.jsonString, modelVersion: response.rawResponse.modelVersion))
        } catch where isRefusal(error) {
            return try onDeviceOnly(await askAsText(EarlierCheck.plainTextPrompt(prompt)))
        }
    }

    /// An on-device ask must be answered by Apple's model, as the response's `modelVersion` reports; anything else is
    /// refused, so a line is never recorded as checked on this iPhone when it was not.
    static func onDeviceOnly(_ a: ModelAnswer) throws -> ModelAnswer {
        guard a.where == .onDevice else { throw RouteMismatch(model: a.model ?? "unknown") }
        return a
    }

    struct RouteMismatch: Error, CustomStringConvertible {
        let model: String
        var description: String { "the answer came from \(model), not Apple's on-device model" }
    }

    /// One sentence for "Write my case", in a fresh session, on the iPhone only.
    static func askSentence(_ prompt: String) async throws -> ModelAnswer {
        do {
            let session = FirebaseAI.firebaseAI().generativeModelSession(model: systemModel)
            let response = try await session.respond(to: prompt, generating: SentenceAnswer.self)
            return try onDeviceOnly(ModelAnswer(raw: response.rawContent.jsonString, modelVersion: response.rawResponse.modelVersion))
        } catch where isRefusal(error) {
            return try onDeviceOnly(await askAsText(prompt + "\n\nReply with only a JSON object and nothing else, in this shape: {\"sentence\": \"\"}"))
        }
    }

    /// The second try after a refusal: the same question for a plain-text answer, which the permissive guardrails do
    /// cover (on a real iPhone 17e, 2 of 8 typed asks were refused as unsafe, the bedroom ceiling crack among them).
    /// Still on the device, in a fresh session; code reads the JSON out of the text and checks it as before.
    private static func askAsText(_ prompt: String) async throws -> ModelAnswer {
        let session = FirebaseAI.firebaseAI().generativeModelSession(model: systemModel)
        let response = try await session.respond(to: prompt)
        return ModelAnswer(raw: EarlierCheck.jsonObject(in: response.content) ?? response.content,
                           modelVersion: response.rawResponse.modelVersion)
    }

    /// Whether Apple's model refused to answer on safety grounds, rather than failing some other way.
    static func isRefusal(_ error: Error) -> Bool {
        if let e = error as? LanguageModelSession.GenerationError, case .guardrailViolation = e { return true }
        return String(describing: error).localizedCaseInsensitiveContains("unsafe content")
    }

    /// Whether a line needs a model at all: when no earlier record mentions the kind of mark, code settles it.
    static func needsModel(_ line: SharedLine) -> Bool { EarlierCheck.settledByCode(mark: line.mark, earlier: line.earlier) == nil }

    static func prompt(for line: SharedLine) -> String {
        EarlierCheck.prompt(claim: line.words, item: line.item.lowercased(), earlier: line.earlier)
    }

    /// The same steps as checkLine and checkClaim in the web app: code first, then the model, then code again.
    /// `ifFailed` is where a failed call is recorded: a consented ask that throws may already have sent the words.
    static func secondOpinion(for line: SharedLine, timeoutMs: Int = timeoutMs, ifFailed: ModelWhere = .onDevice,
                              ask: @escaping DeviceAsk) async -> DoubleCheck {
        if let settled = EarlierCheck.settledByCode(mark: line.mark, earlier: line.earlier) {
            return DoubleCheck(verdict: settled, ms: 0, askedModel: false, where: .onDevice, model: nil)
        }
        let prompt = prompt(for: line)
        let started = Date()
        let ms = { Int(Date().timeIntervalSince(started) * 1000) }
        do {
            let answer = try await withTimeout(ms: timeoutMs) { try await ask(prompt) }
            let verdict = EarlierCheck.check(raw: answer.raw, earlier: line.earlier, mark: line.mark, claim: line.words)
            return DoubleCheck(verdict: verdict, ms: ms(), askedModel: true, where: answer.where, model: answer.model)
        } catch {
            return DoubleCheck(verdict: .invalid(error: (error as? TimeoutError)?.message ?? String(describing: error)), ms: ms(),
                               askedModel: true, where: ifFailed, model: nil)
        }
    }
}

/// Gemini in the cloud, reached only with a party's consent.
nonisolated enum CloudModel {
    /// The same model as the web app (src/ai/firebase.ts).
    static let name = "gemini-3.5-flash-lite"
    /// Agent Platform (formerly Vertex AI) at the global location, billed to the project's Cloud account, as the web
    /// app's `new AgentPlatformBackend('global')`.
    static let location = "global"
    /// The `modelVersion` the SDK reports when Apple's model answered a hybrid request (Firebase AI Logic docs,
    /// hybrid on iOS, "Determine the inference source").
    static let onDeviceVersion = "apple-foundation-models-system-language-model"
    /// Room for Apple's model to fail first and Gemini to answer.
    static let timeoutMs = 45_000

    /// The SDK's hybrid model, Apple's model first and Gemini second, built only here and only with a consent.
    static func ask(_ consent: CloudConsent) async throws -> ModelAnswer {
        guard consent.request.purpose == .doubleCheck else { throw NotConsented() }
        let ai = FirebaseAI.firebaseAI(backend: .agentPlatform(location: location))
        let hybrid = HybridModelProvider.hybridModel(primary: OnDeviceModel.systemModel, secondary: GeminiModelProvider.geminiModel(name: name))
        let session = ai.generativeModelSession(model: hybrid)
        let response = try await session.respond(to: consent.request.prompt, generating: EarlierAnswer.self)
        return ModelAnswer(raw: response.rawContent.jsonString, modelVersion: response.rawResponse.modelVersion)
    }

    /// One of the prompts on a consented case request, through the same hybrid model. A prompt that was not on the
    /// sheet is refused before anything is built.
    static func askSentence(_ consent: CloudConsent, prompt: String) async throws -> ModelAnswer {
        guard consent.request.purpose == .writeCase, consent.request.parts.contains(prompt) else { throw NotConsented() }
        let ai = FirebaseAI.firebaseAI(backend: .agentPlatform(location: location))
        let hybrid = HybridModelProvider.hybridModel(primary: OnDeviceModel.systemModel, secondary: GeminiModelProvider.geminiModel(name: name))
        let session = ai.generativeModelSession(model: hybrid)
        let response = try await session.respond(to: prompt, generating: SentenceAnswer.self)
        return ModelAnswer(raw: response.rawContent.jsonString, modelVersion: response.rawResponse.modelVersion)
    }

    struct NotConsented: Error {}

    /// Anything not reported as Apple's model is counted as the cloud, so a send is never under-recorded.
    static func answeredBy(_ modelVersion: String) -> ModelWhere { modelVersion == onDeviceVersion ? .onDevice : .cloud }
}

/// One double-check's result before it is written.
nonisolated struct DoubleCheck: Equatable, Sendable {
    var verdict: EarlierVerdict
    var ms: Int
    var askedModel: Bool
    var `where`: ModelWhere
    /// The model the SDK reported for the answer; nil when code settled the line or no answer came back.
    var model: String?
}

nonisolated struct TimeoutError: Error { let message: String }

nonisolated func withTimeout<T: Sendable>(ms: Int, _ run: @escaping @Sendable () async throws -> T) async throws -> T {
    try await withThrowingTaskGroup(of: T.self) { group in
        group.addTask { try await run() }
        group.addTask {
            try await Task.sleep(for: .milliseconds(ms))
            throw TimeoutError(message: "no answer within \(ms) ms")
        }
        defer { group.cancelAll() }
        return try await group.next()!
    }
}
