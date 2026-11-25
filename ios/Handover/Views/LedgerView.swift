import SwiftUI

/// Every model call on either device, where it ran and how many characters left a device, plus the one upload
/// that shared the review.
struct LedgerView: View {
    let review: SharedReview
    @State private var open = false

    var body: some View {
        let l = review.ledger
        let onDevice = l.filter { $0.where == "on_device" }.count
        let iphone = l.filter { $0.device == "iphone" }.count
        let cloud = l.filter { $0.where == "cloud" }.count
        DisclosureGroup(isExpanded: $open) {
            VStack(alignment: .leading, spacing: 0) {
                row(device: "Chrome", whereText: "shared, consent: \(review.shared.by)", step: "share review", outcome: Format.time(review.shared.at), time: "", sent: "\(review.shared.chars)", color: Theme.consent)
                ForEach(Array(l.enumerated()), id: \.offset) { _, c in
                    row(device: c.device == "iphone" ? "iPhone" : "Chrome",
                        whereText: c.where == "cloud" ? "cloud, consent: \(c.consentBy ?? "?")" : "on the device",
                        step: c.step, outcome: c.outcome, time: Format.seconds(c.ms), sent: "\(c.sent)",
                        color: c.where == "cloud" ? Theme.consent : Theme.device)
                }
            }
            .padding(.top, 8)
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text("Ledger: \(onDevice) model calls on a device (\(iphone) on the iPhone), \(cloud) in the cloud")
                Text("Shared once: \(review.shared.chars) characters by the \(review.shared.by)")
            }
            .font(.footnote.monospacedDigit()).foregroundStyle(Theme.soft).multilineTextAlignment(.leading)
            .frame(minHeight: Theme.hit)
        }
        .tint(Theme.soft)
        .padding(.top, 24)
        .accessibilityIdentifier("ledger")
    }

    private func row(device: String, whereText: String, step: String, outcome: String, time: String, sent: String, color: Color) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text("\(device), \(whereText)").foregroundStyle(color)
                Spacer()
                Text("\(sent) sent").foregroundStyle(sent == "0" ? Theme.soft : Theme.consent)
            }
            HStack {
                Text("\(step): \(outcome)").foregroundStyle(Theme.ink)
                Spacer()
                Text(time).foregroundStyle(Theme.soft)
            }
        }
        .font(.caption.monospacedDigit())
        .padding(.vertical, 8)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.rule).frame(height: 1) }
    }
}
