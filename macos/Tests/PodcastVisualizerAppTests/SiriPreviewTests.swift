#if SIRI_PREVIEW && os(macOS) && arch(arm64) && compiler(>=6.4) && canImport(AppIntents, _version: 301.2.12.2)
import AppIntents
import XCTest

@testable import PodcastVisualizerApp

@available(macOS 27.3, *)
@MainActor
final class SiriPreviewTests: XCTestCase {
    func testReviewWrapAndMissingSession() async throws {
        let next = NextUncertainCueIntent.next
        XCTAssertNil(next([], nil))
        XCTAssertEqual(next(["1", "4"], "1"), "4")
        XCTAssertEqual(next(["1", "4"], "4"), "1")
        do { _ = try await NextUncertainCueIntent().perform(); XCTFail("Missing transcript") }
        catch { XCTAssertTrue(error.localizedDescription.contains("unchanged")) }
        do { _ = try await ExportApprovedChaptersIntent().perform(); XCTFail("Missing approval") }
        catch { XCTAssertTrue(error.localizedDescription.contains("preserved")) }
    }

    func testStatusIsBoundedAndUnavailableBeforeLaunch() async throws {
        let report = RenderStatusIntent.status
        XCTAssertEqual(report(false, 1), "No render in progress")
        XCTAssertEqual(report(true, nil), "Rendering")
        XCTAssertEqual(report(true, .nan), "Rendering")
        XCTAssertEqual(report(true, -1), "Rendering")
        XCTAssertEqual(report(true, 0.503), "Rendering, 50 percent")
        XCTAssertEqual(report(true, 1), "Rendering, 100 percent")
        let result = try await RenderStatusIntent().perform()
        XCTAssertEqual(result.value, "Status unavailable")
    }
}
#endif
