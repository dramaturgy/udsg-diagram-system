import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Path,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph, type BoundingBox } from "@udsg/solver";

// ============================================================================
// Milestone-21 §2 — border-clear exit stubs & A* channels (Work Item 7)
//
// Finding 8 (`stress-resilience-profile` geometry): a `48px` exit stub could land
// *exactly* on an unrelated `Region` border (`445.42 - 48.0 === 397.42`), so the
// post-stub run travelled flush along that border and emitted `SEGMENT_ON_BORDER`.
// `computeSafeStubPoint` only tested obstacle *interiors*, never `BORDER_EPS`
// border coincidence. The router now backs a stub off whenever it lands within
// `BORDER_EPS` of an obstacle border perpendicular to the stub direction, and the
// H/V channel A* refuses any intermediate segment collinear with a `Region` border.
// ============================================================================

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function paramRegion(
  id: string,
  width: number,
  height: number,
  semanticRole = "entity.primary",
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

function offset(
  id: string,
  entityId: string,
  referenceEntityId: string,
  dx: number,
  dy: number
): SpatialConstraint {
  return {
    id,
    type: "offset",
    entityId,
    referenceEntityId,
    delta: { dx, dy },
  } as SpatialConstraint;
}

function orthogonalPath(
  id: string,
  from: string,
  to: string,
  startPort: Path["start"]["port"],
  endPort: Path["end"]["port"]
): Path {
  return {
    id,
    kind: "path",
    zIndex: 20,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "orthogonal",
    start: { targetIds: [from], port: startPort },
    end: { targetIds: [to], port: endPort },
    startMarker: "none",
    endMarker: "arrow_filled",
  };
}

/** True when a routed segment runs collinear (within `eps`) with a box border. */
function runsAlongBorder(
  points: readonly { x: number; y: number }[],
  box: BoundingBox,
  eps = 0.5
): boolean {
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    if (Math.abs(p0.y - p1.y) <= 1e-4) {
      const y = p0.y;
      const onEdge =
        Math.abs(y - box.y) <= eps || Math.abs(y - (box.y + box.height)) <= eps;
      if (!onEdge) continue;
      const overlap =
        Math.min(Math.max(p0.x, p1.x), box.x + box.width) -
        Math.max(Math.min(p0.x, p1.x), box.x);
      if (overlap > 1e-3) return true;
    } else if (Math.abs(p0.x - p1.x) <= 1e-4) {
      const x = p0.x;
      const onEdge =
        Math.abs(x - box.x) <= eps || Math.abs(x - (box.x + box.width)) <= eps;
      if (!onEdge) continue;
      const overlap =
        Math.min(Math.max(p0.y, p1.y), box.y + box.height) -
        Math.max(Math.min(p0.y, p1.y), box.y);
      if (overlap > 1e-3) return true;
    }
  }
  return false;
}

function segmentOnBorderWarnings(
  warnings: readonly { code: string; entityIds: readonly string[] }[]
): { code: string; entityIds: readonly string[] }[] {
  return warnings.filter((w) => w.code === "SEGMENT_ON_BORDER");
}

// ----------------------------------------------------------------------------
// Finding 8 — `48.0px` exit stub coincident with an unrelated Region border
// ----------------------------------------------------------------------------

/**
 * `reg_cb` exits `left`; `perturb` shifts the unrelated `reg_meta` so its right
 * border sits `perturb + 48px` from the source's left face (the `48px` stub length).
 * With `perturb === 0` the pre-fix stub landed exactly on `reg_meta`'s right border.
 */
function gapScene(perturbPx: number): UniversalDiagramSceneGraph {
  const gap = 48 + perturbPx;
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_cb: paramRegion("reg_cb", 120, 60, "entity.accent", 5),
        reg_meta: paramRegion("reg_meta", 120, 40, "entity.secondary", 1),
        reg_class: paramRegion("reg_class", 120, 60, "entity.primary", 2),
      },
      glyphs: {},
      paths: {
        path_rel_cb: orthogonalPath("path_rel_cb", "reg_cb", "reg_class", "left", "right"),
      },
    },
    operators: {
      booleans: [],
      constraints: [
        offset("off_class", "reg_class", "reg_cb", -300, 120),
        offset("off_meta", "reg_meta", "reg_cb", -(gap + 120), 10),
      ],
    },
  };
}

describe("Milestone-21 §2 — border-clear exit stubs (Finding 8 `48.0px` gap)", () => {
  it("keeps a 48px exit stub clear of an unrelated Region border and emits no warning", () => {
    const scene = gapScene(0);
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const cb = solved.regions.reg_cb!.bounds;
    const meta = solved.regions.reg_meta!.bounds;
    // The unrelated border really is exactly 48px from the source's left face.
    expect(cb.x - (meta.x + meta.width)).toBeCloseTo(48, 2);

    const path = solved.paths.path_rel_cb!;
    // The pre-fix run travelled flush along `reg_meta`'s right border.
    expect(runsAlongBorder(path.points, meta)).toBe(false);
    expect(segmentOnBorderWarnings(solved.warnings)).toEqual([]);
    expect(solved.warnings).toEqual([]);
    // Still the minimal 2-bend route (border clearance must not add elbows).
    expect(path.bendCount).toBe(2);
  });

  it("stays clear across a ±4px sweep of the stub length (no border coincidence)", () => {
    for (const perturb of [-3, -1, 0, 55, 56, 57, 60, 64, 72]) {
      const scene = gapScene(perturb);
      assertValidSceneGraph(scene);
      const solved = solveSceneGraph(scene, createResolver());
      const meta = solved.regions.reg_meta!.bounds;
      const path = solved.paths.path_rel_cb!;
      expect(runsAlongBorder(path.points, meta)).toBe(false);
      expect(segmentOnBorderWarnings(solved.warnings)).toEqual([]);
    }
  });

  it("is byte-identical across repeated solves", () => {
    const scene = gapScene(0);
    const first = solveSceneGraph(scene, createResolver());
    const second = solveSceneGraph(scene, createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

// ----------------------------------------------------------------------------
// A* intermediate-channel border clearance under the `allowSoftInflation` fallback
// ----------------------------------------------------------------------------

/**
 * `reg_src` is boxed in by an opaque frame whose four walls merely touch, leaving a
 * single `15px` escape gap on the right wall (< the router's `2 * 10px` inflation, so
 * the first inflated A* pass finds no path and the raw-obstacle soft fallback runs).
 * The route must thread the gap without hugging either gap border.
 */
function boxedGapScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_src: paramRegion("reg_src", 60, 30, "entity.accent", 10),
        reg_wall_top: paramRegion("reg_wall_top", 120, 15, "entity.secondary", 1),
        reg_wall_bot: paramRegion("reg_wall_bot", 120, 15, "entity.secondary", 1),
        reg_wall_left: paramRegion("reg_wall_left", 15, 80, "entity.secondary", 1),
        reg_wall_rtop: paramRegion("reg_wall_rtop", 15, 33, "entity.secondary", 1),
        reg_wall_rbot: paramRegion("reg_wall_rbot", 15, 32, "entity.secondary", 1),
        reg_dst: paramRegion("reg_dst", 60, 30, "entity.primary", 2),
      },
      glyphs: {},
      paths: {
        path_out: orthogonalPath("path_out", "reg_src", "reg_dst", "right", "left"),
      },
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_wtop", "reg_wall_top", "reg_src", -30, -40),
        offset("o_wbot", "reg_wall_bot", "reg_src", -30, 55),
        offset("o_wleft", "reg_wall_left", "reg_src", -30, -25),
        offset("o_wrtop", "reg_wall_rtop", "reg_src", 75, -25),
        offset("o_wrbot", "reg_wall_rbot", "reg_src", 75, 23),
        offset("o_dst", "reg_dst", "reg_src", 200, 0),
      ],
    },
  };
}

describe("Milestone-21 §2 — A* channel border clearance (soft-inflation fallback)", () => {
  it("threads the narrow escape gap without touching either gap border", () => {
    const scene = boxedGapScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const src = solved.regions.reg_src!.bounds;
    const dst = solved.regions.reg_dst!.bounds;
    const rtop = solved.regions.reg_wall_rtop!.bounds;
    const rbot = solved.regions.reg_wall_rbot!.bounds;
    const gapTop = rtop.y + rtop.height;
    const gapBot = rbot.y;
    // The escape gap really is narrower than the router's 2 * 10px inflation.
    expect(gapBot - gapTop).toBeCloseTo(15, 2);
    expect(gapBot - gapTop).toBeLessThan(20);

    const path = solved.paths.path_out!;
    // Routing straight through the gap at the source's center only succeeds because
    // the `allowSoftInflation` (raw-obstacle) A* pass ran; the inflated pass seals it.
    expect(path.bendCount).toBe(0);
    expect(path.totalLength).toBeCloseTo(dst.x - (src.x + src.width), 2);

    // Neither gap wall's border is hugged.
    expect(runsAlongBorder(path.points, rtop)).toBe(false);
    expect(runsAlongBorder(path.points, rbot)).toBe(false);
    expect(segmentOnBorderWarnings(solved.warnings)).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  it("is byte-identical across repeated solves", () => {
    const scene = boxedGapScene();
    const first = solveSceneGraph(scene, createResolver());
    const second = solveSceneGraph(scene, createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

/**
 * Same enclosure, but the right wall sits `60px` out (so the `48px` stub ends *before*
 * it) and the escape gap's top border is aligned with the source's exit `y`. The
 * natural A* channel would therefore run flush along the gap border; the pre-fix router
 * emitted `SEGMENT_ON_BORDER` there, while the border-clear channel guard forces a
 * small detour instead.
 */
function alignedGapScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_src: paramRegion("reg_src", 60, 30, "entity.accent", 10),
        reg_wall_top: paramRegion("reg_wall_top", 165, 15, "entity.secondary", 1),
        reg_wall_bot: paramRegion("reg_wall_bot", 165, 15, "entity.secondary", 1),
        reg_wall_left: paramRegion("reg_wall_left", 15, 80, "entity.secondary", 1),
        reg_wall_rtop: paramRegion("reg_wall_rtop", 15, 40, "entity.secondary", 1),
        reg_wall_rbot: paramRegion("reg_wall_rbot", 15, 25, "entity.secondary", 1),
        reg_dst: paramRegion("reg_dst", 60, 30, "entity.primary", 2),
      },
      glyphs: {},
      paths: {
        path_out: orthogonalPath("path_out", "reg_src", "reg_dst", "right", "left"),
      },
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_wtop", "reg_wall_top", "reg_src", -30, -40),
        offset("o_wbot", "reg_wall_bot", "reg_src", -30, 55),
        offset("o_wleft", "reg_wall_left", "reg_src", -30, -25),
        offset("o_wrtop", "reg_wall_rtop", "reg_src", 120, -25),
        offset("o_wrbot", "reg_wall_rbot", "reg_src", 120, 30),
        offset("o_dst", "reg_dst", "reg_src", 230, 0),
      ],
    },
  };
}

describe("Milestone-21 §2 — A* border-collinear channel guard (soft-inflation fallback)", () => {
  it("detours instead of running flush along the escape gap border", () => {
    const scene = alignedGapScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const src = solved.regions.reg_src!.bounds;
    const rtop = solved.regions.reg_wall_rtop!.bounds;
    const rbot = solved.regions.reg_wall_rbot!.bounds;

    // Escape gap stays narrower than the router's 2 * 10px inflation (soft fallback).
    expect(rbot.y - (rtop.y + rtop.height)).toBeCloseTo(15, 2);
    // Gap top border is aligned with the source's exit y — the pre-fix rail.
    expect(rtop.y + rtop.height).toBeCloseTo(src.y + src.height / 2, 2);

    const path = solved.paths.path_out!;
    expect(runsAlongBorder(path.points, rtop)).toBe(false);
    expect(runsAlongBorder(path.points, rbot)).toBe(false);
    expect(segmentOnBorderWarnings(solved.warnings)).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });
});
