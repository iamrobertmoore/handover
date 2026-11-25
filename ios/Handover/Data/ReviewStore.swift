// Firestore for one shared review: a live listener, and the four changes the rules allow. Field paths are built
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

    @ObservationIgnored private var listener: ListenerRegistration?
    @ObservationIgnored private var doc: DocumentReference { Firestore.firestore().collection("reviews").document(code) }
    @ObservationIgnored private let deviceAsk: DeviceAsk
    @ObservationIgnored private let consentedAsk: ConsentedAsk
    @ObservationIgnored private let readStatus: () -> DeviceModelStatus
    /// Writes one double-check. Firestore in the app; a recorder in tests.
    @ObservationIgnored private let save: (SecondOpinionRecord) async throws -> Void

    init(code: String, party: Party, deviceAsk: @escaping DeviceAsk = OnDeviceModel.ask, consentedAsk: @escaping ConsentedAsk = CloudModel.ask,
         readStatus: @escaping () -> DeviceModelStatus = { OnDeviceModel.status }, save: ((SecondOpinionRecord) async throws -> Void)? = nil) {
        self.code = code
        self.party = party
        self.deviceAsk = deviceAsk
        self.consentedAsk = consentedAsk
        self.readStatus = readStatus
        deviceStatus = readStatus()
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
        guard let request = cloudRequest, request.lineKey == line.key, !checking.contains(line.key) else { return }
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
        do { try await doc.updateData(fields) } catch { self.error = error.localizedDescription }
    }
}
