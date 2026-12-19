# Siri developer preview

Podcast Visualizer reports whether a render is running and includes a measured percentage when available. No project names, paths, logs, transcripts or render controls are exposed.

“Show the next uncertain line in Podcast Visualizer” centers an unchecked
low or ultra-low confidence cue within the current filters. Repeat to wrap
through the matching lines. This never checks a line or starts playback.
“Export approved YouTube chapters in Podcast Visualizer” asks before
exporting the current approved chapter list locally. It leaves the clipboard
unchanged. No publishing, new suggestions or automatic approval is involved.

Each action lives in the app target. It requires an Apple silicon Mac,
the preview compilation flag and the 27.3 App Intents SDK. The whole
declaration is available from macOS 27.3. The app still targets macOS 15.0.
Normal builds omit these actions. This change leaves release assembly, updater,
permissions and the pinned Platform revision alone.

## Development check

Set `PLATFORM` to a local Platform checkout containing the Siri test tools.
Run from the repository root on macOS 27.3 with Xcode 27.3 or later.

```sh
swift test --package-path macos --scratch-path "$(mktemp -d)" --disable-automatic-resolution -Xswiftc -DSIRI_PREVIEW --filter SiriPreviewTests
node "$PLATFORM/scripts/check-swiftpm-siri.mjs" macos PodcastVisualizer PodcastVisualizerApp 15.0 RenderStatusIntent NextUncertainCueIntent ExportApprovedChaptersIntent
```

The probe builds the Swift executable and extracts the metadata in a fresh
temporary directory. It checks the tool identifier, macOS 27.3 availability
and the binary minimum. This does not assemble or install a complete app.
For a live test, include the source in the development app target using
Platform's `SiriPreview.xcconfig`. Use the app's own resources and entitlements,
check the embedded profile, and test on a dedicated Mac with fictional data.
Keep the flag off for ordinary builds and to roll back.
