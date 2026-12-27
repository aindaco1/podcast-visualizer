import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL("..", import.meta.url));
const read = (relative) => fsp.readFile(path.join(ROOT, relative), "utf8");

test("pins signed every-launch Sparkle checks with user-approved installation", async () => {
  const [
    manifest, resolved, info, appEntitlements, nodeEntitlements, updater,
    appScene, mainWindow
  ] = await Promise.all([
    read("macos/Package.swift"),
    read("macos/Package.resolved").then(JSON.parse),
    read("macos/Sources/PodcastVisualizerApp/Info.plist"),
    read("Configuration/PodcastVisualizer.entitlements"),
    read("Configuration/Node.entitlements"),
    read("macos/Sources/PodcastVisualizerApp/Services/AppUpdateController.swift"),
    read("macos/Sources/PodcastVisualizerApp/App/PodcastVisualizerApp.swift"),
    read("macos/Sources/PodcastVisualizerApp/Views/MainWindow.swift")
  ]);
  assert.match(manifest, /Sparkle", exact: "2\.9\.5"/);
  assert.equal(resolved.pins.find(({ identity }) => identity === "sparkle")?.state.version, "2.9.5");
  const version = JSON.parse(await read("package.json")).version.replaceAll(".", "\\.");
  assert.match(info, new RegExp(`<key>CFBundleShortVersionString</key>\\s*<string>${version}</string>`));
  assert.match(info, /<key>PVSupportReportsEnabled<\/key>\s*<true\/>/);
  assert.match(info, /<key>LSMinimumSystemVersion<\/key>\s*<string>15\.0<\/string>/);
  assert.match(info, /releases\/latest\/download\/appcast\.xml/);
  assert.match(info, /<key>SUPublicEDKey<\/key>\s*<string>8ajIsxepisKFONyemaQE1mr4W\+EUEDUkLAvGOc3dZgo=<\/string>/);
  assert.match(info, /<key>SUEnableAutomaticChecks<\/key>\s*<true\/>/);
  for (const flag of ["SUAllowsAutomaticUpdates", "SUAutomaticallyUpdate", "SUEnableSystemProfiling"]) {
    assert.match(info, new RegExp(`<key>${flag}</key>\\s*<false/>`));
  }
  for (const flag of ["SUEnableInstallerLauncherService", "SUEnableDownloaderService", "SURequireSignedFeed", "SUVerifyUpdateBeforeExtraction"]) {
    assert.match(info, new RegExp(`<key>${flag}</key>\\s*<true/>`));
  }
  assert.match(appEntitlements, /com\.apple\.security\.app-sandbox/);
  assert.match(appEntitlements, /com\.apple\.security\.files\.user-selected\.read-write/);
  assert.match(appEntitlements, /com\.apple\.security\.files\.downloads\.read-only/);
  assert.match(appEntitlements, /com\.apple\.security\.network\.client/);
  assert.doesNotMatch(appEntitlements, /network\.server|get-task-allow/);
  assert.match(nodeEntitlements, /com\.apple\.security\.cs\.allow-jit/);
  assert.match(nodeEntitlements, /com\.apple\.security\.inherit/);
  assert.doesNotMatch(nodeEntitlements, /get-task-allow|allow-dyld-environment-variables|disable-library-validation/);
  assert.match(updater, /DustWaveUpdates\.AppUpdateController/);
  assert.match(updater, /canCheckForUpdates = true/);
  assert.match(updater, /checkingOnLaunch: true/);
  const sharedUpdater = await read("shared/dust-wave-platform/desktop/Sources/DustWaveUpdates/AppUpdateController.swift");
  assert.match(sharedUpdater, /SPUStandardUpdaterController/);
  assert.match(sharedUpdater, /started && policy.takeLaunchCheck\(enabled: automaticallyChecksForUpdates, busy: busy\)/);
  assert.equal(sharedUpdater.match(/checkForUpdatesInBackground\(\)/g)?.length, 1);
  assert.equal(sharedUpdater.match(/checkForUpdates\(nil\)/g)?.length, 1);
  assert.doesNotMatch(appScene, /CommandMenu\("Podcast Visualizer"\)/);
  assert.match(mainWindow, /ToolbarItem\(placement: \.primaryAction\)/);
  assert.match(mainWindow, /Label\("Check for Updates"/);
});

test("keeps stable macOS validation required and Xcode 27 preview advisory", async () => {
  const [ci, release, validation, actionlint, readiness] = await Promise.all([
    read(".github/workflows/ci.yml"),
    read(".github/workflows/release.yml"),
    read("scripts/ci/validate-macos.sh"),
    read(".github/actionlint.yaml"),
    read("docs/testing/macos-27-readiness.md")
  ]);

  assert.match(ci, /macos:[\s\S]*?needs: core\s+if: "!cancelled\(\) && \(github.event_name == 'push' \|\| needs.core.outputs.docs_only != 'true'\)"/);
  assert.match(ci, /xcode-27-compatibility:\s+needs: core\s+if: "!cancelled\(\) && needs.core.outputs.docs_only != 'true'"/);
  assert.match(ci, /name: Swift tests and arm64 builds\s+runs-on: macos-15/);
  assert.match(ci, /xcode-select --switch \/Applications\/Xcode_26\.3\.app/);
  assert.match(ci, /name: Xcode 27 compatibility \(preview\)\s+runs-on: xcode-27\s+continue-on-error: true/);
  assert.match(ci, /PODCAST_VISUALIZER_SWIFT_BUILD_SYSTEM: swiftbuild\s+PODCAST_VISUALIZER_MACOS_VALIDATION: compile/);
  assert.match(ci, /PODCAST_VISUALIZER_SWIFT_BUILD_SYSTEM: native\s+PODCAST_VISUALIZER_MACOS_VALIDATION: full/);
  assert.equal(ci.match(/\.\/scripts\/ci\/validate-macos\.sh/g)?.length, 3);
  assert.match(actionlint, /\.github\/workflows\/ci\.yml:[\s\S]*label "xcode-27" is unknown/);

  assert.match(validation, /native \| swiftbuild/);
  assert.match(validation, /compile \| test \| full/);
  assert.match(validation, /packages=\(macos speech-sidecar\)/);
  assert.match(validation, /products=\(PodcastVisualizer podcast-visualizer-speech\)/);
  assert.match(validation, /swift package --package-path "\$repo_root\/\$package" resolve/);
  assert.match(validation, /--disable-automatic-resolution/);
  assert.match(validation, /swift test/);
  assert.match(validation, /swift build/);
  assert.match(validation, /lipo -archs/);
  assert.match(validation, /expected an arm64-only/);

  assert.match(release, /xcode-select --switch \/Applications\/Xcode_26\.3\.app/);
  assert.match(release, /Restore exact successful CI release app[\s\S]*restore-ci-app\.sh/);
  assert.doesNotMatch(release, /PODCAST_VISUALIZER_MACOS_VALIDATION|scripts\/ci\/validate-macos\.sh/);
  assert.match(readiness, /continues to support macOS 15 and later/);
  assert.match(readiness, /No speculative entitlement changes are authorized/);

  const stat = await fsp.stat(path.join(ROOT, "scripts/ci/validate-macos.sh"));
  assert.notEqual(stat.mode & 0o111, 0, "validate-macos.sh must be executable");
});

test("release scripts sign inside-out, notarize, and publish only versioned artifacts", async () => {
  const [
    buildApp, sign, notarize, packageScript, dmgLayout, verifyDmg, appcast, checksum,
    workflow, repairWorkflow, ciWorkflow, restoreCI, prepareCI, packageCI,
    restorePinned, validateAppRuntime
  ] = await Promise.all([
    read("scripts/release/build-app.sh"),
    read("scripts/release/sign-app.sh"),
    read("scripts/release/notarize.sh"),
    read("scripts/release/package.sh"),
    read("scripts/release/dmg-layout.mjs"),
    read("scripts/release/verify-dmg.mjs"),
    read("scripts/release/generate-appcast.sh"),
    read("scripts/release/checksum-artifacts.sh"),
    read(".github/workflows/release.yml"),
    read(".github/workflows/repair-release-feed.yml"),
    read(".github/workflows/ci.yml"),
    read("scripts/release/restore-ci-app.sh"),
    read("scripts/release/prepare-ci-app.sh"),
    read("scripts/release/package-ci-app.sh"),
    read("scripts/release/restore-pinned-runtime.sh"),
    read("scripts/release/validate-app-runtime.sh")
  ]);
  assert.doesNotMatch(sign, /codesign[^\n]*--deep/);
  assert.doesNotMatch(sign, /entitlement_flags/);
  assert.doesNotMatch(sign, /!= "arm64"/);
  assert.match(sign, /arm64\|x86_64/);
  assert.match(sign, /Configuration\/Node\.entitlements/);
  assert.match(sign, /Configuration\/Helper\.entitlements/);
  assert.match(sign, /SIGNING_KEYCHAIN_PATH/);
  assert.match(sign, /scripts\/release\/reseal-runtime\.mjs/);
  assert.match(sign, /PODCAST_VISUALIZER_RELEASE_TOOL_NODE/);
  assert.match(sign, /! -d "\$app_input" \|\| -L "\$app_input"/);
  const signingOrder = [
    '"$repo_root/scripts/release/reseal-runtime.mjs"',
    '"$current/XPCServices/Installer.xpc"',
    '"$current/XPCServices/Downloader.xpc"',
    '"$current/Autoupdate"',
    '"$current/Updater.app"',
    'codesign "${common_flags[@]}" "$framework"',
    'Configuration/PodcastVisualizer.entitlements'
  ]
    .map((fragment) => sign.indexOf(fragment));
  assert.ok(signingOrder.every((index) => index >= 0));
  assert.deepEqual(signingOrder, [...signingOrder].sort((left, right) => left - right));
  assert.match(notarize, /notarytool submit/);
  assert.match(notarize, /--wait/);
  assert.match(notarize, /stapler staple/);
  assert.match(notarize, /spctl --assess/);
  assert.match(packageScript, /Podcast-Visualizer-\$version-arm64\.zip/);
  assert.match(packageScript, /Podcast-Visualizer-\$version-arm64\.dmg/);
  assert.match(packageScript, /--zlibCompressionLevel 9/);
  assert.match(packageScript, /-format ULFO/);
  assert.match(packageScript, /ln -s \/Applications "\$staging_path\/Applications"/);
  assert.match(packageScript, /scripts\/release\/dmg-layout\.mjs/);
  assert.match(packageScript, /\/usr\/bin\/hdiutil verify "\$dmg_path"/);
  assert.match(packageScript, /run-with-packaged-node\.sh/);
  assert.match(dmgLayout, /validateDMGLayout/);
  assert.match(dmgLayout, /DMG_APPLICATIONS_LINK_TARGET = "\/Applications"/);
  assert.match(verifyDmg, /import \{ DMG_APP_NAME, validateDMGLayout \} from "\.\/dmg-layout\.mjs"/);
  assert.match(verifyDmg, /"\/usr\/bin\/hdiutil", \["verify", dmgPath\]/);
  assert.match(verifyDmg, /"attach", "-readonly", "-nobrowse", "-noautoopen"/);
  assert.match(verifyDmg, /scripts", "macos", "verify-app\.mjs"/);
  assert.match(verifyDmg, /"--structure-only"/);
  assert.match(verifyDmg, /"\/usr\/bin\/xcrun", \["stapler", "validate", appPath\]/);
  assert.match(verifyDmg, /"\/usr\/sbin\/spctl", \["--assess", "--type", "execute"/);
  assert.doesNotMatch(verifyDmg, /shell\s*:/);
  assert.match(buildApp, /-Xswiftc -gnone/);
  assert.doesNotMatch(buildApp, /strip[^\n]*PodcastVisualizer/);
  assert.match(buildApp, /PODCAST_VISUALIZER_RUNTIME_ROOT/);
  assert.match(buildApp, /ditto --norsrc --noextattr "\$runtime_source" "\$cli_root\/runtime"/);
  assert.match(appcast, /--ed-key-file "\$private_key"/);
  assert.match(appcast, /sparkle:edSignature=/);
  assert.match(appcast, /--maximum-deltas "\$maximum_deltas"/);
  assert.match(appcast, /--delta-compression lzfse/);
  assert.match(appcast, /sparkle:deltaFrom=/);
  assert.match(appcast, /published_delta_name="\$\{delta_name\/\/ \/\.\}"/);
  assert.match(appcast, /sign_update.*--ed-key-file/);
  assert.match(appcast, /"\$previous_archive" != \/\*/);
  assert.match(checksum, /Podcast\.Visualizer\*\.delta/);
  assert.match(checksum, /NOTARIZATION-APP\.json/);
  assert.match(checksum, /ARTIFACT-SIZES\.json/);
  assert.match(checksum, /SBOM\.cdx\.json/);
  assert.match(workflow, /environment: release/);
  const checkoutNode24 = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1";
  const setupNode24 = "actions/setup-node@820762786026740c76f36085b0efc47a31fe5020";
  const setupUVNode24 = "astral-sh/setup-uv@c771a70e6277c0a99b617c7a806ffedaca235ff9";
  for (const source of [workflow, repairWorkflow, ciWorkflow]) {
    assert.match(source, new RegExp(checkoutNode24));
    assert.doesNotMatch(source, /11d5960a326750d5838078e36cf38b85af677262|49933ea5288caeca8642d1e84afbd3f7d6820020/);
  }
  for (const source of [workflow, repairWorkflow, ciWorkflow]) assert.match(source, new RegExp(setupNode24));
  const dependencyInstall = workflow.indexOf("run: npm ci --ignore-scripts");
  const runtimeValidation = workflow.indexOf("- name: Validate restored CI app and runtime");
  assert.ok(dependencyInstall > workflow.indexOf("submodules: recursive"));
  assert.ok(dependencyInstall < runtimeValidation);
  for (const source of [ciWorkflow]) {
    assert.match(source, new RegExp(setupUVNode24));
    assert.match(source, /prune-cache: true/);
    assert.doesNotMatch(source, /d0cc045d04ccac9d8b7881df0226f9e82c39688e/);
  }
  assert.match(workflow, /xcode-select --switch \/Applications\/Xcode_26\.3\.app\/Contents\/Developer/);
  assert.match(workflow, /Xcode 26\.3/);
  assert.match(restorePinned, /v0\.1\.0-rc\.3/);
  assert.match(restorePinned, /9ca7c55c7083925a0bf387fbf2f52bc8e34ecfe749079f03c3a3e6eb8b8dadba/);
  assert.match(restorePinned, /validateExtractedRelease/);
  assert.match(restorePinned, /scripts\/release\/optimize-runtime\.mjs/);
  assert.match(prepareCI, /restore-pinned-runtime\.sh[\s\S]*build-speech-sidecar\.sh[\s\S]*validate-complete-runtime\.sh[\s\S]*build-app\.sh[\s\S]*validate-app-runtime\.sh[\s\S]*package-ci-app\.sh/);
  assert.match(validateAppRuntime, /validateBundledDiarizationModel/);
  assert.match(validateAppRuntime, /validate-alignment-only-runtime\.mjs/);
  assert.match(workflow, /actions: read/);
  assert.match(workflow, /restore-ci-app\.sh/);
  assert.match(workflow, /validate-app-runtime\.sh/);
  assert.doesNotMatch(workflow, /build-speech-sidecar\.sh|restore-pinned-runtime\.sh|release\/build-app\.sh|npm run check|swift test/);
  assert.match(ciWorkflow, /Prepare exact-commit release app/);
  assert.match(ciWorkflow, /Attest exact-commit release app/);
  assert.match(ciWorkflow, /Retain exact-commit release app/);
  assert.match(ciWorkflow, /actions\/upload-artifact@[a-f0-9]{40}/);
  assert.match(ciWorkflow, /retention-days: 7/);
  assert.match(restoreCI, /gh run list[\s\S]*--workflow ci[\s\S]*--commit "\$commit"[\s\S]*--branch main[\s\S]*--event push[\s\S]*--status success/);
  assert.match(restoreCI, /gh attestation verify/);
  assert.match(restoreCI, /--signer-workflow "github\.com\/\$repository\/\.github\/workflows\/ci\.yml"/);
  assert.match(restoreCI, /--source-ref refs\/heads\/main/);
  assert.match(restoreCI, /--source-digest "\$commit"/);
  assert.match(restoreCI, /--deny-self-hosted-runners/);
  assert.match(restoreCI, /30 \* 60/);
  assert.match(restoreCI, /sleep 15/);
  assert.match(restoreCI, /xcodeVersion == "Xcode 26\.3"/);
  assert.match(restoreCI, /inputDigestSHA256/);
  assert.match(restoreCI, /speechSidecarSHA256/);
  assert.match(restoreCI, /speechManifestSHA256/);
  assert.match(packageCI, /exclude\)runtime\/macos-arm64\/bin\/podcast-visualizer-speech/);
  assert.match(packageCI, /exclude\)runtime\/macos-arm64\/speech-manifest\.json/);
  assert.match(packageCI, /xcode_version_output="\$\(xcodebuild -version\)"/);
  for (const source of [workflow, ciWorkflow, packageCI]) {
    assert.doesNotMatch(source, /xcodebuild -version\s*\|\s*head/);
  }
  assert.match(appcast, /PODCAST_VISUALIZER_SPARKLE_TOOLS_ROOT/);
  assert.match(workflow, /release_commit="\$\(git rev-parse HEAD\)"/);
  assert.match(workflow, /scripts\/release\/validate-size-budget\.mjs/);
  assert.match(workflow, /PREVIOUS_RELEASE_VERSION: "1\.3\.7"/);
  assert.match(workflow, /PREVIOUS_RELEASE_ZIP_SHA256: 5d0eb4157350da9d2101ac87bf6aac9e94e07b8b564cc8f888db53bd047dfba2/);
  assert.match(workflow, /Restore verified previous delta base/);
  assert.match(workflow, /previous_archive="Podcast-Visualizer-\$PREVIOUS_RELEASE_VERSION-arm64\.zip"/);
  assert.match(workflow, /gh release download "v\$PREVIOUS_RELEASE_VERSION"/);
  assert.match(workflow, /"\$PREVIOUS_RELEASE_ZIP_SHA256"/);
  assert.doesNotMatch(workflow, /v1\.0\.9|Podcast-Visualizer-1\.0\.9-arm64\.zip/);
  assert.match(workflow, /scripts\/release\/verify-dmg\.mjs "\$dmg"/);
  const dmgNotarization = workflow.indexOf("NOTARIZATION-DMG.json");
  const dmgVerification = workflow.indexOf("scripts/release/verify-dmg.mjs");
  const previousDeltaBase = workflow.indexOf("- name: Restore verified previous delta base");
  assert.ok(dmgNotarization >= 0 && dmgNotarization < dmgVerification && dmgVerification < previousDeltaBase);
  for (const secret of [
    "CERTIFICATE_P12_BASE64", "DEVELOPER_ID_CERTIFICATE_PASSWORD",
    "APPLE_API_KEY_P8_BASE64", "APPLE_API_KEY_ID", "APPLE_API_ISSUER_ID",
    "SPARKLE_ED25519_PRIVATE_KEY"
  ]) assert.match(workflow, new RegExp(`secrets\\.${secret}`));
  assert.match(workflow, /gh release create/);
  assert.match(workflow, /actions\/attest-build-provenance@[a-f0-9]{40}/);
  assert.match(repairWorkflow, /workflow_dispatch:/);
  assert.match(repairWorkflow, /environment: release/);
  assert.match(repairWorkflow, /git verify-tag/);
  assert.match(repairWorkflow, /repair-published-feed\.mjs/);
  assert.match(repairWorkflow, /gh release upload/);
  assert.match(repairWorkflow, /--clobber/);
  assert.match(repairWorkflow, /shasum -a 256 -c SHA256SUMS/);
  assert.match(repairWorkflow, /actions\/attest-build-provenance@[a-f0-9]{40}/);

  const extraction = await run("/bin/bash", [path.join(ROOT, "scripts/ci/test-ci-app-extraction.sh")]);
  assert.match(extraction.stdout, /CI app extraction tests passed/);

  const scripts = await fsp.readdir(path.join(ROOT, "scripts/release"));
  for (const name of scripts.filter((item) => item.endsWith(".sh"))) {
    const stat = await fsp.stat(path.join(ROOT, "scripts/release", name));
    assert.notEqual(stat.mode & 0o111, 0, `${name} must be executable`);
  }
});

test("fresh release validators require and load their locked checkout dependencies", async (context) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "podcast-release-dependencies-"));
  context.after(() => fsp.rm(root, { recursive: true, force: true }));
  for (const relative of [
    "src", "package.json", "package-lock.json",
    "scripts/release/validate-alignment-only-runtime.mjs",
    "shared/dust-wave-platform/packages/node-core",
    "shared/dust-wave-platform/packages/timed-text",
    "shared/dust-wave-platform/packages/test-core"
  ]) {
    const target = path.join(root, relative);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await fsp.cp(path.join(ROOT, relative), target, { recursive: true });
  }
  const validator = path.join(root, "scripts/release/validate-alignment-only-runtime.mjs");
  await assert.rejects(run(process.execPath, [validator], { cwd: root }), (error) => {
    assert.match(error.stderr, /ERR_MODULE_NOT_FOUND/);
    assert.match(error.stderr, /@dustwave\/node-core/);
    return true;
  });
  await run("npm", ["ci", "--ignore-scripts", "--offline", "--no-audit", "--no-fund"], { cwd: root });
  // Reaching usage validation proves the real release validator loaded its
  // dependency graph instead of failing during module resolution.
  await assert.rejects(run(process.execPath, [validator], { cwd: root }), (error) => {
    assert.equal(error.code, 64);
    assert.match(error.stderr, /^usage: validate-alignment-only-runtime\.mjs <runtime-root>/);
    assert.doesNotMatch(error.stderr, /ERR_MODULE_NOT_FOUND/);
    return true;
  });
});

test("Mach-O release inventory detects code and rejects escaping symlinks", async (context) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "podcast-release-inventory-"));
  context.after(() => fsp.rm(root, { recursive: true, force: true }));
  const code = path.join(root, "helper");
  await fsp.writeFile(code, Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0, 0, 0, 0]));
  await fsp.writeFile(path.join(root, "notes.txt"), "not code");
  const script = path.join(ROOT, "scripts/release/macho-inventory.mjs");
  const result = await run(process.execPath, [script, root]);
  assert.equal(result.stdout.trim(), code);

  await fsp.symlink("/tmp", path.join(root, "escape"));
  await assert.rejects(run(process.execPath, [script, root]), /unsafe release symlink/);
});
