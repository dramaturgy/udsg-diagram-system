import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Path,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { compileDiagramInput, type MacroInput } from "@udsg/compiler";
import {
  segmentIntersectsBoxInterior,
  solveSceneGraph,
  type BoundingBox,
  type SolvedSceneGraph,
} from "@udsg/solver";

// ============================================================================
// Milestone-21 §3 — non-`polar` face-overlap straight lanes & obstacle shifting
// (Work Item 1)
//
// Findings 1/4/7: connectors whose two opposing attachment faces' cross-axis
// intervals overlap (by more than the 16px collinear threshold) used to route as
// multi-bend Zs. The router now aligns them to a single clear straight lane,
// re-projecting one or both endpoints into the overlap. When a label, an inflated
// `Region` obstacle (e.g. `class-model`'s `reg_pkg_tab_auth`), or a non-inflated
// mount host border blocks the default lane, `shiftStraightLane` re-selects the
// nearest clear coordinate inside the overlap (`BORDER_EPS`-clear of raw borders)
// before falling back to the A* channel router. `polar` fields (ring callouts) and
// Pass-2 `pathAxialCoords` locks (sequence bars) are deliberately out of scope.
// ============================================================================

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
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

function paramRegion(
  id: string,
  width: number,
  height: number,
  semanticRole = "entity.primary",
  zIndex = 5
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

function orthogonalPath(id: string, from: string, to: string): Path {
  return {
    id,
    kind: "path",
    zIndex: 20,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "orthogonal",
    start: { targetIds: [from] },
    end: { targetIds: [to] },
    startMarker: "none",
    endMarker: "arrow_filled",
  };
}

function offset(
  id: string,
  entityId: string,
  referenceEntityId: string,
  dx: number,
  dy: number
): SpatialConstraint {
  return { id, type: "offset", entityId, referenceEntityId, delta: { dx, dy } } as SpatialConstraint;
}

function warningCodes(solved: SolvedSceneGraph): string[] {
  return solved.warnings.map((w) => w.code);
}

/** True when any routed segment runs collinear (within `eps`) with a box border. */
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
      if (
        Math.abs(y - box.y) <= eps ||
        Math.abs(y - (box.y + box.height)) <= eps
      ) {
        const overlap =
          Math.min(Math.max(p0.x, p1.x), box.x + box.width) -
          Math.max(Math.min(p0.x, p1.x), box.x);
        if (overlap > 1e-3) return true;
      }
    } else if (Math.abs(p0.x - p1.x) <= 1e-4) {
      const x = p0.x;
      if (
        Math.abs(x - box.x) <= eps ||
        Math.abs(x - (box.x + box.width)) <= eps
      ) {
        const overlap =
          Math.min(Math.max(p0.y, p1.y), box.y + box.height) -
          Math.max(Math.min(p0.y, p1.y), box.y);
        if (overlap > 1e-3) return true;
      }
    }
  }
  return false;
}

// ----------------------------------------------------------------------------
// 1. `>16px` face-overlap multi-Z elimination (stress-package geometry)
// ----------------------------------------------------------------------------

/** Three left→right "package" cards whose tall faces overlap by ~190px. */
function packageChainScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_api: paramRegion("reg_api", 140, 260),
        reg_app: paramRegion("reg_app", 140, 260),
        reg_dom: paramRegion("reg_dom", 140, 260),
      },
      paths: {
        p_api_app: orthogonalPath("p_api_app", "reg_api", "reg_app"),
        p_app_dom: orthogonalPath("p_app_dom", "reg_app", "reg_dom"),
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_app", "reg_app", "reg_api", 260, -70),
        offset("o_dom", "reg_dom", "reg_app", 260, -70),
      ],
    },
  };
}

describe("Milestone-21 §3 — non-polar face-overlap straight lanes", () => {
  it("aligns a >16px face-overlap package chain to straight lanes (multi-Z elimination)", () => {
    const scene = packageChainScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    for (const id of ["p_api_app", "p_app_dom"]) {
      const path = solved.paths[id]!;
      expect(path.bendCount).toBe(0);
      expect(path.points).toHaveLength(2);
      // Opposing horizontal faces → a crisp horizontal straight lane.
      expect(path.points[0]!.y).toBeCloseTo(path.points[1]!.y, 6);
    }
    expect(solved.warnings).toEqual([]);
  });

  it("leaves polar `ring` `connector.async` satellite callouts unaffected", () => {
    const ring: MacroInput = {
      macro: "ring",
      themeId: "blueprint-light",
      nodes: [
        { id: "a", label: "Alpha", badge: "1" },
        { id: "b", label: "Bravo", badge: "2" },
        { id: "c", label: "Charlie", badge: "3" },
      ],
      satellites: [
        {
          id: "sat",
          label: "Guardrail",
          attachedTo: [{ node: "a" }, { node: "b" }],
          angleDeg: -90,
          ringRadius: 300,
          maxLabelWidth: 150,
        },
      ],
    };
    const compiled = compileDiagramInput(ring);
    const solved = solveSceneGraph(compiled, createResolver());

    // The polar field is out of the §3 widening scope: satellite callouts stay
    // multi-bend obstacle-avoiding routes (never collapsed to a straight lane).
    for (const id of ["path_sat_to_a", "path_sat_to_b"]) {
      expect(solved.paths[id]!.entity.semanticRole).toBe("connector.async");
      expect(solved.paths[id]!.bendCount).toBeGreaterThanOrEqual(2);
    }
    // The co-circular ring connectors are unaffected arcs.
    for (const id of ["path_a_to_b", "path_b_to_c", "path_c_to_a"]) {
      expect(solved.paths[id]!.curveGeometry.kind).toBe("arc");
      expect(solved.paths[id]!.bendCount).toBe(0);
    }
    expect(solved.warnings).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// 2. Target-outside & dual-outside re-projection
// ----------------------------------------------------------------------------

/**
 * Two independent pairs whose source endpoint lies inside the faces' overlap but
 * whose target's default centre lies outside it (stress-oauth-object geometry).
 */
function targetOutsideScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        s1: paramRegion("s1", 120, 200),
        t1: paramRegion("t1", 120, 300),
        s2: paramRegion("s2", 120, 200),
        t2: paramRegion("t2", 120, 300),
      },
      paths: {
        p1: orthogonalPath("p1", "s1", "t1"),
        p2: orthogonalPath("p2", "s2", "t2"),
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_t1", "t1", "s1", 260, 68),
        offset("o_s2", "s2", "s1", 620, 0),
        offset("o_t2", "t2", "s1", 880, 68),
      ],
    },
  };
}

/** Three independent pairs where neither default endpoint lies in the overlap. */
function dualOutsideScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        a1: paramRegion("a1", 100, 200),
        b1: paramRegion("b1", 100, 200),
        a2: paramRegion("a2", 100, 200),
        b2: paramRegion("b2", 100, 200),
        a3: paramRegion("a3", 100, 200),
        b3: paramRegion("b3", 100, 200),
      },
      paths: {
        p1: orthogonalPath("p1", "a1", "b1"),
        p2: orthogonalPath("p2", "a2", "b2"),
        p3: orthogonalPath("p3", "a3", "b3"),
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_b1", "b1", "a1", 260, 140),
        offset("o_a2", "a2", "a1", 560, 0),
        offset("o_b2", "b2", "a1", 820, 140),
        offset("o_a3", "a3", "a1", 1120, 0),
        offset("o_b3", "b3", "a1", 1380, 140),
      ],
    },
  };
}

describe("Milestone-21 §3 — single- and dual-endpoint re-projection", () => {
  it("re-projects a target-outside endpoint into the face overlap (2 paths, 0 bends)", () => {
    const scene = targetOutsideScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const s1 = solved.regions.s1!.bounds;
    const t1 = solved.regions.t1!.bounds;
    const overlapLo = Math.max(s1.y, t1.y);
    const overlapHi = Math.min(s1.y + s1.height, t1.y + t1.height);
    // Precondition: source centre inside the overlap, target centre outside it.
    expect(s1.y + s1.height / 2).toBeGreaterThanOrEqual(overlapLo);
    expect(s1.y + s1.height / 2).toBeLessThanOrEqual(overlapHi);
    expect(t1.y + t1.height / 2).toBeGreaterThan(overlapHi);

    let totalBends = 0;
    for (const id of ["p1", "p2"]) {
      const path = solved.paths[id]!;
      totalBends += path.bendCount;
      expect(path.bendCount).toBe(0);
      expect(path.points).toHaveLength(2);
      // The shared lane lands inside the faces' cross-axis overlap.
      expect(path.points[0]!.y).toBeGreaterThanOrEqual(overlapLo - 1e-3);
      expect(path.points[0]!.y).toBeLessThanOrEqual(overlapHi + 1e-3);
    }
    expect(totalBends).toBe(0);
    expect(solved.warnings).toEqual([]);
  });

  it("re-projects both endpoints of a dual-outside connector into the overlap (3 paths, 0 bends)", () => {
    const scene = dualOutsideScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const a1 = solved.regions.a1!.bounds;
    const b1 = solved.regions.b1!.bounds;
    const overlapLo = Math.max(a1.y, b1.y);
    const overlapHi = Math.min(a1.y + a1.height, b1.y + b1.height);
    // Precondition: *neither* default centre lies inside the overlap.
    expect(a1.y + a1.height / 2).toBeLessThan(overlapLo);
    expect(b1.y + b1.height / 2).toBeGreaterThan(overlapHi);

    let totalBends = 0;
    for (const id of ["p1", "p2", "p3"]) {
      const path = solved.paths[id]!;
      totalBends += path.bendCount;
      expect(path.bendCount).toBe(0);
      expect(path.points).toHaveLength(2);
      expect(path.points[0]!.y).toBeGreaterThanOrEqual(overlapLo - 1e-3);
      expect(path.points[0]!.y).toBeLessThanOrEqual(overlapHi + 1e-3);
    }
    expect(totalBends).toBe(0);
    expect(solved.warnings).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// 3. Region-obstacle-shifted straight lane (class-model note + composition)
// ----------------------------------------------------------------------------

/**
 * A note above a package whose top border carries a decorative mounted tab. The
 * note→node connector's default lane would strike the tab, so `shiftStraightLane`
 * re-selects a clear lane inside the overlap; the node→store composition is a clean
 * face-overlap lane.
 */
function borderTabScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_note: paramRegion("reg_note", 220, 50, "entity.secondary", 4),
        reg_pkg: paramRegion("reg_pkg", 300, 420, "zone.boundary", 3),
        reg_node: paramRegion("reg_node", 240, 180, "entity.primary", 5),
        reg_tab: paramRegion("reg_tab", 40, 25, "zone.boundary", 6),
        reg_store: paramRegion("reg_store", 220, 160, "entity.primary", 5),
      },
      paths: {
        path_note: orthogonalPath("path_note", "reg_note", "reg_node"),
        path_comp: orthogonalPath("path_comp", "reg_node", "reg_store"),
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_pkg", "reg_pkg", "reg_note", 0, 120),
        {
          id: "c_node",
          type: "contain",
          parentRegionId: "reg_pkg",
          childIds: ["reg_node"],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.md",
        } as SpatialConstraint,
        {
          id: "m_tab",
          type: "mount",
          entityId: "reg_tab",
          parentRegionId: "reg_pkg",
          position: "top",
          at: 0.5,
        } as SpatialConstraint,
        offset("o_store", "reg_store", "reg_pkg", 20, 460),
      ],
    },
  };
}

describe("Milestone-21 §3 — obstacle-shifted straight lane past a border-mounted tab", () => {
  it("shifts the note→node lane clear of the tab and straightens the composition", () => {
    const scene = borderTabScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const tab = solved.regions.reg_tab!.bounds;
    const note = solved.regions.reg_note!.bounds;
    const node = solved.regions.reg_node!.bounds;

    const notePath = solved.paths.path_note!;
    expect(notePath.bendCount).toBe(0);
    expect(notePath.points).toHaveLength(2);
    // A clean vertical lane re-projected into the note/node face overlap.
    expect(notePath.points[0]!.x).toBeCloseTo(notePath.points[1]!.x, 6);
    expect(notePath.points[0]!.x).toBeGreaterThanOrEqual(note.x - 1e-3);
    expect(notePath.points[0]!.x).toBeLessThanOrEqual(node.x + node.width + 1e-3);
    // The lane clears the tab's raw footprint entirely.
    expect(runsAlongBorder(notePath.points, tab, 0.5)).toBe(false);
    const laneX = notePath.points[0]!.x;
    const tabClear =
      laneX <= tab.x - 0.5 || laneX >= tab.x + tab.width + 0.5;
    expect(tabClear).toBe(true);
    expect(
      notePath.points.some((p) =>
        segmentIntersectsBoxInterior(
          p,
          notePath.points[notePath.points.length - 1]!,
          tab,
          0.5
        )
      )
    ).toBe(false);

    const comp = solved.paths.path_comp!;
    expect(comp.bendCount).toBe(0);
    expect(comp.points).toHaveLength(2);
    expect(comp.points[0]!.x).toBeCloseTo(comp.points[1]!.x, 6);

    expect(warningCodes(solved)).not.toContain("SEGMENT_ON_BORDER");
    expect(solved.warnings).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// 4. `nonInflatedObstacleBounds` BORDER_EPS safety
// ----------------------------------------------------------------------------

/**
 * A mounted port on a host card, plus a blocker straddling the source→port lane.
 * The host keeps its raw (un-inflated) bounds, so the shifted straight lane must
 * stay `BORDER_EPS`-clear of the host border (never `SEGMENT_ON_BORDER`).
 */
function mountedPortLaneScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_src: paramRegion("reg_src", 220, 60, "entity.primary", 5),
        reg_host: paramRegion("reg_host", 140, 120, "entity.secondary", 6),
        reg_port: paramRegion("reg_port", 16, 16, "entity.primary", 8),
        reg_block: paramRegion("reg_block", 20, 30, "entity.status.danger", 7),
      },
      paths: {
        path_sp: orthogonalPath("path_sp", "reg_src", "reg_port"),
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_host", "reg_host", "reg_src", 40, 180),
        {
          id: "m_port",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_host",
          position: "top",
          at: 0.5,
        } as SpatialConstraint,
        offset("o_block", "reg_block", "reg_src", 83, 120),
      ],
    },
  };
}

describe("Milestone-21 §3 — nonInflatedObstacleBounds BORDER_EPS safety", () => {
  it("shifts a straight lane clear of a blocker while keeping it off the non-inflated mount-host border", () => {
    const scene = mountedPortLaneScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const host = solved.regions.reg_host!.bounds;
    const block = solved.regions.reg_block!.bounds;
    const path = solved.paths.path_sp!;

    // The default centre lane is blocked by the inflated blocker, so the router
    // re-selects a clear straight lane (0 bends) rather than falling through to A*.
    expect(path.bendCount).toBe(0);
    expect(path.points).toHaveLength(2);
    expect(path.points[0]!.x).toBeCloseTo(path.points[1]!.x, 6);
    expect(
      segmentIntersectsBoxInterior(
        path.points[0]!,
        path.points[1]!,
        {
          x: block.x - 10,
          y: block.y - 10,
          width: block.width + 20,
          height: block.height + 20,
        },
        0.5
      )
    ).toBe(false);

    // The raw (un-inflated) mount host keeps its exact bounds in the lane's border
    // scope; the shifted lane stays `BORDER_EPS`-clear of it.
    const laneX = path.points[0]!.x;
    expect(Math.abs(laneX - host.x)).toBeGreaterThan(0.5);
    expect(Math.abs(laneX - (host.x + host.width))).toBeGreaterThan(0.5);
    expect(segmentIntersectsBoxInterior(path.points[0]!, path.points[1]!, host, 0.5)).toBe(
      false
    );
    expect(runsAlongBorder(path.points, host, 0.5)).toBe(false);
    expect(warningCodes(solved)).not.toContain("SEGMENT_ON_BORDER");
    expect(solved.warnings).toEqual([]);
  });

  it("is byte-identical across repeated solves", () => {
    const first = solveSceneGraph(mountedPortLaneScene(), createResolver());
    const second = solveSceneGraph(mountedPortLaneScene(), createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});
