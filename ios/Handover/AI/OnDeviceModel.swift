// The iPhone's own model: Apple Foundation Models, reached through Firebase AI Logic's on-device provider
// (`.systemModel()`). There is no cloud fallback here: nothing a check reads ever leaves the iPhone.
import FirebaseAILogic
import Foundation
import FoundationModels

/// The shape of `earlierSchema()` in src/ai/text.ts, as a type Apple's model is constrained to.
@Generable
nonisolated struct EarlierAnswer {
    @Guide(.anyOf(EarlierCheck.verdicts))
    var verdict: String
    var source: String
    var quote: String
}

nonisolated enum DeviceModelStatus: Equatable, Sendable {
    case ready
    case unavailable(String)

    var isReady: Bool { self == .ready }
}

nonisolated enum OnDeviceModel {
    static let label = "Apple on-device"
    static let timeoutMs = 20_000

    static var status: DeviceModelStatus {
        switch FirebaseAI.SystemLanguageModel.default.availability {
        case .available: .ready
        case .unavailable(.appleIntelligenceNotEnabled): .unavailable("On-device model not available on this iPhone: turn on Apple Intelligence in Settings")
        case .unavailable(.modelNotReady): .unavailable("On-device model not available on this iPhone yet: Apple's model is still downloading")
        default: .unavailable("On-device model not available on this iPhone")
        }
    }

    /// One question, one fresh session: the answer must not lean on an earlier line's.
    /// The task copies words out of clerk notes. With Apple's default guardrails, notes about cracks, burns or mould
    /// are refused as possibly unsafe before any answer comes back, so the permissive content-transformation setting
    /// is used; code still checks every quote against the record before it counts.
    static func ask(_ prompt: String) async throws -> String {
        let session = FirebaseAI.firebaseAI().generativeModelSession(model: .systemModel(guardrails: .permissiveContentTransformations))
        let response = try await session.respond(to: prompt, generating: EarlierAnswer.self)
        return response.rawContent.jsonString
    }

    /// The same steps as checkLine and checkClaim in the web app: code first, then the model, then code again.
    static func secondOpinion(for line: SharedLine) async -> (verdict: EarlierVerdict, ms: Int, askedModel: Bool) {
        if let settled = EarlierCheck.settledByCode(mark: line.mark, earlier: line.earlier) { return (settled, 0, false) }
        let prompt = EarlierCheck.prompt(claim: line.words, item: line.item.lowercased(), earlier: line.earlier)
        let started = Date()
        let ms = { Int(Date().timeIntervalSince(started) * 1000) }
        do {
            let raw = try await withTimeout(ms: timeoutMs) { try await ask(prompt) }
            return (EarlierCheck.check(raw: raw, earlier: line.earlier, mark: line.mark, claim: line.words), ms(), true)
        } catch {
            return (.invalid(error: (error as? TimeoutError)?.message ?? String(describing: error)), ms(), true)
        }
    }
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
