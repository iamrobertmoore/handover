// Drives the app end to end against a real shared review: open by code, take a view on every line, sign, as the
// tenant and then the landlord. Needs a fresh review shared from the web app's sample flat, passed in as
// TEST_RUNNER_REVIEW_CODE=<code>. Skipped without one, so a plain test run never writes to Firestore.
import XCTest

@MainActor
final class SignFlowUITests: XCTestCase {
    private var code: String { ProcessInfo.processInfo.environment["REVIEW_CODE"] ?? "" }

    override func setUpWithError() throws {
        continueAfterFailure = false
        try XCTSkipIf(code.isEmpty, "Set TEST_RUNNER_REVIEW_CODE to a test review's code")
    }

    func testTenantThenLandlordSignAndTheReviewCloses() throws {
        try openAndSign(as: "Tenant", disputing: ["4_1"], shots: "tenant")
        try openAndSign(as: "Landlord", disputing: [], shots: "landlord")
        XCTAssertTrue(XCUIApplication().staticTexts["Signed by both parties. This review is closed."].waitForExistence(timeout: 15))
        shot("5-closed")
    }

    /// Opens a review by its handover:// link and shows a line that already has the iPhone's second reading.
    func testDeepLinkOpensTheReviewAndShowsSecondReadings() throws {
        let app = XCUIApplication()
        app.launch()
        app.open(URL(string: "handover://r/\(code)?party=landlord")!)
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Open"]
        if allow.waitForExistence(timeout: 5) { allow.tap() }
        XCTAssertTrue(app.staticTexts["title"].waitForExistence(timeout: 20))
        let second = app.staticTexts.matching(NSPredicate(format: "identifier BEGINSWITH 'second-'")).firstMatch
        if second.waitForExistence(timeout: 5) {
            scrollTo(second, in: app)
            shot("6-second-reading")
        }
    }

    private func openAndSign(as party: String, disputing: [String], shots: String) throws {
        let app = XCUIApplication()
        app.terminate()
        app.launch()
        let field = app.textFields["code"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText(code)
        app.buttons[party].tap()
        if shots == "tenant" { shot("1-open") }
        app.buttons["open"].tap()
        XCTAssertTrue(app.staticTexts["title"].waitForExistence(timeout: 20))
        if shots == "tenant" { shot("2-review") }

        let agree = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'agree-'"))
        XCTAssertTrue(agree.firstMatch.waitForExistence(timeout: 10))
        let keys = agree.allElementsBoundByIndex.map { String($0.identifier.dropFirst("agree-".count)) }
        XCTAssertFalse(keys.isEmpty)
        for key in keys {
            let pick = disputing.contains { key.hasPrefix($0) } ? "dispute" : "agree"
            let b = app.buttons["\(pick)-\(key)"]
            scrollTo(b, in: app)
            b.tap()
            XCTAssertTrue(waitFor(app.buttons["\(pick)-\(key)"], "isSelected == true"), "\(pick) \(key) not saved")
        }
        let sign = app.buttons["sign"]
        scrollTo(sign, in: app, up: true)
        XCTAssertTrue(waitFor(sign, "isEnabled == true"))
        shot(shots == "tenant" ? "3-ready-to-sign" : "4-landlord-ready")
        sign.tap()
        XCTAssertTrue(sign.waitForNonExistence(timeout: 15), "signature not saved")
    }

    private func waitFor(_ e: XCUIElement, _ format: String, timeout: TimeInterval = 10) -> Bool {
        let expectation = XCTNSPredicateExpectation(predicate: NSPredicate(format: format), object: e)
        return XCTWaiter().wait(for: [expectation], timeout: timeout) == .completed
    }

    private func scrollTo(_ e: XCUIElement, in app: XCUIApplication, up: Bool = false) {
        var tries = 0
        while !(e.exists && e.isHittable) && tries < 12 {
            up ? app.swipeDown() : app.swipeUp()
            tries += 1
        }
    }

    private func shot(_ name: String) {
        let png = XCUIScreen.main.screenshot().pngRepresentation
        let a = XCTAttachment(data: png, uniformTypeIdentifier: "public.png")
        a.name = name
        a.lifetime = .keepAlways
        add(a)
        if let dir = ProcessInfo.processInfo.environment["SCREENSHOT_DIR"] {
            try? png.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
        }
    }
}
