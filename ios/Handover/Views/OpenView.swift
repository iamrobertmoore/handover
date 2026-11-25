import SwiftUI

/// Screen 1: open a shared review by its 12-character code or link, as the tenant or the landlord.
struct OpenView: View {
    let configured: Bool
    @Binding var code: String
    let onOpen: (Route) -> Void
    @AppStorage("party") private var partyRaw = Party.tenant.rawValue
    @State private var problem: String?

    private var party: Party { Party(rawValue: partyRaw) ?? .tenant }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Handover").font(.headline)
                    Text("Review a check-out, on this iPhone.")
                        .font(.system(size: 36, weight: .bold)).tracking(-0.8)
                        .foregroundStyle(Theme.ink)
                    Text("The other party shared the review from Chrome. Enter its code or paste the link. Each line gets a second reading from this iPhone's own model, and nothing it reads leaves the phone.")
                        .foregroundStyle(Theme.soft)
                }

                VStack(alignment: .leading, spacing: 8) {
                    FieldLabel(text: "Code or link")
                    TextField("e.g. k7m2q9xr4tpa", text: $code)
                        .font(.system(.title3, design: .monospaced))
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .keyboardType(.URL)
                        .submitLabel(.go)
                        .onSubmit(open)
                        .padding(.horizontal, 20).padding(.vertical, 12)
                        .frame(minHeight: Theme.hit)
                        .background(Capsule().fill(Theme.card))
                        .overlay(Capsule().stroke(Theme.rule))
                        .accessibilityIdentifier("code")
                }

                VStack(alignment: .leading, spacing: 8) {
                    FieldLabel(text: "I am the")
                    Segmented(options: Party.allCases.map { ($0, $0.title) }, selected: party) { partyRaw = $0.rawValue }
                }

                VStack(alignment: .leading, spacing: 12) {
                    Button(action: open) {
                        Text("Open the review").font(.body.weight(.semibold))
                            .frame(maxWidth: .infinity, minHeight: Theme.hit + 8)
                            .foregroundStyle(configured ? Theme.paper : Theme.pencil)
                            .background(Capsule().fill(configured ? Theme.ink : Theme.rule))
                    }
                    .buttonStyle(.plain)
                    .disabled(!configured)
                    .accessibilityIdentifier("open")

                    if let problem { Text(problem).foregroundStyle(Theme.stamp).font(.subheadline) }
                    if !configured {
                        Text("This build has no GoogleService-Info.plist, so it cannot reach the shared review. See ios/README.md.")
                            .foregroundStyle(Theme.consent).font(.subheadline)
                    }
                }
            }
            .padding(20)
        }
        .background(Theme.paper.ignoresSafeArea())
        .scrollDismissesKeyboard(.interactively)
    }

    private func open() {
        guard let (c, linkParty) = ReviewCode.parse(code) else {
            problem = "That is not a review code. A code is 12 letters and digits, like the one under \"Code for the iPhone app\"."
            return
        }
        problem = nil
        code = c
        if let linkParty { partyRaw = linkParty.rawValue }
        onOpen(Route(code: c, party: linkParty ?? party))
    }
}
