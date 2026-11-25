@testable import Handover
import XCTest

final class ZZLiveCloudProbe: XCTestCase {
    @MainActor func testProbe() async throws {
        let prompt = OnDeviceModel.prompt(for: SharedLine(key: "probe", room: "Hall", item: "Walls", mark: "scuff", words: "scuff to wall",
            earlier: [EarlierRecord(source: "test", text: "Scuff to wall by door.")], state: .look(reason: "")))
        let consent = CloudConsent(request: CloudRequest(lineKey: "probe", prompt: prompt), by: .tenant)
        do {
            let a = try await CloudModel.ask(consent)
            print("PROBE where=\(a.where.rawValue) raw=\(a.raw)")
        } catch {
            print("PROBE error=\(error)")
            XCTFail("\(error)")
        }
    }
}
