// This iPhone's signing key. Made once and kept in the Keychain for this device only, never synchronised through
// iCloud. Where the phone has a Secure Enclave the private key is made inside it and never leaves it: the Keychain holds
// only the enclave's wrapped handle. Elsewhere it is a plain P-256 key kept in the Keychain. The simulator always uses the plain key and says so, since
// whatever it reports as an enclave is not a phone's hardware.
import CryptoKit
import Foundation
import Security

nonisolated enum DeviceKey {
    case enclave(SecureEnclave.P256.Signing.PrivateKey)
    case software(P256.Signing.PrivateKey)

    /// Where the key lives, as stored on a signature: "secure-enclave" or "keychain".
    var keyStore: String {
        switch self {
        case .enclave: "secure-enclave"
        case .software: "keychain"
        }
    }

    var publicKey: P256.Signing.PublicKey {
        switch self {
        case let .enclave(k): k.publicKey
        case let .software(k): k.publicKey
        }
    }

    /// ECDSA P-256 over the SHA-256 of the data, as Web Crypto's sign with hash SHA-256.
    func signature(for data: Data) throws -> P256.Signing.ECDSASignature {
        switch self {
        case let .enclave(k): try k.signature(for: data)
        case let .software(k): try k.signature(for: data)
        }
    }

    /// Whether this device signs inside a Secure Enclave: on a real iPhone that has one, never on the simulator.
    static var usesSecureEnclave: Bool {
        #if targetEnvironment(simulator)
        false
        #else
        SecureEnclave.isAvailable
        #endif
    }

    /// The key this iPhone signs with, made the first time it is needed and the same one every time after.
    static func current() throws -> DeviceKey {
        if usesSecureEnclave {
            if let d = Keychain.read(account: "secure-enclave") {
                return .enclave(try SecureEnclave.P256.Signing.PrivateKey(dataRepresentation: d))
            }
            if let k = try? SecureEnclave.P256.Signing.PrivateKey(), (try? Keychain.save(k.dataRepresentation, account: "secure-enclave")) != nil {
                return .enclave(k)
            }
        }
        if let d = Keychain.read(account: "keychain") {
            return .software(try P256.Signing.PrivateKey(rawRepresentation: d))
        }
        let k = P256.Signing.PrivateKey()
        try Keychain.save(k.rawRepresentation, account: "keychain")
        return .software(k)
    }
}

/// The key's Keychain items. Every item is kept for this device only and never synchronised, so it can never travel
/// to another device through iCloud Keychain or an encrypted backup. An item stored by an earlier build without those
/// attributes is moved to them the first time it is read: same bytes, so the same key.
nonisolated enum Keychain {
    static let service = "dev.robertmoore.handover.signing-key"
    /// Readable after the first unlock since the phone started, and only on this device.
    static var accessible: CFString { kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly }

    struct Failure: Error { var status: OSStatus }

    private static func base(_ account: String, _ service: String) -> [CFString: Any] {
        [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: account]
    }

    /// The stored bytes, synchronised or not, after making sure the item is device-only and not synchronised.
    static func read(account: String, service: String = service) -> Data? {
        var q = base(account, service)
        q[kSecAttrSynchronizable] = kSecAttrSynchronizableAny
        q[kSecReturnData] = true
        q[kSecReturnAttributes] = true
        q[kSecMatchLimit] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let item = out as? [String: Any],
              let data = item[kSecValueData as String] as? Data else { return nil }
        if !isDeviceOnly(item) { try? migrate(data, account: account, service: service) }
        return data
    }

    static func save(_ data: Data, account: String, service: String = service) throws {
        var q = base(account, service)
        q[kSecValueData] = data
        q[kSecAttrAccessible] = accessible
        q[kSecAttrSynchronizable] = kCFBooleanFalse
        let status = SecItemAdd(q as CFDictionary, nil)
        guard status == errSecSuccess else { throw Failure(status: status) }
    }

    /// Whether an item's attributes keep it on this device: the device-only accessibility class and no sync.
    static func isDeviceOnly(_ item: [String: Any]) -> Bool {
        let synced = (item[kSecAttrSynchronizable as String] as? NSNumber)?.boolValue ?? false
        return !synced && item[kSecAttrAccessible as String] as? String == accessible as String
    }

    /// Deletes every copy of the item, synchronised or not, and adds the same bytes back with the right attributes.
    /// If the add fails the bytes are put back as they were found, so the key is never lost.
    static func migrate(_ data: Data, account: String, service: String = service) throws {
        var all = base(account, service)
        all[kSecAttrSynchronizable] = kSecAttrSynchronizableAny
        let deleted = SecItemDelete(all as CFDictionary)
        guard deleted == errSecSuccess || deleted == errSecItemNotFound else { throw Failure(status: deleted) }
        do {
            try save(data, account: account, service: service)
        } catch {
            var back = base(account, service)
            back[kSecValueData] = data
            SecItemAdd(back as CFDictionary, nil)
            throw error
        }
    }

    /// The stored item's attributes, for checking them. Matches synchronised and device-only copies alike.
    static func attributes(account: String, service: String = service) -> [[String: Any]] {
        var q = base(account, service)
        q[kSecAttrSynchronizable] = kSecAttrSynchronizableAny
        q[kSecReturnAttributes] = true
        q[kSecMatchLimit] = kSecMatchLimitAll
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess else { return [] }
        return out as? [[String: Any]] ?? []
    }

    static func delete(account: String, service: String = service) {
        var q = base(account, service)
        q[kSecAttrSynchronizable] = kSecAttrSynchronizableAny
        SecItemDelete(q as CFDictionary)
    }
}
