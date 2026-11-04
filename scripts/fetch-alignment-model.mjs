import { runCli } from "../src/cli.js";

// Keep the legacy npm command on the same root, verification, and atomic
// download path as the CLI. An existing verified model is reused offline.
process.exitCode = await runCli(["models", "download", "align-en", ...process.argv.slice(2)]);
