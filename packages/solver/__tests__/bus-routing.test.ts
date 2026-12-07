import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph, type LayoutWarning } from "@udsg/solver";

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function paramRegion(
  id: string,
  width: number,
  height: number,
  semanticRole = "entity.primary",
  zIndex = 10
): Region {
  return {
    id,
    kind: "region",
    zIndex,
    semanticRole,
    fieldId: "field_root",
    clipChildren: false,
    definition: { mode: "parametric", shape: "rectangle", width, height },
  };
}

function cartesianField(): UniversalDiagramSceneGraph["entities"]["fields"] {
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

function syncPath(
  id: string,
  from: string,
  to: string,
  startPort: string,
  endPort: string,
  startT?: number
): UniversalDiagramSceneGraph["entities"]["paths"][string] {
  return {
    id,
    kind: "path",
    zIndex: 5,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "orthogonal",
    start: {
      targetIds: [from],
      port: startPort as "bottom" | "top" | "left" | "right",
      ...(startT !== undefined ? { t: startT } : {}),
    },
    end: {
      targetIds: [to],
      port: endPort as "bottom" | "top" | "left" | "right",
    },
    startMarker: "none",
    endMarker: "arrow_filled",
  };
}

function distribute(
  id: string,
  entityIds: string[],
  axis: "x" | "y",
  gapToken = "space.xxl"
): SpatialConstraint {
  return { id, type: "distribute", entityIds, axis, monotonic: true, gapToken };
}

function offset(
  id: string,
  entityId: string,
  referenceEntityId: string,
  dx: number,
  dy: number
): SpatialConstraint {
  return { id, type: "offset", entityId, referenceEntityId, delta: { dx, dy } };
}

function buildScene(
  regions: Record<string, Region>,
  paths: UniversalDiagramSceneGraph["entities"]["paths"],
  constraints: SpatialConstraint[]
): UniversalDiagramSceneGraph {
  const scene: UniversalDiagramSceneGraph = {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: { fields: cartesianField(), regions, paths, glyphs: {} },
    operators: { booleans: [], constraints },
  };
  assertValidSceneGraph(scene);
  return scene;
}

const codes = (warnings: readonly LayoutWarning[]): string[] =>
  warnings.map((w) => w.code);

describe("4-Pass Solver — Shared-Trunk Orthogonal Bus Routing (Milestone-15 §3)", () => {
  it("unifies a 1-to-3 TB fan-out into one trunk with a midpoint crossbar", () => {
    const scene = buildScene(
      {
        reg_p: paramRegion("reg_p", 120, 50),
        reg_c1: paramRegion("reg_c1", 100, 50),
        reg_c2: paramRegion("reg_c2", 100, 50),
        reg_c3: paramRegion("reg_c3", 100, 50),
      },
      {
        path_p_c1: syncPath("path_p_c1", "reg_p", "reg_c1", "bottom", "top"),
        path_p_c2: syncPath("path_p_c2", "reg_p", "reg_c2", "bottom", "top"),
        path_p_c3: syncPath("path_p_c3", "reg_p", "reg_c3", "bottom", "top"),
      },
      [
        distribute("dx", ["reg_c1", "reg_c2", "reg_c3"], "x"),
        distribute("dy1", ["reg_p", "reg_c1"], "y"),
        distribute("dy2", ["reg_p", "reg_c2"], "y"),
        distribute("dy3", ["reg_p", "reg_c3"], "y"),
      ]
    );

    const solved = solveSceneGraph(scene, createResolver());
    const parent = solved.regions.reg_p!.bounds;
    const paths = ["path_p_c1", "path_p_c2", "path_p_c3"].map(
      (id) => solved.paths[id]!
    );

    // All three share an identical trunk stem from the parent's bottom face.
    for (const p of paths) {
      expect(p.points[0]!.x).toBeCloseTo(parent.x + parent.width / 2, 6);
      expect(p.points[0]!.y).toBeCloseTo(parent.y + parent.height, 6);
      expect(p.points[1]!.x).toBeCloseTo(p.points[0]!.x, 6);
    }
    expect(paths[1]!.points[1]!.y).toBeCloseTo(paths[0]!.points[1]!.y, 6);
    expect(paths[2]!.points[1]!.y).toBeCloseTo(paths[0]!.points[1]!.y, 6);

    // No dividers -> the crossbar bisects the full corridor.
    const minChildTop = Math.min(
      ...["reg_c1", "reg_c2", "reg_c3"].map(
        (id) => solved.regions[id]!.bounds.y
      )
    );
    expect(paths[0]!.points[1]!.y).toBeCloseTo(
      (parent.y + parent.height + minChildTop) / 2,
      6
    );

    expect(solved.warnings).toEqual([]);
  });

  it("bisects the larger sub-corridor across a single zone.lane divider (and ties toward the child side)", () => {
    const build = (laneDy: number) =>
      buildScene(
        {
          reg_p: paramRegion("reg_p", 120, 120),
          reg_c1: paramRegion("reg_c1", 100, 50),
          reg_c2: paramRegion("reg_c2", 100, 50),
          reg_lane: paramRegion("reg_lane", 260, 80, "zone.lane", 1),
        },
        {
          path_p_c1: syncPath("path_p_c1", "reg_p", "reg_c1", "bottom", "top"),
          path_p_c2: syncPath("path_p_c2", "reg_p", "reg_c2", "bottom", "top"),
        },
        [
          distribute("dx", ["reg_c1", "reg_c2"], "x"),
          distribute("dy1", ["reg_p", "reg_c1"], "y"),
          distribute("dy2", ["reg_p", "reg_c2"], "y"),
          offset("lane", "reg_lane", "reg_p", 0, laneDy),
        ]
      );

    // Divider low in the corridor -> the child-side (larger) sub-corridor wins.
    const larger = solveSceneGraph(build(48), createResolver());
    const lane = larger.regions.reg_lane!.bounds;
    const parent = larger.regions.reg_p!.bounds;
    const childTop = larger.regions.reg_c1!.bounds.y;
    const divider = lane.y + lane.height;
    expect(divider).toBeGreaterThan(parent.y + parent.height);
    expect(divider).toBeLessThan(childTop);
    const busCoord = larger.paths.path_p_c1!.points[1]!.y;
    expect(busCoord).toBeGreaterThan(divider);
    expect(busCoord).toBeCloseTo((divider + childTop) / 2, 6);
    expect(codes(larger.warnings)).not.toContain("SEGMENT_ON_BORDER");
    expect(codes(larger.warnings)).not.toContain("PATH_COLLINEAR_OVERLAP");

    // Symmetric slack (equal rooms) -> tie toward the PARENT side so the end
    // segment (the arrow run into the target) stays long.
    const symmetric = solveSceneGraph(build(64), createResolver());
    const lane2 = symmetric.regions.reg_lane!.bounds;
    const divider2 = lane2.y + lane2.height;
    const parent2 = symmetric.regions.reg_p!.bounds;
    const childTop2 = symmetric.regions.reg_c1!.bounds.y;
    const mid = (parent2.y + parent2.height + childTop2) / 2;
    expect(divider2).toBeCloseTo(mid, 6);
    const busCoord2 = symmetric.paths.path_p_c1!.points[1]!.y;
    expect(busCoord2).toBeLessThan(divider2);
    expect(busCoord2).toBeCloseTo((parent2.y + parent2.height + divider2) / 2, 6);
    // The end segment is longer than the parent stub.
    expect(childTop2 - busCoord2).toBeGreaterThan(busCoord2 - (parent2.y + parent2.height));
  });

  it("unifies an LR fan-out across a vertical zone.lane divider", () => {
    const scene = buildScene(
      {
        reg_p: paramRegion("reg_p", 120, 120),
        reg_c1: paramRegion("reg_c1", 50, 100),
        reg_c2: paramRegion("reg_c2", 50, 100),
        reg_lane: paramRegion("reg_lane", 80, 260, "zone.lane", 1),
      },
      {
        path_p_c1: syncPath("path_p_c1", "reg_p", "reg_c1", "right", "left"),
        path_p_c2: syncPath("path_p_c2", "reg_p", "reg_c2", "right", "left"),
      },
      [
        distribute("dy", ["reg_c1", "reg_c2"], "y"),
        distribute("dx1", ["reg_p", "reg_c1"], "x"),
        distribute("dx2", ["reg_p", "reg_c2"], "x"),
        offset("lane", "reg_lane", "reg_p", 48, 0),
      ]
    );

    const solved = solveSceneGraph(scene, createResolver());
    const parent = solved.regions.reg_p!.bounds;
    const lane = solved.regions.reg_lane!.bounds;
    const childLeft = solved.regions.reg_c1!.bounds.x;
    const divider = lane.x + lane.width;
    expect(divider).toBeGreaterThan(parent.x + parent.width);
    expect(divider).toBeLessThan(childLeft);
    const busX = solved.paths.path_p_c1!.points[1]!.x;
    expect(busX).toBeCloseTo((divider + childLeft) / 2, 6);
    expect(codes(solved.warnings)).not.toContain("SEGMENT_ON_BORDER");
    expect(codes(solved.warnings)).not.toContain("PATH_COLLINEAR_OVERLAP");
  });

  it("falls back to [0.2, 0.8] re-spread when the trunk is obstructed", () => {
    const scene = buildScene(
      {
        reg_p: paramRegion("reg_p", 120, 50),
        reg_c1: paramRegion("reg_c1", 100, 50),
        reg_c2: paramRegion("reg_c2", 100, 50),
        reg_block: paramRegion("reg_block", 60, 30, "entity.secondary", 5),
      },
      {
        path_p_c1: syncPath("path_p_c1", "reg_p", "reg_c1", "bottom", "top"),
        path_p_c2: syncPath("path_p_c2", "reg_p", "reg_c2", "bottom", "top"),
      },
      [
        distribute("dx", ["reg_c1", "reg_c2"], "x"),
        distribute("dy1", ["reg_p", "reg_c1"], "y"),
        distribute("dy2", ["reg_p", "reg_c2"], "y"),
        offset("block", "reg_block", "reg_p", 30, 60),
      ]
    );

    const solved = solveSceneGraph(scene, createResolver());
    const startX = ["path_p_c1", "path_p_c2"].map(
      (id) => solved.paths[id]!.points[0]!.x
    );
    // Per-edge stems restored: distinct start slots, no unified trunk.
    expect(Math.abs(startX[0]! - startX[1]!)).toBeGreaterThan(1);
    expect(codes(solved.warnings)).not.toContain("PATH_COLLINEAR_OVERLAP");
  });

  it("keeps the group ineligible when another orthogonal path shares the face", () => {
    const scene = buildScene(
      {
        reg_p: paramRegion("reg_p", 120, 50),
        reg_c1: paramRegion("reg_c1", 100, 50),
        reg_c2: paramRegion("reg_c2", 100, 50),
        reg_x: paramRegion("reg_x", 100, 50),
      },
      {
        path_p_c1: syncPath("path_p_c1", "reg_p", "reg_c1", "bottom", "top"),
        path_p_c2: syncPath("path_p_c2", "reg_p", "reg_c2", "bottom", "top"),
        path_p_x: syncPath("path_p_x", "reg_p", "reg_x", "bottom", "right"),
      },
      [
        distribute("dx", ["reg_c1", "reg_c2", "reg_x"], "x"),
        distribute("dy1", ["reg_p", "reg_c1"], "y"),
        distribute("dy2", ["reg_p", "reg_c2"], "y"),
        distribute("dyx", ["reg_p", "reg_x"], "y"),
      ]
    );

    const solved = solveSceneGraph(scene, createResolver());
    const startX = ["path_p_c1", "path_p_c2"].map(
      (id) => solved.paths[id]!.points[0]!.x
    );
    expect(Math.abs(startX[0]! - startX[1]!)).toBeGreaterThan(1);
  });

  it("keeps the group ineligible for an explicit start.t sibling or a forward gap < 48px", () => {
    const withT = buildScene(
      {
        reg_p: paramRegion("reg_p", 120, 50),
        reg_c1: paramRegion("reg_c1", 100, 50),
        reg_c2: paramRegion("reg_c2", 100, 50),
      },
      {
        path_p_c1: syncPath("path_p_c1", "reg_p", "reg_c1", "bottom", "top", 0.3),
        path_p_c2: syncPath("path_p_c2", "reg_p", "reg_c2", "bottom", "top"),
      },
      [
        distribute("dx", ["reg_c1", "reg_c2"], "x"),
        distribute("dy1", ["reg_p", "reg_c1"], "y"),
        distribute("dy2", ["reg_p", "reg_c2"], "y"),
      ]
    );
    const solvedT = solveSceneGraph(withT, createResolver());
    const startXT = ["path_p_c1", "path_p_c2"].map(
      (id) => solvedT.paths[id]!.points[0]!.x
    );
    expect(Math.abs(startXT[0]! - startXT[1]!)).toBeGreaterThan(1);

    const shortGap = buildScene(
      {
        reg_p: paramRegion("reg_p", 120, 50),
        reg_c1: paramRegion("reg_c1", 100, 50),
        reg_c2: paramRegion("reg_c2", 100, 50),
      },
      {
        path_p_c1: syncPath("path_p_c1", "reg_p", "reg_c1", "bottom", "top"),
        path_p_c2: syncPath("path_p_c2", "reg_p", "reg_c2", "bottom", "top"),
      },
      [
        distribute("dx", ["reg_c1", "reg_c2"], "x"),
        distribute("dy1", ["reg_p", "reg_c1"], "y", "space.xl"),
        distribute("dy2", ["reg_p", "reg_c2"], "y", "space.xl"),
      ]
    );
    const solvedShort = solveSceneGraph(shortGap, createResolver());
    const startXS = ["path_p_c1", "path_p_c2"].map(
      (id) => solvedShort.paths[id]!.points[0]!.x
    );
    expect(Math.abs(startXS[0]! - startXS[1]!)).toBeGreaterThan(1);
  });

  it("suppresses same-group (0,0)/(1,1) overlaps but keeps cross-group overlaps strict", () => {
    const busScene = buildScene(
      {
        reg_p: paramRegion("reg_p", 120, 50),
        reg_c1: paramRegion("reg_c1", 100, 50),
        reg_c2: paramRegion("reg_c2", 100, 50),
      },
      {
        path_p_c1: syncPath("path_p_c1", "reg_p", "reg_c1", "bottom", "top"),
        path_p_c2: syncPath("path_p_c2", "reg_p", "reg_c2", "bottom", "top"),
      },
      [
        distribute("dx", ["reg_c1", "reg_c2"], "x"),
        distribute("dy1", ["reg_p", "reg_c1"], "y"),
        distribute("dy2", ["reg_p", "reg_c2"], "y"),
      ]
    );
    expect(
      codes(solveSceneGraph(busScene, createResolver()).warnings)
    ).not.toContain("PATH_COLLINEAR_OVERLAP");

    const crossGroup = buildScene(
      {
        pA: paramRegion("pA", 120, 50),
        pB: paramRegion("pB", 120, 50),
        c1: paramRegion("c1", 80, 50),
        c2: paramRegion("c2", 80, 50),
        c3: paramRegion("c3", 80, 50),
        c4: paramRegion("c4", 80, 50),
      },
      {
        a1: syncPath("a1", "pA", "c1", "bottom", "top"),
        a2: syncPath("a2", "pA", "c2", "bottom", "top"),
        b1: syncPath("b1", "pB", "c3", "bottom", "top"),
        b2: syncPath("b2", "pB", "c4", "bottom", "top"),
      },
      [
        distribute("px", ["pA", "pB"], "x"),
        distribute("c12", ["c1", "c2"], "x"),
        distribute("c34", ["c3", "c4"], "x"),
        distribute("y1", ["pA", "c1"], "y"),
        distribute("y2", ["pA", "c2"], "y"),
        distribute("y3", ["pB", "c3"], "y"),
        distribute("y4", ["pB", "c4"], "y"),
      ]
    );
    expect(
      codes(solveSceneGraph(crossGroup, createResolver()).warnings)
    ).toContain("PATH_COLLINEAR_OVERLAP");
  });
});
