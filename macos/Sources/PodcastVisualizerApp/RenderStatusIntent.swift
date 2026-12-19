#if SIRI_PREVIEW && os(macOS) && arch(arm64) && compiler(>=6.4) && canImport(AppIntents, _version: 301.2.12.2)
import AppIntents

@available(macOS 27.3, *)
@AppIntent(.tool)
struct RenderStatusIntent: AppIntent {
    static let title: LocalizedStringResource = "Check Render Progress"
    static let description = IntentDescription("Report whether Podcast Visualizer is rendering, with progress when measured.")
    static var supportedModes: IntentModes { .foreground }
    @MainActor static weak var owner: AppStore?

    static func status(rendering: Bool, fraction: Double?) -> String {
        guard rendering else { return "No render in progress" }
        guard let fraction, fraction.isFinite, (0...1).contains(fraction) else { return "Rendering" }
        return "Rendering, \(Int(fraction * 100)) percent"
    }

    @MainActor
    func perform() async throws -> some IntentResult & ReturnsValue<String> & ProvidesDialog {
        let message = Self.owner.map {
            Self.status(rendering: $0.isRenderingVideo, fraction: $0.progressPresentation?.fraction)
        } ?? "Status unavailable"
        return .result(value: message, dialog: "\(message)")
    }
}

@available(macOS 27.3, *)
private enum ReviewFailure: LocalizedError {
    case transcript, chapters, noMatch
    var errorDescription: String? {
        switch self {
        case .transcript: "Open Transcript Review after processing finishes. Your transcript is unchanged."
        case .chapters: "Open Chapters, check the current approval and try exporting again. Your chapter edits are preserved."
        case .noMatch: "No unchecked low-confidence lines are visible. Check your filters. Your transcript is unchanged."
        }
    }
}

@available(macOS 27.3, *)
@AppIntent(.tool)
struct NextUncertainCueIntent: AppIntent {
    static let title: LocalizedStringResource = "Show the Next Uncertain Line"
    static let description = IntentDescription("Jump to the next unchecked low-confidence line in the current filtered transcript review.")
    static var supportedModes: IntentModes { .foreground }
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    static func next(in ids: [String], after current: String?) -> String? {
        guard !ids.isEmpty else { return nil }
        guard let current, let index = ids.firstIndex(of: current) else { return ids.first }
        return ids[(index + 1) % ids.count]
    }

    @MainActor func perform() async throws -> some IntentResult {
        try Task.checkCancellation()
        guard let app = RenderStatusIntent.owner, !app.isRunning,
              app.transcriptReview.workspace != nil, !app.transcriptReview.isLoading else {
            throw ReviewFailure.transcript
        }
        let review = app.transcriptReview
        let choices = review.visibleCues.compactMap { cue -> String? in
            let tier = review.confidenceTier(for: cue.id)
            guard !review.checkedCueIDs.contains(cue.id), tier == .low || tier == .ultraLow else { return nil }
            return cue.id
        }
        guard let cue = Self.next(in: choices, after: review.requestedCue) else { throw ReviewFailure.noMatch }
        app.selectedTab = .transcriptReview
        review.requestedCue = cue
        review.cueRequest &+= 1
        return .result()
    }
}

@available(macOS 27.3, *)
@AppIntent(.tool)
struct ExportApprovedChaptersIntent: AppIntent {
    static let title: LocalizedStringResource = "Export Approved YouTube Chapters"
    static let description = IntentDescription("Make a local YouTube chapter list from the approved, unchanged chapters in the current project.")
    static var supportedModes: IntentModes { .foreground }
    static var authenticationPolicy: IntentAuthenticationPolicy { .requiresLocalDeviceAuthentication }
    @MainActor func perform() async throws -> some IntentResult {
        try Task.checkCancellation()
        guard let app = RenderStatusIntent.owner, !app.isRunning, app.chapterReview.hasApproval,
              let project = app.state.projectURL, let workspace = app.chapterReview.workspace,
              !app.chapterReview.isDirty else { throw ReviewFailure.chapters }
        let entries = app.chapterReview.entries
        let mode = app.chapterReview.mode
        try await requestConfirmation(dialog: "Export approved chapters as a local YouTube chapter list?")
        try Task.checkCancellation()
        guard app.state.projectURL == project, app.chapterReview.workspace == workspace,
              app.chapterReview.entries == entries, app.chapterReview.mode == mode,
              !app.isRunning, app.chapterReview.hasApproval, !app.chapterReview.isDirty,
              await app.exportChapterEdits(format: "youtube", copyToPasteboard: false) else {
            throw ReviewFailure.chapters
        }
        app.selectedTab = .chapters
        return .result()
    }
}
#endif
