import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { DEFAULT_ALIGNMENT_MODEL_ROOT } from "../src/models.js";

const script = fileURLToPath(new URL("../scripts/fetch-alignment-model.mjs", import.meta.url));
const blockNetwork = "data:text/javascript,globalThis.fetch=async()=>{throw new Error('Network disabled for model test')};";
const installed = await fsp.lstat(DEFAULT_ALIGNMENT_MODEL_ROOT).catch(() => null);

test("legacy alignment downloader reuses the selected installation without network", {
  skip: !installed?.isDirectory(), timeout: 120_000
}, () => {
  const result = JSON.parse(execFileSync(process.execPath,
    ["--import", blockNetwork, script, "--json"], { encoding: "utf8" }));
  assert.equal(result.reused, true);
  assert.equal(result.destination, DEFAULT_ALIGNMENT_MODEL_ROOT);
});

test("legacy alignment downloader honors an explicit root and cleans failed downloads", async (context) => {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), "pv-download-root-"));
  context.after(() => fsp.rm(root, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, ["--import", blockNetwork, script, "--json"], {
    encoding: "utf8",
    env: { ...process.env, PODCAST_VISUALIZER_MODELS_ROOT: root }
  });
  assert.equal(result.status, 4, result.stderr);
  assert.match(result.stderr, /download failed/);
  assert.deepEqual(await fsp.readdir(path.join(root, "alignment")), []);
});
