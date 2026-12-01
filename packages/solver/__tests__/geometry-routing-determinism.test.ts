import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, type TokenDictionary } from "@udsg/tokens";
import { compileMacro } from "@udsg/compiler";
import {
  boxesOverlap,
  pointInMultiPolygon,
  solveSceneGraph,
  type BoundingBox,
  type Point2D,
} from "@udsg/solver";

const blueprintLight = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, "../../tokens/themes/blueprint-light.json"),
    "utf8"
  )
) as TokenDictionary;

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(blueprintLight);
}

function segmentCrossesBoxInterior(
  p0: Point2D,
  p1: Point2D,
  box: BoundingBox,
  eps = 0.5
): boolean {
  const bx0 = box.x + eps;
  const by0 = box.y + eps;
  const bx1 = box.x + box.width - eps;
  const by1 = box.y + box.height - eps;
  if (bx1 <= bx0 || by1 <= by0) return false;

  const samples = 40;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const x = p0.x + (p1.x - p0.x) * t;
    const y = p0.y + (p1.y - p0.y) * t;
    if (x > bx0 && x < bx1 && y > by0 && y < by1) {
      return true;
    }
  }
  return false;
}

describe("4-Pass Solver — BooleanGeometry, Polar, Permeable/Strict Routing, Fallbacks & Determinism", () => {
  it("evaluates BooleanGeometry (intersect, union, subtract) and anchors labels to derived centroids post-Pass 3 (Guardrail #4)", () => {
    const vennScene: UniversalDiagramSceneGraph = {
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_set_a: {
            id: "reg_set_a",
            kind: "region",
            zIndex: 1,
            semanticRole: "zone.overlap.venn_a",
            fieldId: "field_root",
            definition: {
              mode: "parametric",
              shape: "ellipse",
              width: 200,
              height: 200,
            },
            clipChildren: false,
          },
          reg_set_b: {
            id: "reg_set_b",
            kind: "region",
            zIndex: 1,
            semanticRole: "zone.overlap.venn_b",
            fieldId: "field_root",
            definition: {
              mode: "parametric",
              shape: "ellipse",
              width: 200,
              height: 200,
            },
            clipChildren: false,
          },
          reg_inter_ab: {
            id: "reg_inter_ab",
            kind: "region",
            zIndex: 3,
            semanticRole: "zone.overlap.intersection",
            fieldId: "field_root",
            definition: {
              mode: "derived",
              sourceOperatorId: "bool_inter_ab",
            },
            clipChildren: false,
          },
          reg_union_ab: {
            id: "reg_union_ab",
            kind: "region",
            zIndex: 0,
            semanticRole: "zone.boundary",
            fieldId: "field_root",
            definition: {
              mode: "derived",
              sourceOperatorId: "bool_union_ab",
            },
            clipChildren: false,
          },
          reg_only_a: {
            id: "reg_only_a",
            kind: "region",
            zIndex: 2,
            semanticRole: "zone.overlap.venn_a",
            fieldId: "field_root",
            definition: {
              mode: "derived",
              sourceOperatorId: "bool_sub_ab",
            },
            clipChildren: false,
          },
        },
        paths: {},
        glyphs: {
          glyph_inter_label: {
            id: "glyph_inter_label",
            kind: "glyph",
            zIndex: 10,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: {
              contentType: "text",
              text: "Shared Core",
              align: "center",
            },
          },
          glyph_only_a_label: {
            id: "glyph_only_a_label",
            kind: "glyph",
            zIndex: 10,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: {
              contentType: "text",
              text: "Only A",
              align: "center",
            },
          },
        },
      },
      operators: {
        booleans: [
          {
            id: "bool_inter_ab",
            operation: "intersect",
            operandRegionIds: ["reg_set_a", "reg_set_b"],
            outputRegionId: "reg_inter_ab",
          },
          {
            id: "bool_union_ab",
            operation: "union",
            operandRegionIds: ["reg_set_a", "reg_set_b"],
            outputRegionId: "reg_union_ab",
          },
          {
            id: "bool_sub_ab",
            operation: "subtract",
            operandRegionIds: ["reg_set_a", "reg_set_b"],
            outputRegionId: "reg_only_a",
          },
        ],
        constraints: [
          {
            id: "cst_offset_b",
            type: "offset",
            entityId: "reg_set_b",
            referenceEntityId: "reg_set_a",
            delta: { dx: 100, dy: 0 },
          },
          {
            id: "cst_anchor_inter",
            type: "anchor",
            entityId: "glyph_inter_label",
            targetId: "reg_inter_ab",
            position: "center",
          },
          {
            id: "cst_anchor_only_a",
            type: "anchor",
            entityId: "glyph_only_a_label",
            targetId: "reg_only_a",
            position: "center",
          },
        ],
      },
    };

    assertValidSceneGraph(vennScene);
    const solved = solveSceneGraph(vennScene, createResolver());

    const setA = solved.regions.reg_set_a!;
    const setB = solved.regions.reg_set_b!;
    const inter = solved.regions.reg_inter_ab!;
    const union = solved.regions.reg_union_ab!;
    const onlyA = solved.regions.reg_only_a!;

    // 1. Intersection lens has width ~100px, centered exactly midway between Set A and Set B
    expect(inter.polygons.length).toBeGreaterThan(0);
    expect(inter.bounds.width).toBeCloseTo(100, 0);
    const expectedLensX = (setA.centroid.x + setB.centroid.x) / 2;
    expect(inter.centroid.x).toBeCloseTo(expectedLensX, 1);
    expect(inter.centroid.y).toBeCloseTo(setA.centroid.y, 1);

    // 2. Union spans full 300px combined width
    expect(union.polygons.length).toBeGreaterThan(0);
    expect(union.bounds.width).toBeCloseTo(300, 0);

    // 3. Subtract crescent (`A \ B`) centroid lies strictly inside A and strictly outside B!
    expect(onlyA.polygons.length).toBeGreaterThan(0);
    expect(pointInMultiPolygon(onlyA.centroid, setA.polygons)).toBe(true);
    expect(pointInMultiPolygon(onlyA.centroid, setB.polygons)).toBe(false);

    // 4. Guardrail #4: Anchored label on `derived` intersection Region sits inside intersection bounds & at Pass-3 centroid
    const interGlyph = solved.glyphs.glyph_inter_label!;
    expect(interGlyph.bounds.x).toBeGreaterThanOrEqual(inter.bounds.x);
    expect(interGlyph.bounds.y).toBeGreaterThanOrEqual(inter.bounds.y);
    expect(interGlyph.bounds.x + interGlyph.bounds.width).toBeLessThanOrEqual(
      inter.bounds.x + inter.bounds.width
    );
    expect(interGlyph.bounds.y + interGlyph.bounds.height).toBeLessThanOrEqual(
      inter.bounds.y + inter.bounds.height
    );
    const glyphCenter = {
      x: interGlyph.bounds.x + interGlyph.bounds.width / 2,
      y: interGlyph.bounds.y + interGlyph.bounds.height / 2,
    };
    expect(glyphCenter.x).toBeCloseTo(inter.centroid.x, 1);
    expect(glyphCenter.y).toBeCloseTo(inter.centroid.y, 1);
    expect(pointInMultiPolygon(glyphCenter, inter.polygons)).toBe(true);
  });

  it("solves polar Fields with angular/radial tracks, polar arcs, and boundary_driven radar polygons", () => {
    const radarScene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_polar",
      themeId: "blueprint-light",
      entities: {
        fields: {
          field_polar: {
            id: "field_polar",
            kind: "field",
            zIndex: 0,
            semanticRole: "canvas.root",
            parentRegionId: null,
            mode: "polar",
            polarConfig: {
              startAngleDeg: -90,
              endAngleDeg: 270,
              innerRadiusRatio: 0.2,
            },
            tracks: [
              { id: "ang_0", index: 0, axis: "angular", size: "auto" },
              { id: "ang_1", index: 1, axis: "angular", size: "auto" },
              { id: "ang_2", index: 2, axis: "angular", size: "auto" },
              { id: "ang_3", index: 3, axis: "angular", size: "auto" },
              { id: "rad_inner", index: 0, axis: "radial", size: 60 },
              { id: "rad_outer", index: 1, axis: "radial", size: 90 },
            ],
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_v0: {
            id: "reg_v0",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "ellipse", width: 24, height: 24 },
            clipChildren: false,
          },
          reg_v1: {
            id: "reg_v1",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "ellipse", width: 24, height: 24 },
            clipChildren: false,
          },
          reg_v2: {
            id: "reg_v2",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "ellipse", width: 24, height: 24 },
            clipChildren: false,
          },
          reg_v3: {
            id: "reg_v3",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "ellipse", width: 24, height: 24 },
            clipChildren: false,
          },
          reg_radar_series: {
            id: "reg_radar_series",
            kind: "region",
            zIndex: 2,
            semanticRole: "zone.overlap.intersection",
            fieldId: "field_polar",
            definition: {
              mode: "boundary_driven",
              boundaryPathIds: ["path_s0", "path_s1", "path_s2", "path_s3"],
            },
            clipChildren: false,
          },
        },
        paths: {
          path_s0: {
            id: "path_s0",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_polar",
            curveType: "linear",
            start: { targetIds: ["reg_v0"], port: "center" },
            end: { targetIds: ["reg_v1"], port: "center" },
            startMarker: "none",
            endMarker: "none",
          },
          path_s1: {
            id: "path_s1",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_polar",
            curveType: "linear",
            start: { targetIds: ["reg_v1"], port: "center" },
            end: { targetIds: ["reg_v2"], port: "center" },
            startMarker: "none",
            endMarker: "none",
          },
          path_s2: {
            id: "path_s2",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_polar",
            curveType: "linear",
            start: { targetIds: ["reg_v2"], port: "center" },
            end: { targetIds: ["reg_v3"], port: "center" },
            startMarker: "none",
            endMarker: "none",
          },
          path_s3: {
            id: "path_s3",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_polar",
            curveType: "linear",
            start: { targetIds: ["reg_v3"], port: "center" },
            end: { targetIds: ["reg_v0"], port: "center" },
            startMarker: "none",
            endMarker: "none",
          },
          path_polar_arc: {
            id: "path_polar_arc",
            kind: "path",
            zIndex: 4,
            semanticRole: "connector.async",
            fieldId: "field_polar",
            curveType: "arc",
            start: { targetIds: ["reg_v0"], port: "center" },
            end: { targetIds: ["reg_v1"], port: "center" },
            startMarker: "none",
            endMarker: "arrow_open",
          },
        },
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "t_a0", type: "track", entityId: "reg_v0", fieldId: "field_polar", trackId: "ang_0", alignInTrack: "start" },
          { id: "t_r0", type: "track", entityId: "reg_v0", fieldId: "field_polar", trackId: "rad_outer", alignInTrack: "end" },
          { id: "t_a1", type: "track", entityId: "reg_v1", fieldId: "field_polar", trackId: "ang_1", alignInTrack: "start" },
          { id: "t_r1", type: "track", entityId: "reg_v1", fieldId: "field_polar", trackId: "rad_inner", alignInTrack: "end" },
          { id: "t_a2", type: "track", entityId: "reg_v2", fieldId: "field_polar", trackId: "ang_2", alignInTrack: "start" },
          { id: "t_r2", type: "track", entityId: "reg_v2", fieldId: "field_polar", trackId: "rad_outer", alignInTrack: "end" },
          { id: "t_a3", type: "track", entityId: "reg_v3", fieldId: "field_polar", trackId: "ang_3", alignInTrack: "start" },
          { id: "t_r3", type: "track", entityId: "reg_v3", fieldId: "field_polar", trackId: "rad_inner", alignInTrack: "end" },
        ],
      },
    };

    assertValidSceneGraph(radarScene);
    const solved = solveSceneGraph(radarScene, createResolver());

    const polarField = solved.fields.field_polar!;
    expect(polarField.polarOrigin).toBeDefined();
    const origin = polarField.polarOrigin!;

    // Cardinal placement around origin: v0 top (-90°), v1 right (0°), v2 bottom (+90°), v3 left (+180°)
    expect(solved.regions.reg_v0!.centroid.x).toBeCloseTo(origin.x, 1);
    expect(solved.regions.reg_v0!.centroid.y).toBeLessThan(origin.y);
    expect(solved.regions.reg_v1!.centroid.x).toBeGreaterThan(origin.x);
    expect(solved.regions.reg_v1!.centroid.y).toBeCloseTo(origin.y, 1);
    expect(solved.regions.reg_v2!.centroid.x).toBeCloseTo(origin.x, 1);
    expect(solved.regions.reg_v2!.centroid.y).toBeGreaterThan(origin.y);
    expect(solved.regions.reg_v3!.centroid.x).toBeLessThan(origin.x);
    expect(solved.regions.reg_v3!.centroid.y).toBeCloseTo(origin.y, 1);

    // Zero overlap among polar vertex nodes
    const vertexIds = ["reg_v0", "reg_v1", "reg_v2", "reg_v3"];
    for (let i = 0; i < vertexIds.length; i++) {
      for (let j = i + 1; j < vertexIds.length; j++) {
        expect(
          boxesOverlap(
            solved.regions[vertexIds[i]!]!.bounds,
            solved.regions[vertexIds[j]!]!.bounds
          )
        ).toBe(false);
      }
    }

    // `boundary_driven` radar series polygon encloses polar origin
    const series = solved.regions.reg_radar_series!;
    expect(series.polygons.length).toBe(1);
    expect(pointInMultiPolygon(origin, series.polygons)).toBe(true);

    // Polar `arc` path emits SVG arc command
    expect(solved.paths.path_polar_arc!.svgPathData).toContain(" A ");
  });

  it("routes orthogonal Paths around strict Field containers and sibling obstacles while crossing permeable Fields", () => {
    const buildCompositeRoutingScene = (
      policy: "strict" | "permeable"
    ): UniversalDiagramSceneGraph => ({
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
          field_nested: {
            id: "field_nested",
            kind: "field",
            zIndex: 2,
            semanticRole: "canvas.root",
            parentRegionId: "reg_container",
            mode: "cartesian",
            collisionPolicy: policy,
          },
        },
        regions: {
          reg_left: {
            id: "reg_left",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 50 },
            clipChildren: false,
          },
          reg_container: {
            id: "reg_container",
            kind: "region",
            zIndex: 1,
            semanticRole: "zone.boundary",
            fieldId: "field_root",
            definition: {
              mode: "parametric",
              shape: "rectangle",
              width: 180,
              height: 160,
            },
            clipChildren: false,
          },
          reg_right: {
            id: "reg_right",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 50 },
            clipChildren: false,
          },
          reg_inner_top: {
            id: "reg_inner_top",
            kind: "region",
            zIndex: 6,
            semanticRole: "entity.secondary",
            fieldId: "field_nested",
            definition: { mode: "parametric", shape: "rectangle", width: 70, height: 30 },
            clipChildren: false,
          },
        },
        paths: {
          path_cross: {
            id: "path_cross",
            kind: "path",
            zIndex: 8,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_left"], port: "right" },
            end: { targetIds: ["reg_right"], port: "left" },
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
            id: "cst_offset_container",
            type: "offset",
            entityId: "reg_container",
            referenceEntityId: "reg_left",
            delta: { dx: 130, dy: -55 },
          },
          {
            id: "cst_offset_right",
            type: "offset",
            entityId: "reg_right",
            referenceEntityId: "reg_left",
            delta: { dx: 360, dy: 0 },
          },
        ],
      },
    });

    const resolver = createResolver();
    const strictGraph = buildCompositeRoutingScene("strict");
    const permeableGraph = buildCompositeRoutingScene("permeable");
    assertValidSceneGraph(strictGraph);
    assertValidSceneGraph(permeableGraph);

    const solvedStrict = solveSceneGraph(strictGraph, resolver);
    const solvedPermeable = solveSceneGraph(permeableGraph, resolver);

    const strictContainerBox = solvedStrict.regions.reg_container!.bounds;
    const strictPath = solvedStrict.paths.path_cross!;

    // 1. In `strict` mode, zero segments of `path_cross` enter `reg_container`!
    for (let i = 0; i + 1 < strictPath.points.length; i++) {
      expect(
        segmentCrossesBoxInterior(
          strictPath.points[i]!,
          strictPath.points[i + 1]!,
          strictContainerBox
        )
      ).toBe(false);
      // Every segment is strictly orthogonal
      const dx = Math.abs(strictPath.points[i + 1]!.x - strictPath.points[i]!.x);
      const dy = Math.abs(strictPath.points[i + 1]!.y - strictPath.points[i]!.y);
      expect(Math.min(dx, dy)).toBeLessThanOrEqual(0.01);
    }
    expect(strictPath.points.length).toBeGreaterThanOrEqual(4);

    // 2. In `permeable` mode, `path_cross` traverses `reg_container`'s border (and avoids inner top child `reg_inner_top`!)
    const permContainerBox = solvedPermeable.regions.reg_container!.bounds;
    const permInnerTopBox = solvedPermeable.regions.reg_inner_top!.bounds;
    const permPath = solvedPermeable.paths.path_cross!;

    const crossesContainer = permPath.points.some(
      (pt, idx) =>
        idx + 1 < permPath.points.length &&
        segmentCrossesBoxInterior(pt, permPath.points[idx + 1]!, permContainerBox)
    );
    expect(crossesContainer).toBe(true);

    for (let i = 0; i + 1 < permPath.points.length; i++) {
      expect(
        segmentCrossesBoxInterior(
          permPath.points[i]!,
          permPath.points[i + 1]!,
          permInnerTopBox
        )
      ).toBe(false);
    }
    expect(permPath.totalLength).toBeLessThan(strictPath.totalLength);
  });

  it("resolves fallback PathEndpoint.targetIds when primary derived target is unmaterialized", () => {
    const fallbackScene: UniversalDiagramSceneGraph = {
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_disjoint_a: {
            id: "reg_disjoint_a",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 50 },
            clipChildren: false,
          },
          reg_disjoint_b: {
            id: "reg_disjoint_b",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 50 },
            clipChildren: false,
          },
          reg_empty_inter: {
            id: "reg_empty_inter",
            kind: "region",
            zIndex: 2,
            semanticRole: "zone.overlap.intersection",
            fieldId: "field_root",
            definition: { mode: "derived", sourceOperatorId: "bool_disjoint" },
            clipChildren: false,
          },
        },
        paths: {
          path_with_fallback: {
            id: "path_with_fallback",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "bezier",
            start: { targetIds: ["reg_disjoint_a"] },
            end: { targetIds: ["reg_empty_inter", "reg_disjoint_b"] },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
        },
        glyphs: {},
      },
      operators: {
        booleans: [
          {
            id: "bool_disjoint",
            operation: "intersect",
            operandRegionIds: ["reg_disjoint_a", "reg_disjoint_b"],
            outputRegionId: "reg_empty_inter",
          },
        ],
        constraints: [
          {
            id: "cst_separate",
            type: "distribute",
            entityIds: ["reg_disjoint_a", "reg_disjoint_b"],
            axis: "x",
            monotonic: true,
            gapToken: "space.xxl",
          },
        ],
      },
    };

    assertValidSceneGraph(fallbackScene);
    const solved = solveSceneGraph(fallbackScene, createResolver());

    expect(solved.regions.reg_empty_inter!.polygons).toEqual([]);
    expect(solved.paths.path_with_fallback!.resolvedEndTargetId).toBe(
      "reg_disjoint_b"
    );
    expect(solved.paths.path_with_fallback!.svgPathData).toContain(" C ");
  });

  it("produces byte-identical SolvedSceneGraph output across repeated runs and entity key permutations", () => {
    const complexFlow = compileMacro({
      macro: "flowchart",
      direction: "TB",
      groups: [{ id: "g1", label: "Service Mesh", nodeIds: ["api", "cache"] }],
      nodes: [
        { id: "client", label: "Mobile App", shape: "ellipse" },
        { id: "api", label: "GraphQL Gateway", shape: "hexagon" },
        { id: "cache", label: "Redis Cluster", shape: "diamond" },
        { id: "db", label: "Primary DB", shape: "cylinder" },
      ],
      edges: [
        { from: "client", to: "api", label: "query" },
        { from: "api", to: "cache", label: "lookup" },
        { from: "cache", to: "db", label: "miss", kind: "async" },
        { from: "api", to: "db", label: "mutation" },
      ],
    });

    const run1 = solveSceneGraph(complexFlow, createResolver());
    const run2 = solveSceneGraph(complexFlow, createResolver());
    expect(run1).toEqual(run2);

    const baselineJson = JSON.stringify(run1);

    // 1. 10 repeated solves produce deep-equal objects & byte-identical JSON
    for (let run = 0; run < 10; run++) {
      const nextRun = solveSceneGraph(complexFlow, createResolver());
      expect(nextRun).toEqual(run1);
      expect(JSON.stringify(nextRun)).toBe(baselineJson);
    }

    // 2. Reversing dictionary insertion order of entities still produces byte-identical output
    const reverseRecord = <T>(rec: Record<string, T>): Record<string, T> =>
      Object.fromEntries(Object.entries(rec).reverse());

    const permuted: UniversalDiagramSceneGraph = {
      ...complexFlow,
      entities: {
        fields: reverseRecord(complexFlow.entities.fields),
        regions: reverseRecord(complexFlow.entities.regions),
        paths: reverseRecord(complexFlow.entities.paths),
        glyphs: reverseRecord(complexFlow.entities.glyphs),
      },
    };

    const permutedJson = JSON.stringify(
      solveSceneGraph(permuted, createResolver())
    );
    expect(permutedJson).toBe(baselineJson);

    // 3. Deep-frozen input sceneGraph proves zero mutation of input state
    const deepFreeze = <T>(val: T): T => {
      if (val && typeof val === "object") {
        Object.freeze(val);
        for (const child of Object.values(val as Record<string, unknown>)) {
          deepFreeze(child);
        }
      }
      return val;
    };

    const frozenInput = deepFreeze(structuredClone(complexFlow));
    expect(JSON.stringify(solveSceneGraph(frozenInput, createResolver()))).toBe(
      baselineJson
    );
  });

  it("supports BT/RL flow directions, wide group headers, grid containment, and raster_image glyphs", () => {
    // 1. RL topological flowchart with a wide group header beside a sibling branch
    const rlFlow = compileMacro({
      macro: "flowchart",
      direction: "RL",
      groups: [
        {
          id: "wide_group",
          label: "Comprehensive Zero-Trust Token Inspection Subsystem",
          nodeIds: ["tiny"],
        },
      ],
      nodes: [
        { id: "start", label: "Origin" },
        { id: "tiny", label: "Check" },
        { id: "sibling", label: "Fast Bypass" },
        { id: "sink", label: "Target" },
      ],
      edges: [
        { from: "start", to: "tiny" },
        { from: "start", to: "sibling" },
        { from: "tiny", to: "sink" },
        { from: "sibling", to: "sink" },
      ],
    });

    const solvedRl = solveSceneGraph(rlFlow, createResolver());
    // RL places `start` to the right of `sink`
    expect(solvedRl.regions.reg_start!.bounds.x).toBeGreaterThan(
      solvedRl.regions.reg_sink!.bounds.x
    );
    // Wide group does not overlap sibling branch
    expect(
      boxesOverlap(
        solvedRl.regions.reg_group_wide_group!.bounds,
        solvedRl.regions.reg_sibling!.bounds
      )
    ).toBe(false);

    // 2. Grid containment with raster_image & text glyphs
    const gridScene: UniversalDiagramSceneGraph = {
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_card: {
            id: "reg_card",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle" },
            clipChildren: true,
          },
        },
        paths: {},
        glyphs: {
          g1: {
            id: "g1",
            kind: "glyph",
            zIndex: 2,
            semanticRole: "glyph.icon.default",
            fieldId: "field_root",
            content: {
              contentType: "raster_image",
              uri: "https://example.com/thumb1.png",
              aspectRatio: 1.5,
            },
          },
          g2: {
            id: "g2",
            kind: "glyph",
            zIndex: 2,
            semanticRole: "glyph.icon.default",
            fieldId: "field_root",
            content: {
              contentType: "raster_image",
              uri: "https://example.com/thumb2.png",
              aspectRatio: 1.5,
            },
          },
          g3: {
            id: "g3",
            kind: "glyph",
            zIndex: 2,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Cell 3" },
          },
          g4: {
            id: "g4",
            kind: "glyph",
            zIndex: 2,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Cell 4" },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_grid",
            type: "contain",
            parentRegionId: "reg_card",
            childIds: ["g1", "g2", "g3", "g4"],
            layout: "grid",
            align: "center",
            paddingToken: "space.md",
            gapToken: "space.sm",
          },
        ],
      },
    };

    assertValidSceneGraph(gridScene);
    const solvedGrid = solveSceneGraph(gridScene, createResolver());
    const glyphIds = ["g1", "g2", "g3", "g4"];
    for (let i = 0; i < glyphIds.length; i++) {
      for (let j = i + 1; j < glyphIds.length; j++) {
        expect(
          boxesOverlap(
            solvedGrid.glyphs[glyphIds[i]!]!.bounds,
            solvedGrid.glyphs[glyphIds[j]!]!.bounds
          )
        ).toBe(false);
      }
    }
    expect(solvedGrid.glyphs.g1!.bounds.width).toBeCloseTo(
      solvedGrid.glyphs.g1!.bounds.height * 1.5,
      1
    );
  });

  it("routes unobstructed perpendicular port pairs (right -> bottom and bottom -> left) as single-bend L-corners", () => {
    const perpendicularScene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-dark",
      entities: {
        fields: {
          field_root: {
            id: "field_root",
            kind: "field",
            zIndex: 0,
            semanticRole: "canvas.root",
            parentRegionId: null,
            mode: "track",
            tracks: [
              { id: "row_top", index: 0, axis: "y", size: "auto" },
              { id: "row_bottom", index: 1, axis: "y", size: "auto" },
            ],
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_gateway: {
            id: "reg_gateway",
            kind: "region",
            zIndex: 10,
            semanticRole: "entity.accent",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 120, height: 50 },
            clipChildren: false,
          },
          reg_auth: {
            id: "reg_auth",
            kind: "region",
            zIndex: 10,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 120, height: 50 },
            clipChildren: false,
          },
          reg_redis: {
            id: "reg_redis",
            kind: "region",
            zIndex: 10,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "cylinder", width: 120, height: 60 },
            clipChildren: false,
          },
        },
        paths: {
          path_down_right: {
            id: "path_down_right",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_gateway"], port: "bottom" },
            end: { targetIds: ["reg_auth"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          path_right_up: {
            id: "path_right_up",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.async",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_auth"], port: "right" },
            end: { targetIds: ["reg_redis"], port: "bottom" },
            startMarker: "none",
            endMarker: "arrow_open",
          },
        },
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_t1",
            type: "track",
            entityId: "reg_gateway",
            fieldId: "field_root",
            trackId: "row_top",
          },
          {
            id: "cst_t2",
            type: "track",
            entityId: "reg_auth",
            fieldId: "field_root",
            trackId: "row_bottom",
          },
          {
            id: "cst_t3",
            type: "track",
            entityId: "reg_redis",
            fieldId: "field_root",
            trackId: "row_top",
          },
          {
            id: "cst_dx",
            type: "distribute",
            entityIds: ["reg_gateway", "reg_auth", "reg_redis"],
            axis: "x",
            monotonic: true,
            gapToken: "space.xxl",
          },
        ],
      },
    };

    assertValidSceneGraph(perpendicularScene);
    const solved = solveSceneGraph(perpendicularScene, createResolver());

    // Both perpendicular connectors should simplify to 3 points (1 single 90° L-corner bend)
    expect(solved.paths.path_down_right!.points).toHaveLength(3);
    expect(solved.paths.path_right_up!.points).toHaveLength(3);
  });
});
