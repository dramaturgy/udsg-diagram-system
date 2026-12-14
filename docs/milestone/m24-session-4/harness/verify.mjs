// M24 §4 — repo-only in-repo re-verification of captured clean-room artifacts.
//
// Independently re-solves every captured `<slug>.udsg.json` against the built
// packages and asserts (a) schema-valid + referentially integral, (b) `warnings: []`,
// and (c) the sibling `.svg` is exactly what re-solving + rendering produces. This
// is the objective half of the clean-room method: trust the artifact, not the run's
// narration.
//
// Usage:  node verify.mjs [--dir <capturesDir>]
//
// NOT shipped; observational only (never wired into `npm test`).

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertValidSceneGraph } from "@udsg/schema";
import { assertReferentialIntegrity } from "@udsg/compiler";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";
import { renderSvg } from "@udsg/renderer";

const HERE = resolve(fileURLToPath(import.meta.url), "..");
const DEFAULT_DIR = resolve(HERE, "../m24-session-5/stress-test-v1.4.0");

function argValue(flag) {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const dir = resolve(argValue("--dir") ?? DEFAULT_DIR);
if (!existsSync(dir)) {
  console.error(`No captures directory at ${dir} — run run-battery.mjs first.`);
  process.exitCode = 1;
} else {
  const slugs = readdirSync(dir)
    .filter((n) => n.endsWith(".udsg.json"))
    .map((n) => n.replace(/\.udsg\.json$/, ""))
    .sort();

  let failures = 0;
  console.log("slug\twarnings\tsvgParity");
  for (const slug of slugs) {
    const graph = JSON.parse(readFileSync(join(dir, `${slug}.udsg.json`), "utf8"));
    assertValidSceneGraph(graph);
    assertReferentialIntegrity(graph);
    const resolver = new DesignTokenResolver(loadThemeDictionary(graph.themeId));
    const solved = solveSceneGraph(graph, resolver);
    const svgPath = join(dir, `${slug}.svg`);
    const svgParity = existsSync(svgPath)
      ? renderSvg(solved) === readFileSync(svgPath, "utf8")
      : "n/a";
    const ok = solved.warnings.length === 0 && svgParity !== false;
    if (!ok) failures += 1;
    console.log(`${slug}\t${solved.warnings.length}\t${svgParity}`);
  }
  console.log(`\n${slugs.length} captures · ${failures} below bar`);
  if (failures > 0) process.exitCode = 1;
}
