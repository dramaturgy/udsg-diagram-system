import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Glyph,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";

// ============================================================================
// Milestone-18 §0 — General Tier-2 solver hardening
// (contained-descendant exclusion, multi-anchor label extents, free-group
//  Dagre ranking / bottom-up wrapping, post-wrap EncloseConstraint timing)
// ============================================================================

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function paramRegion(
  id: string,
  width: number,
  height: number,
  zIndex = 10,
  extra: Partial<Region> = {}
): Region {
  return {
    id,
    kind: "region",
    zIndex,
    semanticRole: "entity.primary",
    fieldId: "field_root",
    definition: { mode: "parametric", shape: "rectangle", width, height },
    clipChildren: false,
    ...extra,
  };
}

function textGlyph(id: string, value: string, maxWidth?: number): Glyph {
  return {
    id,
    kind: "glyph",
    zIndex: 30,
    semanticRole: "label.default",
    fieldId: "field_root",
    content: { contentType: "text", text: value, ...(maxWidth ? { maxWidth } : {}) },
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
  start: string,
  end: string,
  extra: Record<string, unknown> = {}
): UniversalDiagramSceneGraph["entities"]["paths"] {
  return {
    [id]: {
      id,
      kind: "path",
      zIndex: 20,
      semanticRole: "connector.sync",
      fieldId: "field_root",
      curveType: "orthogonal",
      startMarker: "none",
      endMarker: "arrow_filled",
      start: { targetIds: [start] },
      end: { targetIds: [end] },
      ...extra,
    } as never,
  };
}

function compartmentConstraints(
  wrapperId: string,
  childIds: string[]
): SpatialConstraint[] {
  return [
    {
      id: `c_${wrapperId}`,
      type: "contain",
      parentRegionId: wrapperId,
      childIds,
      layout: "stack_v",
      align: "stretch",
      paddingToken: "space.none",
      gapToken: "space.none",
    } as SpatialConstraint,
  ];
}

const centerY = (b: { y: number; height: number }): number => b.y + b.height / 2;

// ---------------------------------------------------------------------------
// (a) Flush-compartment descendants are excluded from routing/label diagnostics
// ---------------------------------------------------------------------------
describe("Milestone-18 §0 — contained-descendant exclusion", () => {
  function compartmentedEdgeScene() {
    return {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("topological", { direction: "LR" }),
        regions: {
          reg_a: paramRegion("reg_a", 140, 100, 10, {
            semanticRole: "zone.boundary",
          }),
          reg_a_c0: paramRegion("reg_a_c0", 140, 50),
          reg_a_c1: paramRegion("reg_a_c1", 140, 50),
          reg_b: paramRegion("reg_b", 140, 100, 10, {
            semanticRole: "zone.boundary",
          }),
          reg_b_c0: paramRegion("reg_b_c0", 140, 50),
          reg_b_c1: paramRegion("reg_b_c1", 140, 50),
        },
        paths: orthogonalPath("path_ab", "reg_a", "reg_b"),
        glyphs: {
          glyph_mid: textGlyph("glyph_mid", "wide association label"),
          glyph_from: textGlyph("glyph_from", "0..*"),
        },
      },
      operators: {
        booleans: [],
        constraints: [
          ...compartmentConstraints("reg_a", ["reg_a_c0", "reg_a_c1"]),
          ...compartmentConstraints("reg_b", ["reg_b_c0", "reg_b_c1"]),
          {
            id: "a_mid",
            type: "anchor",
            entityId: "glyph_mid",
            targetId: "path_ab",
            position: 0.5,
          } as SpatialConstraint,
          {
            id: "a_from",
            type: "anchor",
            entityId: "glyph_from",
            targetId: "path_ab",
            position: 0.2,
          } as SpatialConstraint,
        ],
      },
    } satisfies UniversalDiagramSceneGraph;
  }

  it("does not flag a connector/label against its own target's compartment children", () => {
    const scene = compartmentedEdgeScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const descendantWarnings = solved.warnings.filter((w) =>
      w.entityIds.some(
        (id) => id === "reg_a_c0" || id === "reg_a_c1" || id === "reg_b_c0" || id === "reg_b_c1"
      )
    );
    expect(descendantWarnings).toEqual([]);
  });

  it("keeps a flush-compartmented straight connector crisp (no inflation detour)", () => {
    const scene = compartmentedEdgeScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const path = solved.paths.path_ab!;
    expect(path.bendCount).toBe(0);
    expect(path.points).toHaveLength(2);
    expect(path.points[0]!.y).toBeCloseTo(path.points[1]!.y, 2);
  });
});

// ---------------------------------------------------------------------------
// (b) Mounted port on a compartmented host stays collinear-snap eligible
// ---------------------------------------------------------------------------
describe("Milestone-18 §0 — mounted port on compartmented host", () => {
  it("routes a straight collinear run into a port on a compartmented node", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("topological", { direction: "LR" }),
        regions: {
          reg_a: paramRegion("reg_a", 140, 100, 10, { semanticRole: "zone.boundary" }),
          reg_a_c0: paramRegion("reg_a_c0", 140, 50),
          reg_a_c1: paramRegion("reg_a_c1", 140, 50),
          reg_port_a: paramRegion("reg_port_a", 12, 12, 11, { tokenOverrides: { fill: "none" } }),
          reg_b: paramRegion("reg_b", 140, 100, 10, { semanticRole: "zone.boundary" }),
          reg_b_c0: paramRegion("reg_b_c0", 140, 50),
          reg_b_c1: paramRegion("reg_b_c1", 140, 50),
          reg_port_b: paramRegion("reg_port_b", 12, 12, 11, { tokenOverrides: { fill: "none" } }),
        },
        paths: orthogonalPath("path_ab", "reg_port_a", "reg_port_b"),
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          ...compartmentConstraints("reg_a", ["reg_a_c0", "reg_a_c1"]),
          ...compartmentConstraints("reg_b", ["reg_b_c0", "reg_b_c1"]),
          { id: "m_a", type: "mount", entityId: "reg_port_a", parentRegionId: "reg_a", position: "right", at: 0.5 } as SpatialConstraint,
          { id: "m_b", type: "mount", entityId: "reg_port_b", parentRegionId: "reg_b", position: "left", at: 0.5 } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const path = solved.paths.path_ab!;
    const a = solved.regions.reg_a!.bounds;
    const b = solved.regions.reg_b!.bounds;
    const portA = solved.regions.reg_port_a!.bounds;

    expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1e-6);
    expect(path.bendCount).toBe(0);
    expect(path.points).toHaveLength(2);
    expect(path.points[0]!.y).toBeCloseTo(path.points[1]!.y, 2);
    // Port straddles the host's solved right face.
    expect(portA.x + portA.width / 2).toBeCloseTo(a.x + a.width, 2);
    expect(centerY(portA)).toBeCloseTo(centerY(a), 2);
  });
});

// ---------------------------------------------------------------------------
// (c) Multi-anchor extents accumulate so Dagre clears every stacked label
// ---------------------------------------------------------------------------
describe("Milestone-18 §0 — multi-anchor path label extents", () => {
  const WIDE = "a wide multiplicity label that spans the rank gap";

  function multiAnchorScene(anchors: Array<{ id: string; t: number }>) {
    const glyphs: Record<string, Glyph> = {};
    const constraints: SpatialConstraint[] = [];
    for (const a of anchors) {
      glyphs[a.id] = textGlyph(a.id, WIDE);
      constraints.push({
        id: `anc_${a.id}`,
        type: "anchor",
        entityId: a.id,
        targetId: "path_ab",
        position: a.t,
      } as SpatialConstraint);
    }
    return {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("topological", { direction: "LR" }),
        regions: {
          reg_a: paramRegion("reg_a", 140, 100),
          reg_b: paramRegion("reg_b", 140, 100),
        },
        paths: orthogonalPath("path_ab", "reg_a", "reg_b"),
        glyphs,
      },
      operators: { booleans: [], constraints },
    } satisfies UniversalDiagramSceneGraph;
  }

  const rankGap = (scene: UniversalDiagramSceneGraph): number => {
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const a = solved.regions.reg_a!.bounds;
    const b = solved.regions.reg_b!.bounds;
    return b.x - (a.x + a.width);
  };

  it("reserves space for every anchor extent (not just the last one)", () => {
    const single = rankGap(multiAnchorScene([{ id: "g1", t: 0.5 }]));
    const triple = rankGap(
      multiAnchorScene([
        { id: "g1", t: 0.15 },
        { id: "g2", t: 0.5 },
        { id: "g3", t: 0.85 },
      ])
    );
    // Accumulated extents must widen the rank gap well beyond a single label.
    expect(triple).toBeGreaterThan(single + 200);
  });
});

// ---------------------------------------------------------------------------
// (d) freeGroupId -> freeGroupId Dagre ranking + bottom-up free wrapping
// ---------------------------------------------------------------------------
describe("Milestone-18 §0 — free-group ranking & bottom-up wrapping", () => {
  function packageEdgeScene(): UniversalDiagramSceneGraph {
    return {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("topological", { direction: "TB" }),
        regions: {
          reg_pkg_a: paramRegion("reg_pkg_a", 140, 100, 1, { semanticRole: "zone.boundary" }),
          reg_leaf_a: paramRegion("reg_leaf_a", 80, 40, 2),
          reg_pkg_b: paramRegion("reg_pkg_b", 140, 100, 1, { semanticRole: "zone.boundary" }),
          reg_leaf_b: paramRegion("reg_leaf_b", 80, 40, 2),
        },
        paths: orthogonalPath("path_pkg", "reg_pkg_a", "reg_pkg_b", {
          semanticRole: "connector.dependency",
          endMarker: "arrow_open",
        }),
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "c_pkg_a", type: "contain", parentRegionId: "reg_pkg_a", childIds: ["reg_leaf_a"], layout: "free", align: "start", paddingToken: "space.md" } as SpatialConstraint,
          { id: "c_pkg_b", type: "contain", parentRegionId: "reg_pkg_b", childIds: ["reg_leaf_b"], layout: "free", align: "start", paddingToken: "space.md" } as SpatialConstraint,
        ],
      },
    };
  }

  it("ranks a freeGroupId -> freeGroupId edge instead of dropping it", () => {
    const scene = packageEdgeScene();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const a = solved.regions.reg_pkg_a!.bounds;
    const b = solved.regions.reg_pkg_b!.bounds;
    // In TB mode the packages must be stacked on distinct ranks, not side-by-side.
    expect(Math.abs(a.y - b.y)).toBeGreaterThan(1);
  });

  function nestedFreeScene(
    order: "outer-first" | "inner-first"
  ): UniversalDiagramSceneGraph {
    const outer = { id: "c_outer", type: "contain", parentRegionId: "reg_outer", childIds: ["reg_inner"], layout: "free", align: "start", paddingToken: "space.md" } as SpatialConstraint;
    const inner = { id: "c_inner", type: "contain", parentRegionId: "reg_inner", childIds: ["reg_leaf"], layout: "free", align: "start", paddingToken: "space.md" } as SpatialConstraint;
    return {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("topological", { direction: "TB" }),
        regions: {
          reg_outer: paramRegion("reg_outer", 200, 160, 1, { semanticRole: "zone.boundary" }),
          reg_inner: paramRegion("reg_inner", 120, 80, 2, { semanticRole: "zone.boundary" }),
          reg_leaf: paramRegion("reg_leaf", 80, 40, 3),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: order === "outer-first" ? [outer, inner] : [inner, outer],
      },
    };
  }

  for (const order of ["outer-first", "inner-first"] as const) {
    it(`wraps nested free containers bottom-up regardless of declaration order (${order})`, () => {
      const scene = nestedFreeScene(order);
      assertValidSceneGraph(scene);
      const solved = solveSceneGraph(scene, createResolver());
      const outer = solved.regions.reg_outer!.bounds;
      const inner = solved.regions.reg_inner!.bounds;
      expect(outer.x).toBeLessThanOrEqual(inner.x + 0.01);
      expect(outer.y).toBeLessThanOrEqual(inner.y + 0.01);
      expect(outer.x + outer.width).toBeGreaterThanOrEqual(inner.x + inner.width - 0.01);
      expect(outer.y + outer.height).toBeGreaterThanOrEqual(inner.y + inner.height - 0.01);
    });
  }
});

// ---------------------------------------------------------------------------
// (e) Post-wrap EncloseConstraint timing in solveTopologicalField
// ---------------------------------------------------------------------------
describe("Milestone-18 §0 — post-wrap EncloseConstraint", () => {
  it("grows a free-group container to enclose its mounted annotation", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("topological", { direction: "TB" }),
        regions: {
          reg_pkg: paramRegion("reg_pkg", 120, 80, 1, { semanticRole: "zone.boundary" }),
          reg_leaf: paramRegion("reg_leaf", 80, 40, 2),
          reg_tab: paramRegion("reg_tab", 180, 24, 3),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "c_pkg", type: "contain", parentRegionId: "reg_pkg", childIds: ["reg_leaf"], layout: "free", align: "start", paddingToken: "space.md" } as SpatialConstraint,
          { id: "m_tab", type: "mount", entityId: "reg_tab", parentRegionId: "reg_pkg", position: "top", at: 0.5 } as SpatialConstraint,
          { id: "e_tab", type: "enclose", entityId: "reg_tab", targetId: "reg_pkg", axis: "x" } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const pkg = solved.regions.reg_pkg!.bounds;
    const tab = solved.regions.reg_tab!.bounds;
    expect(pkg.x).toBeLessThanOrEqual(tab.x + 0.01);
    expect(pkg.x + pkg.width).toBeGreaterThanOrEqual(tab.x + tab.width - 0.01);
  });
});
