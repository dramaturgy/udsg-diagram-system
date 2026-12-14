import { readFileSync } from "node:fs";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";

const DIR = "docs/milestone/m24-session-5/stress-test-v1.4.0/diagrams";
const load = (id) => JSON.parse(readFileSync(`${DIR}/${id}.udsg.json`, "utf8"));
const solve = (g) => solveSceneGraph(g, new DesignTokenResolver(loadThemeDictionary(g.themeId)));
const cx = (s, id) => (s.regions[id] ? +(s.regions[id].bounds.x + s.regions[id].bounds.width / 2).toFixed(2) : null);
const cy = (s, id) => (s.regions[id] ? +(s.regions[id].bounds.y + s.regions[id].bounds.height / 2).toFixed(2) : null);

// T2-offset-order — final (offset + align) vs offset-only (align removed)
{
  const g = load("T2-offset-order");
  const final = solve(g);
  const noAlign = structuredClone(g);
  noAlign.operators.constraints = noAlign.operators.constraints.filter((c) => c.type !== "align");
  const offOnly = solve(noAlign);
  console.log("T2-offset-order (F1·C2):");
  console.log("  final (offset+align): n1.cx", cx(final, "reg_n1"), "n2.cx", cx(final, "reg_n2"), "n3.x", final.regions.reg_n3.bounds.x, "warnings", final.warnings.map(w=>w.code));
  console.log("  offset-only:          n1.cx", cx(offOnly, "reg_n1"), "n2.cx", cx(offOnly, "reg_n2"), "n3.x", offOnly.regions.reg_n3.bounds.x, "warnings", offOnly.warnings.map(w=>w.code));
  console.log("  observed n3-n2 dx (offset-only):", +(offOnly.regions.reg_n3.bounds.x - offOnly.regions.reg_n2.bounds.x).toFixed(2), "(authored dx = 26)");
}

// T3-ranking — node x order (LR)
{
  const s = solve(load("T3-ranking"));
  const nodes = ["order_in","fraud","manual","pay","stock","backorder","notify","restock","pick","pack","ship","ship_ok","done"];
  console.log("\nT3-ranking (F1·C8): warnings", s.warnings.map(w=>w.code), "canvas", s.canvasBounds.width.toFixed(1)+"×"+s.canvasBounds.height.toFixed(1));
  console.log("  rank by x:", nodes.map(id=>`${id}=${s.regions["reg_"+id].bounds.x.toFixed(0)}`).join(" "));
  console.log("  order_in is leftmost?", s.regions["reg_order_in"].bounds.x <= Math.min(...nodes.map(id=>s.regions["reg_"+id].bounds.x)));
}

// T3-arrow-vertex — diamond vertex vs arrow endpoints
{
  const s = solve(load("T3-arrow-vertex"));
  const d = s.regions.reg_check.bounds;
  const dCx = +(d.x + d.width/2).toFixed(2);
  const p = s.paths.path_start_to_check;
  const endPt = p.points ? p.points[p.points.length-1] : null;
  const g2 = s.paths.path_check_to_grant; const gp = g2.points ? g2.points[0] : null;
  console.log("\nT3-arrow-vertex (F1·C8): diamond cx", dCx, "warnings", s.warnings.map(w=>w.code));
  console.log("  start→check end point", JSON.stringify(endPt), "(diamond top vertex x should ≈", dCx, ")");
  console.log("  check→grant start point", JSON.stringify(gp));
}
