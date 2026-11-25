// App Check: Firebase answers a cloud request only when it carries a token proving it comes from this app, and
// enforcement is on for Firebase AI Logic. The provider is chosen before Firebase starts.
import DeviceCheck
import FirebaseAppCheck
import FirebaseCore
import Foundation

nonisolated final class HandoverAppCheckFactory: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> (any AppCheckProvider)? {
        #if targetEnvironment(simulator)
        // A simulator cannot attest, so it uses the debug provider. Its token is printed in the console on first launch
        // and must be registered for the app (Firebase console, App Check, Manage debug tokens) before cloud calls work.
        return AppCheckDebugProvider(app: app)
        #else
        #if DEBUG
        // A development build on a team that cannot use App Attest can still be tried on a phone: set AppCheckDebugToken
        // in the scheme's environment to a token registered for the app. Release builds never take this path.
        if let token = ProcessInfo.processInfo.environment["AppCheckDebugToken"], !token.isEmpty {
            return AppCheckDebugProvider(app: app)
        }
        #endif
        // A real iPhone proves itself with App Attest, or DeviceCheck where App Attest is not supported.
        if DCAppAttestService.shared.isSupported, let attest = AppAttestProvider(app: app) { return attest }
        return DeviceCheckProvider(app: app)
        #endif
    }
}
