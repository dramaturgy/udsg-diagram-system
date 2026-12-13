import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Glyph,
  type Path,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { segmentIntersectsBoxInterior, solveSceneGraph } from "@udsg/solver";

// ============================================================================
// Milestone-21 §1 — mounted-port attachment bias (Work Item 5)
//
// Finding 6B: `resolveMountPortBias` used to return
// `oppositeCardinalPort(mount.position)` for every target outside the outward
// half-plane, so *external* connectors with diagonal/lateral targets attached on
// the port's inward face and ran occluded behind the host body (`PATH_THROUGH_LABEL`
// / extra bends). The inward face is now reserved for targets that are strictly
// inside the host or a `ContainConstraint` / nested-`Field` descendant of it;
// every external target attaches on the outward `mount.position` face and routes
// around the host (the host stays in the obstacle set even when it is a `free`
// wrapper).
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

function labelGlyph(id: string, text: string, maxWidth = 200): Glyph {
  return {
    id,
    kind: "glyph",
    zIndex: 12,
    semanticRole: "glyph.label.node",
    fieldId: "field_root",
    content: { contentType: "text", text, maxWidth, align: "center" },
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

function orthogonalPath(id: string, from: string, to: string): Path {
  return {
    id,
    kind: "path",
    zIndex: 20,
    semanticRole: "connector.sync",
    fieldId: "field_root",
    curveType: "orthogonal",
    startMarker: "none",
    endMarker: "arrow_filled",
    start: { targetIds: [from] },
    end: { targetIds: [to] },
  };
}

/** True when any routed segment crosses the interior of `box` (through-body occlusion). */
function crossesInterior(
  points: readonly { x: number; y: number }[],
  box: { x: number; y: number; width: number; height: number }
): boolean {
  for (let i = 0; i + 1 < points.length; i++) {
    if (segmentIntersectsBoxInterior(points[i]!, points[i + 1]!, box, 0.5)) return true;
  }
  return false;
}

// ----------------------------------------------------------------------------
// External diagonal / lateral mounted-port targets (Finding 6B queue/render)
// ----------------------------------------------------------------------------

/**
 * A host card with a centered title and a port mounted on `position`, plus two
 * external targets placed diagonally above/below and laterally offset behind the
 * port's outward half-plane. Before the fix each connector attached on the port's
 * inward face and cut straight through the host body.
 */
function externalTargetsScene(
  position: "left" | "right",
  aboveDx: number,
  belowDx: number
): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: rootField(),
      regions: {
        reg_host: paramRegion("reg_host", 220, 120, 5, { semanticRole: "zone.boundary" }),
        reg_port: paramRegion("reg_port", 12, 12, 11),
        reg_queue: paramRegion("reg_queue", 120, 120, 10),
        reg_render: paramRegion("reg_render", 120, 120, 10),
      },
      glyphs: { g_host_title: labelGlyph("g_host_title", "NotificationService") },
      paths: {
        path_rel_queue: orthogonalPath("path_rel_queue", "reg_queue", "reg_port"),
        path_rel_render: orthogonalPath("path_rel_render", "reg_render", "reg_port"),
      },
    },
    operators: {
      booleans: [],
      constraints: [
        {
          id: "c_host_title",
          type: "contain",
          parentRegionId: "reg_host",
          childIds: ["g_host_title"],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.md",
        } as SpatialConstraint,
        {
          id: "m_port",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_host",
          position,
          at: 0.5,
        } as SpatialConstraint,
        {
          id: "off_queue",
          type: "offset",
          entityId: "reg_queue",
          referenceEntityId: "reg_host",
          delta: { dx: aboveDx, dy: -120 },
        } as SpatialConstraint,
        {
          id: "off_render",
          type: "offset",
          entityId: "reg_render",
          referenceEntityId: "reg_host",
          delta: { dx: belowDx, dy: 120 },
        } as SpatialConstraint,
      ],
    },
  };
}

describe("Milestone-21 §1 — mounted-port outward bias for external targets", () => {
  it("attaches external diagonal targets on the right-mounted port's outward face", () => {
    const scene = externalTargetsScene("right", -60, -60);
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const host = solved.regions.reg_host!.bounds;
    const port = solved.regions.reg_port!.bounds;

    // The port straddles the host's right edge.
    expect(port.x + port.width / 2).toBeCloseTo(host.x + host.width, 2);

    for (const pathId of ["path_rel_queue", "path_rel_render"]) {
      const path = solved.paths[pathId]!;
      // Outward face — never `left` (the occluded inward face).
      expect(path.endPort).toBe("right");
      // Endpoint sits on the port's outer face, not inside the host body.
      const end = path.points[path.points.length - 1]!;
      expect(end.x).toBeCloseTo(port.x + port.width, 2);
      expect(end.x).toBeGreaterThan(host.x + host.width);
      // Zero through-body occlusion.
      expect(crossesInterior(path.points, host)).toBe(false);
    }

    // No connector label strike-through and a completely clean solve.
    expect(solved.warnings.filter((w) => w.code === "PATH_THROUGH_LABEL")).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  it("mirrors the outward bias for a left-mounted port with lateral targets", () => {
    const scene = externalTargetsScene("left", 220, 220);
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const host = solved.regions.reg_host!.bounds;
    const port = solved.regions.reg_port!.bounds;
    expect(port.x + port.width / 2).toBeCloseTo(host.x, 2);

    for (const pathId of ["path_rel_queue", "path_rel_render"]) {
      const path = solved.paths[pathId]!;
      expect(path.endPort).toBe("left");
      const end = path.points[path.points.length - 1]!;
      expect(end.x).toBeCloseTo(port.x, 2);
      expect(end.x).toBeLessThan(host.x);
      expect(crossesInterior(path.points, host)).toBe(false);
    }

    expect(solved.warnings.filter((w) => w.code === "PATH_THROUGH_LABEL")).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  it("keeps a composite (`free`-wrapper) host opaque so the connector routes around it", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          reg_host: paramRegion("reg_host", 240, 160, 5, { semanticRole: "zone.boundary" }),
          reg_port: paramRegion("reg_port", 12, 12, 11),
          reg_part_a: paramRegion("reg_part_a", 100, 40, 10),
          reg_part_b: paramRegion("reg_part_b", 100, 40, 10),
          reg_queue: paramRegion("reg_queue", 120, 120, 10),
        },
        glyphs: {
          g_host_title: labelGlyph("g_host_title", "NotificationService"),
          g_part_a: labelGlyph("g_part_a", "Dispatcher", 100),
        },
        paths: {
          path_rel_queue: orthogonalPath("path_rel_queue", "reg_queue", "reg_port"),
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            // `layout: "free"` + Region children makes `reg_host` a "free wrapper",
            // which `collectObstaclesForPath` would otherwise drop entirely.
            id: "c_host",
            type: "contain",
            parentRegionId: "reg_host",
            childIds: ["g_host_title", "reg_part_a", "reg_part_b"],
            layout: "free",
            align: "center",
            paddingToken: "space.md",
            gapToken: "space.xs",
          } as SpatialConstraint,
          {
            id: "c_part_a",
            type: "contain",
            parentRegionId: "reg_part_a",
            childIds: ["g_part_a"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.xs",
          } as SpatialConstraint,
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_host",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
          {
            id: "off_queue",
            type: "offset",
            entityId: "reg_queue",
            referenceEntityId: "reg_host",
            delta: { dx: -120, dy: -120 },
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const host = solved.regions.reg_host!.bounds;
    const port = solved.regions.reg_port!.bounds;
    const path = solved.paths.path_rel_queue!;

    expect(path.endPort).toBe("right");
    const end = path.points[path.points.length - 1]!;
    expect(end.x).toBeCloseTo(port.x + port.width, 2);
    // The host body stays a routed obstacle (the path clears its bounds).
    expect(crossesInterior(path.points, host)).toBe(false);
    expect(Math.max(...path.points.map((pt) => pt.x))).toBeGreaterThan(
      host.x + host.width
    );

    expect(solved.warnings.filter((w) => w.code === "PATH_THROUGH_LABEL")).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });

  it("is byte-identical across repeated solves", () => {
    const scene = externalTargetsScene("right", -60, -60);
    const first = solveSceneGraph(scene, createResolver());
    const second = solveSceneGraph(scene, createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

// ----------------------------------------------------------------------------
// Internal `part -> port` descendants keep the inward (host-facing) face
// ----------------------------------------------------------------------------

describe("Milestone-21 §1 — internal part -> port attachment", () => {
  it("keeps inward attachment for a contained part targeting its host's port", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          reg_host: paramRegion("reg_host", 320, 160, 5, { semanticRole: "zone.boundary" }),
          reg_part: paramRegion("reg_part", 120, 60, 10, { semanticRole: "entity.secondary" }),
          reg_port: paramRegion("reg_port", 12, 12, 11),
        },
        glyphs: {
          g_host_title: labelGlyph("g_host_title", "FlightController"),
          g_part_label: labelGlyph("g_part_label", "SensorFusion", 120),
        },
        paths: {
          path_part_to_port: orthogonalPath("path_part_to_port", "reg_part", "reg_port"),
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "c_host_title",
            type: "contain",
            parentRegionId: "reg_host",
            childIds: ["g_host_title"],
            layout: "stack_v",
            align: "start",
            paddingToken: "space.md",
          } as SpatialConstraint,
          {
            // `ContainConstraint` ancestry marks the part as internal to the host.
            id: "c_part",
            type: "contain",
            parentRegionId: "reg_host",
            childIds: ["reg_part", "g_part_label"],
            layout: "stack_v",
            align: "start",
            paddingToken: "space.md",
            gapToken: "space.xs",
          } as SpatialConstraint,
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_host",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const host = solved.regions.reg_host!.bounds;
    const port = solved.regions.reg_port!.bounds;
    const part = solved.regions.reg_part!.bounds;
    const path = solved.paths.path_part_to_port!;

    // The part is strictly inside the host (ContainConstraint descendant).
    expect(part.x).toBeGreaterThan(host.x);
    expect(part.x + part.width).toBeLessThan(host.x + host.width);
    // Inward face preserved: the connector enters the port's host-facing side.
    expect(path.endPort).toBe("left");
    const end = path.points[path.points.length - 1]!;
    expect(end.x).toBeCloseTo(port.x, 2);
    expect(end.x).toBeLessThan(host.x + host.width);
    // A clean, straight internal run (no detour around the host body).
    expect(path.bendCount).toBe(0);
    expect(path.totalLength).toBeGreaterThanOrEqual(48);
    expect(solved.warnings).toEqual([]);
  });

  it("keeps inward attachment for a part living in a nested embedded Field", () => {
    const nestedFieldId = "field_host_body";
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: {
          ...rootField(),
          [nestedFieldId]: {
            id: nestedFieldId,
            kind: "field",
            zIndex: 1,
            semanticRole: "canvas.root",
            parentRegionId: "reg_host",
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_host: paramRegion("reg_host", 320, 160, 5, { semanticRole: "zone.boundary" }),
          reg_part: {
            ...paramRegion("reg_part", 120, 60, 10, { semanticRole: "entity.secondary" }),
            fieldId: nestedFieldId,
          },
          reg_port: paramRegion("reg_port", 12, 12, 11),
        },
        glyphs: {},
        paths: {
          path_part_to_port: orthogonalPath("path_part_to_port", "reg_part", "reg_port"),
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_host",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const host = solved.regions.reg_host!.bounds;
    const part = solved.regions.reg_part!.bounds;
    const path = solved.paths.path_part_to_port!;

    expect(part.x).toBeGreaterThan(host.x);
    expect(part.x + part.width).toBeLessThan(host.x + host.width);
    expect(path.endPort).toBe("left");
    expect(solved.warnings).toEqual([]);
  });
});