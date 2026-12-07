import { describe, expect, it } from "vitest";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import {
  compileMacro,
  isMacroInput,
  type TreeMacroInput,
  type TreeNode,
} from "@udsg/compiler";
import { solveSceneGraph, type SolvedSceneGraph } from "@udsg/solver";

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

const orgChart: TreeMacroInput = {
  macro: "tree",
  themeId: "blueprint-light",
  orientation: "TB",
  tiers: [
    { id: "exec", label: "Executive", size: "auto" },
    { id: "directors", label: "Directors" },
    { id: "leads", label: "Squad Leads" },
  ],
  root: {
    id: "ceo",
    label: "CEO",
    subtitle: "Chief Executive Officer",
    semanticRole: "entity.accent",
    branchSemanticRole: "entity.primary",
    branchTokenOverrides: { stroke: "{primitives.color.blue.500}" },
    children: [
      {
        id: "vp_eng",
        label: "VP Engineering",
        branchTokenOverrides: { stroke: "{primitives.color.blue.500}" },
        children: [
          { id: "core_lead", label: "Core Engine Lead" },
          { id: "ds_lead", label: "Design Systems Lead" },
        ],
      },
      {
        id: "vp_prod",
        label: "VP Product",
        branchTokenOverrides: { stroke: "{primitives.color.violet.500}" },
        children: [
          { id: "growth_pm", label: "Growth PM" },
          { id: "ent_pm", label: "Enterprise PM" },
        ],
      },
    ],
  },
};

function collectNodes(node: TreeNode): TreeNode[] {
  return [node, ...(node.children ?? []).flatMap(collectNodes)];
}

function descendantIds(node: TreeNode): string[] {
  return (node.children ?? []).flatMap((c) => [c.id, ...descendantIds(c)]);
}

function axisCenter(
  solved: SolvedSceneGraph,
  id: string,
  axis: "x" | "y"
): number {
  const b = solved.regions[`reg_node_${id}`]!.bounds;
  return axis === "x" ? b.x + b.width / 2 : b.y + b.height / 2;
}

describe("Tree Macro — Universal Hierarchy & Org-Chart Composer (Milestone-15 §4)", () => {
  it("is recognized as a macro input", () => {
    expect(isMacroInput({ macro: "tree", root: { id: "a", label: "A" } })).toBe(true);
  });

  it("compiles a 3-tier org chart with centered parents, unified trunks and clean layout", () => {
    const graph = compileMacro(orgChart);

    // Deterministic IDs & wiring.
    expect(graph.rootFieldId).toBe("field_tree");
    expect(graph.entities.fields.field_tree!.mode).toBe("track");
    expect(graph.entities.fields.field_tree!.direction).toBe("TB");
    expect(graph.entities.fields.field_tree!.tracks?.map((t) => t.id)).toEqual([
      "track_tier_exec",
      "track_tier_directors",
      "track_tier_leads",
    ]);

    const solved = solveSceneGraph(graph, createResolver());

    // Parent centers: even fan-outs center over the children subtree-span midpoint;
    // odd fan-outs center directly over their middle child.
    const allNodes = collectNodes(orgChart.root);
    for (const node of allNodes) {
      const kids = node.children ?? [];
      if (kids.length === 0) continue;
      if (kids.length % 2 === 1) {
        const middle = kids[Math.floor(kids.length / 2)]!;
        expect(axisCenter(solved, node.id, "x")).toBeCloseTo(
          axisCenter(solved, middle.id, "x"),
          2
        );
        continue;
      }
      const desc = descendantIds(node);
      const lo = Math.min(...desc.map((d) => solved.regions[`reg_node_${d}`]!.bounds.x));
      const hi = Math.max(
        ...desc.map(
          (d) =>
            solved.regions[`reg_node_${d}`]!.bounds.x +
            solved.regions[`reg_node_${d}`]!.bounds.width
        )
      );
      expect(axisCenter(solved, node.id, "x")).toBeCloseTo((lo + hi) / 2, 2);
    }

    // Same-tier nodes share a row; inter-tier corridors are >= 48px.
    const directors = ["vp_eng", "vp_prod"].map(
      (id) => solved.regions[`reg_node_${id}`]!.bounds
    );
    expect(directors[0]!.y).toBeCloseTo(directors[1]!.y, 6);
    for (const [parentId, childId] of [
      ["ceo", "vp_eng"],
      ["ceo", "vp_prod"],
      ["vp_eng", "core_lead"],
      ["vp_prod", "ent_pm"],
    ] as const) {
      const p = solved.regions[`reg_node_${parentId}`]!.bounds;
      const c = solved.regions[`reg_node_${childId}`]!.bounds;
      expect(c.y - (p.y + p.height)).toBeGreaterThanOrEqual(48 - 1e-6);
    }

    // Multi-child fan-outs unify their trunks (identical [p0, p1] stem), and the
    // end segment (arrow run into the target) is longer than the parent stub.
    for (const node of allNodes) {
      const children = node.children ?? [];
      if (children.length < 2) continue;
      const stems = children.map((c) => {
        const p = solved.paths[`path_${node.id}_to_${c.id}`]!;
        return `${p.points[0]!.x.toFixed(4)},${p.points[0]!.y.toFixed(4)}->${p.points[1]!.x.toFixed(4)},${p.points[1]!.y.toFixed(4)}`;
      });
      expect(new Set(stems).size).toBe(1);

      for (const c of children) {
        const p = solved.paths[`path_${node.id}_to_${c.id}`]!;
        const first = p.points[0]!;
        const second = p.points[1]!;
        const last = p.points[p.points.length - 1]!;
        const prev = p.points[p.points.length - 2]!;
        const stemLen = Math.hypot(second.x - first.x, second.y - first.y);
        const endLen = Math.hypot(last.x - prev.x, last.y - prev.y);
        expect(endLen).toBeGreaterThan(stemLen);
      }
    }

    // Tier badges sit in the left margin, clear of the node columns.
    const nodeMinX = Math.min(
      ...allNodes.map((n) => solved.regions[`reg_node_${n.id}`]!.bounds.x)
    );
    for (const tierId of ["exec", "directors", "leads"]) {
      const badge = solved.glyphs[`glyph_tier_${tierId}`]!.bounds;
      expect(badge.x + badge.width).toBeLessThanOrEqual(nodeMinX + 1e-6);
    }

    expect(solved.warnings).toEqual([]);
    expect(JSON.stringify(solveSceneGraph(graph, createResolver()))).toBe(
      JSON.stringify(solved)
    );
  });

  it("centers an asymmetric odd fan-out over its middle child with a straight center connector", () => {
    const asym: TreeMacroInput = {
      macro: "tree",
      themeId: "blueprint-light",
      orientation: "TB",
      tiers: [{ id: "t0" }, { id: "t1" }, { id: "t2" }],
      root: {
        id: "root",
        label: "Root",
        children: [
          {
            id: "left",
            label: "Left branch",
            maxLabelWidth: 110,
            children: [{ id: "l1", label: "L1" }],
          },
          {
            id: "mid",
            label: "Middle branch",
            maxLabelWidth: 150,
            children: [{ id: "m1", label: "M1" }],
          },
          {
            id: "right",
            label: "A considerably wider right branch",
            maxLabelWidth: 210,
            children: [{ id: "r1", label: "R1" }],
          },
        ],
      },
    };
    const graph = compileMacro(asym);
    const solved = solveSceneGraph(graph, createResolver());

    const cx = (id: string): number => {
      const b = solved.regions[`reg_node_${id}`]!.bounds;
      return b.x + b.width / 2;
    };

    // Odd fan-out -> the parent center sits directly over the middle child.
    expect(Math.abs(cx("root") - cx("mid"))).toBeLessThan(0.01);

    // Distinct outer child widths (asymmetric fan-out).
    const leftW = solved.regions.reg_node_left!.bounds.width;
    const rightW = solved.regions.reg_node_right!.bounds.width;
    expect(Math.abs(leftW - rightW)).toBeGreaterThan(50);

    // The center connector is a straight 2-point vertical run (zero horizontal jog).
    const centerPath = solved.paths.path_root_to_mid!;
    expect(centerPath.points).toHaveLength(2);
    expect(centerPath.points[0]!.x).toBeCloseTo(centerPath.points[1]!.x, 6);
    expect(centerPath.points[0]!.y).toBeLessThan(centerPath.points[1]!.y);

    expect(solved.warnings).toEqual([]);
    expect(JSON.stringify(solveSceneGraph(graph, createResolver()))).toBe(
      JSON.stringify(solved)
    );
  });

  it("compiles an LR variant with vertical trunks unified", () => {
    const graph = compileMacro({ ...orgChart, orientation: "LR" });
    const solved = solveSceneGraph(graph, createResolver());
    expect(solved.warnings).toEqual([]);

    const paths = Object.values(solved.paths);
    for (const p of paths) {
      expect(p.startPort).toBe("right");
      expect(p.endPort).toBe("left");
    }
    // Unified trunk stems for each multi-child parent.
    const ceoStems = ["vp_eng", "vp_prod"].map((id) => {
      const p = solved.paths[`path_ceo_to_${id}`]!;
      return `${p.points[0]!.x.toFixed(4)},${p.points[0]!.y.toFixed(4)}->${p.points[1]!.x.toFixed(4)},${p.points[1]!.y.toFixed(4)}`;
    });
    expect(new Set(ceoStems).size).toBe(1);

    expect(JSON.stringify(solveSceneGraph(graph, createResolver()))).toBe(
      JSON.stringify(solved)
    );
  });

  it("keeps a single-child chain warning-free without a bus", () => {
    const chain: TreeMacroInput = {
      macro: "tree",
      orientation: "TB",
      tiers: [{ id: "t0" }, { id: "t1" }, { id: "t2" }],
      root: {
        id: "a",
        label: "Alpha",
        children: [
          { id: "b", label: "Beta", children: [{ id: "c", label: "Gamma" }] },
        ],
      },
    };
    const solved = solveSceneGraph(compileMacro(chain), createResolver());
    expect(solved.warnings).toEqual([]);
    // Single-child parents are not bus-eligible: each connector routes independently.
    expect(solved.paths.path_a_to_b).toBeDefined();
    expect(solved.paths.path_b_to_c).toBeDefined();
  });

  it("supports an explicit tier override for skip-level reports", () => {
    const skip: TreeMacroInput = {
      macro: "tree",
      orientation: "TB",
      tiers: [{ id: "t0" }, { id: "t1" }, { id: "t2" }],
      root: {
        id: "root",
        label: "Root",
        children: [
          { id: "mgr", label: "Manager", children: [{ id: "m1", label: "M1" }] },
          { id: "skip_lead", label: "Skip-Level Lead", tier: 2 },
        ],
      },
    };
    const graph = compileMacro(skip);
    const solved = solveSceneGraph(graph, createResolver());
    expect(solved.warnings).toEqual([]);

    // The skip-level node is pinned to the deepest tier band, alongside the
    // manager's own report, while its connector still targets its real parent.
    const track = graph.operators.constraints.find(
      (c) => c.type === "track" && c.entityId === "reg_node_skip_lead"
    );
    expect((track as { trackId?: string } | undefined)?.trackId).toBe("track_tier_t2");
    expect(solved.regions.reg_node_skip_lead!.bounds.y).toBeCloseTo(
      solved.regions.reg_node_m1!.bounds.y,
      6
    );
    expect(solved.paths.path_root_to_skip_lead!.resolvedStartTargetId).toBe(
      "reg_node_root"
    );
    expect(JSON.stringify(solveSceneGraph(graph, createResolver()))).toBe(
      JSON.stringify(solved)
    );
  });

  it("rejects duplicate ids and a tier depth mismatch", () => {
    expect(() =>
      compileMacro({
        macro: "tree",
        root: {
          id: "a",
          label: "A",
          children: [
            { id: "a", label: "Dup" },
          ],
        },
      })
    ).toThrow(/Duplicate node id/);

    expect(() =>
      compileMacro({
        ...orgChart,
        tiers: [{ id: "only", label: "Only" }],
      })
    ).toThrow(/exactly one entry per depth level/);

    expect(() =>
      compileMacro({ ...orgChart, orientation: "diagonal" as "TB" })
    ).toThrow(/Invalid orientation/);

    // `tier` must be an integer >= the node's natural tree depth.
    expect(() =>
      compileMacro({
        macro: "tree",
        root: { id: "a", label: "A", children: [{ id: "b", label: "B", tier: 0 }] },
      })
    ).toThrow(/invalid tier/);
    expect(() =>
      compileMacro({
        macro: "tree",
        root: { id: "a", label: "A", children: [{ id: "b", label: "B", tier: 1.5 }] },
      })
    ).toThrow(/invalid tier/);
  });
});
