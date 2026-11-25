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
    private(set) var deviceStatus = OnDeviceModel.status

    @ObservationIgnored private var listener: ListenerRegistration?
    @ObservationIgnored private var doc: DocumentReference { Firestore.firestore().collection("reviews").document(code) }

    init(code: String, party: Party) {
        self.code = code
        self.party = party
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

    func refreshDeviceStatus() { deviceStatus = OnDeviceModel.status }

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

    func check(_ line: SharedLine) async {
        guard deviceStatus.isReady, !checking.contains(line.key) else { return }
        checking.insert(line.key)
        defer { checking.remove(line.key) }
        let (verdict, ms, askedModel) = await OnDeviceModel.secondOpinion(for: line)
        let at = Clock.iso()
        var change: [AnyHashable: Any] = [FieldPath(["secondOpinions", line.key]): SecondOpinion(verdict, ms: ms, at: at).data]
        if askedModel {
            let entry = LedgerEntry(where: "on_device", step: "second opinion", ms: ms, sent: 0, outcome: verdict.outcome, consentBy: nil, at: at, device: "iphone")
            change["ledger"] = FieldValue.arrayUnion([entry.data])
        }
        await writeAndWait(change)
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
