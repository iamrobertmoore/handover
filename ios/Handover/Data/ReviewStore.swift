// Firestore for one shared review: a live listener, and the five changes the rules allow. Field paths are built
// from segments, so a line key can never split into extra path parts.
import FirebaseFirestore
import Foundation
import Observation

@Observable
final class ReviewStore {
    let code: String
    let party: Party
    private(set) var review: SharedReview?
    private(set) var missing = false
    var error: String?
    private(set) var checking: Set<String> = []
    private(set) var deviceStatus: DeviceModelStatus
    /// The words a cloud ask would send, while the consent sheet shows them. Nothing is sent while this is set.
    private(set) var cloudRequest: CloudRequest?
    /// The line whose words are on their way to the cloud, with consent.
    private(set) var cloudSending: String?
    /// "Write my case": the drafts not yet saved, by line key, and the lines being drafted now.
    private(set) var drafts: [String: DraftedCase] = [:]
    private(set) var drafting: Set<String> = []

    @ObservationIgnored private var listener: ListenerRegistration?
    @ObservationIgnored private var doc: DocumentReference { Firestore.firestore().collection("reviews").document(code) }
    @ObservationIgnored private let deviceAsk: DeviceAsk
    @ObservationIgnored private let consentedAsk: ConsentedAsk
    @ObservationIgnored private let readStatus: () -> DeviceModelStatus
    /// Writes one double-check. Firestore in the app; a recorder in tests.
    @ObservationIgnored private let save: (SecondOpinionRecord) async throws -> Void
    @ObservationIgnored private let sentenceAsk: DeviceAsk
    @ObservationIgnored private let consentedSentenceAsk: ConsentedSentenceAsk
    /// Writes a case or a ledger entry. Firestore in the app; a recorder in tests.
    @ObservationIgnored private let update: ([AnyHashable: Any]) async throws -> Void

    init(code: String, party: Party, deviceAsk: @escaping DeviceAsk = OnDeviceModel.ask, consentedAsk: @escaping ConsentedAsk = CloudModel.ask,
         readStatus: @escaping () -> DeviceModelStatus = { OnDeviceModel.status }, save: ((SecondOpinionRecord) async throws -> Void)? = nil,
         sentenceAsk: @escaping DeviceAsk = OnDeviceModel.askSentence, consentedSentenceAsk: @escaping ConsentedSentenceAsk = CloudModel.askSentence,
         update: (([AnyHashable: Any]) async throws -> Void)? = nil, review: SharedReview? = nil) {
        self.code = code
        self.party = party
        self.deviceAsk = deviceAsk
        self.consentedAsk = consentedAsk
        self.readStatus = readStatus
        self.sentenceAsk = sentenceAsk
        self.consentedSentenceAsk = consentedSentenceAsk
        self.review = review
        deviceStatus = readStatus()
        self.update = update ?? { fields in try await Firestore.firestore().collection("reviews").document(code).updateData(fields) }
        self.save = save ?? { record in
            var change: [AnyHashable: Any] = [FieldPath(["secondOpinions", record.key]): record.opinion.data]
            if let entry = record.ledger { change["ledger"] = FieldValue.arrayUnion([entry.data]) }
            try await Firestore.firestore().collection("reviews").document(code).updateData(change)
        }
    }

    func start() {
        guard listener == nil else { return }
        listener = doc.addSnapshotListener { [weak self] snap, err in
            guard let self else { return }
            if let err { self.error = err.localizedDescription; return }
            guard let snap, snap.exists, let data = snap.data() else { self.missing = true; return }
            self.missing = false
            self.review = SharedReview(data: data)
        }
    }

    func stop() {
        listener?.remove()
        listener = nil
    }

    func refreshDeviceStatus() { deviceStatus = readStatus() }

    func take(_ line: SharedLine, _ stance: Stance) {
        write([FieldPath(["stances", line.key, party.rawValue]): stance.rawValue])
    }

    /// Signs the review as it stands: this party's statement (Statement.swift) with this iPhone's own key. The time in
    /// the statement is the same string stored as `at`, so anyone can rebuild the text and check it.
    func sign() {
        guard let review else { return }
        let at = Clock.iso()
        do {
            let key = try DeviceKey.current()
            let s = try Statement.sign(Statement.text(review, code: code, party: party, signedAt: at), with: key)
            write([FieldPath(["signatures", party.rawValue]): ["at": at, "device": "iphone", "publicKey": s.publicKey, "sig": s.sig,
                                                                "digest": s.digest, "keyStore": key.keyStore]])
        } catch {
            self.error = "This iPhone could not sign the review. Try again."
        }
    }

    /// Whether "Double-check on my iPhone" can run for a line: Apple's model is ready, or code settles the line and no
    /// model is needed.
    func canCheckOnPhone(_ line: SharedLine) -> Bool { deviceStatus.isReady || !OnDeviceModel.needsModel(line) }

    /// Whether to offer "Ask Gemini in the cloud" for a line: it needs a model, Apple's model is not ready or gave no
    /// answer for it, and the review is still open. A review both parties signed is closed and refuses new second
    /// opinions, so no words are sent for an answer that could not be kept.
    func canAskCloud(_ line: SharedLine) -> Bool {
        guard line.mark != nil, OnDeviceModel.needsModel(line), review?.bothSigned != true else { return false }
        return !deviceStatus.isReady || review?.secondOpinions[line.key]?.verdict == "invalid"
    }

    /// On this iPhone only. Nothing leaves the phone.
    func check(_ line: SharedLine) async {
        guard canCheckOnPhone(line), !checking.contains(line.key) else { return }
        checking.insert(line.key)
        defer { checking.remove(line.key) }
        let result = await OnDeviceModel.secondOpinion(for: line, ask: deviceAsk)
        await saveRecord(SecondOpinionRecord(key: line.key, result, at: Clock.iso()))
    }

    /// Opens the consent sheet with the exact words a cloud ask would send. Sends nothing.
    func askCloud(_ line: SharedLine) {
        guard OnDeviceModel.needsModel(line), review?.bothSigned != true, !checking.contains(line.key) else { return }
        cloudRequest = CloudRequest(lineKey: line.key, prompt: OnDeviceModel.prompt(for: line))
    }

    /// "Keep it on this iPhone": the request is dropped and nothing is sent.
    func keepOnPhone() { cloudRequest = nil }

    /// "Send these words": the party's consent for exactly the request on the sheet, and the only place a
    /// `CloudConsent` is made. The SDK's hybrid model is asked with it; the answer goes through the same code check
    /// as an on-device answer.
    func sendToCloud(_ line: SharedLine) async {
        guard let request = cloudRequest, request.purpose == .doubleCheck, request.lineKey == line.key, !checking.contains(line.key) else { return }
        cloudRequest = nil
        guard review?.bothSigned != true else { return }
        // The words are rebuilt from the line and must be the ones shown; if the line changed, nothing is sent.
        guard request.prompt == OnDeviceModel.prompt(for: line) else { return }
        let consent = CloudConsent(request: request, by: party)
        checking.insert(line.key)
        cloudSending = line.key
        defer { checking.remove(line.key); cloudSending = nil }
        let ask = consentedAsk
        let result = await OnDeviceModel.secondOpinion(for: line, timeoutMs: CloudModel.timeoutMs, ifFailed: .cloud) { _ in try await ask(consent) }
        await saveRecord(SecondOpinionRecord(key: line.key, result, at: Clock.iso(), consent: consent))
    }

    private func saveRecord(_ record: SecondOpinionRecord) async {
        do { try await save(record) } catch { self.error = error.localizedDescription }
    }

    // MARK: Write my case

    /// The facts of this party's case on a line, or nil when the line does not go to the deposit scheme, this party has
    /// no view on it yet, or they have signed (their cases are frozen then).
    func caseFacts(_ line: SharedLine, note: String = "") -> CaseFacts? {
        guard let review, review.needsCase(line), let stance = review.stance(line.key, party), review.signature(party) == nil else { return nil }
        return CaseFacts(line: line, party: party, stance: stance, note: note)
    }

    /// Whether "Write my case" needs a model for this line: it asks for a sentence, and it cannot reuse the line's
    /// "Why it's the same mark" (there is none, or the party typed a reason of their own).
    func caseNeedsModel(_ line: SharedLine, note: String) -> Bool {
        guard let f = caseFacts(line, note: note) else { return false }
        return !CaseWriter.sentencesFor(f).isEmpty && !(line.match != nil && f.note == nil)
    }

    /// On this iPhone only: Apple's model for the sentences when it is ready, and code alone when it is not. Nothing
    /// leaves the phone. The draft is kept here until the party saves or discards it.
    func writeCase(_ line: SharedLine, note: String) async {
        guard let f = caseFacts(line, note: note), !drafting.contains(line.key) else { return }
        drafting.insert(line.key)
        defer { drafting.remove(line.key) }
        let d = await CaseWriter.draft(f, known: line.match, ask: deviceStatus.isReady ? sentenceAsk : nil)
        drafts[line.key] = d
        if let entry = CaseWriter.ledger(d, by: party, at: Clock.iso()) { await writeAndWait(["ledger": FieldValue.arrayUnion([entry.data])]) }
    }

    /// Opens the consent sheet with the exact prompts a cloud draft would send. Sends nothing.
    func askCloudCase(_ line: SharedLine, note: String) {
        guard let f = caseFacts(line, note: note), !drafting.contains(line.key) else { return }
        let prompts = CaseWriter.sentencesFor(f).map { CaseWriter.sentencePrompt(f, $0) }
        guard !prompts.isEmpty else { return }
        cloudRequest = .writeCase(lineKey: line.key, prompts: prompts, note: note)
    }

    /// "Send these words" for a case: the party's consent for exactly the prompts on the sheet. Only those prompts
    /// can be asked; the answers go through the same code check as an on-device answer.
    func sendCaseToCloud(_ line: SharedLine) async {
        guard let request = cloudRequest, request.purpose == .writeCase, request.lineKey == line.key, !drafting.contains(line.key) else { return }
        cloudRequest = nil
        // The prompts are rebuilt from the line and must be the ones shown; if anything changed, nothing is sent.
        guard let f = caseFacts(line, note: request.note), CaseWriter.sentencesFor(f).map({ CaseWriter.sentencePrompt(f, $0) }) == request.parts
        else { return }
        let consent = CloudConsent(request: request, by: party)
        drafting.insert(line.key)
        cloudSending = line.key
        defer { drafting.remove(line.key); cloudSending = nil }
        let ask = consentedSentenceAsk
        let d = await CaseWriter.draft(f, known: line.match, timeoutMs: CloudModel.timeoutMs, ifFailed: .cloud) { prompt in try await ask(consent, prompt) }
        drafts[line.key] = d
        if let entry = CaseWriter.ledger(d, by: party, at: Clock.iso()) { await writeAndWait(["ledger": FieldValue.arrayUnion([entry.data])]) }
    }

    func discardDraft(_ line: SharedLine) { drafts[line.key] = nil }

    /// Saves the draft, as the party left it, to the review as `cases.{party}.{key}`. Refused by the rules once this
    /// party has signed.
    func saveCase(_ line: SharedLine, text: String) async {
        guard let d = drafts[line.key], review?.signature(party) == nil else { return }
        let t = Statement.jsTrim(text.replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression))
        guard !t.isEmpty else { return }
        let c = PartyCase(text: t, src: d.src.rawValue, device: "iphone", edited: t != d.text, at: Clock.iso(),
                          modelSentences: d.modelSentences.filter { t.contains($0) })
        do {
            try await update([FieldPath(["cases", party.rawValue, line.key]): c.data])
            drafts[line.key] = nil
        } catch { self.error = error.localizedDescription }
    }

    /// Removes this party's saved case for a line, until they sign.
    func removeCase(_ line: SharedLine) async {
        guard review?.signature(party) == nil else { return }
        await writeAndWait([FieldPath(["cases", party.rawValue, line.key]): FieldValue.delete()])
    }

    /// One line at a time: the on-device model answers one question at a time anyway.
    func checkAll() async {
        guard let review else { return }
        for line in review.lines where line.mark != nil && review.secondOpinions[line.key] == nil {
            await check(line)
        }
    }

    private func write(_ fields: [AnyHashable: Any]) {
        Task { await writeAndWait(fields) }
    }

    private func writeAndWait(_ fields: [AnyHashable: Any]) async {
        do { try await update(fields) } catch { self.error = error.localizedDescription }
    }
}

extension ReviewStore {
    /// "No code? Try the sample flat": copies the sample's template review (SampleCopy.swift) to a new code, and
    /// returns that code. The person who asked opens it as the tenant.
    static func copySample() async throws -> String {
        let reviews = Firestore.firestore().collection("reviews")
        let template = try await reviews.document(SampleCopy.templateCode).getDocument()
        guard let data = template.data(), let fresh = SampleCopy.fresh(from: data, at: Clock.iso()) else {
            throw SampleCopyError.templateMissing
        }
        let code = ReviewCode.make()
        try await reviews.document(code).setData(fresh)
        return code
    }
}

enum SampleCopyError: LocalizedError {
    case templateMissing
    var errorDescription: String? { "The sample flat could not be found. Open a review by its code instead." }
}
