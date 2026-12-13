import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type AnchorConstraint,
  type Path,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { compileMacro } from "@udsg/compiler";
import {
  boxesOverlap,
  countPolylineBends,
  solveSceneGraph,
  type BoundingBox,
  type LayoutWarning,
  type SolvedSceneGraph,
} from "@udsg/solver";

const EXAMPLES_DIR = resolve(import.meta.dirname, "../../../examples");

function createResolver(
  themeId = "blueprint-light"
): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary(themeId));
}

// ============================================================================
// SCENE BUILDERS
// ============================================================================

function paramRegion(
  id: string,
  semanticRole: string,
  width: number,
  height: number,
  zIndex = 1
): Region {
  return {
    id,
    kind: "region",
    zIndex,
    semanticRole,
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

interface LabelSceneOptions {
  blockDelta: { dx: number; dy: number };
  anchorOffset?: { dx: number; dy: number };
  /** semanticRole of the offset blocker Region (default `entity.secondary`). */
  blockRole?: string;
}

/**
 * `reg_a` -> `reg_b` horizontal connector with an edge label; `reg_block` is a
 * non-lane Region offset above the connector's midpoint so the legacy label position
 * overlaps it unless the §2 avoidance search runs.
 */
function buildLabelScene(
  options: LabelSceneOptions
): UniversalDiagramSceneGraph {
  const constraints: SpatialConstraint[] = [
    {
      id: "cst_dist_x",
      type: "distribute",
      entityIds: ["reg_a", "reg_b"],
      axis: "x",
      monotonic: true,
      gapToken: "space.xl",
    },
    {
      id: "cst_off_block",
      type: "offset",
      entityId: "reg_block",
      referenceEntityId: "reg_a",
      delta: { ...options.blockDelta },
    },
    {
      id: "cst_anchor_lbl",
      type: "anchor",
      entityId: "glyph_lbl",
      targetId: "path_ab",
      position: 0.5,
      ...(options.anchorOffset ? { offset: { ...options.anchorOffset } } : {}),
    },
  ];

  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_a: paramRegion("reg_a", "entity.primary", 120, 60),
        reg_b: paramRegion("reg_b", "entity.primary", 120, 60),
        reg_block: paramRegion(
          "reg_block",
          options.blockRole ?? "entity.secondary",
          300,
          18
        ),
      },
      paths: {
        path_ab: {
          id: "path_ab",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "orthogonal",
          start: { targetIds: ["reg_a"] },
          end: { targetIds: ["reg_b"] },
          startMarker: "none",
          endMarker: "arrow_filled",
        },
      },
      glyphs: {
        glyph_lbl: {
          id: "glyph_lbl",
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.edge",
          fieldId: "field_root",
          content: { contentType: "text", text: "blocked", align: "center" },
        },
      },
    },
    operators: { booleans: [], constraints },
  };
}

function buildLaneMacroScene(): UniversalDiagramSceneGraph {
  return compileMacro({
    macro: "flowchart",
    direction: "LR",
    lanes: [
      { id: "web", label: "Web Client" },
      { id: "worker", label: "Async Worker Pool" },
    ],
    nodes: [
      { id: "start", label: "Start Order", laneId: "web", column: 0 },
      { id: "enqueue", label: "Enqueue Job", laneId: "worker", column: 0 },
      { id: "confirm", label: "Confirm Order", laneId: "web", column: 1 },
      { id: "commit", label: "Commit Ledger", laneId: "worker", column: 1 },
    ],
    edges: [
      { from: "start", to: "enqueue", label: "dispatch" },
      { from: "enqueue", to: "commit" },
      { from: "commit", to: "confirm", label: "done", kind: "async" },
      { from: "confirm", to: "start", label: "loop", kind: "async" },
    ],
  });
}

function buildWallScene(wallDelta: { dx: number; dy: number }): {
  graph: UniversalDiagramSceneGraph;
  path: Path;
} {
  const path: Path = {
    id: "path_border",
    kind: "path",
    zIndex: 3,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "linear",
    start: { targetIds: ["reg_a"], t: 0.5 },
    end: { targetIds: ["reg_b"], t: 0.5 },
    waypoints: [
      { x: 100, y: 32 },
      { x: 184, y: 32 },
    ],
    startMarker: "none",
    endMarker: "arrow_filled",
  };

  const graph: UniversalDiagramSceneGraph = {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_a: paramRegion("reg_a", "entity.primary", 120, 60),
        reg_b: paramRegion("reg_b", "entity.primary", 120, 60),
        reg_wall: paramRegion("reg_wall", "entity.secondary", 300, 38),
      },
      paths: { path_border: path },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        {
          id: "cst_dist_x",
          type: "distribute",
          entityIds: ["reg_a", "reg_b"],
          axis: "x",
          monotonic: true,
          gapToken: "space.xl",
        },
        {
          id: "cst_off_wall",
          type: "offset",
          entityId: "reg_wall",
          referenceEntityId: "reg_a",
          delta: { ...wallDelta },
        },
      ],
    },
  };

  return { graph, path };
}

function buildCollinearScene(includeDuplicate: boolean): UniversalDiagramSceneGraph {
  const paths: Record<string, Path> = {
    path_ab: {
      id: "path_ab",
      kind: "path",
      zIndex: 3,
      semanticRole: "connector.sync",
      fieldId: "field_root",
      curveType: "orthogonal",
      start: { targetIds: ["reg_a"], t: 0.5 },
      end: { targetIds: ["reg_b"], t: 0.5 },
      startMarker: "none",
      endMarker: "arrow_filled",
    },
  };

  if (includeDuplicate) {
    paths.path_dup = {
      id: "path_dup",
      kind: "path",
      zIndex: 3,
      semanticRole: "connector.sync",
      fieldId: "field_root",
      curveType: "linear",
      start: { targetIds: ["reg_a"], t: 0.5 },
      end: { targetIds: ["reg_b"], t: 0.5 },
      startMarker: "none",
      endMarker: "arrow_filled",
    };
  }

  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_a: paramRegion("reg_a", "entity.primary", 120, 60),
        reg_b: paramRegion("reg_b", "entity.primary", 120, 60),
      },
      paths,
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        {
          id: "cst_dist_x",
          type: "distribute",
          entityIds: ["reg_a", "reg_b"],
          axis: "x",
          monotonic: true,
          gapToken: "space.xl",
        },
      ],
    },
  };
}

/**
 * Two orthogonal connectors forced into a clean interior X-crossing via explicit
 * waypoints: `path_1` runs a vertical channel at `x = 200` (y `92..250`), `path_2`
 * a horizontal channel at `y = 200` (x `100..392`).
 */
function buildCrossingScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_a: paramRegion("reg_a", "entity.primary", 120, 60),
        reg_b: paramRegion("reg_b", "entity.primary", 120, 60),
        reg_c: paramRegion("reg_c", "entity.primary", 120, 60),
        reg_d: paramRegion("reg_d", "entity.primary", 120, 60),
      },
      paths: {
        path_1: {
          id: "path_1",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "orthogonal",
          start: { targetIds: ["reg_a"] },
          end: { targetIds: ["reg_b"] },
          waypoints: [
            { x: 200, y: 92 },
            { x: 200, y: 250 },
          ],
          startMarker: "none",
          endMarker: "arrow_filled",
        },
        path_2: {
          id: "path_2",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "orthogonal",
          start: { targetIds: ["reg_c"] },
          end: { targetIds: ["reg_d"] },
          waypoints: [{ x: 100, y: 200 }],
          startMarker: "none",
          endMarker: "arrow_filled",
        },
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        {
          id: "cst_off_b",
          type: "offset",
          entityId: "reg_b",
          referenceEntityId: "reg_a",
          delta: { dx: 300, dy: 300 },
        },
        {
          id: "cst_off_c",
          type: "offset",
          entityId: "reg_c",
          referenceEntityId: "reg_a",
          delta: { dx: 0, dy: 300 },
        },
        {
          id: "cst_off_d",
          type: "offset",
          entityId: "reg_d",
          referenceEntityId: "reg_a",
          delta: { dx: 300, dy: 0 },
        },
      ],
    },
  };
}

/**
 * Two straight connectors sharing an exact node endpoint (both pinned to `reg_a`'s
 * bottom-center) that then fan out to distinct targets — a shared endpoint, not a
 * crossing.
 */
function buildSharedEndpointScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_a: paramRegion("reg_a", "entity.primary", 120, 60),
        reg_b: paramRegion("reg_b", "entity.primary", 120, 60),
        reg_c: paramRegion("reg_c", "entity.primary", 120, 60),
      },
      paths: {
        path_ab: {
          id: "path_ab",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "linear",
          start: { targetIds: ["reg_a"], port: "bottom", t: 0.5 },
          end: { targetIds: ["reg_b"], port: "top", t: 0.5 },
          startMarker: "none",
          endMarker: "arrow_filled",
        },
        path_ac: {
          id: "path_ac",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "linear",
          start: { targetIds: ["reg_a"], port: "bottom", t: 0.5 },
          end: { targetIds: ["reg_c"], port: "top", t: 0.5 },
          startMarker: "none",
          endMarker: "arrow_filled",
        },
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        {
          id: "cst_off_b",
          type: "offset",
          entityId: "reg_b",
          referenceEntityId: "reg_a",
          delta: { dx: 260, dy: 260 },
        },
        {
          id: "cst_off_c",
          type: "offset",
          entityId: "reg_c",
          referenceEntityId: "reg_a",
          delta: { dx: -260, dy: 260 },
        },
      ],
    },
  };
}

// ============================================================================
// TEST HELPERS
// ============================================================================

function pathMidPoint(solved: SolvedSceneGraph, pathId: string): {
  x: number;
  y: number;
} {
  const path = solved.paths[pathId]!;
  const first = path.points[0]!;
  const last = path.points[path.points.length - 1]!;
  return { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
}

function legacyHorizontalLabelBox(
  solved: SolvedSceneGraph,
  pathId: string,
  glyphId: string
): BoundingBox {
  const path = solved.paths[pathId]!;
  const glyph = solved.glyphs[glyphId]!;
  const clearance = Math.ceil((path.style.strokeWidth ?? 1.5) / 2) + 4;
  const mid = pathMidPoint(solved, pathId);
  return {
    x: mid.x - glyph.bounds.width / 2,
    y: mid.y - glyph.bounds.height - clearance,
    width: glyph.bounds.width,
    height: glyph.bounds.height,
  };
}

function legacyVerticalLabelBox(
  solved: SolvedSceneGraph,
  pathId: string,
  glyphId: string
): BoundingBox {
  const path = solved.paths[pathId]!;
  const glyph = solved.glyphs[glyphId]!;
  const clearance = Math.ceil((path.style.strokeWidth ?? 1.5) / 2) + 4;
  const mid = pathMidPoint(solved, pathId);
  return {
    x: mid.x + clearance + 4,
    y: mid.y - glyph.bounds.height / 2,
    width: glyph.bounds.width,
    height: glyph.bounds.height,
  };
}

function straddlesLaneDivider(
  box: BoundingBox,
  lane: BoundingBox,
  eps = 0.5
): boolean {
  const lines = [
    { horizontal: true, coord: lane.y, lo: lane.x, hi: lane.x + lane.width },
    {
      horizontal: true,
      coord: lane.y + lane.height,
      lo: lane.x,
      hi: lane.x + lane.width,
    },
    { horizontal: false, coord: lane.x, lo: lane.y, hi: lane.y + lane.height },
    {
      horizontal: false,
      coord: lane.x + lane.width,
      lo: lane.y,
      hi: lane.y + lane.height,
    },
  ];

  for (const line of lines) {
    if (line.horizontal) {
      if (box.x >= line.hi - 1e-6 || box.x + box.width <= line.lo + 1e-6) {
        continue;
      }
      if (box.y + eps < line.coord && line.coord < box.y + box.height - eps) {
        return true;
      }
    } else {
      if (box.y >= line.hi - 1e-6 || box.y + box.height <= line.lo + 1e-6) {
        continue;
      }
      if (box.x + eps < line.coord && line.coord < box.x + box.width - eps) {
        return true;
      }
    }
  }

  return false;
}

function warningsFor(
  warnings: readonly LayoutWarning[],
  code: LayoutWarning["code"]
): LayoutWarning[] {
  return warnings.filter((warning) => warning.code === code);
}

// ============================================================================
// TESTS
// ============================================================================

describe("4-Pass Solver — Edge-Label Avoidance & Layout Diagnostics (Milestone-10 §2/§3)", () => {
  it("shifts an overlapping edge label to the lowest-displacement collision-free placement", () => {
    const graph = buildLabelScene({ blockDelta: { dx: 0, dy: 2 } });
    assertValidSceneGraph(graph);

    const solved = solveSceneGraph(graph, createResolver());
    const label = solved.glyphs.glyph_lbl!;
    const block = solved.regions.reg_block!;

    // Legacy default placement would overlap the blocker Region
    const legacy = legacyHorizontalLabelBox(solved, "path_ab", "glyph_lbl");
    expect(boxesOverlap(legacy, block.bounds)).toBe(true);

    // Avoidance moved the label clear of the blocker
    expect(boxesOverlap(label.bounds, block.bounds)).toBe(false);

    // Lowest-displacement candidate = centered below the (horizontal) connector by space.xs
    const pathMid = pathMidPoint(solved, "path_ab");
    expect(label.bounds.y).toBeCloseTo(pathMid.y + 4, 2);
    expect(label.bounds.x + label.bounds.width / 2).toBeCloseTo(pathMid.x, 2);

    // Resolved placement is warning-free and exposes ports/bends
    expect(warningsFor(solved.warnings, "LABEL_OVERLAP")).toEqual([]);
    expect(warningsFor(solved.warnings, "LABEL_ON_HAIRLINE")).toEqual([]);
    expect(solved.paths.path_ab!.startPort).toBe("right");
    expect(solved.paths.path_ab!.endPort).toBe("left");
    expect(solved.paths.path_ab!.bendCount).toBe(0);

    // Deterministic across repeated runs (including warnings)
    const rerun = solveSceneGraph(graph, createResolver());
    expect(JSON.stringify(rerun)).toBe(JSON.stringify(solved));
  });

  it("slides a zone.lane edge label off a flush swimlane divider hairline", () => {
    const graph = buildLaneMacroScene();
    assertValidSceneGraph(graph);

    const solved = solveSceneGraph(graph, createResolver());
    const label = solved.glyphs.glyph_edge_start_to_enqueue!;
    const laneWeb = solved.regions.reg_lane_web!.bounds;
    const laneWorker = solved.regions.reg_lane_worker!.bounds;

    // Legacy vertical-run placement straddled the flush lane boundary
    const legacy = legacyVerticalLabelBox(
      solved,
      "path_start_to_enqueue",
      "glyph_edge_start_to_enqueue"
    );
    expect(
      straddlesLaneDivider(legacy, laneWeb) ||
        straddlesLaneDivider(legacy, laneWorker)
    ).toBe(true);

    // Avoidance slid the label along the path into the upper lane, clear of the hairline
    expect(straddlesLaneDivider(label.bounds, laneWeb)).toBe(false);
    expect(straddlesLaneDivider(label.bounds, laneWorker)).toBe(false);
    expect(label.bounds.y).not.toBeCloseTo(legacy.y, 2);
    expect(warningsFor(solved.warnings, "LABEL_ON_HAIRLINE")).toEqual([]);

    // Sliding is fully deterministic across repeated solves
    const rerun = solveSceneGraph(graph, createResolver());
    expect(rerun.glyphs.glyph_edge_start_to_enqueue!.bounds).toEqual(
      label.bounds
    );
    expect(rerun.warnings).toEqual(solved.warnings);

    // No path-anchored label in a flush swimlane layout straddles a divider
    const laneBoxes = [
      solved.regions.reg_lane_web!.bounds,
      solved.regions.reg_lane_worker!.bounds,
    ];
    for (const glyph of Object.values(solved.glyphs)) {
      if (!glyph.isPathAnchored) continue;
      for (const laneBox of laneBoxes) {
        expect(straddlesLaneDivider(glyph.bounds, laneBox)).toBe(false);
      }
    }
  });

  it("preserves explicit AnchorConstraint offsets byte-for-byte while warning about the retained overlap", () => {
    const graph = buildLabelScene({
      blockDelta: { dx: 0, dy: 2 },
      anchorOffset: { dx: 40, dy: -10 },
    });
    assertValidSceneGraph(graph);

    const solved = solveSceneGraph(graph, createResolver());
    const label = solved.glyphs.glyph_lbl!;
    const block = solved.regions.reg_block!;

    // Exact legacy placement + authored offset (no avoidance shift; 1e-2 rounding)
    const legacy = legacyHorizontalLabelBox(solved, "path_ab", "glyph_lbl");
    expect(Math.abs(label.bounds.x - (legacy.x + 40))).toBeLessThanOrEqual(0.011);
    expect(Math.abs(label.bounds.y - (legacy.y - 10))).toBeLessThanOrEqual(0.011);
    expect(boxesOverlap(label.bounds, block.bounds)).toBe(true);

    const overlap = warningsFor(solved.warnings, "LABEL_OVERLAP");
    expect(overlap).toHaveLength(1);
    expect(overlap[0]!.entityIds).toEqual([
      "glyph_lbl",
      "path_ab",
      "reg_block",
    ]);
  });

  it("keeps zero-offset anchors eligible for avoidance", () => {
    const graph = buildLabelScene({
      blockDelta: { dx: 0, dy: 2 },
      anchorOffset: { dx: 0, dy: 0 },
    });
    const solved = solveSceneGraph(graph, createResolver());
    const label = solved.glyphs.glyph_lbl!;
    const block = solved.regions.reg_block!;
    expect(boxesOverlap(label.bounds, block.bounds)).toBe(false);
    expect(warningsFor(solved.warnings, "LABEL_OVERLAP")).toEqual([]);
  });

  it("preserves UML sequence message labels anchored to lifeline stems / derived activation bars", () => {
    const authGraph = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
    ) as UniversalDiagramSceneGraph;
    assertValidSceneGraph(authGraph);

    const solved = solveSceneGraph(authGraph, createResolver());
    const label = solved.glyphs.glyph_msg_m1_login!;
    expect(label.isPathAnchored).toBe(true);

    // Legacy horizontal-run placement retained exactly (byte-identical golden SVG)
    const legacy = legacyHorizontalLabelBox(
      solved,
      "path_msg_m1_login",
      "glyph_msg_m1_login"
    );
    expect(label.bounds.x).toBeCloseTo(legacy.x, 2);
    expect(label.bounds.y).toBeCloseTo(legacy.y, 2);

    // Zero false-positive warnings on the golden UML sequence fixture
    expect(solved.warnings).toEqual([]);
  });

  it("flags WAYPOINT_STALE only for waypoints outside the expanded start/end union", () => {
    const stale = buildLabelScene({ blockDelta: { dx: 0, dy: 0 } });
    stale.entities.paths.path_ab!.waypoints = [
      { x: 1000, y: 1000 },
      { x: 160, y: 80 },
    ];
    const staleSolved = solveSceneGraph(stale, createResolver());
    const staleWarnings = warningsFor(staleSolved.warnings, "WAYPOINT_STALE");
    expect(staleWarnings).toHaveLength(1);
    expect(staleWarnings[0]!.entityIds).toEqual(["path_ab"]);
    expect(staleWarnings[0]!.indices).toEqual([0]);

    const fresh = buildLabelScene({ blockDelta: { dx: 0, dy: 0 } });
    fresh.entities.paths.path_ab!.waypoints = [{ x: 160, y: 80 }];
    const freshSolved = solveSceneGraph(fresh, createResolver());
    expect(warningsFor(freshSolved.warnings, "WAYPOINT_STALE")).toEqual([]);
  });

  it("flags SEGMENT_ON_BORDER when a connector runs along a Region border", () => {
    const { graph } = buildWallScene({ dx: 0, dy: 0 });
    assertValidSceneGraph(graph);

    const solved = solveSceneGraph(graph, createResolver());
    const borderWarnings = warningsFor(solved.warnings, "SEGMENT_ON_BORDER");
    expect(borderWarnings).toHaveLength(1);
    expect(borderWarnings[0]!.entityIds).toEqual(["path_border", "reg_wall"]);
    expect(borderWarnings[0]!.indices).toEqual([1]);

    // Negative control: waypoints routed away from the border emit no warning
    const clear = buildWallScene({ dx: 0, dy: 0 }).graph;
    clear.entities.paths.path_border!.waypoints = [
      { x: 100, y: 200 },
      { x: 184, y: 200 },
    ];
    const clearSolved = solveSceneGraph(clear, createResolver());
    expect(warningsFor(clearSolved.warnings, "SEGMENT_ON_BORDER")).toEqual([]);
  });

  it("flags PATH_COLLINEAR_OVERLAP for connectors sharing a collinear segment", () => {
    const duplicate = buildCollinearScene(true);
    assertValidSceneGraph(duplicate);
    const duplicateSolved = solveSceneGraph(duplicate, createResolver());
    expect(duplicateSolved.paths.path_ab!.points).toEqual(
      duplicateSolved.paths.path_dup!.points
    );

    const overlaps = warningsFor(
      duplicateSolved.warnings,
      "PATH_COLLINEAR_OVERLAP"
    );
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]!.entityIds).toEqual(["path_ab", "path_dup"]);

    const single = buildCollinearScene(false);
    const singleSolved = solveSceneGraph(single, createResolver());
    expect(
      warningsFor(singleSolved.warnings, "PATH_COLLINEAR_OVERLAP")
    ).toEqual([]);
  });

  it("flags PATH_CROSSING when two orthogonal connectors properly cross", () => {
    const graph = buildCrossingScene();
    assertValidSceneGraph(graph);

    const solved = solveSceneGraph(graph, createResolver());
    const crossings = warningsFor(solved.warnings, "PATH_CROSSING");
    expect(crossings).toHaveLength(1);
    expect(crossings[0]!.entityIds).toEqual(["path_1", "path_2"]);
    expect(crossings[0]!.message).toContain('"path_1"');
    expect(crossings[0]!.message).toContain('"path_2"');

    // Deterministic across repeated solves (including warnings)
    const rerun = solveSceneGraph(graph, createResolver());
    expect(rerun.warnings).toEqual(solved.warnings);
  });

  it("does not flag PATH_CROSSING for connectors sharing a node endpoint", () => {
    const graph = buildSharedEndpointScene();
    assertValidSceneGraph(graph);

    const solved = solveSceneGraph(graph, createResolver());
    // Both connectors leave reg_a's bottom-center at the exact same point
    expect(solved.paths.path_ab!.points[0]).toEqual(
      solved.paths.path_ac!.points[0]
    );
    expect(warningsFor(solved.warnings, "PATH_CROSSING")).toEqual([]);
  });

  it("does not flag PATH_CROSSING for collinear duplicates or the golden UML fixture", () => {
    // Duplicate connectors share both endpoints (collinear) -> PATH_COLLINEAR_OVERLAP only
    const collinear = buildCollinearScene(true);
    const collinearSolved = solveSceneGraph(collinear, createResolver());
    expect(warningsFor(collinearSolved.warnings, "PATH_CROSSING")).toEqual([]);

    // UML message endpoints touch lifeline interiors (T-junctions), not proper crossings
    const authGraph = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
    ) as UniversalDiagramSceneGraph;
    const authSolved = solveSceneGraph(authGraph, createResolver());
    expect(warningsFor(authSolved.warnings, "PATH_CROSSING")).toEqual([]);
  });

  it("emits LABEL_ON_HAIRLINE when an authored offset intentionally keeps a label on a divider", () => {
    const graph = buildLaneMacroScene();
    const anchor = graph.operators.constraints.find(
      (constraint): constraint is AnchorConstraint =>
        constraint.type === "anchor" &&
        constraint.entityId === "glyph_edge_start_to_enqueue"
    )!;
    anchor.offset = { dx: 0, dy: -2 };

    const solved = solveSceneGraph(graph, createResolver());
    const legacy = legacyVerticalLabelBox(
      solved,
      "path_start_to_enqueue",
      "glyph_edge_start_to_enqueue"
    );
    const label = solved.glyphs.glyph_edge_start_to_enqueue!;
    expect(label.bounds.y).toBeCloseTo(legacy.y - 2, 2);

    const hairlineWarnings = warningsFor(solved.warnings, "LABEL_ON_HAIRLINE");
    expect(hairlineWarnings.length).toBeGreaterThanOrEqual(1);
    expect(hairlineWarnings[0]!.entityIds).toContain(
      "glyph_edge_start_to_enqueue"
    );
    expect(hairlineWarnings[0]!.entityIds).toContain("reg_lane_web");
  });

  it("counts polyline bends deterministically for straight runs, L-corners, and reversals", () => {
    expect(countPolylineBends([])).toBe(0);
    expect(countPolylineBends([{ x: 0, y: 0 }])).toBe(0);
    expect(
      countPolylineBends([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
      ])
    ).toBe(0);
    expect(
      countPolylineBends([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
      ])
    ).toBe(1);
    expect(
      countPolylineBends([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 20, y: 10 },
      ])
    ).toBe(2);
    expect(
      countPolylineBends([
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 10, y: 0 },
      ])
    ).toBe(0);
    expect(
      countPolylineBends([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 5, y: 0 },
      ])
    ).toBe(1);
  });

  it("sorts warnings deterministically across repeated solves", () => {
    const graph = buildCollinearScene(true);
    graph.entities.paths.path_ab!.waypoints = [{ x: 1000, y: 1000 }];

    const first = solveSceneGraph(graph, createResolver());
    const second = solveSceneGraph(graph, createResolver());
    expect(first.warnings.length).toBeGreaterThanOrEqual(2);
    expect(second.warnings).toEqual(first.warnings);

    const codes = first.warnings.map((warning) => warning.code);
    expect(codes).toEqual([...codes].sort((a, b) => a.localeCompare(b)));
  });
});

// ============================================================================
// MILESTONE-13: VERTICAL LABEL LATERAL CLEARANCE & 48px CONNECTOR GUARDRAILS
// ============================================================================

interface VerticalSceneOptions {
  blocker?: { width: number; height: number; dx: number; dy: number };
  offset?: { dx: number; dy: number };
}

/**
 * `reg_top` stacked above `reg_bot` (x-centered) with a vertical `path_v` between
 * them and a `path_v`-anchored label. An optional right-side blocker Region and an
 * optional authored `offset` drive the §2 lateral-default and §3 collision paths.
 */
function buildVerticalScene(
  options: VerticalSceneOptions = {}
): UniversalDiagramSceneGraph {
  const regions: Record<string, Region> = {
    reg_top: paramRegion("reg_top", "entity.primary", 140, 60),
    reg_bot: paramRegion("reg_bot", "entity.primary", 140, 60),
  };
  const constraints: SpatialConstraint[] = [
    {
      id: "cst_dist_y",
      type: "distribute",
      entityIds: ["reg_top", "reg_bot"],
      axis: "y",
      monotonic: true,
      gapToken: "space.xl",
    },
    {
      id: "cst_align_x",
      type: "align",
      entityIds: ["reg_top", "reg_bot"],
      axis: "x",
      mode: "center",
    },
    {
      id: "cst_anchor_v",
      type: "anchor",
      entityId: "glyph_v",
      targetId: "path_v",
      position: 0.5,
      ...(options.offset ? { offset: { ...options.offset } } : {}),
    },
  ];

  if (options.blocker) {
    regions.reg_vblock = paramRegion(
      "reg_vblock",
      "entity.secondary",
      options.blocker.width,
      options.blocker.height
    );
    constraints.push({
      id: "cst_off_vblock",
      type: "offset",
      entityId: "reg_vblock",
      referenceEntityId: "reg_top",
      delta: { dx: options.blocker.dx, dy: options.blocker.dy },
    });
  }

  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions,
      paths: {
        path_v: {
          id: "path_v",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "orthogonal",
          start: { targetIds: ["reg_top"], port: "bottom" },
          end: { targetIds: ["reg_bot"], port: "top" },
          startMarker: "none",
          endMarker: "arrow_filled",
        },
      },
      glyphs: {
        glyph_v: {
          id: "glyph_v",
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.edge",
          fieldId: "field_root",
          content: { contentType: "text", text: "v", align: "center" },
        },
      },
    },
    operators: { booleans: [], constraints },
  };
}

/**
 * Adds a horizontal `path_h` (between two side Regions) that crosses `path_v` at its
 * midpoint Y, so a vertical-segment label must avoid the crossing connector stroke.
 */
function buildVerticalCrossingScene(
  offset?: { dx: number; dy: number }
): UniversalDiagramSceneGraph {
  const graph = buildVerticalScene(offset ? { offset } : {});
  graph.entities.regions.reg_left = paramRegion(
    "reg_left",
    "entity.primary",
    100,
    40
  );
  graph.entities.regions.reg_right = paramRegion(
    "reg_right",
    "entity.primary",
    100,
    40
  );
  // `reg_top` resolves to (192, 32, 140, 60) once the side Regions are packed, so
  // dy: 56 places the horizontal crossing exactly at `path_v`'s midpoint Y (108).
  graph.operators.constraints.push(
    {
      id: "cst_off_left",
      type: "offset",
      entityId: "reg_left",
      referenceEntityId: "reg_top",
      delta: { dx: -160, dy: 56 },
    },
    {
      id: "cst_off_right",
      type: "offset",
      entityId: "reg_right",
      referenceEntityId: "reg_top",
      delta: { dx: 160, dy: 56 },
    }
  );
  graph.entities.paths.path_h = {
    id: "path_h",
    kind: "path",
    zIndex: 4,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "orthogonal",
    start: { targetIds: ["reg_left"], port: "right" },
    end: { targetIds: ["reg_right"], port: "left" },
    startMarker: "none",
    endMarker: "arrow_filled",
  };
  return graph;
}

/** Two side-by-side Regions joined by one straight connector spaced by `gapToken`. */
function buildGapScene(gapToken: string): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_a: paramRegion("reg_a", "entity.primary", 120, 60),
        reg_b: paramRegion("reg_b", "entity.primary", 120, 60),
      },
      paths: {
        path_ab: {
          id: "path_ab",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "orthogonal",
          start: { targetIds: ["reg_a"] },
          end: { targetIds: ["reg_b"] },
          startMarker: "none",
          endMarker: "arrow_filled",
        },
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        {
          id: "cst_dist_x",
          type: "distribute",
          entityIds: ["reg_a", "reg_b"],
          axis: "x",
          monotonic: true,
          gapToken,
        },
      ],
    },
  };
}

describe("4-Pass Solver — Vertical Label Lateral Clearance & 48px Connector Guardrails (Milestone-13)", () => {
  it("applies authored `AnchorConstraint.offset` additively on both axes without clamping dx", () => {
    const graph = buildVerticalScene({ offset: { dx: 30, dy: 7 } });
    assertValidSceneGraph(graph);

    const solved = solveSceneGraph(graph, createResolver());
    const label = solved.glyphs.glyph_v!;

    // Vertical host segment keeps the legacy right-side base placement plus the nudge
    const legacy = legacyVerticalLabelBox(solved, "path_v", "glyph_v");
    expect(Math.abs(label.bounds.x - (legacy.x + 30))).toBeLessThanOrEqual(0.02);
    expect(Math.abs(label.bounds.y - (legacy.y + 7))).toBeLessThanOrEqual(0.02);

    // Non-zero authored offsets skip avoidance entirely (nudge preserved exactly)
    expect(label.bounds.x).toBeGreaterThan(102);
    expect(warningsFor(solved.warnings, "LABEL_OVERLAP")).toEqual([]);

    const rerun = solveSceneGraph(graph, createResolver());
    expect(rerun.glyphs.glyph_v!.bounds).toEqual(label.bounds);
  });

  it("defaults a vertical-segment label to a tight `space.xs` lateral clearance and flips side around a blocker", () => {
    const plain = buildVerticalScene();
    assertValidSceneGraph(plain);
    const solved = solveSceneGraph(plain, createResolver());
    const label = solved.glyphs.glyph_v!;
    const strokeX = solved.paths.path_v!.points[0]!.x;

    // Default: right of the vertical stroke at exactly `space.xs` (4px) — not the
    // legacy `strokeClearance + 4` (9px) offset
    expect(label.bounds.x - strokeX).toBeCloseTo(4, 2);
    expect(label.bounds.x).toBeGreaterThan(strokeX);
    // The stroke is fully clear of the pill (not inside the box)
    expect(label.bounds.x > strokeX).toBe(true);
    expect(warningsFor(solved.warnings, "LABEL_OVERLAP")).toEqual([]);

    // A right-side blocker flips the label to the left at the same 4px clearance.
    // (M21 §3: the connector itself also re-selects a clear straight lane within the
    // faces' overlap, so the clearance is measured against the blocked path's own
    // shifted stroke rather than the plain scene's stroke.)
    const blocked = buildVerticalScene({
      blocker: { width: 60, height: 24, dx: 72, dy: 63 },
    });
    assertValidSceneGraph(blocked);
    const blockedSolved = solveSceneGraph(blocked, createResolver());
    const flipped = blockedSolved.glyphs.glyph_v!;
    const blockedStrokeX = blockedSolved.paths.path_v!.points[0]!.x;
    expect(flipped.bounds.x).toBeLessThan(blockedStrokeX);
    expect(blockedStrokeX - (flipped.bounds.x + flipped.bounds.width)).toBeCloseTo(
      4,
      2
    );
    expect(warningsFor(blockedSolved.warnings, "LABEL_OVERLAP")).toEqual([]);

    // Horizontal-segment labels keep the legacy centered/above placement byte-for-byte
    const horizontal = buildLabelScene({ blockDelta: { dx: 0, dy: 240 } });
    const horizontalSolved = solveSceneGraph(horizontal, createResolver());
    const hLabel = horizontalSolved.glyphs.glyph_lbl!;
    const hLegacy = legacyHorizontalLabelBox(
      horizontalSolved,
      "path_ab",
      "glyph_lbl"
    );
    expect(hLabel.bounds.x).toBeCloseTo(hLegacy.x, 2);
    expect(hLabel.bounds.y).toBeCloseTo(hLegacy.y, 2);
  });

  it("avoids routed connector segments and reports LABEL_OVERLAP when an authored offset forces a collision", () => {
    // (a) Default vertical label at `path_v`'s midpoint collides with the crossing
    // `path_h`, so the avoidance search relocates the pill onto a clear placement.
    const graph = buildVerticalCrossingScene();
    assertValidSceneGraph(graph);
    const solved = solveSceneGraph(graph, createResolver());
    const label = solved.glyphs.glyph_v!;
    const pathV = solved.paths.path_v!;
    const pathH = solved.paths.path_h!;

    expect(warningsFor(solved.warnings, "LABEL_OVERLAP")).toEqual([]);
    // Relocated vertical label still hugs the stroke within `space.xs`
    expect(label.bounds.x).toBeCloseTo(pathV.points[0]!.x + 4, 2);
    // The crossing connector stroke (y = 108) no longer penetrates the pill
    expect(
      label.bounds.y + label.bounds.height <= pathH.points[0]!.y + 0.5 ||
        label.bounds.y >= pathH.points[0]!.y - 0.5
    ).toBe(true);

    // (b) An authored non-zero offset keeps the legacy placement + nudge, so the pill
    // sits on the crossing connector and exactly one LABEL_OVERLAP is reported.
    const forced = buildVerticalCrossingScene({ dx: 0, dy: 3 });
    assertValidSceneGraph(forced);
    const forcedSolved = solveSceneGraph(forced, createResolver());
    const overlaps = warningsFor(forcedSolved.warnings, "LABEL_OVERLAP");
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]!.entityIds).toEqual(["glyph_v", "path_h", "path_v"]);
    expect(overlaps[0]!.indices).toEqual([0]);
  });

  it("flags only genuinely short non-UML connectors with SHORT_SEGMENT", () => {
    // 32px orthogonal gap -> one warning on the single segment
    const short = buildGapScene("space.xl");
    assertValidSceneGraph(short);
    const shortSolved = solveSceneGraph(short, createResolver());
    const shortWarnings = warningsFor(shortSolved.warnings, "SHORT_SEGMENT");
    expect(shortWarnings).toHaveLength(1);
    expect(shortWarnings[0]!.entityIds).toEqual(["path_ab"]);
    expect(shortWarnings[0]!.indices).toEqual([0]);

    // >= 48px gap -> clear
    const spaced = buildGapScene("space.xxl");
    const spacedSolved = solveSceneGraph(spaced, createResolver());
    expect(warningsFor(spacedSolved.warnings, "SHORT_SEGMENT")).toEqual([]);

    // Explicit `waypoints[]` author the route -> exempt
    const authored = buildGapScene("space.xl");
    authored.entities.paths.path_ab!.waypoints = [{ x: 100, y: 62 }];
    const authoredSolved = solveSceneGraph(authored, createResolver());
    expect(warningsFor(authoredSolved.warnings, "SHORT_SEGMENT")).toEqual([]);

    // UML sequence fixture -> exempt (lifelines / activation targets)
    const authGraph = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
    ) as UniversalDiagramSceneGraph;
    const authSolved = solveSceneGraph(authGraph, createResolver());
    expect(warningsFor(authSolved.warnings, "SHORT_SEGMENT")).toEqual([]);

    // A compiled 2-node flowchart is clean out of the box (macro `space.xxl` default)
    const flowchart = compileMacro({
      macro: "flowchart",
      direction: "TB",
      nodes: [
        { id: "a", label: "Alpha" },
        { id: "b", label: "Beta" },
      ],
      edges: [{ from: "a", to: "b" }],
    });
    const flowchartSolved = solveSceneGraph(flowchart, createResolver());
    expect(warningsFor(flowchartSolved.warnings, "SHORT_SEGMENT")).toEqual([]);
  });
});

// ============================================================================
// MILESTONE-16 §4: GROUPING-ZONE LABEL TRANSPARENCY
// ============================================================================

describe("4-Pass Solver — Grouping-Zone Label Transparency (Milestone-16 §4)", () => {
  it("lets an edge label sit inside zone.* grouping surfaces without displacement or LABEL_OVERLAP", () => {
    for (const role of ["zone.boundary", "zone.frame", "zone.overlap.venn_a"]) {
      const graph = buildLabelScene({
        blockDelta: { dx: 0, dy: 2 },
        blockRole: role,
      });
      assertValidSceneGraph(graph);
      const solved = solveSceneGraph(graph, createResolver());
      const label = solved.glyphs.glyph_lbl!;

      // Grouping zones are transparent: no avoidance displacement, no LABEL_OVERLAP
      const legacy = legacyHorizontalLabelBox(solved, "path_ab", "glyph_lbl");
      expect(label.bounds.x, role).toBeCloseTo(legacy.x, 2);
      expect(label.bounds.y, role).toBeCloseTo(legacy.y, 2);
      expect(warningsFor(solved.warnings, "LABEL_OVERLAP"), role).toEqual([]);
    }
  });

  it("exempts zone.* surfaces from LABEL_OVERLAP while a non-zone card still warns", () => {
    const offset = { dx: 40, dy: -10 };

    for (const role of ["zone.boundary", "zone.frame"]) {
      const zoneSolved = solveSceneGraph(
        buildLabelScene({
          blockDelta: { dx: 0, dy: 2 },
          blockRole: role,
          anchorOffset: offset,
        }),
        createResolver()
      );
      expect(warningsFor(zoneSolved.warnings, "LABEL_OVERLAP"), role).toEqual([]);
    }

    const cardSolved = solveSceneGraph(
      buildLabelScene({
        blockDelta: { dx: 0, dy: 2 },
        blockRole: "entity.secondary",
        anchorOffset: offset,
      }),
      createResolver()
    );
    const overlaps = warningsFor(cardSolved.warnings, "LABEL_OVERLAP");
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]!.entityIds).toEqual(["glyph_lbl", "path_ab", "reg_block"]);
  });

  it("is deterministic across repeated solves with grouping zones", () => {
    const graph = buildLabelScene({
      blockDelta: { dx: 0, dy: 2 },
      blockRole: "zone.frame",
    });
    const first = solveSceneGraph(graph, createResolver());
    const second = solveSceneGraph(graph, createResolver());
    expect(second.glyphs.glyph_lbl!.bounds).toEqual(first.glyphs.glyph_lbl!.bounds);
    expect(second.warnings).toEqual(first.warnings);
  });
});
