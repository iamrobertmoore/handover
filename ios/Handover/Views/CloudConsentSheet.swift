import SwiftUI

/// Asks before anything leaves the iPhone, in the web app's words: the exact text that would be sent, its length, who
/// is recorded as sending it, and two choices. Only "Send these words" reaches the cloud.
struct CloudConsentSheet: View {
    let request: CloudRequest
    let party: Party
    let deviceReady: Bool
    let onKeep: () -> Void
    let onSend: () -> Void

    /// The text scrolls in its own box, so both choices stay on screen however long the line's records are.
    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text(request.purpose == .writeCase ? "Send this to the cloud to write your case?" : "Send this text to the cloud?")
                .font(.system(size: 24, weight: .heavy)).tracking(-0.4).foregroundStyle(Theme.ink)
                .accessibilityIdentifier("consentTitle")
            Text(explanation)
                .font(.subheadline).foregroundStyle(Theme.ink2)
                .fixedSize(horizontal: false, vertical: true)
            ScrollView {
                Text(request.prompt)
                    .font(.system(.caption, design: .monospaced)).foregroundStyle(Theme.ink)
                    .textSelection(.enabled)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
            .scrollIndicators(.visible)
            .frame(maxHeight: .infinity)
            .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Theme.wall3))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(Theme.rule))
            .accessibilityIdentifier("consentText")
            VStack(alignment: .leading, spacing: 4) {
                Text("\(request.characters) characters").fontWeight(.bold).foregroundStyle(Theme.blueInk)
                    .accessibilityIdentifier("consentCount")
                Text("Recorded in the ledger as sent by the \(party.rawValue)").foregroundStyle(Theme.ink2)
            }
            .font(.footnote.monospacedDigit())
            // Stacked full width so neither choice is cut short on a narrow screen; the send is the white one.
            VStack(spacing: 12) {
                Button(action: onSend) {
                    Text("Send these words").font(.body.weight(.bold))
                        .padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: Theme.hit)
                        .primaryCapsule(true)
                }
                .buttonStyle(PressStyle())
                .accessibilityIdentifier("sendWords")
                Button(action: onKeep) {
                    Text("Keep it on this iPhone").font(.body.weight(.bold))
                        .padding(.horizontal, 16).frame(maxWidth: .infinity, minHeight: Theme.hit)
                        .secondaryCapsule(true)
                }
                .buttonStyle(PressStyle())
                .accessibilityIdentifier("keepOnPhone")
            }
            .padding(.top, 4)
        }
        .padding(.horizontal, 16).padding(.top, 28).padding(.bottom, 16)
        .background(Theme.wall2.ignoresSafeArea())
        .preferredColorScheme(.dark)
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    private var explanation: String {
        if request.purpose == .writeCase {
            return "Apple\u{2019}s model is not available on this iPhone. Exactly the text below leaves this iPhone, sent through Firebase to "
                + "\(CloudModel.name): the clerks\u{2019} words for this mark and your own reason, if you gave one. No photos, names or address. "
                + "Code checks the answer before you see it, and nothing is saved until you choose to."
        }
        let why = deviceReady ? "Your iPhone\u{2019}s own model gave no answer for this line." : "Apple\u{2019}s model is not available on this iPhone."
        let after = deviceReady ? " If Apple\u{2019}s model answers this time, nothing is sent." : ""
        return "\(why) Gemini in the cloud reads text more reliably. Exactly the text below leaves this iPhone, sent through Firebase to "
            + "\(CloudModel.name): the clerk\u{2019}s words for this item and its earlier records. No photos, names or address.\(after)"
    }
}
