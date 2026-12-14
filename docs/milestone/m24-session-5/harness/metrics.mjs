import { readFileSync } from "node:fs";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";

const DIR = "docs/milestone/m24-session-5/stress-test-v1.4.0/diagrams";
const results = JSON.parse(readFileSync("docs/milestone/m24-session-5/stress-test-v1.4.0/slice-results.json", "utf8"));
const rows = [];
for (const r of results) {
  if (r.status === "deferred") { rows.push({ id: r.id, cell: r.cell, tier: r.tier, status: "deferred" }); continue; }
  const g = JSON.parse(readFileSync(`${DIR}/${r.id}.udsg.json`, "utf8"));
  const s = solveSceneGraph(g, new DesignTokenResolver(loadThemeDictionary(g.themeId)));
  const bends = Object.values(s.paths).map((p) => p.bendCount);
  const dims = JSON.stringify(g).match(/"width":\s*\d|"height":\s*\d/g)?.length ?? 0;
  const wps = JSON.stringify(g).includes('"waypoints"');
  rows.push({
    id: r.id, cell: r.cell, tier: r.tier, status: r.status,
    warnings: s.warnings.length,
    paths: Object.keys(s.paths).length,
    maxBend: bends.length ? Math.max(...bends) : 0,
    totalBend: bends.reduce((a, b) => a + b, 0),
    explicitDims: dims,
    waypoints: wps,
    regions: Object.keys(s.regions).length,
  });
}
console.log(JSON.stringify(rows, null, 1));
const clean = rows.filter((r) => r.status !== "deferred" && r.warnings === 0).length;
console.log(`\nclean ${clean} · withWarnings ${rows.filter(r=>r.warnings>0).length} · deferred ${rows.filter(r=>r.status==="deferred").length} · waypoints ${rows.filter(r=>r.waypoints).length} · explicitDims ${rows.filter(r=>r.explicitDims>0).length}`);
