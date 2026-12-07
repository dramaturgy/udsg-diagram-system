import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function paramRegion(
  id: string,
  width: number,
  height: number,
  zIndex = 10
): Region {
  return {
    id,
    kind: "region",
    zIndex,
    semanticRole: "entity.primary",
    fieldId: "field_root",
    definition: { mode: "parametric", shape: "rectangle", width, height },
    clipChildren: false,
  };
}

function rootField(): UniversalDiagramSceneGraph["entities"]["fields"] {
  return {
    field_root: {
      id: "field_root",
      kind: "field",
      zIndex: 0,
      semanticRole: "canvas.root",
      parentRegionId: null,
      mode: "cartesian",
      collisionPolicy: "permeable",
    },
  };
}

function center(box: { x: number; width: number }): number {
  return box.x + box.width / 2;
}

describe("4-Pass Solver — HierarchyConstraint bottom-up layout (Milestone-15 §2)", () => {
  it("centers each parent over its children subtree-span midpoint", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          r_root: paramRegion("r_root", 200, 50),
          r_a: paramRegion("r_a", 100, 50),
          r_b: paramRegion("r_b", 120, 50),
          r_a1: paramRegion("r_a1", 80, 50),
          r_a2: paramRegion("r_a2", 90, 50),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "dy_root_a", type: "distribute", entityIds: ["r_root", "r_a"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "dy_root_b", type: "distribute", entityIds: ["r_root", "r_b"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "dy_a_a1", type: "distribute", entityIds: ["r_a", "r_a1"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "dy_a_a2", type: "distribute", entityIds: ["r_a", "r_a2"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "h_root", type: "hierarchy", parentId: "r_root", childIds: ["r_a", "r_b"], axis: "x", gapToken: "space.xxl" },
          { id: "h_a", type: "hierarchy", parentId: "r_a", childIds: ["r_a1", "r_a2"], axis: "x", gapToken: "space.xxl" },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const b = (id: string) => solved.regions[id]!.bounds;

    // Parent center == midpoint of the union of its descendant subtree boxes.
    const rootDescLeft = Math.min(b("r_a").x, b("r_b").x, b("r_a1").x, b("r_a2").x);
    const rootDescRight = Math.max(
      b("r_a").x + b("r_a").width,
      b("r_b").x + b("r_b").width,
      b("r_a1").x + b("r_a1").width,
      b("r_a2").x + b("r_a2").width
    );
    expect(center(b("r_root"))).toBeCloseTo((rootDescLeft + rootDescRight) / 2, 2);

    const aDescLeft = Math.min(b("r_a1").x, b("r_a2").x);
    const aDescRight = Math.max(
      b("r_a1").x + b("r_a1").width,
      b("r_a2").x + b("r_a2").width
    );
    expect(center(b("r_a"))).toBeCloseTo((aDescLeft + aDescRight) / 2, 2);

    // No peer Region overlaps (tiers are separated, siblings packed).
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toEqual([]);

    // Deterministic byte-identical repeated solve.
    expect(JSON.stringify(solveSceneGraph(scene, createResolver()))).toBe(
      JSON.stringify(solved)
    );
  });

  it("packs a wide parent so it never overlaps the adjacent sibling subtree", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          r_root: paramRegion("r_root", 160, 50),
          r_wide: paramRegion("r_wide", 300, 50),
          r_sib: paramRegion("r_sib", 80, 50),
          r_w1: paramRegion("r_w1", 60, 50),
          r_w2: paramRegion("r_w2", 60, 50),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "dy_root_wide", type: "distribute", entityIds: ["r_root", "r_wide"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "dy_root_sib", type: "distribute", entityIds: ["r_root", "r_sib"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "dy_wide_w1", type: "distribute", entityIds: ["r_wide", "r_w1"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "dy_wide_w2", type: "distribute", entityIds: ["r_wide", "r_w2"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "h_root", type: "hierarchy", parentId: "r_root", childIds: ["r_wide", "r_sib"], axis: "x", gapToken: "space.xxl" },
          { id: "h_wide", type: "hierarchy", parentId: "r_wide", childIds: ["r_w1", "r_w2"], axis: "x", gapToken: "space.xxl" },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const wide = solved.regions.r_wide!.bounds;
    const sib = solved.regions.r_sib!.bounds;
    // Wide parent (300) spans well past its children (60+48+60 = 168); the sibling
    // subtree is packed after the full wide extent, so their boxes never overlap.
    expect(wide.x + wide.width).toBeLessThanOrEqual(sib.x + 1e-6);
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toEqual([]);
  });

  it("collapses a single-child chain onto one shared center", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          r_root: paramRegion("r_root", 180, 50),
          r_a: paramRegion("r_a", 100, 50),
          r_b: paramRegion("r_b", 70, 50),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "dy1", type: "distribute", entityIds: ["r_root", "r_a"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "dy2", type: "distribute", entityIds: ["r_a", "r_b"], axis: "y", monotonic: true, gapToken: "space.xxl" },
          { id: "h1", type: "hierarchy", parentId: "r_root", childIds: ["r_a"], axis: "x", gapToken: "space.xxl" },
          { id: "h2", type: "hierarchy", parentId: "r_a", childIds: ["r_b"], axis: "x", gapToken: "space.xxl" },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const cx = (id: string) => center(solved.regions[id]!.bounds);
    expect(cx("r_a")).toBeCloseTo(cx("r_root"), 2);
    expect(cx("r_b")).toBeCloseTo(cx("r_root"), 2);
  });

  it("supports LR orientation via axis: 'y'", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          r_root: paramRegion("r_root", 50, 120),
          r_a: paramRegion("r_a", 50, 90),
          r_b: paramRegion("r_b", 50, 90),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "dx_root_a", type: "distribute", entityIds: ["r_root", "r_a"], axis: "x", monotonic: true, gapToken: "space.xxl" },
          { id: "dx_root_b", type: "distribute", entityIds: ["r_root", "r_b"], axis: "x", monotonic: true, gapToken: "space.xxl" },
          { id: "h_root", type: "hierarchy", parentId: "r_root", childIds: ["r_a", "r_b"], axis: "y", gapToken: "space.xxl" },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const a = solved.regions.r_a!.bounds;
    const b = solved.regions.r_b!.bounds;
    const root = solved.regions.r_root!.bounds;
    const rootCenterY = root.y + root.height / 2;
    const blockMid = (Math.min(a.y, b.y) + Math.max(a.y + a.height, b.y + b.height)) / 2;
    expect(rootCenterY).toBeCloseTo(blockMid, 2);
  });

  it("ignores cyclic back edges so cyclic nodes keep their solved position", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          r_a: paramRegion("r_a", 100, 50),
          r_b: paramRegion("r_b", 100, 50),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "h_a", type: "hierarchy", parentId: "r_a", childIds: ["r_b"], axis: "x", gapToken: "space.xxl" },
          { id: "h_b", type: "hierarchy", parentId: "r_b", childIds: ["r_a"], axis: "x", gapToken: "space.xxl" },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    // No root in the cycle -> nodes are not repositioned (stay at fieldPad).
    const fieldPad = solved.regions.r_a!.bounds.x;
    expect(solved.regions.r_b!.bounds.x).toBeCloseTo(fieldPad, 6);
    expect(JSON.stringify(solveSceneGraph(scene, createResolver()))).toBe(
      JSON.stringify(solved)
    );
  });

  it("no-ops when a direct child is inside a non-free ContainConstraint (skipRegionIds)", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          r_root: paramRegion("r_root", 160, 50),
          r_box: paramRegion("r_box", 220, 140, 1),
          r_child: paramRegion("r_child", 80, 50),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "c_box",
            type: "contain",
            parentRegionId: "r_box",
            childIds: ["r_child"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          } as SpatialConstraint,
          { id: "h_root", type: "hierarchy", parentId: "r_root", childIds: ["r_child"], axis: "x", gapToken: "space.xxl" },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const root = solved.regions.r_root!.bounds;
    const box = solved.regions.r_box!.bounds;
    // The constraint is skipped entirely: the parent stays at the field padding
    // (same as the independently grid-packed container) rather than centering.
    expect(root.x).toBeCloseTo(box.x, 6);
    expect(center(root)).not.toBeCloseTo(center(solved.regions.r_child!.bounds), 1);
  });

  it("centers an odd fan-out over the middle child and keeps a wide parent clear of a sibling subtree", () => {
    const dist = (
      id: string,
      entityIds: string[],
      axis: "x" | "y"
    ): SpatialConstraint => ({
      id,
      type: "distribute",
      entityIds,
      axis,
      monotonic: true,
      gapToken: "space.xxl",
    });
    const hier = (
      id: string,
      parentId: string,
      childIds: string[]
    ): SpatialConstraint => ({
      id,
      type: "hierarchy",
      parentId,
      childIds,
      axis: "x",
      gapToken: "space.xxl",
    });

    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          r_gp: paramRegion("r_gp", 200, 50),
          r_p: paramRegion("r_p", 700, 50), // wide odd-fan-out parent
          r_sib: paramRegion("r_sib", 100, 50), // adjacent sibling subtree
          r_a: paramRegion("r_a", 110, 50),
          r_mid: paramRegion("r_mid", 150, 50),
          r_c: paramRegion("r_c", 210, 50),
          r_a1: paramRegion("r_a1", 80, 50),
          r_mid1: paramRegion("r_mid1", 90, 50),
          r_c1: paramRegion("r_c1", 100, 50),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          dist("y_gp_p", ["r_gp", "r_p"], "y"),
          dist("y_gp_sib", ["r_gp", "r_sib"], "y"),
          dist("y_p_a", ["r_p", "r_a"], "y"),
          dist("y_p_mid", ["r_p", "r_mid"], "y"),
          dist("y_p_c", ["r_p", "r_c"], "y"),
          dist("y_a_a1", ["r_a", "r_a1"], "y"),
          dist("y_mid_mid1", ["r_mid", "r_mid1"], "y"),
          dist("y_c_c1", ["r_c", "r_c1"], "y"),
          hier("h_gp", "r_gp", ["r_p", "r_sib"]),
          hier("h_p", "r_p", ["r_a", "r_mid", "r_c"]),
          hier("h_a", "r_a", ["r_a1"]),
          hier("h_mid", "r_mid", ["r_mid1"]),
          hier("h_c", "r_c", ["r_c1"]),
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const cx = (id: string): number => center(solved.regions[id]!.bounds);

    // Odd (3) fan-out -> the parent centers directly over the middle child.
    expect(Math.abs(cx("r_p") - cx("r_mid"))).toBeLessThan(0.01);
    // Single-child chain stays on one shared center.
    expect(Math.abs(cx("r_a") - cx("r_a1"))).toBeLessThan(0.01);
    expect(Math.abs(cx("r_c") - cx("r_c1"))).toBeLessThan(0.01);

    // The parent is wider than its children block (asymmetric envelope exercised).
    const p = solved.regions.r_p!.bounds;
    expect(p.width).toBeGreaterThan(
      solved.regions.r_a!.bounds.width +
        solved.regions.r_mid!.bounds.width +
        solved.regions.r_c!.bounds.width
    );

    // The wide parent subtree never collides with the adjacent sibling subtree.
    const pSubRight = Math.max(
      ...["r_p", "r_a", "r_mid", "r_c", "r_a1", "r_mid1", "r_c1"].map(
        (id) => solved.regions[id]!.bounds.x + solved.regions[id]!.bounds.width
      )
    );
    expect(pSubRight).toBeLessThanOrEqual(solved.regions.r_sib!.bounds.x + 1e-6);
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toEqual([]);

    // Byte-identical determinism.
    expect(JSON.stringify(solveSceneGraph(scene, createResolver()))).toBe(
      JSON.stringify(solved)
    );
  });
});
