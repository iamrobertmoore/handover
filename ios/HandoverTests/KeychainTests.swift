import CryptoKit
@testable import Handover
import Security
import XCTest

/// The signing key's Keychain item stays on this device: the device-only accessibility class and never synchronised,
/// and an item an earlier build stored without those attributes is moved to them with the same bytes.
final class KeychainTests: XCTestCase {
    /// A service of its own, so the tests never touch the app's real key.
    private let service = "dev.robertmoore.handover.signing-key.tests"
    private let account = "keychain"

    override func setUp() { Keychain.delete(account: account, service: service) }
    override func tearDown() { Keychain.delete(account: account, service: service) }

    private func assertDeviceOnly(_ account: String, service: String, file: StaticString = #filePath, line: UInt = #line) throws {
        let items = Keychain.attributes(account: account, service: service)
        XCTAssertEqual(items.count, 1, "exactly one copy", file: file, line: line)
        let item = try XCTUnwrap(items.first, file: file, line: line)
        XCTAssertEqual(item[kSecAttrAccessible as String] as? String, kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String,
                       file: file, line: line)
        XCTAssertFalse((item[kSecAttrSynchronizable as String] as? NSNumber)?.boolValue ?? false, "never synchronised", file: file, line: line)
    }

    func testANewItemIsDeviceOnlyAndNotSynchronised() throws {
        let data = P256.Signing.PrivateKey().rawRepresentation
        try Keychain.save(data, account: account, service: service)
        try assertDeviceOnly(account, service: service)
        XCTAssertEqual(Keychain.read(account: account, service: service), data)
    }

    func testAnOlderItemIsMovedToDeviceOnlyWithTheSameKey() throws {
        let key = P256.Signing.PrivateKey()
        let old: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: account,
                                    kSecValueData: key.rawRepresentation, kSecAttrAccessible: kSecAttrAccessibleWhenUnlocked]
        XCTAssertEqual(SecItemAdd(old as CFDictionary, nil), errSecSuccess)
        XCTAssertEqual(Keychain.attributes(account: account, service: service).first?[kSecAttrAccessible as String] as? String,
                       kSecAttrAccessibleWhenUnlocked as String, "stored the old way first")

        let read = try XCTUnwrap(Keychain.read(account: account, service: service))
        XCTAssertEqual(try P256.Signing.PrivateKey(rawRepresentation: read).publicKey.rawRepresentation, key.publicKey.rawRepresentation,
                       "the key does not change")
        try assertDeviceOnly(account, service: service)
    }

    func testASynchronisedItemIsMovedOffICloud() throws {
        let key = P256.Signing.PrivateKey()
        let synced: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: account,
                                       kSecValueData: key.rawRepresentation, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlock,
                                       kSecAttrSynchronizable: kCFBooleanTrue as Any]
        let status = SecItemAdd(synced as CFDictionary, nil)
        try XCTSkipIf(status != errSecSuccess, "this simulator cannot store a synchronised item (\(status))")
        let read = try XCTUnwrap(Keychain.read(account: account, service: service))
        XCTAssertEqual(read, key.rawRepresentation, "the key does not change")
        try assertDeviceOnly(account, service: service)
    }

    func testTheAppsSigningKeyIsStoredDeviceOnly() throws {
        let first = try DeviceKey.current()
        XCTAssertEqual(first.keyStore, "keychain", "the simulator always uses the Keychain key")
        try assertDeviceOnly("keychain", service: Keychain.service)
        XCTAssertEqual(try DeviceKey.current().publicKey.rawRepresentation, first.publicKey.rawRepresentation, "the same key every time")
    }
}
