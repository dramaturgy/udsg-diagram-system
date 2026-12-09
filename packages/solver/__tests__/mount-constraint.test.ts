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

function rootField(
  mode: "topological" | "cartesian" | "track" = "cartesian",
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

const centerX = (b: { x: number; width: number }): number => b.x + b.width / 2;
const centerY = (b: { y: number; height: number }): number => b.y + b.height / 2;

describe("4-Pass Solver — MountConstraint border-mounted sub-Regions (Milestone-16 §2)", () => {
  it("straddles a right-edge port at `at: 0.5` and exempts the host+port pair from REGION_OVERLAP", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("cartesian"),
        regions: {
          reg_comp: paramRegion("reg_comp", 160, 100),
          reg_port: paramRegion("reg_port", 12, 12),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_comp",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const comp = solved.regions.reg_comp!.bounds;
    const port = solved.regions.reg_port!.bounds;

    // Port center sits exactly on the host's right edge, vertically centered.
    expect(centerX(port)).toBeCloseTo(comp.x + comp.width, 2);
    expect(centerY(port)).toBeCloseTo(centerY(comp), 2);
    // The declared intentional straddle is exempt from REGION_OVERLAP.
    expect(solved.warnings.filter((w) => w.code === "REGION_OVERLAP")).toEqual([]);
  });

  it("straddles a top-edge tab at `at: 0.1`", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("cartesian"),
        regions: {
          reg_comp: paramRegion("reg_comp", 200, 100),
          reg_tab: paramRegion("reg_tab", 10, 10),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "m_tab",
            type: "mount",
            entityId: "reg_tab",
            parentRegionId: "reg_comp",
            position: "top",
            at: 0.1,
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const comp = solved.regions.reg_comp!.bounds;
    const tab = solved.regions.reg_tab!.bounds;

    expect(centerX(tab)).toBeCloseTo(comp.x + comp.width * 0.1, 2);
    expect(centerY(tab)).toBeCloseTo(comp.y, 2);
    expect(solved.warnings).toEqual([]);
  });

  it("applies the additive `offset` on both axes", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("cartesian"),
        regions: {
          reg_comp: paramRegion("reg_comp", 160, 100),
          reg_port: paramRegion("reg_port", 12, 12),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_comp",
            position: "right",
            at: 0.5,
            offset: { dx: 5, dy: -4 },
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const comp = solved.regions.reg_comp!.bounds;
    const port = solved.regions.reg_port!.bounds;

    expect(centerX(port)).toBeCloseTo(comp.x + comp.width + 5, 2);
    expect(centerY(port)).toBeCloseTo(centerY(comp) - 4, 2);
  });

  it("preserves an axis already locked by an IntervalConstraint", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("cartesian"),
        regions: {
          reg_comp: paramRegion("reg_comp", 160, 100),
          reg_target: paramRegion("reg_target", 80, 60),
          reg_port: paramRegion("reg_port", 12, 12),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "d_c_t",
            type: "distribute",
            entityIds: ["reg_comp", "reg_target"],
            axis: "x",
            monotonic: true,
            gapToken: "space.xxl",
          },
          {
            id: "iv_port_x",
            type: "interval",
            targetRegionId: "reg_port",
            axis: "x",
            startRefId: "reg_comp",
            endRefId: "reg_target",
            thickness: 12,
            spanMode: "at-start",
          },
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_comp",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const comp = solved.regions.reg_comp!.bounds;
    const port = solved.regions.reg_port!.bounds;

    // X is interval-owned (pinned at the host center via `at-start`); the mount
    // only sets the un-locked Y axis (host vertical center).
    expect(port.x).toBeCloseTo(centerX(comp), 2);
    expect(centerY(port)).toBeCloseTo(centerY(comp), 2);
    expect(solved.warnings).toEqual([]);
  });

  it("ranks mounted-port components in Dagre and routes a straight collinear fast-path into a 12×12 port", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("topological", { direction: "LR" }),
        regions: {
          reg_a: paramRegion("reg_a", 120, 80),
          reg_port_a: paramRegion("reg_port_a", 12, 12),
          reg_b: paramRegion("reg_b", 120, 80),
          reg_port_b: paramRegion("reg_port_b", 12, 12),
        },
        paths: {
          path_ab: {
            id: "path_ab",
            kind: "path",
            zIndex: 20,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            startMarker: "none",
            endMarker: "arrow_filled",
            start: { targetIds: ["reg_port_a"] },
            end: { targetIds: ["reg_port_b"] },
          },
        },
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "m_a",
            type: "mount",
            entityId: "reg_port_a",
            parentRegionId: "reg_a",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
          {
            id: "m_b",
            type: "mount",
            entityId: "reg_port_b",
            parentRegionId: "reg_b",
            position: "left",
            at: 0.5,
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const a = solved.regions.reg_a!.bounds;
    const b = solved.regions.reg_b!.bounds;
    const portA = solved.regions.reg_port_a!.bounds;
    const portB = solved.regions.reg_port_b!.bounds;
    const path = solved.paths.path_ab!;

    // Dagre resolved the mounted endpoints to their hosts, ranking A before B.
    expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1e-6);
    // Ports straddle their host faces.
    expect(centerX(portA)).toBeCloseTo(a.x + a.width, 2);
    expect(centerX(portB)).toBeCloseTo(b.x, 2);
    // The connector is a straight 2-point run between the facing port faces.
    expect(path.bendCount).toBe(0);
    expect(path.points).toHaveLength(2);
    expect(path.startPort).toBe("right");
    expect(path.endPort).toBe("left");
    expect(path.points[0]!.y).toBeCloseTo(path.points[1]!.y, 2);
    expect(
      solved.warnings.filter(
        (w) =>
          w.code === "PATH_CROSSING" ||
          w.code === "SEGMENT_ON_BORDER" ||
          w.code === "REGION_OVERLAP"
      )
    ).toEqual([]);
  });

  it("re-evaluates mounts on a `stack_v`-contained child after containment placement", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("cartesian"),
        regions: {
          reg_box: paramRegion("reg_box", 240, 160, 1, {
            semanticRole: "zone.boundary",
          }),
          reg_child: paramRegion("reg_child", 120, 60),
          reg_port: paramRegion("reg_port", 12, 12),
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
            parentRegionId: "reg_box",
            childIds: ["reg_child"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          } as SpatialConstraint,
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_child",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const child = solved.regions.reg_child!.bounds;
    const port = solved.regions.reg_port!.bounds;

    // The port tracks the contained child's *final* position.
    expect(centerX(port)).toBeCloseTo(child.x + child.width, 2);
    expect(centerY(port)).toBeCloseTo(centerY(child), 2);
    expect(solved.warnings).toEqual([]);
  });

  it("still warns when a port overlaps an unrelated card", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("cartesian"),
        regions: {
          reg_comp: paramRegion("reg_comp", 160, 100),
          reg_port: paramRegion("reg_port", 12, 12),
          reg_other: paramRegion("reg_other", 60, 60),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_comp",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
          {
            id: "off_other",
            type: "offset",
            entityId: "reg_other",
            referenceEntityId: "reg_comp",
            delta: { dx: 160, dy: 0 },
          },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const overlaps = solved.warnings.filter((w) => w.code === "REGION_OVERLAP");
    // reg_other straddles the port's overhang (an unrelated, non-ancestor card).
    expect(overlaps.length).toBeGreaterThan(0);
    expect(overlaps.some((w) => w.entityIds.includes("reg_other"))).toBe(true);
  });

  it("is byte-identical across repeated solves", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("cartesian"),
        regions: {
          reg_comp: paramRegion("reg_comp", 160, 100),
          reg_port: paramRegion("reg_port", 12, 12),
          reg_tab: paramRegion("reg_tab", 10, 10),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_comp",
            position: "right",
            at: 0.5,
          } as SpatialConstraint,
          {
            id: "m_tab",
            type: "mount",
            entityId: "reg_tab",
            parentRegionId: "reg_comp",
            position: "top",
            at: 0.25,
          } as SpatialConstraint,
        ],
      },
    };
    assertValidSceneGraph(scene);

    const first = solveSceneGraph(scene, createResolver());
    const second = solveSceneGraph(scene, createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});

describe("4-Pass Solver — EncloseConstraint host-follows-annotation (Milestone-17 Iteration-1)", () => {
  function encloseScene(tabWidth: number): UniversalDiagramSceneGraph {
    return {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField("track", {
          tracks: [
            { id: "t_x0", index: 0, axis: "x", size: "auto" },
            { id: "t_y0", index: 0, axis: "y", size: "auto" },
          ],
        }),
        regions: {
          reg_frame: paramRegion("reg_frame", 60, 40, 10, {
            semanticRole: "zone.frame",
          }),
          reg_tab: paramRegion("reg_tab", tabWidth, 20, 11),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "c_tfx", type: "track", entityId: "reg_frame", fieldId: "field_root", trackId: "t_x0", alignInTrack: "center" },
          { id: "c_tfy", type: "track", entityId: "reg_frame", fieldId: "field_root", trackId: "t_y0", alignInTrack: "center" },
          { id: "c_ttx", type: "track", entityId: "reg_tab", fieldId: "field_root", trackId: "t_x0", alignInTrack: "center" },
          { id: "c_tty", type: "track", entityId: "reg_tab", fieldId: "field_root", trackId: "t_y0", alignInTrack: "center" },
          { id: "c_offset", type: "offset", entityId: "reg_tab", referenceEntityId: "reg_frame", delta: { dx: 0, dy: 0 } },
          { id: "c_enclose", type: "enclose", entityId: "reg_tab", targetId: "reg_frame", axis: "x" },
        ],
      },
    };
  }

  it("grows the host along the axis so it encloses its offset annotation", () => {
    const scene = encloseScene(100);
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const frame = solved.regions.reg_frame!.bounds;
    const tab = solved.regions.reg_tab!.bounds;

    expect(tab.x).toBeCloseTo(frame.x, 2);
    expect(frame.width).toBeGreaterThanOrEqual(tab.width - 0.01);
    expect(frame.x + frame.width).toBeGreaterThanOrEqual(tab.x + tab.width - 0.01);
    expect(solved.warnings).toEqual([]);
  });

  it("never shrinks a host that is already wider than its annotation", () => {
    const scene = encloseScene(20);
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    // The 60px frame is wider than the 20px tab, so it must keep its width.
    expect(solved.regions.reg_frame!.bounds.width).toBeCloseTo(60, 1);
  });

  it("is deterministic across repeated solves", () => {
    const first = solveSceneGraph(encloseScene(100), createResolver());
    const second = solveSceneGraph(encloseScene(100), createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});
