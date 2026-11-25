// This iPhone's signing key. Made once and kept in the Keychain for this device only. Where the phone has a Secure
// Enclave the private key is made inside it and never leaves it: the Keychain holds only the enclave's wrapped handle.
// Elsewhere it is a plain P-256 key kept in the Keychain. The simulator always uses the plain key and says so, since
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

nonisolated private enum Keychain {
    static let service = "dev.robertmoore.handover.signing-key"

    struct Failure: Error { var status: OSStatus }

    static func read(account: String) -> Data? {
        let q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: account,
                                  kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess else { return nil }
        return out as? Data
    }

    static func save(_ data: Data, account: String) throws {
        let q: [CFString: Any] = [kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: account,
                                  kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]
        let status = SecItemAdd(q as CFDictionary, nil)
        guard status == errSecSuccess else { throw Failure(status: status) }
    }
}
