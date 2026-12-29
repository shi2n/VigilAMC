import XCTest

nonisolated final class VigilAMCAdminUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    @MainActor
    func testSignInScreenShowsCredentialsAndEnvironmentControls() throws {
        let app = XCUIApplication()
        app.launch()

        XCTAssertTrue(app.textFields["usernameField"].waitForExistence(timeout: 6))
        XCTAssertTrue(app.secureTextFields["passwordField"].exists)
        XCTAssertTrue(app.buttons["signInContinueButton"].exists)
    }

    @MainActor
    func testAllFiveTabsNavigateCleanlyInPreviewMode() throws {
        let app = XCUIApplication()
        app.launchArguments = ["-UITestPreviewMode"]
        app.launch()

        let tabBar = app.tabBars.firstMatch
        XCTAssertTrue(tabBar.waitForExistence(timeout: 6))

        tabBar.buttons["Agencies"].tap()
        XCTAssertTrue(app.navigationBars["Agencies"].waitForExistence(timeout: 4))

        tabBar.buttons["Revenue"].tap()
        XCTAssertTrue(app.navigationBars["Revenue"].waitForExistence(timeout: 4))

        tabBar.buttons["Inbox"].tap()
        XCTAssertTrue(app.navigationBars["Inbox & CRM"].waitForExistence(timeout: 4))

        tabBar.buttons["More"].tap()
        XCTAssertTrue(app.navigationBars["More"].waitForExistence(timeout: 4))

        tabBar.buttons["Overview"].tap()
    }
}
