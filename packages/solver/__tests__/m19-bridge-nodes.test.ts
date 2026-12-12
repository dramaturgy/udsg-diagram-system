import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";

// ============================================================================
// Milestone-19 §0 — General solver pre-work
//   (IntervalConstraint bridge-node Dagre ranking + nested-Field ancestor mapping
//    + narrowed UML-sequence routing exemption)
// ============================================================================

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function paramRegion(
  id: string,
  width: number,
  height: number,
  zIndex = 10,
  extra: Partial<Region> = {},
  fieldId = "field_root"
): Region {
  return {
    id,
    kind: "region",
    zIndex,
    semanticRole: "entity.primary",
    fieldId,
    definition: { mode: "parametric", shape: "rectangle", width, height },
    clipChildren: false,
    ...extra,
  };
}

function derivedRegion(
  id: string,
  sourceOperatorId: string,
  zIndex = 5,
  extra: Partial<Region> = {}
): Region {
  return {
    id,
    kind: "region",
    zIndex,
    semanticRole: "entity.accent",
    fieldId: "field_root",
    definition: { mode: "derived", sourceOperatorId },
    clipChildren: false,
    ...extra,
  };
}

function rootField(
  mode: "topological" | "cartesian" | "track",
  extra: Record<string, unknown> = {}
): UniversalDiagramSceneGraph["entities"]["fields"] {
  return {
    field_root: {
      id: "field_root",
      kind: "field",
      zIndex: 0,
      semanticRole: "canvas.root",
      parentRegionId: null,
      mode,
      collisionPolicy: "permeable",
      ...extra,
    },
  };
}

function orthogonalPath(
  id: string,
  startIds: string[],
  endIds: string[],
  fieldId = "field_root"
): UniversalDiagramSceneGraph["entities"]["paths"] {
  return {
    [id]: {
      id,
      kind: "path",
      zIndex: 20,
      semanticRole: "connector.sync",
      fieldId,
      curveType: "orthogonal",
      startMarker: "none",
      endMarker: "arrow_filled",
      start: { targetIds: startIds },
      end: { targetIds: endIds },
    } as never,
  };
}

const centerX = (b: { x: number; width: number }): number => b.x + b.width / 2;
const centerY = (b: { y: number; height: number }): number => b.y + b.height / 2;

/**
 * Fork/join bridge scene: `reg_action -> reg_fork -> {reg_branch1, reg_branch2}`.
 * `reg_fork` is a `derived` bar driven by an `IntervalConstraint` spanning the two
 * branches. In `TB`/`BT` the bar is horizontal (span `x`, thickness `y`); in
 * `LR`/`RL` it is vertical (span `y`, thickness `x`).
 */
function buildForkScene(
  direction: "TB" | "LR",
  thickness = 8
): UniversalDiagramSceneGraph {
  const vertical = direction === "LR";
  const interval: Extract<SpatialConstraint, { type: "interval" }> = {
    id: "cst_interval_fork",
    type: "interval",
    targetRegionId: "reg_fork",
    axis: vertical ? "y" : "x",
    startRefId: "reg_branch1",
    endRefId: "reg_branch2",
    thickness,
  };

  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField("topological", { direction }),
      regions: {
        reg_action: paramRegion("reg_action", 120, 50),
        reg_branch1: paramRegion("reg_branch1", 120, 50),
        reg_branch2: paramRegion("reg_branch2", 120, 50),
        reg_fork: derivedRegion("reg_fork", "cst_interval_fork"),
      },
      paths: {
        ...orthogonalPath("path_a_fork", ["reg_action"], ["reg_fork"]),
        ...orthogonalPath("path_fork_b1", ["reg_fork"], ["reg_branch1"]),
        ...orthogonalPath("path_fork_b2", ["reg_fork"], ["reg_branch2"]),
      },
      glyphs: {},
    },
    operators: { booleans: [], constraints: [interval] },
  };
}

/** Root node wired to a Region living inside a nested `Field` hosted by `reg_comp`. */
function buildNestedFieldScene(
  direction: "TB" | "LR"
): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: {
        ...rootField("topological", { direction }),
        field_sub: {
          id: "field_sub",
          kind: "field",
          zIndex: 1,
          semanticRole: "canvas.root",
          parentRegionId: "reg_comp",
          mode: "topological",
          collisionPolicy: "permeable",
          direction: "TB",
        },
      },
      regions: {
        reg_source: paramRegion("reg_source", 120, 50),
        reg_comp: paramRegion("reg_comp", 200, 160, 5, {
          semanticRole: "zone.boundary",
        }),
        reg_child: paramRegion("reg_child", 100, 40, 6, {}, "field_sub"),
      },
      paths: {
        ...orthogonalPath("path_src_child", ["reg_source"], ["reg_child"]),
      },
      glyphs: {},
    },
    operators: { booleans: [], constraints: [] },
  };
}

/**
 * A short connector (`< 48px`) into a `derived` bar. `lifelineFallback` appends a
 * `connector.lifeline` Region to the path's endpoint reference list, mirroring a
 * UML activation-bar message whose ordered fallbacks include a lifeline stem.
 */
function buildShortBarScene(lifelineFallback: boolean): UniversalDiagramSceneGraph {
  const interval: Extract<SpatialConstraint, { type: "interval" }> = {
    id: "cst_interval_bar",
    type: "interval",
    targetRegionId: "reg_bar",
    axis: "y",
    startRefId: "reg_a",
    endRefId: "reg_a",
    thickness: 12,
    paddingToken: "space.none",
  };
  const endIds = lifelineFallback ? ["reg_bar", "reg_lifeline"] : ["reg_bar"];
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField("topological", { direction: "TB" }),
      regions: {
        reg_a: paramRegion("reg_a", 120, 60),
        reg_bar: derivedRegion("reg_bar", "cst_interval_bar"),
        reg_lifeline: paramRegion("reg_lifeline", 12, 80, 8, {
          semanticRole: "connector.lifeline",
        }),
      },
      paths: {
        ...orthogonalPath("path_short", ["reg_a"], endIds),
      },
      glyphs: {},
    },
    operators: { booleans: [], constraints: [interval] },
  };
}

describe("Milestone-19 §0 — IntervalConstraint bridge nodes in Dagre", () => {
  for (const direction of ["TB", "LR"] as const) {
    it(`ranks upstream -> bar -> branches with the bar on its own rank (${direction})`, () => {
      const graph = buildForkScene(direction, 8);
      assertValidSceneGraph(graph);
      const solved = solveSceneGraph(graph, createResolver());

      const action = solved.regions.reg_action!.bounds;
      const fork = solved.regions.reg_fork!.bounds;
      const branch1 = solved.regions.reg_branch1!.bounds;
      const branch2 = solved.regions.reg_branch2!.bounds;

      const flow = direction === "LR" ? centerX : centerY;
      const cross = direction === "LR" ? centerY : centerX;

      // Upstream ranks before the bar, which ranks before both branches.
      expect(flow(action)).toBeLessThan(flow(fork));
      expect(flow(fork)).toBeLessThan(flow(branch1));
      expect(flow(fork)).toBeLessThan(flow(branch2));

      // The bar is a thin band: `thickness` on the thickness axis, `8px` here.
      if (direction === "LR") {
        expect(fork.width).toBeCloseTo(8, 2);
        expect(fork.height).toBeGreaterThan(8);
      } else {
        expect(fork.height).toBeCloseTo(8, 2);
        expect(fork.width).toBeGreaterThan(8);
      }

      // The bar spans the two branches along the cross axis (between their centers).
      const branchLo = Math.min(cross(branch1), cross(branch2));
      const branchHi = Math.max(cross(branch1), cross(branch2));
      const forkLo = direction === "LR" ? fork.y : fork.x;
      const forkHi =
        direction === "LR" ? fork.y + fork.height : fork.x + fork.width;
      expect(forkLo).toBeCloseTo(branchLo, 1);
      expect(forkHi).toBeCloseTo(branchHi, 1);
    });
  }

  it("resolves the bridge bar as a Dagre endpoint (upstream and branches no longer coincide)", () => {
    const solved = solveSceneGraph(buildForkScene("TB"), createResolver());
    const action = solved.regions.reg_action!.bounds;
    const fork = solved.regions.reg_fork!.bounds;
    const branch1 = solved.regions.reg_branch1!.bounds;
    // Distinct ranks (the pre-§0 bug collapsed all three onto `y = fieldPad`).
    expect(new Set([centerY(action), centerY(fork), centerY(branch1)]).size).toBe(3);
  });
});

describe("Milestone-19 §0 — nested-Field ancestor mapping", () => {
  for (const direction of ["TB", "LR"] as const) {
    it(`ranks the composite host after its source (${direction})`, () => {
      const graph = buildNestedFieldScene(direction);
      assertValidSceneGraph(graph);
      const solved = solveSceneGraph(graph, createResolver());

      const source = solved.regions.reg_source!.bounds;
      const comp = solved.regions.reg_comp!.bounds;
      const child = solved.regions.reg_child!.bounds;

      const flow = direction === "LR" ? centerX : centerY;
      // The cross-boundary edge ranks the nested field's host after the source.
      expect(flow(source)).toBeLessThan(flow(comp));
      // The child stays inside its composite host.
      expect(child.x).toBeGreaterThanOrEqual(comp.x);
      expect(child.y).toBeGreaterThanOrEqual(comp.y);
      expect(child.x + child.width).toBeLessThanOrEqual(comp.x + comp.width + 1e-6);
      expect(child.y + child.height).toBeLessThanOrEqual(comp.y + comp.height + 1e-6);
    });
  }
});

describe("Milestone-19 §0 — narrowed UML-sequence routing exemption", () => {
  it("still flags a short flow into a non-lifeline `derived` bar with SHORT_SEGMENT", () => {
    const graph = buildShortBarScene(false);
    assertValidSceneGraph(graph);
    const solved = solveSceneGraph(graph, createResolver());
    const short = solved.warnings.filter((w) => w.code === "SHORT_SEGMENT");
    expect(short).toHaveLength(1);
    expect(short[0]!.entityIds).toEqual(["path_short"]);
  });

  it("keeps a `derived` bar exempt when its endpoint list carries a lifeline", () => {
    const graph = buildShortBarScene(true);
    assertValidSceneGraph(graph);
    const solved = solveSceneGraph(graph, createResolver());
    expect(
      solved.warnings.filter((w) => w.code === "SHORT_SEGMENT")
    ).toEqual([]);
  });
});

describe("Milestone-19 §0 — determinism", () => {
  it("solves fork, nested-field, and short-bar scenes byte-identically across runs", () => {
    const scenes: UniversalDiagramSceneGraph[] = [
      buildForkScene("TB"),
      buildForkScene("LR"),
      buildNestedFieldScene("TB"),
      buildNestedFieldScene("LR"),
      buildShortBarScene(false),
      buildShortBarScene(true),
    ];
    for (const scene of scenes) {
      const a = solveSceneGraph(scene, createResolver());
      const b = solveSceneGraph(scene, createResolver());
      const aJson = JSON.stringify(a);
      const bJson = JSON.stringify(b);
      expect(aJson).toBe(bJson);
      expect(Buffer.compare(Buffer.from(aJson), Buffer.from(bJson))).toBe(0);
    }
  });
});
