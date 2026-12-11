import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Region,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { compileMacro } from "@udsg/compiler";
import { solveSceneGraph, type BoundingBox } from "@udsg/solver";

// ============================================================================
// Milestone-18 Iteration-1 — connector/label & connector/port avoidance
// (reverse-test defects F1: an unused port impersonates a connection;
//  F2: a connector strikes through a container's header title)
// ============================================================================

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function solve(graph: UniversalDiagramSceneGraph) {
  return solveSceneGraph(graph, createResolver());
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

function segmentIntersectsBox(a: { x: number; y: number }, b: { x: number; y: number }, box: BoundingBox): boolean {
  const eps = 0.05;
  const bx0 = box.x + eps;
  const by0 = box.y + eps;
  const bx1 = box.x + box.width - eps;
  const by1 = box.y + box.height - eps;
  if (Math.abs(a.y - b.y) <= 1e-4) {
    const y = a.y;
    if (y <= by0 || y >= by1) return false;
    return Math.max(a.x, b.x) > bx0 && Math.min(a.x, b.x) < bx1;
  }
  if (Math.abs(a.x - b.x) <= 1e-4) {
    const x = a.x;
    if (x <= bx0 || x >= bx1) return false;
    return Math.max(a.y, b.y) > by0 && Math.min(a.y, b.y) < by1;
  }
  return false;
}

describe("Milestone-18 Iteration-1 — connector/port & connector/label avoidance", () => {
  it("attaches a realization off a decorative port's footprint on its host face (F1)", () => {
    const graph = compileMacro({
      macro: "structure",
      direction: "TB",
      nodes: [
        {
          id: "comp",
          kind: "component",
          label: "ApiGateway",
          ports: [{ id: "http_in", position: "left", at: 0.5, label: "http" }],
        },
        { id: "iface", kind: "interface", label: "IIdentity" },
      ],
      relationships: [
        { from: "comp", to: "iface", kind: "realization", fromPort: "left" },
      ],
    });

    const solved = solve(graph);
    expect(solved.warnings).toEqual([]);

    const host = solved.regions.reg_node_comp!.bounds;
    const port = solved.regions.reg_port_comp_http_in!.bounds;
    const path = solved.paths.path_comp_to_iface!;
    const start = path.points[0]!;

    // The endpoint still sits on the host's left face...
    expect(start.x).toBeCloseTo(host.x, 2);
    // ...but no longer lands on the unused port's footprint (its centre).
    const portCenterY = port.y + port.height / 2;
    expect(Math.abs(start.y - portCenterY)).toBeGreaterThan(port.height / 2);
    expect(
      solved.warnings.filter((w) => w.code === "PATH_THROUGH_PORT")
    ).toEqual([]);
  });

  it("routes a connector around a container's header title instead of through it (F2)", () => {
    const graph = compileMacro({
      macro: "structure",
      direction: "TB",
      nodes: [
        { id: "outside", kind: "artifact", label: "auth.jar" },
        { id: "child", kind: "component", label: "AuthService", parent: "box" },
        { id: "box", kind: "component", label: "ApiGateway" },
      ],
      relationships: [{ from: "outside", to: "child", kind: "deploy" }],
    });

    const solved = solve(graph);
    expect(solved.warnings).toEqual([]);

    const labelBoxes: BoundingBox[] = [
      solved.glyphs.glyph_stereo_box!.bounds,
      solved.glyphs.glyph_node_box!.bounds,
    ];
    const points = solved.paths.path_outside_to_child!.points;
    for (let i = 0; i + 1 < points.length; i++) {
      for (const box of labelBoxes) {
        expect(segmentIntersectsBox(points[i]!, points[i + 1]!, box)).toBe(false);
      }
    }
    expect(
      solved.warnings.filter((w) => w.code === "PATH_THROUGH_LABEL")
    ).toEqual([]);
  });

  it("flags PATH_THROUGH_PORT when a connector cannot clear a fully-blocked host face", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: {
          field_root: {
            id: "field_root",
            kind: "field",
            zIndex: 0,
            semanticRole: "canvas.root",
            parentRegionId: null,
            mode: "topological",
            direction: "LR",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          // A host only as tall as the port => the whole left face is the port.
          reg_host: paramRegion("reg_host", 100, 12),
          reg_port: paramRegion("reg_port", 12, 12),
          reg_target: paramRegion("reg_target", 80, 40),
        },
        paths: {
          path_ht: {
            id: "path_ht",
            kind: "path",
            zIndex: 20,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            startMarker: "none",
            endMarker: "arrow_filled",
            start: { targetIds: ["reg_host"], port: "left" },
            end: { targetIds: ["reg_target"] },
          },
        },
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "m_port",
            type: "mount",
            entityId: "reg_port",
            parentRegionId: "reg_host",
            position: "left",
            at: 0.5,
          },
        ],
      },
    };
    assertValidSceneGraph(scene);
    const solved = solve(scene);
    expect(solved.warnings.map((w) => w.code)).toContain("PATH_THROUGH_PORT");
  });

  it("flags PATH_THROUGH_LABEL when a connector crosses another node's label", () => {
    const graph = compileMacro({
      macro: "structure",
      direction: "TB",
      nodes: [
        { id: "outside", kind: "artifact", label: "auth.jar" },
        { id: "child", kind: "component", label: "AuthService", parent: "box" },
        { id: "box", kind: "component", label: "ApiGateway" },
      ],
      // An author-pinned straight edge legitimately runs through the title.
      relationships: [
        { from: "outside", to: "child", kind: "deploy", curveType: "linear" },
      ],
    });
    const solved = solve(graph);
    expect(solved.warnings.map((w) => w.code)).toContain("PATH_THROUGH_LABEL");
  });

  it("is byte-deterministic across repeated solves", () => {
    const graph = compileMacro({
      macro: "structure",
      direction: "TB",
      nodes: [
        {
          id: "comp",
          kind: "component",
          label: "ApiGateway",
          ports: [{ id: "http_in", position: "left", at: 0.5, label: "http" }],
        },
        { id: "outside", kind: "artifact", label: "auth.jar" },
        { id: "child", kind: "component", label: "AuthService", parent: "comp" },
        { id: "iface", kind: "interface", label: "IIdentity" },
      ],
      relationships: [
        { from: "outside", to: "child", kind: "deploy" },
        { from: "comp", to: "iface", kind: "realization", fromPort: "left" },
      ],
    });
    const first = solveSceneGraph(graph, createResolver());
    const second = solveSceneGraph(graph, createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});
