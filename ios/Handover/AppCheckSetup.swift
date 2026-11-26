// App Check: Firebase answers a cloud request only when it carries a token proving it comes from this app, and
// enforcement is on for Firebase AI Logic. The provider is chosen before Firebase starts.
import DeviceCheck
import FirebaseAppCheck
import FirebaseCore
import Foundation

nonisolated final class HandoverAppCheckFactory: NSObject, AppCheckProviderFactory {
    func createProvider(with app: FirebaseApp) -> (any AppCheckProvider)? {
        #if DEBUG || targetEnvironment(simulator)
        // Development builds, on a phone or in the simulator, use the debug provider, as does any simulator build. It
        // reads a token from AppCheckDebugToken in the scheme's environment, or makes one and prints it in the console
        // on first launch; either way the token must be registered for the app (Firebase console, App Check, Manage
        // debug tokens) before cloud calls work. A free Personal Team can't sign App Attest, so development stays here.
        return AppCheckDebugProvider(app: app)
        #else
        // Release builds (the TestFlight build) prove themselves with App Attest, or DeviceCheck where App Attest is not
        // supported. The App Attest entitlement is in Handover-Release.entitlements, used by Release builds only.
        if DCAppAttestService.shared.isSupported, let attest = AppAttestProvider(app: app) { return attest }
        return DeviceCheckProvider(app: app)
        #endif
    }
}
