import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Path,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import {
  solveSceneGraph,
  type LayoutWarning,
  type SolvedSceneGraph,
} from "@udsg/solver";

// ============================================================================
// Milestone-21 §6 — Atomic shared-face group re-homing (Work Item 3)
//
// `computeMultiPortFaceSlots` groups `orthogonal` endpoints by their resolved
// `(regionId, port)` cardinal face and spreads `N >= 2` of them across `[0.2, 0.8]`.
// That legacy grouping can pin several edges onto a face whose routes are more
// expensive than an adjacent lateral/vertical face. §6 evaluates a multi-edge
// `"auto"` face group as a whole and, when re-homing the *eligible* members onto an
// adjacent face (`left`/`right` for a `bottom`/`top` face, `top`/`bottom` otherwise)
// strictly reduces the group's estimated bends, commits the re-assignment
// **atomically** — the members that stay keep their base `t`, so a straight sibling
// is never re-spread/broken (`Finding 3`).
//
// Guardrails: explicit `endpoint.port` locks and Milestone-15 `computeSharedTrunkGroups`
// bus paths are never re-homed, and a group whose re-homed exit stubs would cross a
// straight sibling's lane is left untouched (`PATH_CROSSING`-free).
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
  startPort?: Path["start"]["port"],
  endPort?: Path["end"]["port"]
): Path {
  return {
    id,
    kind: "path",
    zIndex: 20,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "orthogonal",
    start: { targetIds: [from], ...(startPort ? { port: startPort } : {}) },
    end: { targetIds: [to], ...(endPort ? { port: endPort } : {}) },
    startMarker: "none",
    endMarker: "arrow_filled",
  };
}

function scene(
  regions: Record<string, Region>,
  paths: Record<string, Path>,
  constraints: SpatialConstraint[]
): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: { fields: rootField(), regions, paths, glyphs: {} },
    operators: { booleans: [], constraints },
  };
}

function warningCodes(solved: SolvedSceneGraph): LayoutWarning["code"][] {
  return solved.warnings.map((w) => w.code);
}

function bendCount(path: SolvedSceneGraph["paths"][string]): number {
  const points = path.points;
  let bends = 0;
  for (let i = 1; i + 1 < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const c = points[i + 1]!;
    const v1 = { x: b.x - a.x, y: b.y - a.y };
    const v2 = { x: c.x - b.x, y: c.y - b.y };
    if (Math.abs(v1.x * v2.y - v1.y * v2.x) > 1e-3) bends++;
  }
  return bends;
}

function totalBends(solved: SolvedSceneGraph): number {
  return Object.values(solved.paths).reduce((sum, p) => sum + bendCount(p), 0);
}

// ----------------------------------------------------------------------------
// Canonical `stress-ecommerce-class` multi-edge `Order.bottom` scene.
//
// A host `Order` with a shared `bottom` face carrying three edges:
//   - `reg_hub_a` (below-left, disjoint)  -> re-homes onto `Order.left`
//   - `reg_hub_c` (below-left, disjoint)  -> re-homes onto `Order.left`
//   - `reg_hub_b` (directly below, overlap) -> the STRAIGHT sibling, stays at `0`.
//
// The base `[0.2, 0.8]` shared-face spread forces all three onto `Order.bottom`,
// routing `a`/`c` as 2+-bend Zs (baseline == 6 bends). §6 re-homes the two eligible
// members as one group, leaving the straight sibling's slot untouched (`Finding 3`).
// ----------------------------------------------------------------------------

interface HubSpec {
  dx: number;
  dy: number;
  width?: number;
  height?: number;
  startPort?: Path["start"]["port"];
}

function multiEdgeScene(spec: { a?: HubSpec; b?: HubSpec; c?: HubSpec; d?: HubSpec } = {}): UniversalDiagramSceneGraph {
  const a = spec.a ?? { dx: -280, dy: 300 };
  const b = spec.b ?? { dx: 0, dy: 200 };
  const c = spec.c ?? { dx: -200, dy: 220 };
  const build = (key: string, hub: HubSpec): [Region, Path, SpatialConstraint] => [
    paramRegion(`reg_hub_${key}`, hub.width ?? 90, hub.height ?? 50),
    orthogonalPath(`path_hub_${key}`, "reg_order", `reg_hub_${key}`, hub.startPort),
    offset(`off_${key}`, `reg_hub_${key}`, "reg_order", hub.dx, hub.dy),
  ];
  const [ra, pa, ca] = build("a", a);
  const [rb, pb, cb] = build("b", b);
  const [rc, pc, cc] = build("c", c);
  const regions: Record<string, Region> = {
    reg_order: paramRegion("reg_order", 200, 100),
    reg_hub_a: ra,
    reg_hub_b: rb,
    reg_hub_c: rc,
  };
  const paths: Record<string, Path> = {
    path_hub_a: pa,
    path_hub_b: pb,
    path_hub_c: pc,
  };
  const constraints: SpatialConstraint[] = [ca, cb, cc];
  if (spec.d) {
    const [rd, pd, cd] = build("d", spec.d);
    regions.reg_hub_d = rd;
    paths.path_hub_d = pd;
    constraints.push(cd);
  }
  return scene(regions, paths, constraints);
}

describe("Milestone-21 §6 — atomic shared-face group re-homing", () => {
  it("re-homes a multi-edge `auto` face as a whole group (6 → 2 bends, warnings [])", () => {
    const autoScene = multiEdgeScene();
    assertValidSceneGraph(autoScene);
    const auto = solveSceneGraph(autoScene, createResolver());

    // §6 re-homed both eligible members onto `Order.left` atomically; the straight
    // sibling stays on `Order.bottom` at 0 bends.
    expect(auto.paths.path_hub_a!.startPort).toBe("left");
    expect(auto.paths.path_hub_c!.startPort).toBe("left");
    expect(auto.paths.path_hub_b!.startPort).toBe("bottom");
    expect(bendCount(auto.paths.path_hub_a!)).toBe(1);
    expect(bendCount(auto.paths.path_hub_c!)).toBe(1);
    expect(bendCount(auto.paths.path_hub_b!)).toBe(0);
    expect(totalBends(auto)).toBe(2);
    expect(warningCodes(auto)).toEqual([]);

    // Explicit `bottom` locks reproduce the pre-§6 baseline (the legacy shared-face
    // spread): the same three edges cost 6 bends.
    const pinnedScene = multiEdgeScene({
      a: { dx: -280, dy: 300, startPort: "bottom" },
      c: { dx: -200, dy: 220, startPort: "bottom" },
    });
    assertValidSceneGraph(pinnedScene);
    const pinned = solveSceneGraph(pinnedScene, createResolver());
    expect(totalBends(pinned)).toBe(6);
    expect(pinned.paths.path_hub_a!.startPort).toBe("bottom");
    expect(pinned.paths.path_hub_c!.startPort).toBe("bottom");
    expect(bendCount(pinned.paths.path_hub_b!)).toBe(0);
  });

  it("Finding 3 atomicity — a partial single-edge re-home does not re-spread the straight sibling (and is sub-optimal)", () => {
    const autoScene = multiEdgeScene();
    assertValidSceneGraph(autoScene);
    const auto = solveSceneGraph(autoScene, createResolver());
    const sibling = auto.paths.path_hub_b!;

    // The straight sibling is preserved: still attached on the shared `bottom`
    // face with a single 2-point straight lane (0 bends).
    expect(sibling.startPort).toBe("bottom");
    expect(sibling.points).toHaveLength(2);
    expect(sibling.points[0]!.x).toBeCloseTo(sibling.points[1]!.x, 6);
    expect(bendCount(sibling)).toBe(0);
    expect(warningCodes(auto)).toEqual([]);

    // Counterfactual: re-homing only `a` (leaving `c` on `bottom`) leaves the group
    // at 4 bends — an atomic whole-group commit is required for the 6 → 2 recovery.
    const partialScene = multiEdgeScene({ a: { dx: -280, dy: 300, startPort: "left" } });
    assertValidSceneGraph(partialScene);
    const partial = solveSceneGraph(partialScene, createResolver());
    expect(totalBends(partial)).toBe(4);
    expect(partial.paths.path_hub_b!.startPort).toBe("bottom");
    expect(bendCount(partial.paths.path_hub_b!)).toBe(0);
  });

  it("never re-homes an explicit endpoint.port lock (while re-homing the auto siblings)", () => {
    // `a` keeps an explicit `bottom` lock; `c` and `d` are auto-eligible, so §6
    // fires (≥2 eligible) and re-homes them while leaving `a` in place.
    const lockedScene = multiEdgeScene({
      a: { dx: -280, dy: 300, startPort: "bottom" },
      c: { dx: -220, dy: 240 },
      d: { dx: -360, dy: 380 },
    });
    assertValidSceneGraph(lockedScene);
    const solved = solveSceneGraph(lockedScene, createResolver());
    // `a` keeps its explicit bottom lock even though §6 re-homes its auto siblings.
    expect(solved.paths.path_hub_a!.startPort).toBe("bottom");
    expect(solved.paths.path_hub_a!.points[0]!.y).toBeCloseTo(
      solved.regions.reg_order!.bounds.y + solved.regions.reg_order!.bounds.height,
      6
    );
    expect(solved.paths.path_hub_c!.startPort).toBe("left");
    expect(solved.paths.path_hub_d!.startPort).toBe("left");
    expect(solved.warnings).toEqual([]);
  });

  it("preserves a Milestone-15 shared-trunk bus group while re-homing a separate auto face", () => {
    const busScene = scene(
      {
        reg_bus: paramRegion("reg_bus", 120, 50),
        reg_bus_c1: paramRegion("reg_bus_c1", 100, 50),
        reg_bus_c2: paramRegion("reg_bus_c2", 100, 50),
        reg_bus_c3: paramRegion("reg_bus_c3", 100, 50),
        reg_auto: paramRegion("reg_auto", 200, 100),
        reg_hub_a: paramRegion("reg_hub_a", 90, 50),
        reg_hub_c: paramRegion("reg_hub_c", 90, 50),
      },
      {
        bus_1: orthogonalPath("bus_1", "reg_bus", "reg_bus_c1", "bottom", "top"),
        bus_2: orthogonalPath("bus_2", "reg_bus", "reg_bus_c2", "bottom", "top"),
        bus_3: orthogonalPath("bus_3", "reg_bus", "reg_bus_c3", "bottom", "top"),
        path_hub_a: orthogonalPath("path_hub_a", "reg_auto", "reg_hub_a"),
        path_hub_c: orthogonalPath("path_hub_c", "reg_auto", "reg_hub_c"),
      },
      [
        { id: "d_cx", type: "distribute", entityIds: ["reg_bus_c1", "reg_bus_c2", "reg_bus_c3"], axis: "x", monotonic: true, gapToken: "space.xxl" } as SpatialConstraint,
        { id: "d_y1", type: "distribute", entityIds: ["reg_bus", "reg_bus_c1"], axis: "y", monotonic: true, gapToken: "space.xxl" } as SpatialConstraint,
        { id: "d_y2", type: "distribute", entityIds: ["reg_bus", "reg_bus_c2"], axis: "y", monotonic: true, gapToken: "space.xxl" } as SpatialConstraint,
        { id: "d_y3", type: "distribute", entityIds: ["reg_bus", "reg_bus_c3"], axis: "y", monotonic: true, gapToken: "space.xxl" } as SpatialConstraint,
        offset("off_auto", "reg_auto", "reg_bus", -500, 0),
        offset("off_a", "reg_hub_a", "reg_auto", -280, 300),
        offset("off_c", "reg_hub_c", "reg_auto", -200, 220),
      ]
    );
    assertValidSceneGraph(busScene);
    const solved = solveSceneGraph(busScene, createResolver());

    // The bus group is untouched: all three stems share one trunk from `reg_bus`.
    const busParent = solved.regions.reg_bus!.bounds;
    for (const id of ["bus_1", "bus_2", "bus_3"]) {
      const p = solved.paths[id]!;
      expect(p.points[0]!.x).toBeCloseTo(busParent.x + busParent.width / 2, 6);
      expect(p.points[0]!.y).toBeCloseTo(busParent.y + busParent.height, 6);
      expect(p.points[1]!.x).toBeCloseTo(p.points[0]!.x, 6);
    }
    expect(solved.paths.bus_2!.points[1]!.y).toBeCloseTo(solved.paths.bus_1!.points[1]!.y, 6);

    // The separate multi-edge auto face still re-homes atomically.
    expect(solved.paths.path_hub_a!.startPort).toBe("left");
    expect(solved.paths.path_hub_c!.startPort).toBe("left");
    expect(solved.warnings).toEqual([]);
  });

  it("is byte-identical across repeated solves", () => {
    const first = solveSceneGraph(multiEdgeScene(), createResolver());
    const second = solveSceneGraph(multiEdgeScene(), createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});
