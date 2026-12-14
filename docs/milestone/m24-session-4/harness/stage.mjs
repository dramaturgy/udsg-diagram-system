// M24 §4 — repo-only staging: extract the BUILT plugin bundle into an isolated
// directory so a clean-room caller (or `run-battery.mjs`) can use it with ZERO
// repo access. Only packaged files are copied: `package.json`, `dist/`, `fonts/`,
// `skills/` — plus the single external native runtime dep (`@resvg`).
//
// Usage:  node stage.mjs            # stage and print the isolated root
//         node stage.mjs --clean    # also remove it afterwards
//
// NOT shipped. See `probes.mjs` and `README.md` in this folder.

import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = resolve(fileURLToPath(import.meta.url), "..");
export const REPO_ROOT = resolve(HERE, "../../../..");
const PLUGIN_ROOT = join(REPO_ROOT, "packages/opencode-plugin");

/**
 * Stages the built plugin into an isolated `<tmp>/node_modules/opencode-plugin-udsg`
 * layout and returns the resolved paths. Throws if the bundle has not been built.
 */
export function stagePlugin({ base } = {}) {
  const mcpServerSrc = join(PLUGIN_ROOT, "dist/mcp-server.js");
  if (!existsSync(mcpServerSrc)) {
    throw new Error(
      `Plugin bundle missing at ${mcpServerSrc}. Run \`npm run build\` in the repo root first.`
    );
  }

  const baseRoot = base ?? (existsSync("/tmp/opencode") ? "/tmp/opencode" : tmpdir());
  mkdirSync(baseRoot, { recursive: true });
  const stageRoot = mkdtempSync(join(baseRoot, "m24-s4-clean-room-"));
  const installed = join(stageRoot, "node_modules/opencode-plugin-udsg");
  const workdir = join(stageRoot, "external-project");
  mkdirSync(installed, { recursive: true });
  mkdirSync(workdir, { recursive: true });

  cpSync(join(PLUGIN_ROOT, "package.json"), join(installed, "package.json"));
  for (const dir of ["dist", "fonts", "skills"]) {
    cpSync(join(PLUGIN_ROOT, dir), join(installed, dir), { recursive: true });
  }

  // The only non-bundled runtime dependency is the resvg native binding.
  const resvgSrc = join(REPO_ROOT, "node_modules/@resvg");
  if (existsSync(resvgSrc)) {
    symlinkSync(resvgSrc, join(stageRoot, "node_modules/@resvg"), "dir");
  }

  return {
    stageRoot,
    installed,
    workdir,
    mcpServer: join(installed, "dist/mcp-server.js"),
    cli: join(installed, "dist/cli.js"),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const staged = stagePlugin();
  console.log(JSON.stringify(staged, null, 2));
  if (process.argv.includes("--clean")) {
    rmSync(staged.stageRoot, { recursive: true, force: true });
    console.log("removed:", staged.stageRoot);
  }
}
