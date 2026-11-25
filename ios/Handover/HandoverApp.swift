import FirebaseAppCheck
import FirebaseCore
import SwiftUI

@main
struct HandoverApp: App {
    /// False when GoogleService-Info.plist was not added: the app then says so instead of crashing.
    private let configured: Bool

    init() {
        if Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            // App Check first: Firebase AI Logic refuses cloud requests without its token.
            AppCheck.setAppCheckProviderFactory(HandoverAppCheckFactory())
            FirebaseApp.configure()
            configured = true
        } else {
            configured = false
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView(configured: configured)
        }
    }
}

struct Route: Hashable {
    let code: String
    let party: Party
}

struct RootView: View {
    let configured: Bool
    @State private var path: [Route] = []
    @State private var linkedCode = ""

    var body: some View {
        NavigationStack(path: $path) {
            OpenView(configured: configured, code: $linkedCode) { path = [$0] }
                .navigationDestination(for: Route.self) { ReviewView(route: $0) }
        }
        .tint(Theme.ink)
        .onOpenURL { url in
            guard let (code, party) = ReviewCode.parse(url.absoluteString) else { return }
            linkedCode = code
            if let party, configured { path = [Route(code: code, party: party)] }
        }
    }
}
