import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Path,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { compileMacro, type UseCaseMacroInput } from "@udsg/compiler";
import { solveSceneGraph, type SolvedSceneGraph } from "@udsg/solver";

// ============================================================================
// Milestone-21 §4 — crossing-aware shared-face slot ordering
//
// `computeMultiPortFaceSlots` orders the `[0.2, 0.8]` slots on a shared target
// face by each path's *resolved straight-lane coordinate* (the coordinate the §3
// face-overlap widening re-projects an aligned path onto) rather than its raw
// box-centroid attachment. Non-overlapping lateral fan-ins therefore stay on the
// clear outer side of an aligned sibling lane (`Finding 5`, `PATH_CROSSING`-free).
//
// The §3 face-overlap widening is also crossing-aware: a straight lane that would
// cross an already-routed sibling connector is rejected (and `shiftStraightLane`
// re-selects a clear lane, or the A* channel router detours) so the widened
// fast-path never introduces a `PATH_CROSSING`. This resolves the §3 fallout on the
// `uml-usecase` shared `browse.left` face.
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
  return {
    id,
    type: "offset",
    entityId,
    referenceEntityId,
    delta: { dx, dy },
  } as SpatialConstraint;
}

function warningCodes(solved: SolvedSceneGraph): string[] {
  return solved.warnings.map((w) => w.code);
}

/** True when a routed path crosses another at an interior segment intersection. */
function segmentsCross(
  a: readonly { x: number; y: number }[],
  b: readonly { x: number; y: number }[]
): boolean {
  const cross = (
    p: { x: number; y: number },
    q: { x: number; y: number },
    r: { x: number; y: number }
  ): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const segSeg = (
    p1: { x: number; y: number },
    p2: { x: number; y: number },
    p3: { x: number; y: number },
    p4: { x: number; y: number }
  ): boolean => {
    const d1 = cross(p3, p4, p1);
    const d2 = cross(p3, p4, p2);
    const d3 = cross(p1, p2, p3);
    const d4 = cross(p1, p2, p4);
    return (
      ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) &&
      ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6))
    );
  };
  for (let i = 0; i + 1 < a.length; i++) {
    for (let j = 0; j + 1 < b.length; j++) {
      if (segSeg(a[i]!, a[i + 1]!, b[j]!, b[j + 1]!)) return true;
    }
  }
  return false;
}

// ----------------------------------------------------------------------------
// 1. `stress-backend-packages` crossing-aware fan-in (`6 → 2`)
// ----------------------------------------------------------------------------
//
// A vertical `api → application → domain` chain plus a lateral
// `infrastructure → domain` fan-in. Pre-§3 every connector was a 2-bend Z (6
// bends); the §3 face-overlap widening collapses the chain onto straight lanes
// (api→app and app→domain → 0) while the lateral fan-in stays a 2-bend route —
// 2 bends total, `warnings: []`.

function backendFanInScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_api: paramRegion("reg_api", 220, 80),
        reg_infra: paramRegion("reg_infra", 220, 80),
        reg_app: paramRegion("reg_app", 300, 90),
        reg_dom: paramRegion("reg_dom", 560, 90),
      },
      paths: {
        p_api_app: orthogonalPath("p_api_app", "reg_api", "reg_app"),
        p_app_dom: orthogonalPath("p_app_dom", "reg_app", "reg_dom"),
        p_infra_dom: orthogonalPath("p_infra_dom", "reg_infra", "reg_dom"),
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_infra", "reg_infra", "reg_api", 600, 0),
        offset("o_app", "reg_app", "reg_api", 0, 220),
        offset("o_dom", "reg_dom", "reg_api", 0, 440),
      ],
    },
  };
}

describe("Milestone-21 §4 — crossing-aware fan-in (stress-backend-packages geometry)", () => {
  it("aligns the package chain to straight lanes and keeps the lateral fan-in crossing-free (6 → 2)", () => {
    const scene = backendFanInScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const apiApp = solved.paths.p_api_app!;
    const appDom = solved.paths.p_app_dom!;
    const infraDom = solved.paths.p_infra_dom!;

    // The two chain connectors collapse onto 0-bend vertical lanes.
    expect(apiApp.bendCount).toBe(0);
    expect(apiApp.points).toHaveLength(2);
    expect(apiApp.points[0]!.x).toBeCloseTo(apiApp.points[1]!.x, 6);
    expect(appDom.bendCount).toBe(0);
    expect(appDom.points).toHaveLength(2);
    expect(appDom.points[0]!.x).toBeCloseTo(appDom.points[1]!.x, 6);

    // The lateral `infrastructure → domain` fan-in stays a clean 2-bend Z.
    expect(infraDom.bendCount).toBe(2);
    expect(infraDom.points).toHaveLength(4);

    const totalBends = apiApp.bendCount + appDom.bendCount + infraDom.bendCount;
    expect(totalBends).toBe(2);

    // No connector crosses another.
    expect(segmentsCross(apiApp.points, infraDom.points)).toBe(false);
    expect(segmentsCross(appDom.points, infraDom.points)).toBe(false);
    expect(warningCodes(solved)).not.toContain("PATH_CROSSING");
    expect(solved.warnings).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// 2. Crossing-aware shared-face slot ordering (3 fan-ins on `domain.top`)
// ----------------------------------------------------------------------------
//
// `domain.top` is shared by three connectors: `app → domain` and
// `infra → domain` (both align to straight lanes) and a lateral `extra → domain`
// fan-in (2-bend Z). Ordering the `[0.2, 0.8]` slots by the raw opposite-endpoint
// coordinate placed the lateral fan-in to the *right* of the aligned `infra` lane,
// so its horizontal leg crossed it (`PATH_CROSSING`). Ordering by the resolved
// straight-lane coordinate instead keeps the lateral fan-in on the clear outer
// (left) side, clear of every aligned lane — `warnings: []`.

function sharedFaceOrderingScene(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_api: paramRegion("reg_api", 200, 80),
        reg_infra: paramRegion("reg_infra", 200, 80),
        reg_app: paramRegion("reg_app", 300, 90),
        reg_dom: paramRegion("reg_dom", 560, 90),
        reg_extra: paramRegion("reg_extra", 200, 80),
      },
      paths: {
        p_api_app: orthogonalPath("p_api_app", "reg_api", "reg_app"),
        p_app_dom: orthogonalPath("p_app_dom", "reg_app", "reg_dom"),
        p_infra_dom: orthogonalPath("p_infra_dom", "reg_infra", "reg_dom"),
        p_extra_dom: orthogonalPath("p_extra_dom", "reg_extra", "reg_dom"),
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        offset("o_infra", "reg_infra", "reg_api", 150, -300),
        offset("o_app", "reg_app", "reg_api", -50, 220),
        offset("o_dom", "reg_dom", "reg_api", 150, 440),
        offset("o_extra", "reg_extra", "reg_api", 0, -440),
      ],
    },
  };
}

describe("Milestone-21 §4 — crossing-aware shared-face slot ordering", () => {
  it("keeps a lateral fan-in on the clear outer side of the aligned sibling lanes", () => {
    const scene = sharedFaceOrderingScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const appDom = solved.paths.p_app_dom!;
    const infraDom = solved.paths.p_infra_dom!;
    const extraDom = solved.paths.p_extra_dom!;

    // Two aligned siblings collapse onto straight vertical lanes.
    expect(appDom.bendCount).toBe(0);
    expect(infraDom.bendCount).toBe(0);

    // The lateral fan-in stays a 2-bend Z.
    expect(extraDom.bendCount).toBe(2);
    expect(extraDom.points).toHaveLength(4);

    const appLaneX = appDom.points[0]!.x;
    const infraLaneX = infraDom.points[0]!.x;
    // The lateral fan-in's horizontal leg terminates to the *left* of the long
    // aligned `infra` lane it would otherwise cross, keeping it on the clear outer
    // side.
    const lateralLegEndX = extraDom.points[2]!.x;
    expect(lateralLegEndX).toBeLessThan(infraLaneX);
    // The aligned `app` lane is further left but shorter; the lateral leg runs above
    // it, so the two never intersect.
    expect(appLaneX).toBeLessThan(infraLaneX);

    for (const [a, b] of [
      [appDom, infraDom],
      [appDom, extraDom],
      [infraDom, extraDom],
    ] as const) {
      expect(segmentsCross(a.points, b.points)).toBe(false);
    }
    expect(warningCodes(solved)).not.toContain("PATH_CROSSING");
    expect(solved.warnings).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// 3. `uml-usecase` shared `browse.left` pair (the §3 fallout)
// ----------------------------------------------------------------------------
//
// `path_checkout_to_browse` detours around a region obstacle into `browse.left`
// while `path_customer_to_browse` (a 7.35px face overlap) would straighten across
// that detour. §3's any-overlap widening introduced a `PATH_CROSSING` here; §4's
// crossing-aware alignment declines the straight lane (the aligned lane is clear
// of every obstacle but crosses the routed sibling), so the pair is
// `PATH_CROSSING`-free again with `warnings: []`.

const USECASE_CANONICAL: UseCaseMacroInput = {
  macro: "usecase",
  themeId: "blueprint-light",
  system: { id: "shop", label: "Online Shopping" },
  direction: "LR",
  actors: [
    { id: "customer", label: "Customer" },
    { id: "payment_gateway", label: "Payment Gateway", side: "right", icon: "globe" },
  ],
  usecases: [
    { id: "browse", label: "Browse Catalog" },
    { id: "checkout", label: "Checkout" },
    { id: "pay", label: "Pay" },
  ],
  relationships: [
    { from: "customer", to: "browse", kind: "association" },
    { from: "customer", to: "checkout", kind: "association" },
    { from: "checkout", to: "pay", kind: "include" },
    { from: "pay", to: "payment_gateway", kind: "association" },
    { from: "checkout", to: "browse", kind: "extend" },
    { id: "gen", from: "browse", to: "pay", kind: "generalization" },
  ],
};

describe("Milestone-21 §4 — shared-face crossing resolution (uml-usecase browse.left)", () => {
  it("routes the checkout detour and customer connector on browse.left without crossing", () => {
    const graph = compileMacro(USECASE_CANONICAL);
    const solved = solveSceneGraph(graph, createResolver());

    const checkoutToBrowse = solved.paths.path_checkout_to_browse!;
    const customerToBrowse = solved.paths.path_customer_to_browse!;

    // Both attach to the shared `browse` left face.
    expect(checkoutToBrowse.endPort).toBe("left");
    expect(customerToBrowse.endPort).toBe("left");

    // The region-blocked `checkout → browse` detour stays multi-bend; the customer
    // connector declines the crossing straight lane and detours around it instead.
    expect(checkoutToBrowse.bendCount).toBeGreaterThanOrEqual(2);
    expect(customerToBrowse.bendCount).toBeGreaterThanOrEqual(2);

    expect(segmentsCross(checkoutToBrowse.points, customerToBrowse.points)).toBe(false);
    expect(warningCodes(solved)).not.toContain("PATH_CROSSING");
    expect(solved.warnings).toEqual([]);
  });
});

// ----------------------------------------------------------------------------
// 4. Determinism / re-solve
// ----------------------------------------------------------------------------

describe("Milestone-21 §4 — determinism", () => {
  it("is byte-identical across repeated solves of both canonical scenes", () => {
    const firstFanIn = solveSceneGraph(backendFanInScene(), createResolver());
    const secondFanIn = solveSceneGraph(backendFanInScene(), createResolver());
    expect(JSON.stringify(secondFanIn)).toBe(JSON.stringify(firstFanIn));

    const firstOrder = solveSceneGraph(sharedFaceOrderingScene(), createResolver());
    const secondOrder = solveSceneGraph(sharedFaceOrderingScene(), createResolver());
    expect(JSON.stringify(secondOrder)).toBe(JSON.stringify(firstOrder));
  });
});
