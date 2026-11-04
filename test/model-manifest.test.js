import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { DEFAULT_ALIGNMENT_MODEL_ROOT, resolveExternalModelsRoot, validateExternalAlignmentModel } from "../src/models.js";

const manifest = JSON.parse(await fsp.readFile(
  new URL("../resources/model-manifests/speaker-diarization-coreml.json", import.meta.url),
  "utf8"
));
const alignmentManifest = JSON.parse(await fsp.readFile(
  new URL("../resources/model-manifests/whisperx-en.json", import.meta.url),
  "utf8"
));

test("maps the pinned upstream diarization repo to FluidAudio's local cache folder", () => {
  assert.equal(manifest.model, "speaker-diarization");
  assert.equal(manifest.source.repository, "FluidInference/speaker-diarization-coreml");
  assert.match(manifest.source.revision, /^[a-f0-9]{40}$/);
  assert.equal(manifest.files.length, 22);
  assert.ok(manifest.files.some(({ path }) => path === "plda-parameters.json"));
});

test("pins the external English alignment model", () => {
  assert.equal(alignmentManifest.model, "WAV2VEC2_ASR_BASE_960H");
  assert.equal(alignmentManifest.modelVersion, alignmentManifest.files[0].sha256);
  assert.equal(alignmentManifest.source.url, "https://download.pytorch.org/torchaudio/models/wav2vec2_fairseq_base_ls960_asr_ls960.pth");
});

test("resolves an explicit app-owned external model root without accepting broad paths", () => {
  assert.equal(
    resolveExternalModelsRoot({
      PODCAST_VISUALIZER_MODELS_ROOT: "/Users/example/Library/Application Support/Podcast Visualizer/Models"
    }),
    "/Users/example/Library/Application Support/Podcast Visualizer/Models"
  );
  assert.throws(() => resolveExternalModelsRoot({ PODCAST_VISUALIZER_MODELS_ROOT: "relative/models" }));
  assert.throws(() => resolveExternalModelsRoot({ PODCAST_VISUALIZER_MODELS_ROOT: "/" }));
});

test("development uses the installed app store with explicit and portable fallbacks", async (context) => {
  const root = await fsp.realpath(await fsp.mkdtemp(path.join(os.tmpdir(), "pv-model-root-")));
  context.after(() => fsp.rm(root, { recursive: true, force: true }));
  const options = { platform: "darwin", homeDirectory: root, repositoryRoot: path.join(root, "repo") };
  const fallback = path.join(options.repositoryRoot, "models");
  const appModels = path.join(root, "Library/Containers/com.aindaco.podcast-visualizer/Data/Library/Application Support/Podcast Visualizer/Models");
  assert.equal(resolveExternalModelsRoot({}, options), fallback);
  await fsp.mkdir(path.join(appModels, "parakeet-tdt-0.6b-v3"), { recursive: true });
  await fsp.mkdir(path.join(fallback, "parakeet-tdt-0.6b-v3"), { recursive: true });
  assert.equal(resolveExternalModelsRoot({}, options), appModels);
  assert.equal(resolveExternalModelsRoot({}, { ...options, platform: "linux" }), fallback);
  assert.equal(resolveExternalModelsRoot({ PODCAST_VISUALIZER_MODELS_ROOT: fallback }, options), fallback);

  const moved = path.join(root, "moved-models");
  await fsp.rename(appModels, moved);
  await fsp.symlink(moved, appModels);
  assert.equal(resolveExternalModelsRoot({}, options), fallback);
  await fsp.unlink(appModels);
  await fsp.mkdir(appModels);
  await fsp.symlink(path.join(moved, "parakeet-tdt-0.6b-v3"), path.join(appModels, "parakeet-tdt-0.6b-v3"));
  assert.equal(resolveExternalModelsRoot({}, options), fallback);
});

const installed = DEFAULT_ALIGNMENT_MODEL_ROOT;
const installedStat = await fsp.lstat(installed).catch(() => null);
test("verifies an installed English alignment model", {
  skip: !installedStat?.isDirectory(), timeout: 120_000
}, async () => {
  const result = await validateExternalAlignmentModel(installed);
  assert.equal(result.manifest.license, "MIT");
});
