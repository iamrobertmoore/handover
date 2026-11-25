import SwiftUI

/// Every model call on either device, where it ran and how many characters left a device, plus the one upload
/// that shared the review. Blue marks anything that left a device.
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
                Rectangle().fill(Theme.ink).frame(height: 2)
                row(device: "Chrome", whereText: "shared, consent: \(review.shared.by)", step: "share review", outcome: Format.time(review.shared.at), time: "", sent: "\(review.shared.chars)", left: true)
                ForEach(Array(l.enumerated()), id: \.offset) { _, c in
                    row(device: c.device == "iphone" ? "iPhone" : "Chrome",
                        whereText: c.where == "cloud" ? "cloud, consent: \(c.consentBy ?? "?")" : "on the device",
                        step: c.step, outcome: c.outcome, time: Format.seconds(c.ms), sent: "\(c.sent)",
                        left: c.where == "cloud")
                }
            }
            .padding(.top, 12)
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                Text(review.isRecorded
                     ? "Ledger: \(onDevice - iphone) recorded Gemini Nano answers replayed, \(iphone) on the iPhone, \(cloud) in the cloud"
                     : "Ledger: \(onDevice) model calls on a device (\(iphone) on the iPhone), \(cloud) in the cloud")
                Text("Shared once: \(review.shared.chars) characters by the \(review.shared.by)")
            }
            .font(.footnote.weight(.semibold).monospacedDigit()).foregroundStyle(Theme.ink2).multilineTextAlignment(.leading)
            .frame(minHeight: Theme.hit)
        }
        .tint(Theme.ink2)
        .padding(.top, 32)
        .accessibilityIdentifier("ledger")
    }

    /// One call. `left` is true when text left a device for it, which is the only thing blue is for.
    private func row(device: String, whereText: String, step: String, outcome: String, time: String, sent: String, left: Bool) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text("\(device), \(whereText)").fontWeight(.bold).foregroundStyle(left ? Theme.blueInk : Theme.ink)
                Spacer()
                Text("\(sent) sent").fontWeight(sent == "0" ? .regular : .bold).foregroundStyle(sent == "0" ? Theme.ink2 : Theme.blueInk)
            }
            HStack {
                Text("\(step): \(outcome)").foregroundStyle(Theme.ink)
                Spacer()
                Text(time).foregroundStyle(Theme.ink2)
            }
        }
        .font(.caption.monospacedDigit())
        .padding(.vertical, 8)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.rule).frame(height: 1) }
    }
}
