import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Path,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";

/**
 * Milestone-23 §2 — Leaf `AlignConstraint` in `solveTopologicalField`.
 *
 * `solveTrackField` / `solveCartesianField` already honored `AlignConstraint`;
 * `solveTopologicalField` was a silent no-op (Finding A). These tests pin the
 * authoritative Pass-A snap for non-`freeGroupId` targets, the wrapper/port
 * follow-ups, and the Guardrail #2 / containment skips.
 */

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function paramRegion(
  id: string,
  width: number,
  height: number,
  extra: Partial<Region> = {}
): Region {
  return {
    id,
    kind: "region",
    zIndex: 10,
    semanticRole: "entity.primary",
    fieldId: "field_root",
    definition: { mode: "parametric", shape: "rectangle", width, height },
    clipChildren: false,
    ...extra,
  };
}

/** A `parametric` rectangle with an explicit shape-only definition (containers). */
function zoneRegion(id: string, extra: Partial<Region> = {}): Region {
  return {
    id,
    kind: "region",
    zIndex: 2,
    semanticRole: "zone.boundary",
    fieldId: "field_root",
    definition: { mode: "parametric", shape: "rectangle" },
    clipChildren: false,
    ...extra,
  };
}

/** An `interval`-derived bridge Region (e.g. a UML fork/join bar). */
function derivedRegion(id: string, sourceOperatorId: string): Region {
  return {
    id,
    kind: "region",
    zIndex: 10,
    semanticRole: "entity.accent",
    fieldId: "field_root",
    definition: { mode: "derived", sourceOperatorId },
    clipChildren: false,
  };
}

function orthPath(id: string, from: string, to: string): Path {
  return {
    id,
    kind: "path",
    zIndex: 5,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "orthogonal",
    start: { targetIds: [from] },
    end: { targetIds: [to] },
    startMarker: "none",
    endMarker: "arrow_filled",
  };
}

function rootField(
  direction: "TB" | "LR" = "TB"
): UniversalDiagramSceneGraph["entities"]["fields"] {
  return {
    field_root: {
      id: "field_root",
      kind: "field",
      zIndex: 0,
      semanticRole: "canvas.root",
      parentRegionId: null,
      mode: "topological",
      direction,
      collisionPolicy: "permeable",
    },
  };
}

function scene(
  fields: UniversalDiagramSceneGraph["entities"]["fields"],
  regions: UniversalDiagramSceneGraph["entities"]["regions"],
  paths: UniversalDiagramSceneGraph["entities"]["paths"],
  constraints: SpatialConstraint[]
): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: { fields, regions, paths, glyphs: {} },
    operators: { booleans: [], constraints },
  };
}

function solve(
  sceneGraph: UniversalDiagramSceneGraph
): ReturnType<typeof solveSceneGraph> {
  assertValidSceneGraph(sceneGraph);
  return solveSceneGraph(sceneGraph, createResolver());
}

const boxOf = (
  solved: ReturnType<typeof solveSceneGraph>,
  id: string
): { x: number; y: number; width: number; height: number } =>
  solved.regions[id]!.bounds;

const center = (
  box: { x: number; y: number; width: number; height: number },
  axis: "x" | "y"
): number => box[axis] + box[axis === "x" ? "width" : "height"] / 2;

/** `reg_a -> {reg_b, reg_c}` (120×50 each) with an optional `reg_a`/`reg_b` x-align. */
function findingAScene(
  direction: "TB" | "LR",
  mode: "center" | "start" | "end",
  withAlign = true
): UniversalDiagramSceneGraph {
  const constraints: SpatialConstraint[] = [];
  if (withAlign) {
    constraints.push({
      id: "cst_align",
      type: "align",
      entityIds: ["reg_a", "reg_b"],
      axis: "x",
      mode,
    });
  }
  return scene(
    rootField(direction),
    {
      reg_a: paramRegion("reg_a", 120, 50),
      reg_b: paramRegion("reg_b", 120, 50),
      reg_c: paramRegion("reg_c", 120, 50),
    },
    {
      p_ab: orthPath("p_ab", "reg_a", "reg_b"),
      p_ac: orthPath("p_ac", "reg_a", "reg_c"),
    },
    constraints
  );
}

describe("4-Pass Solver — topological AlignConstraint (Milestone-23 §2)", () => {
  for (const direction of ["TB", "LR"] as const) {
    for (const mode of ["center", "start", "end"] as const) {
      it(`snaps reg_b to reg_a (axis x, mode "${mode}") in a topological ${direction} field — Finding A`, () => {
        const solved = solve(findingAScene(direction, mode));
        const a = boxOf(solved, "reg_a");
        const b = boxOf(solved, "reg_b");

        if (mode === "start") {
          expect(b.x).toBeCloseTo(a.x, 2);
        } else if (mode === "end") {
          expect(b.x + b.width).toBeCloseTo(a.x + a.width, 2);
        } else {
          expect(center(b, "x")).toBeCloseTo(center(a, "x"), 2);
        }

        // The align genuinely moved `reg_b` relative to the no-align solve.
        const noAlign = solve(findingAScene(direction, mode, false));
        expect(boxOf(noAlign, "reg_b").x).not.toBeCloseTo(b.x, 2);
      });
    }
  }

  it("snaps authoritatively and surfaces REGION_OVERLAP when the placement overlaps a sibling", () => {
    const solved = solve(findingAScene("TB", "center"));
    expect(center(boxOf(solved, "reg_b"), "x")).toBeCloseTo(
      center(boxOf(solved, "reg_a"), "x"),
      2
    );
    // `reg_b` collapses onto the `reg_a` column and now overlaps `reg_c`; the
    // explicit `AlignConstraint` is honored (never silently dropped) and the
    // diagnostic warns naturally.
    expect(
      solved.warnings.some(
        (w) =>
          w.code === "REGION_OVERLAP" &&
          w.entityIds.includes("reg_b") &&
          w.entityIds.includes("reg_c")
      )
    ).toBe(true);
  });

  it("tracks the aligned host for a mounted port (SHORT_SEGMENT-free, warnings: [])", () => {
    const solved = solve(
      scene(
        rootField("TB"),
        {
          reg_h1: paramRegion("reg_h1", 120, 50),
          reg_h2: paramRegion("reg_h2", 120, 50),
          port_h1: paramRegion("port_h1", 12, 12, {
            semanticRole: "entity.accent",
          }),
          port_h2: paramRegion("port_h2", 12, 12, {
            semanticRole: "entity.accent",
          }),
        },
        { p_h: orthPath("p_h", "reg_h1", "reg_h2") },
        [
          {
            id: "m_h1",
            type: "mount",
            entityId: "port_h1",
            parentRegionId: "reg_h1",
            position: "right",
            at: 0.5,
          },
          {
            id: "m_h2",
            type: "mount",
            entityId: "port_h2",
            parentRegionId: "reg_h2",
            position: "right",
            at: 0.5,
          },
          {
            id: "cst_align",
            type: "align",
            entityIds: ["reg_h1", "reg_h2"],
            axis: "x",
            mode: "center",
          },
        ]
      )
    );

    const h1 = boxOf(solved, "reg_h1");
    const h2 = boxOf(solved, "reg_h2");
    expect(center(h2, "x")).toBeCloseTo(center(h1, "x"), 2);

    // `evaluateFieldMounts` runs after the align, so each port stays centered on
    // its (now aligned) host's right edge.
    expect(center(boxOf(solved, "port_h1"), "x")).toBeCloseTo(
      h1.x + h1.width,
      2
    );
    expect(center(boxOf(solved, "port_h2"), "x")).toBeCloseTo(
      h2.x + h2.width,
      2
    );
    expect(solved.warnings).toEqual([]);
  });

  it("aligns a child inside a `free` container and re-wraps the container (REGION_OVERLAP-free)", () => {
    const build = (withAlign: boolean): UniversalDiagramSceneGraph => {
      const constraints: SpatialConstraint[] = [
        {
          id: "contain_zone",
          type: "contain",
          parentRegionId: "zone",
          childIds: ["c1", "c2"],
          layout: "free",
          align: "start",
          paddingToken: "space.lg",
          gapToken: "space.md",
        },
      ];
      if (withAlign) {
        constraints.push({
          id: "cst_align",
          type: "align",
          entityIds: ["c1", "c2"],
          axis: "x",
          mode: "start",
        });
      }
      return scene(
        rootField("TB"),
        {
          zone: zoneRegion("zone"),
          c1: paramRegion("c1", 80, 50),
          c2: paramRegion("c2", 160, 50),
        },
        { p_c: orthPath("p_c", "c1", "c2") },
        constraints
      );
    };

    const noAlign = solve(build(false));
    const solved = solve(build(true));
    const c1 = boxOf(solved, "c1");
    const c2 = boxOf(solved, "c2");
    const zone = boxOf(solved, "zone");

    // The child snaps to `entityIds[0]` …
    expect(c2.x).toBeCloseTo(c1.x, 2);
    // … and `wrapFreeGroupContainers` re-derives the wrapper around the moved
    // child (its left edge shifted right relative to the no-align solve).
    expect(zone.x).not.toBeCloseTo(boxOf(noAlign, "zone").x, 2);
    expect(zone.x).toBeLessThanOrEqual(Math.min(c1.x, c2.x) + 0.01);
    expect(zone.x + zone.width).toBeGreaterThanOrEqual(
      Math.max(c1.x + c1.width, c2.x + c2.width) - 0.01
    );
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toEqual(
      []
    );
  });

  it("honors `intervalLockedAxes` and never overwrites an interval-owned axis (Guardrail #2)", () => {
    const build = (withAlign: boolean): UniversalDiagramSceneGraph => {
      const constraints: SpatialConstraint[] = [
        {
          id: "iv_bar",
          type: "interval",
          targetRegionId: "bar",
          axis: "x",
          startRefId: "reg_b",
          endRefId: "reg_c",
          thickness: 8,
        },
      ];
      if (withAlign) {
        constraints.push({
          id: "cst_align",
          type: "align",
          entityIds: ["reg_b", "bar"],
          axis: "x",
          mode: "center",
        });
      }
      return scene(
        rootField("TB"),
        {
          reg_a: paramRegion("reg_a", 120, 50),
          reg_b: paramRegion("reg_b", 120, 50),
          reg_c: paramRegion("reg_c", 120, 50),
          bar: derivedRegion("bar", "iv_bar"),
        },
        {
          p_ab: orthPath("p_ab", "reg_a", "reg_b"),
          p_ac: orthPath("p_ac", "reg_a", "reg_c"),
        },
        constraints
      );
    };

    const noAlign = solve(build(false));
    const solved = solve(build(true));

    // The interval-derived x-span is byte-for-byte unchanged by the align.
    expect(boxOf(solved, "bar").x).toBeCloseTo(boxOf(noAlign, "bar").x, 2);
    expect(boxOf(solved, "bar").width).toBeCloseTo(
      boxOf(noAlign, "bar").width,
      2
    );
    // It stays at the interval midpoint, not at the `entityIds[0]` anchor center.
    expect(center(boxOf(solved, "bar"), "x")).not.toBeCloseTo(
      center(boxOf(solved, "reg_b"), "x"),
      2
    );
  });

  it("skips `nonFreeContainedRegionIds` — contained children are not movable", () => {
    const solved = solve(
      scene(
        rootField("TB"),
        {
          ext: paramRegion("ext", 100, 50),
          boxc: zoneRegion("boxc"),
          c1: paramRegion("c1", 100, 40),
          c2: paramRegion("c2", 100, 40),
        },
        {},
        [
          {
            id: "contain_box",
            type: "contain",
            parentRegionId: "boxc",
            childIds: ["c1", "c2"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.lg",
            gapToken: "space.md",
          },
          {
            id: "cst_align",
            type: "align",
            entityIds: ["ext", "c1", "c2"],
            axis: "x",
            mode: "center",
          },
        ]
      )
    );

    // `c1`/`c2` stay centered inside their `stack_v` host, never snapped to `ext`.
    expect(center(boxOf(solved, "c1"), "x")).toBeCloseTo(
      center(boxOf(solved, "c2"), "x"),
      2
    );
    expect(center(boxOf(solved, "c1"), "x")).not.toBeCloseTo(
      center(boxOf(solved, "ext"), "x"),
      2
    );
    expect(solved.warnings).toEqual([]);
  });

  it("is byte-identical across repeated solves", () => {
    const a = solve(findingAScene("TB", "center"));
    const b = solve(findingAScene("TB", "center"));
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
});
