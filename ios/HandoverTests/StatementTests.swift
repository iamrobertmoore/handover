// The signed statement against the web app's own vectors (fixtures/statement-vectors.json, made by
// src/core/statement.ts with throwaway keys): the same text byte for byte, and signatures that check both ways.
import CryptoKit
@testable import Handover
import XCTest

final class StatementTests: XCTestCase {
    private var code = ""
    private var review: SharedReview!
    private var cases: [[String: String]] = []

    override func setUpWithError() throws {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "statement-vectors", withExtension: "json"))
        let v = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        code = try XCTUnwrap(v["code"] as? String)
        review = try XCTUnwrap(SharedReview(data: try XCTUnwrap(v["review"] as? [String: Any])))
        cases = try XCTUnwrap(v["cases"] as? [[String: String]])
        XCTAssertEqual(cases.count, 2)
    }

    private func signature(_ c: [String: String]) -> Signature {
        Signature(at: c["signedAt"]!, device: "chrome", publicKey: c["publicKey"], sig: c["sig"], digest: c["digest"], keyStore: "browser")
    }

    func testTextAndDigestMatchTheWebAppByteForByte() {
        for c in cases {
            let party = Party(rawValue: c["party"]!)!
            let text = Statement.text(review, code: code, party: party, signedAt: c["signedAt"]!)
            XCTAssertEqual(text, c["text"]!, "\(party)")
            XCTAssertEqual(Array(text.utf8), Array(c["text"]!.utf8), "\(party)")
            XCTAssertEqual(Statement.digest(text), c["digest"]!, "\(party)")
        }
    }

    func testWebSignaturesVerify() throws {
        for c in cases {
            let party = Party(rawValue: c["party"]!)!
            let v = Statement.verify(review, code: code, party: party, signature: signature(c))
            guard case let .ok(fingerprint, digest) = v else { return XCTFail("\(party): \(v)") }
            XCTAssertEqual(digest, c["digest"]!)
            let raw = try XCTUnwrap(Statement.fromB64url(c["publicKey"]!))
            XCTAssertEqual(raw.count, 65)
            XCTAssertEqual(raw.first, 0x04)
            XCTAssertEqual(fingerprint, Statement.fingerprint(raw))
            XCTAssertNotNil(fingerprint.wholeMatch(of: /[0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4} [0-9A-F]{4}/))
        }
    }

    func testAnyChangeBreaksTheSignature() {
        let tenant = signature(cases.first { $0["party"] == "tenant" }!)
        let mismatch = Statement.Verdict.failed(reason: "the signature does not match the review as it stands now")

        var stance = review!
        stance.stances["7_1-0"]?["tenant"] = "agree"
        XCTAssertEqual(Statement.verify(stance, code: code, party: .tenant, signature: tenant), mismatch)

        var amount = review!
        amount.lines[0].amount = 46
        XCTAssertEqual(Statement.verify(amount, code: code, party: .tenant, signature: tenant), mismatch)

        XCTAssertEqual(Statement.verify(review, code: code, party: .landlord, signature: tenant), mismatch)

        var later = tenant
        later.at = "2026-11-26T10:00:01.000Z"
        XCTAssertEqual(Statement.verify(review, code: code, party: .tenant, signature: later), mismatch)
    }

    /// As the deposit test in src/core/statement.test.ts.
    func testADepositIsSignedAsAFifthHeaderLineAndChangingItBreaksTheSignature() throws {
        var withDeposit = review!
        withDeposit.deposit = 1200
        let text = Statement.text(withDeposit, code: "c0de", party: .tenant, signedAt: "t")
        XCTAssertEqual(text.components(separatedBy: "\n")[3], "signed t")
        XCTAssertEqual(text.components(separatedBy: "\n")[4], "deposit 1200")
        XCTAssertTrue(Statement.text(review, code: "c0de", party: .tenant, signedAt: "t").components(separatedBy: "\n")[4].hasPrefix("\(review.lines[0].key)\t"),
                      "no deposit, no fifth header line")
        var pence = review!
        pence.deposit = 1250.5
        XCTAssertEqual(Statement.text(pence, code: "c0de", party: .tenant, signedAt: "t").components(separatedBy: "\n")[4], "deposit 1250.5")

        let key = DeviceKey.software(P256.Signing.PrivateKey())
        let s = try Statement.sign(text, with: key)
        let sig = Signature(at: "t", device: "iphone", publicKey: s.publicKey, sig: s.sig, digest: s.digest, keyStore: key.keyStore)
        XCTAssertTrue(Statement.verify(withDeposit, code: "c0de", party: .tenant, signature: sig).ok)
        var changed = withDeposit
        changed.deposit = 1500
        XCTAssertEqual(Statement.verify(changed, code: "c0de", party: .tenant, signature: sig),
                       .failed(reason: "the signature does not match the review as it stands now"))
        XCTAssertFalse(Statement.verify(review, code: "c0de", party: .tenant, signature: sig).ok, "dropping the deposit breaks it too")
    }

    func testPlainReasons() {
        XCTAssertEqual(Statement.verify(review, code: code, party: .tenant, signature: nil), .failed(reason: "not signed yet"))
        XCTAssertEqual(Statement.verify(review, code: code, party: .tenant, signature: Signature(at: "x", device: "chrome")),
                       .failed(reason: "signed before signatures were added"))
        var bad = signature(cases[0])
        bad.publicKey = "AAAA"
        XCTAssertEqual(Statement.verify(review, code: code, party: .tenant, signature: bad), .failed(reason: "the signature could not be read"))
    }

    func testSoftwareKeySignsAndVerifies() throws {
        let key = DeviceKey.software(P256.Signing.PrivateKey())
        let at = "2026-11-26T11:00:00.000Z"
        let s = try Statement.sign(Statement.text(review, code: code, party: .landlord, signedAt: at), with: key)
        XCTAssertEqual(Statement.fromB64url(s.publicKey)?.count, 65)
        XCTAssertEqual(Statement.fromB64url(s.sig)?.count, 64)
        XCTAssertFalse(s.publicKey.contains("=") || s.sig.contains("="))
        let sig = Signature(at: at, device: "iphone", publicKey: s.publicKey, sig: s.sig, digest: s.digest, keyStore: key.keyStore)
        XCTAssertTrue(Statement.verify(review, code: code, party: .landlord, signature: sig).ok)
        XCTAssertFalse(Statement.verify(review, code: code, party: .tenant, signature: sig).ok)
    }

    func testDeviceKeyIsMadeOnceAndKept() throws {
        let a = try DeviceKey.current(), b = try DeviceKey.current()
        XCTAssertEqual(a.publicKey.x963Representation, b.publicKey.x963Representation)
        XCTAssertEqual(a.keyStore, DeviceKey.usesSecureEnclave ? "secure-enclave" : "keychain")
        #if targetEnvironment(simulator)
        XCTAssertFalse(DeviceKey.usesSecureEnclave)
        XCTAssertEqual(a.keyStore, "keychain", "the simulator never reports a Secure Enclave key")
        #endif
    }

    func testFieldsAreFlattenedAndTrimmedLikeJavaScript() {
        XCTAssertEqual(Statement.field("  Stain   to hob\n"), "Stain   to hob")
        XCTAssertEqual(Statement.field("a\t\r\n\tb"), "a b")
        XCTAssertEqual(Statement.field("a\r\nb"), "a b", "a CRLF is one run")
        XCTAssertEqual(Statement.field("\u{FEFF}\u{00A0}x\u{3000}"), "x", "trim takes the BOM and the Zs spaces")
        XCTAssertEqual(Statement.field("\u{0085}x"), "\u{0085}x", "trim leaves NEL")
    }

    func testNumbersPrintLikeJavaScript() {
        let cases: [(Double, String)] = [
            (45, "45"), (90.5, "90.5"), (0, "0"), (-0.0, "0"), (0.1, "0.1"), (-12.25, "-12.25"), (1e21, "1e+21"),
            (1e20, "100000000000000000000"), (123456789012345680000, "123456789012345680000"), (0.000001, "0.000001"),
            (1.5e-7, "1.5e-7"), (1e-7, "1e-7"), (0.1 + 0.2, "0.30000000000000004"), (1234.5678, "1234.5678"),
        ]
        for (d, s) in cases { XCTAssertEqual(Statement.jsNumber(d), s, "\(d)") }
    }

    // MARK: Each party's own case, signed as "case" rows after the lines

    private func withCases() throws -> (review: SharedReview, cases: [[String: String]]) {
        let url = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "statement-vectors", withExtension: "json"))
        let v = try XCTUnwrap(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let w = try XCTUnwrap(v["withCases"] as? [String: Any])
        let review = try XCTUnwrap(SharedReview(data: try XCTUnwrap(w["review"] as? [String: Any])))
        let cases = try XCTUnwrap(w["cases"] as? [[String: String]])
        XCTAssertEqual(cases.count, 2)
        return (review, cases)
    }

    func testCasesAreReadFromTheReview() throws {
        let (r, _) = try withCases()
        let tenant = try XCTUnwrap(r.partyCase(.tenant, "7_1-0"))
        XCTAssertEqual(tenant.src, "on_device")
        XCTAssertEqual(tenant.device, "chrome")
        XCTAssertFalse(tenant.edited)
        XCTAssertNil(tenant.modelSentences)
        XCTAssertEqual(r.partyCase(.landlord, "2_1-0")?.edited, true)
        XCTAssertNil(r.partyCase(.tenant, "2_1-0"))
        XCTAssertTrue(review.cases.isEmpty, "a review without cases reads as none")
    }

    func testCaseRowsMatchTheWebAppByteForByte() throws {
        let (r, cases) = try withCases()
        for c in cases {
            let party = Party(rawValue: c["party"]!)!
            let text = Statement.text(r, code: code, party: party, signedAt: c["signedAt"]!)
            XCTAssertEqual(Array(text.utf8), Array(c["text"]!.utf8), "\(party)")
            XCTAssertEqual(Statement.digest(text), c["digest"]!, "\(party)")
            XCTAssertEqual(text.components(separatedBy: "\n").filter { $0.hasPrefix("case\t") }.count, 1, "only this party's own case is signed")
        }
    }

    func testWebSignaturesOverCasesVerifyAndAnyChangeToACaseBreaksThem() throws {
        let (r, cases) = try withCases()
        for c in cases {
            let party = Party(rawValue: c["party"]!)!
            XCTAssertTrue(Statement.verify(r, code: code, party: party, signature: signature(c)).ok, "\(party)")
        }
        let tenant = signature(cases.first { $0["party"] == "tenant" }!)
        var edited = r
        edited.cases["tenant"]?["7_1-0"]?.text += " Edited."
        XCTAssertFalse(Statement.verify(edited, code: code, party: .tenant, signature: tenant).ok)
        var removed = r
        removed.cases["tenant"] = nil
        XCTAssertFalse(Statement.verify(removed, code: code, party: .tenant, signature: tenant).ok)
        var theirs = r
        theirs.cases["landlord"]?["2_1-0"]?.text = "Changed by the landlord."
        XCTAssertTrue(Statement.verify(theirs, code: code, party: .tenant, signature: tenant).ok, "the other party's case is not in this party's statement")
        var sentences = r
        sentences.cases["tenant"]?["7_1-0"]?.modelSentences = ["I dispute the \u{00A3}90 deduction."]
        XCTAssertTrue(Statement.verify(sentences, code: code, party: .tenant, signature: tenant).ok, "modelSentences are not signed")
    }

    func testAnIPhoneSignatureOverACaseVerifies() throws {
        var (r, _) = try withCases()
        r.cases["tenant"]?["2_1-0"] = PartyCase(text: "Line one\twith a tab\nand a break.", src: "on_device", device: "iphone", edited: false, at: "t",
                                                modelSentences: [])
        let text = Statement.text(r, code: code, party: .tenant, signedAt: "t")
        let rows = text.components(separatedBy: "\n").filter { $0.hasPrefix("case\t") }
        XCTAssertEqual(rows, ["case\t2_1-0\tLine one with a tab and a break.", "case\t7_1-0\tThe clerk\u{2019}s report from an earlier tenancy recorded \"Hairline crack to ceiling at corner above window\". I dispute the \u{00A3}90 deduction."],
                       "in review line order, fields cleaned like the others")
        let key = DeviceKey.software(P256.Signing.PrivateKey())
        let s = try Statement.sign(text, with: key)
        let sig = Signature(at: "t", device: "iphone", publicKey: s.publicKey, sig: s.sig, digest: s.digest, keyStore: key.keyStore)
        XCTAssertTrue(Statement.verify(r, code: code, party: .tenant, signature: sig).ok)
    }

    /// One statement signed here, printed for the web app's tests to check an iPhone-made signature.
    func testPrintsAnIPhoneMadeVector() throws {
        let key = DeviceKey.software(P256.Signing.PrivateKey())
        let at = "2026-11-26T11:00:00.000Z"
        let text = Statement.text(review, code: code, party: .tenant, signedAt: at)
        let s = try Statement.sign(text, with: key)
        let sig = Signature(at: at, device: "iphone", publicKey: s.publicKey, sig: s.sig, digest: s.digest, keyStore: key.keyStore)
        XCTAssertTrue(Statement.verify(review, code: code, party: .tenant, signature: sig).ok)
        let out: [String: String] = ["party": "tenant", "signedAt": at, "text": text, "publicKey": s.publicKey, "sig": s.sig, "digest": s.digest]
        let json = try JSONSerialization.data(withJSONObject: out, options: [.sortedKeys, .withoutEscapingSlashes])
        print("IPHONE_VECTOR " + String(decoding: json, as: UTF8.self))
    }
}
