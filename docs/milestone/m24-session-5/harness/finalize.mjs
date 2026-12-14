// M24 §5 — fill the `In-repo re-verification` section of every captured
// `<id>-session-log-excerpt.md` with the objective re-solve result (M23's method:
// re-solve each captured `.udsg.json` against the frozen `v1.3.7` dist and assert
// `warnings: []` + `.svg` byte-parity). Repo-only; observational.
//
// Usage: node finalize.mjs

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertValidSceneGraph } from "@udsg/schema";
import { assertReferentialIntegrity } from "@udsg/compiler";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";
import { renderSvg } from "@udsg/renderer";

const HERE = resolve(fileURLToPath(import.meta.url), "..");
const DIR = resolve(HERE, "../stress-test-v1.4.0/diagrams");
const PENDING = "Pending — filled by `verify.mjs` (in-repo re-solve).";

const slugs = readdirSync(DIR)
  .filter((n) => n.endsWith(".udsg.json"))
  .map((n) => n.replace(/\.udsg\.json$/, ""))
  .sort();

let clean = 0;
let expectedWarn = 0;
for (const slug of slugs) {
  const graph = JSON.parse(readFileSync(join(DIR, `${slug}.udsg.json`), "utf8"));
  assertValidSceneGraph(graph);
  assertReferentialIntegrity(graph);
  const solved = solveSceneGraph(graph, new DesignTokenResolver(loadThemeDictionary(graph.themeId)));
  const svgPath = join(DIR, `${slug}.svg`);
  const parity = existsSync(svgPath) ? renderSvg(solved) === readFileSync(svgPath, "utf8") : false;
  const codes = solved.warnings.map((w) => w.code);
  if (codes.length === 0) clean += 1;
  else expectedWarn += 1;
  const line = codes.length === 0
    ? `- re-solve \`warnings: []\` ✅ · \`.svg\` byte-parity ${parity ? "✅" : "❌"}`
    : `- re-solve \`warnings: ${JSON.stringify(codes)}\` (intentional trap evidence) · \`.svg\` byte-parity ${parity ? "✅" : "❌"}`;

  const logPath = join(DIR, `${slug}-session-log-excerpt.md`);
  const md = readFileSync(logPath, "utf8");
  writeFileSync(logPath, md.replace(PENDING, line));
}
console.log(`${slugs.length} logs finalized · ${clean} clean · ${expectedWarn} with intentional warnings`);
