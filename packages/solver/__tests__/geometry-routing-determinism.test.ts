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
  cutCornerCutSize,
  dedupeConsecutivePoints,
  foldedCornerFoldSize,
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

function pathHasConsecutiveDuplicateVertices(
  points: readonly Point2D[],
  eps = 1e-3
): boolean {
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const curr = points[i]!;
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) < eps) return true;
  }
  return false;
}

function svgPathDataHasConsecutiveDuplicateCommands(d: string): boolean {
  const tokens = d.split(/[ ,]+/).filter(Boolean);
  let lastX: string | null = null;
  let lastY: string | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token !== "M" && token !== "L") continue;
    const x = tokens[i + 1];
    const y = tokens[i + 2];
    if (x === undefined || y === undefined) continue;
    if (x === lastX && y === lastY) return true;
    lastX = x;
    lastY = y;
    i += 2;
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

  it("snaps opposing <= 4px near-collinear orthogonal paths to 2-point straight lines and detours when blocked", () => {
    const buildCollinearScene = (withObstacle: boolean): UniversalDiagramSceneGraph => ({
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
          reg_src: {
            id: "reg_src",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: {
              mode: "parametric",
              shape: "hexagon",
              width: 100,
              height: 50,
            },
            clipChildren: false,
          },
          reg_dst_h: {
            id: "reg_dst_h",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: {
              mode: "parametric",
              shape: "diamond",
              width: 100,
              height: 56,
            },
            clipChildren: false,
          },
          reg_dst_v: {
            id: "reg_dst_v",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            definition: {
              mode: "parametric",
              shape: "rectangle",
              width: 94,
              height: 50,
            },
            clipChildren: false,
          },
          ...(withObstacle
            ? {
                reg_blocker: {
                  id: "reg_blocker",
                  kind: "region" as const,
                  zIndex: 5,
                  semanticRole: "entity.status.danger",
                  fieldId: "field_root",
                  definition: {
                    mode: "parametric" as const,
                    shape: "rectangle" as const,
                    width: 40,
                    height: 60,
                  },
                  clipChildren: false,
                },
              }
            : {}),
        },
        paths: {
          path_h: {
            id: "path_h",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_src"], port: "right" },
            end: { targetIds: ["reg_dst_h"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          path_v: {
            id: "path_v",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_src"], port: "bottom" },
            end: { targetIds: ["reg_dst_v"], port: "top" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
        },
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          // reg_src center Y = y0 + 25; reg_dst_h height = 56 at dy = 0 -> center Y = y0 + 28 (3px delta <= 4px!)
          {
            id: "off_h",
            type: "offset",
            entityId: "reg_dst_h",
            referenceEntityId: "reg_src",
            delta: { dx: 200, dy: 0 },
          },
          // reg_src center X = x0 + 50; reg_dst_v width = 94 at dx = 0 -> center X = x0 + 47 (3px delta <= 4px!)
          {
            id: "off_v",
            type: "offset",
            entityId: "reg_dst_v",
            referenceEntityId: "reg_src",
            delta: { dx: 0, dy: 140 },
          },
          ...(withObstacle
            ? [
                {
                  id: "off_block",
                  type: "offset" as const,
                  entityId: "reg_blocker",
                  referenceEntityId: "reg_src",
                  delta: { dx: 130, dy: -4 },
                },
              ]
            : []),
        ],
      },
    });

    const resolver = createResolver();
    const clearSolved = solveSceneGraph(buildCollinearScene(false), resolver);
    const pathH = clearSolved.paths.path_h!;
    const pathV = clearSolved.paths.path_v!;

    // 1. Both <= 4px near-collinear paths snap to 2-point straight segments with zero Z-jogs
    expect(pathH.points).toHaveLength(2);
    expect(pathH.points[0]!.y).toBe(pathH.points[1]!.y);
    // Endpoints re-project accurately onto non-rectangular hexagon & diamond perimeters
    const srcHex = clearSolved.regions.reg_src!;
    const dstDiamond = clearSolved.regions.reg_dst_h!;
    expect(pathH.points[0]!.x).toBeLessThan(srcHex.bounds.x + srcHex.bounds.width);
    expect(pathH.points[1]!.x).toBeGreaterThan(dstDiamond.bounds.x);

    expect(pathV.points).toHaveLength(2);
    expect(pathV.points[0]!.x).toBe(pathV.points[1]!.x);

    // 2. When an obstacle blocks the <= 4px corridor, fast-path yields to obstacle-avoiding detour
    const blockedSolved = solveSceneGraph(buildCollinearScene(true), resolver);
    const blockedPathH = blockedSolved.paths.path_h!;
    const blockerBox = blockedSolved.regions.reg_blocker!.bounds;
    expect(blockedPathH.points.length).toBeGreaterThanOrEqual(4);
    for (let i = 0; i + 1 < blockedPathH.points.length; i++) {
      expect(
        segmentCrossesBoxInterior(
          blockedPathH.points[i]!,
          blockedPathH.points[i + 1]!,
          blockerBox
        )
      ).toBe(false);
    }
  });

  it("distributes multi-port face slots across [0.2, 0.8] sorted by opposite cross-axis while preserving explicit t", () => {
    const fanScene: UniversalDiagramSceneGraph = {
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
          reg_hub: {
            id: "reg_hub",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.accent",
            fieldId: "field_root",
            definition: {
              mode: "parametric",
              shape: "rectangle",
              width: 100,
              height: 100,
            },
            clipChildren: false,
          },
          reg_top: {
            id: "reg_top",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 50, height: 50 },
            clipChildren: false,
          },
          reg_mid: {
            id: "reg_mid",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 50, height: 50 },
            clipChildren: false,
          },
          reg_bot: {
            id: "reg_bot",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 50, height: 50 },
            clipChildren: false,
          },
        },
        paths: {
          // Intentionally unordered IDs relative to Y so oppositeHint.y sorting is proven.
          // Start ports are auto-resolved (not explicit) so this face stays
          // bus-ineligible and exercises the legacy [0.2, 0.8] slot spreading.
          path_z_to_top: {
            id: "path_z_to_top",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_hub"] },
            end: { targetIds: ["reg_top"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          path_m_to_mid: {
            id: "path_m_to_mid",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_hub"] },
            end: { targetIds: ["reg_mid"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          path_a_to_bot: {
            id: "path_a_to_bot",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_hub"] },
            end: { targetIds: ["reg_bot"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          path_explicit_t: {
            id: "path_explicit_t",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.async",
            fieldId: "field_root",
            curveType: "bezier",
            start: { targetIds: ["reg_hub"], port: "right", t: 0.9 },
            end: { targetIds: ["reg_bot"], port: "left" },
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
            id: "off_top",
            type: "offset",
            entityId: "reg_top",
            referenceEntityId: "reg_hub",
            delta: { dx: 200, dy: -80 },
          },
          {
            id: "off_mid",
            type: "offset",
            entityId: "reg_mid",
            referenceEntityId: "reg_hub",
            delta: { dx: 200, dy: 25 },
          },
          {
            id: "off_bot",
            type: "offset",
            entityId: "reg_bot",
            referenceEntityId: "reg_hub",
            delta: { dx: 200, dy: 130 },
          },
        ],
      },
    };

    assertValidSceneGraph(fanScene);
    const solved = solveSceneGraph(fanScene, createResolver());
    const hub = solved.regions.reg_hub!.bounds;

    // Eligible N=3 endpoints on reg_hub:right distribute at t = 0.2, 0.5, 0.8 sorted by opposite Y
    expect(solved.paths.path_z_to_top!.points[0]!.y).toBeCloseTo(
      hub.y + hub.height * 0.2,
      1
    );
    expect(solved.paths.path_m_to_mid!.points[0]!.y).toBeCloseTo(
      hub.y + hub.height * 0.5,
      1
    );
    expect(solved.paths.path_a_to_bot!.points[0]!.y).toBeCloseTo(
      hub.y + hub.height * 0.8,
      1
    );

    // Explicit endpoint.t = 0.9 is strictly preserved
    expect(solved.paths.path_explicit_t!.points[0]!.y).toBeCloseTo(
      hub.y + hub.height * 0.9,
      1
    );

    // Two paths sharing reg_bot:left (circle!) split across t = 0.2 and t = 0.8 and re-project onto circle arc
    const botCircle = solved.regions.reg_bot!;
    const botEndA = solved.paths.path_a_to_bot!.points.at(-1)!;
    const botEndExp = solved.paths.path_explicit_t!.points.at(-1)!;
    expect(botEndA.y).not.toBeCloseTo(botEndExp.y, 1);
    const rBot = botCircle.bounds.width / 2;
    expect(
      Math.hypot(
        botEndA.x - botCircle.centroid.x,
        botEndA.y - botCircle.centroid.y
      )
    ).toBeCloseTo(rBot, 0);
  });

  it("insets Region cardinal edge and corner/perimeter AnchorConstraints inward by space.sm while keeping center at centroid", () => {
    const anchorScene: UniversalDiagramSceneGraph = {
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
          reg_box: {
            id: "reg_box",
            kind: "region",
            zIndex: 1,
            semanticRole: "zone.boundary",
            fieldId: "field_root",
            definition: {
              mode: "parametric",
              shape: "rectangle",
              width: 260,
              height: 180,
            },
            clipChildren: false,
          },
        },
        paths: {},
        glyphs: {
          g_top: {
            id: "g_top",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Top" },
          },
          g_bot: {
            id: "g_bot",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Bot" },
          },
          g_left: {
            id: "g_left",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "L" },
          },
          g_right: {
            id: "g_right",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "R" },
          },
          g_corner_tl: {
            id: "g_corner_tl",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "TL" },
          },
          g_center: {
            id: "g_center",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Center" },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "a_top", type: "anchor", entityId: "g_top", targetId: "reg_box", position: "top" },
          { id: "a_bot", type: "anchor", entityId: "g_bot", targetId: "reg_box", position: "bottom" },
          { id: "a_left", type: "anchor", entityId: "g_left", targetId: "reg_box", position: "left" },
          { id: "a_right", type: "anchor", entityId: "g_right", targetId: "reg_box", position: "right" },
          { id: "a_tl", type: "anchor", entityId: "g_corner_tl", targetId: "reg_box", position: 0 },
          { id: "a_ctr", type: "anchor", entityId: "g_center", targetId: "reg_box", position: "center" },
        ],
      },
    };

    assertValidSceneGraph(anchorScene);
    const resolver = createResolver();
    const spaceSm = resolver.resolveNumericToken("space.sm", 8);
    const solved = solveSceneGraph(anchorScene, resolver);
    const box = solved.regions.reg_box!;

    expect(solved.glyphs.g_top!.bounds.y).toBeCloseTo(box.bounds.y + spaceSm, 2);
    expect(
      solved.glyphs.g_bot!.bounds.y + solved.glyphs.g_bot!.bounds.height
    ).toBeCloseTo(box.bounds.y + box.bounds.height - spaceSm, 2);
    expect(solved.glyphs.g_left!.bounds.x).toBeCloseTo(box.bounds.x + spaceSm, 2);
    expect(
      solved.glyphs.g_right!.bounds.x + solved.glyphs.g_right!.bounds.width
    ).toBeCloseTo(box.bounds.x + box.bounds.width - spaceSm, 2);

    // Corner fraction (t = 0 -> top-left corner) is inset inward by space.sm on both axes
    expect(solved.glyphs.g_corner_tl!.bounds.x).toBeCloseTo(
      box.bounds.x + spaceSm,
      2
    );
    expect(solved.glyphs.g_corner_tl!.bounds.y).toBeCloseTo(
      box.bounds.y + spaceSm,
      2
    );

    // Center stays anchored at targetReg.centroid
    const ctr = solved.glyphs.g_center!.bounds;
    expect(ctr.x + ctr.width / 2).toBeCloseTo(box.centroid.x, 2);
    expect(ctr.y + ctr.height / 2).toBeCloseTo(box.centroid.y, 2);
  });

  it("computes compact content-proportional single-ring polar radii with zero outer moat bloat and honors innerRadiusRatio", () => {
    const buildRingScene = (innerRadiusRatio: number): UniversalDiagramSceneGraph => ({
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
              innerRadiusRatio,
            },
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_0: {
            id: "reg_0",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_1: {
            id: "reg_1",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_2: {
            id: "reg_2",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_3: {
            id: "reg_3",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "c_ring",
            type: "distribute",
            entityIds: ["reg_0", "reg_1", "reg_2", "reg_3"],
            axis: "angular",
            monotonic: true,
            gapToken: "space.lg",
          },
        ],
      },
    });

    const resolver = createResolver();
    const compact = solveSceneGraph(buildRingScene(0), resolver);
    const pf = compact.fields.field_polar!;
    const origin = pf.polarOrigin!;
    const outerR = pf.polarOuterRadius!;

    // Single-ring members sit directly on polarOuterRadius (not 0.5 * outerR!) and stay compact (< 70px for four 40px circles)
    expect(outerR).toBeLessThan(70);
    const distFromOrigin = Math.hypot(
      compact.regions.reg_0!.centroid.x - origin.x,
      compact.regions.reg_0!.centroid.y - origin.y
    );
    expect(distFromOrigin).toBeCloseTo(outerR, 2);

    // Zero outer moat bloat: top/right/bottom/left ring members touch exact root canvas padding (32px)
    expect(compact.regions.reg_0!.bounds.y).toBeCloseTo(32, 2);
    expect(
      compact.regions.reg_1!.bounds.x + compact.regions.reg_1!.bounds.width
    ).toBeCloseTo(compact.canvasBounds.width - 32, 2);
    expect(
      compact.regions.reg_2!.bounds.y + compact.regions.reg_2!.bounds.height
    ).toBeCloseTo(compact.canvasBounds.height - 32, 2);
    expect(compact.regions.reg_3!.bounds.x).toBeCloseTo(32, 2);

    // Zero overlap among ring members
    const ids = ["reg_0", "reg_1", "reg_2", "reg_3"];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        expect(
          boxesOverlap(
            compact.regions[ids[i]!]!.bounds,
            compact.regions[ids[j]!]!.bounds
          )
        ).toBe(false);
      }
    }

    // innerRadiusRatio > 0 expands the donut ring radius proportionally
    const donut = solveSceneGraph(buildRingScene(0.5), resolver);
    expect(donut.fields.field_polar!.polarOuterRadius!).toBeGreaterThan(outerR);
    expect(donut.fields.field_polar!.polarInnerRadius!).toBeCloseTo(
      donut.fields.field_polar!.polarOuterRadius! * 0.5,
      2
    );
  });

  it("discretizes parametric trapezoids (upright, apex, inverted funnel) and projects ports onto sloped edges", () => {
    const resolver = createResolver();
    const buildScene = (topWidthRatio: number): UniversalDiagramSceneGraph => ({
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
          reg_left: {
            id: "reg_left",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle", width: 100, height: 100 },
          },
          reg_trap: {
            id: "reg_trap",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            clipChildren: true,
            definition: {
              mode: "parametric",
              shape: "trapezoid",
              topWidthRatio,
              width: 220,
              height: 140,
            },
          },
        },
        paths: {
          path_l2t: {
            id: "path_l2t",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_left"], port: "right" },
            end: { targetIds: ["reg_trap"], port: "left" },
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
            id: "cst_dist",
            type: "distribute",
            entityIds: ["reg_left", "reg_trap"],
            axis: "x",
            monotonic: true,
            gapToken: "space.lg",
          },
        ],
      },
    });

    const upright = solveSceneGraph(buildScene(0.5), resolver);
    const trap = upright.regions.reg_trap!;
    const ring = trap.polygons[0]![0]!;
    expect(ring.length - 1).toBe(4); // 4 unique corners + closing duplicate

    const topY = trap.bounds.y;
    const botY = trap.bounds.y + trap.bounds.height;
    const topXs = ring.filter((p) => Math.abs(p[1] - topY) < 0.01).map((p) => p[0]);
    const botXs = ring.filter((p) => Math.abs(p[1] - botY) < 0.01).map((p) => p[0]);
    const topW = Math.max(...topXs) - Math.min(...topXs);
    const botW = Math.max(...botXs) - Math.min(...botXs);
    expect(topW).toBeLessThan(botW);
    expect(topW).toBeCloseTo(botW * 0.5, 1);

    // Left port projects onto the sloped left edge (inset from the bounding box)
    const pts = upright.paths.path_l2t!.points;
    const attach = pts[pts.length - 1]!;
    expect(attach.x).toBeGreaterThan(trap.bounds.x + 1);
    expect(attach.x).toBeLessThan(trap.bounds.x + trap.bounds.width / 2);

    // r = 0 → 3-vertex triangle apex
    const apex = solveSceneGraph(buildScene(0), resolver);
    expect(apex.regions.reg_trap!.polygons[0]![0]!.length - 1).toBe(3);

    // r > 1 → inverted funnel (narrow bottom, wide top)
    const funnel = solveSceneGraph(buildScene(2), resolver);
    const fRing = funnel.regions.reg_trap!.polygons[0]![0]!;
    const fTopY = funnel.regions.reg_trap!.bounds.y;
    const fBotY = fTopY + funnel.regions.reg_trap!.bounds.height;
    const fTopW =
      Math.max(...fRing.filter((p) => Math.abs(p[1] - fTopY) < 0.01).map((p) => p[0])) -
      Math.min(...fRing.filter((p) => Math.abs(p[1] - fTopY) < 0.01).map((p) => p[0]));
    const fBotW =
      Math.max(...fRing.filter((p) => Math.abs(p[1] - fBotY) < 0.01).map((p) => p[0])) -
      Math.min(...fRing.filter((p) => Math.abs(p[1] - fBotY) < 0.01).map((p) => p[0]));
    expect(fTopW).toBeGreaterThan(fBotW);
  });

  it("keeps contained labels inside sloped trapezoid walls for standard, sharp, and apex ratios (Pass-1 inscribed bounds)", () => {
    const resolver = createResolver();
    const buildLabelScene = (topWidthRatio: number): UniversalDiagramSceneGraph => ({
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
          reg_trap: {
            id: "reg_trap",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "trapezoid", topWidthRatio },
          },
        },
        paths: {},
        glyphs: {
          glyph_label: {
            id: "glyph_label",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Trapezoid Tier Label", align: "center" },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_contain_trap",
            type: "contain",
            parentRegionId: "reg_trap",
            childIds: ["glyph_label"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
            gapToken: "space.sm",
          },
        ],
      },
    });

    for (const ratio of [0.6, 0.35, 0]) {
      const solved = solveSceneGraph(buildLabelScene(ratio), resolver);
      const trap = solved.regions.reg_trap!;
      expect(trap.bounds.width).toBeGreaterThan(0);
      expect(trap.bounds.height).toBeGreaterThan(0);

      const label = solved.glyphs.glyph_label!;
      const corners: Point2D[] = [
        { x: label.bounds.x, y: label.bounds.y },
        { x: label.bounds.x + label.bounds.width, y: label.bounds.y },
        { x: label.bounds.x, y: label.bounds.y + label.bounds.height },
        {
          x: label.bounds.x + label.bounds.width,
          y: label.bounds.y + label.bounds.height,
        },
      ];
      for (const c of corners) {
        expect(pointInMultiPolygon(c, trap.polygons)).toBe(true);
      }
    }
  });

  it("discretizes folded_corner notes (5-vertex pentagon), clamps foldRatio, keeps labels inscribed, and projects the left port onto the flat edge", () => {
    // foldRatio clamp is `[0.05, 0.45] * min(width, height)`
    expect(foldedCornerFoldSize(undefined, 200, 100)).toBeCloseTo(18, 5);
    expect(foldedCornerFoldSize(0.01, 200, 100)).toBeCloseTo(5, 5);
    expect(foldedCornerFoldSize(0.9, 200, 100)).toBeCloseTo(45, 5);

    const resolver = createResolver();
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_base: {
            id: "reg_base",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle", width: 100, height: 100 },
          },
          reg_note: {
            id: "reg_note",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            clipChildren: false,
            definition: {
              mode: "parametric",
              shape: "folded_corner",
              foldRatio: 0.3,
              width: 220,
              height: 140,
            },
          },
        },
        paths: {
          path_b2n: {
            id: "path_b2n",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_base"], port: "right" },
            end: { targetIds: ["reg_note"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
        },
        glyphs: {
          glyph_note: {
            id: "glyph_note",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Note Label", align: "center" },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_contain_note",
            type: "contain",
            parentRegionId: "reg_note",
            childIds: ["glyph_note"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          },
          {
            id: "cst_dist",
            type: "distribute",
            entityIds: ["reg_base", "reg_note"],
            axis: "x",
            monotonic: true,
            gapToken: "space.lg",
          },
        ],
      },
    };

    const solved = solveSceneGraph(scene, resolver);
    const note = solved.regions.reg_note!;
    const ring = note.polygons[0]![0]!;
    expect(ring.length - 1).toBe(5); // 5 unique pentagon corners + closing duplicate

    const f = note.bounds.x + note.bounds.width - ring[1]![0];
    expect(f).toBeCloseTo(0.3 * Math.min(note.bounds.width, note.bounds.height), 1);

    // Contained label corners stay inside the folded pentagon
    const label = solved.glyphs.glyph_note!;
    for (const c of [
      { x: label.bounds.x, y: label.bounds.y },
      { x: label.bounds.x + label.bounds.width, y: label.bounds.y },
      { x: label.bounds.x, y: label.bounds.y + label.bounds.height },
      {
        x: label.bounds.x + label.bounds.width,
        y: label.bounds.y + label.bounds.height,
      },
    ]) {
      expect(pointInMultiPolygon(c, note.polygons)).toBe(true);
    }

    // Left port projects onto the flat left edge (the fold is on the top-right only)
    const pts = solved.paths.path_b2n!.points;
    expect(pts[pts.length - 1]!.x).toBeCloseTo(note.bounds.x, 1);
  });

  it("discretizes cut_corner regions (5-vertex pentagon at the requested corner), clamps cutRatio, keeps labels inscribed, and projects ports onto flat edges", () => {
    // cutRatio clamp is `[0.05, 0.5] * min(width, height)`
    expect(cutCornerCutSize(undefined, 200, 100)).toBeCloseTo(40, 5);
    expect(cutCornerCutSize(0.01, 200, 100)).toBeCloseTo(5, 5);
    expect(cutCornerCutSize(0.9, 200, 100)).toBeCloseTo(50, 5);

    const resolver = createResolver();
    const buildScene = (
      cutCorner: "top-left" | "top-right" | "bottom-left" | "bottom-right"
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
        },
        regions: {
          reg_base: {
            id: "reg_base",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle", width: 100, height: 100 },
          },
          reg_cut: {
            id: "reg_cut",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            clipChildren: false,
            definition: {
              mode: "parametric",
              shape: "cut_corner",
              cutRatio: 0.3,
              cutCorner,
              width: 220,
              height: 140,
            },
          },
        },
        paths: {
          path_b2n: {
            id: "path_b2n",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_base"], port: "right" },
            end: { targetIds: ["reg_cut"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
        },
        glyphs: {
          glyph_cut_label: {
            id: "glyph_cut_label",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "alt", align: "center" },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_contain_cut",
            type: "contain",
            parentRegionId: "reg_cut",
            childIds: ["glyph_cut_label"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          },
          {
            id: "cst_dist",
            type: "distribute",
            entityIds: ["reg_base", "reg_cut"],
            axis: "x",
            monotonic: true,
            gapToken: "space.lg",
          },
        ],
      },
    });

    for (const corner of [
      "top-left",
      "top-right",
      "bottom-left",
      "bottom-right",
    ] as const) {
      const solved = solveSceneGraph(buildScene(corner), resolver);
      const region = solved.regions.reg_cut!;
      const ring = region.polygons[0]![0]!;
      expect(ring.length - 1).toBe(5); // 5 unique pentagon corners + closing duplicate

      // The single cut is exactly `cutRatio * min(w, h)` on the requested corner
      const right = region.bounds.x + region.bounds.width;
      // ring[2] is always the far-right vertex regardless of which corner is cut
      expect(ring[2]![0]).toBeCloseTo(right, 1);

      // Contained label corners stay inside the cut pentagon
      const label = solved.glyphs.glyph_cut_label!;
      for (const c of [
        { x: label.bounds.x, y: label.bounds.y },
        { x: label.bounds.x + label.bounds.width, y: label.bounds.y },
        { x: label.bounds.x, y: label.bounds.y + label.bounds.height },
        {
          x: label.bounds.x + label.bounds.width,
          y: label.bounds.y + label.bounds.height,
        },
      ]) {
        expect(pointInMultiPolygon(c, region.polygons)).toBe(true);
      }

      // The left port projects onto the flat left edge (never a cut corner)
      const pts = solved.paths.path_b2n!.points;
      expect(pts[pts.length - 1]!.x).toBeCloseTo(region.bounds.x, 1);

      // Deterministic repeated solve
      const again = solveSceneGraph(buildScene(corner), resolver);
      expect(JSON.stringify(again.regions.reg_cut!.polygons)).toBe(
        JSON.stringify(region.polygons)
      );
    }

    // Explicit bottom-right cut: bottom-right vertex is pulled in on both axes
    const solvedBR = solveSceneGraph(buildScene("bottom-right"), resolver);
    const ringBR = solvedBR.regions.reg_cut!.polygons[0]![0]!;
    const fBR = 0.3 * Math.min(220, 140);
    expect(ringBR[2]![0]).toBeCloseTo(
      solvedBR.regions.reg_cut!.bounds.x + 220,
      1
    );
    expect(ringBR[2]![1]).toBeCloseTo(
      solvedBR.regions.reg_cut!.bounds.y + 140 - fBR,
      1
    );
    expect(ringBR[3]![0]).toBeCloseTo(
      solvedBR.regions.reg_cut!.bounds.x + 220 - fBR,
      1
    );
    expect(ringBR[3]![1]).toBeCloseTo(
      solvedBR.regions.reg_cut!.bounds.y + 140,
      1
    );
  });

  it("reserves a top header band for anchored container titles and pushes children clear", () => {
    const resolver = createResolver();
    const buildHeaderScene = (
      position: "top" | "top-left" | "top-right"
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
        },
        regions: {
          reg_container: {
            id: "reg_container",
            kind: "region",
            zIndex: 1,
            semanticRole: "zone.boundary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle" },
          },
          reg_c1: {
            id: "reg_c1",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle" },
          },
          reg_c2: {
            id: "reg_c2",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle" },
          },
        },
        paths: {},
        glyphs: {
          glyph_container_title: {
            id: "glyph_container_title",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Container Header", align: "left" },
          },
          glyph_c1: {
            id: "glyph_c1",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Child One" },
          },
          glyph_c2: {
            id: "glyph_c2",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Child Two" },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_contain_container",
            type: "contain",
            parentRegionId: "reg_container",
            childIds: ["reg_c1", "reg_c2"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
            gapToken: "space.sm",
          },
          {
            id: "cst_contain_c1",
            type: "contain",
            parentRegionId: "reg_c1",
            childIds: ["glyph_c1"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          },
          {
            id: "cst_contain_c2",
            type: "contain",
            parentRegionId: "reg_c2",
            childIds: ["glyph_c2"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          },
          {
            id: "cst_anchor_title",
            type: "anchor",
            entityId: "glyph_container_title",
            targetId: "reg_container",
            position,
          },
        ],
      },
    });

    for (const position of ["top", "top-left", "top-right"] as const) {
      const scene = buildHeaderScene(position);
      assertValidSceneGraph(scene);
      const solved = solveSceneGraph(scene, resolver);

      const container = solved.regions.reg_container!;
      const title = solved.glyphs.glyph_container_title!;
      const c1 = solved.regions.reg_c1!;
      const spaceSm = resolver.resolveNumericToken("space.sm", 8);
      const pad = resolver.resolveNumericToken("space.md", 16);

      // Title sits cleanly inside the container top (never straddles the border) ...
      expect(title.bounds.y).toBeGreaterThanOrEqual(container.bounds.y - 0.01);
      expect(title.bounds.y + title.bounds.height).toBeLessThanOrEqual(
        container.bounds.y + container.bounds.height + 0.01
      );
      // ... and respects the `space.sm` top clearance floor
      expect(title.bounds.y).toBeGreaterThanOrEqual(
        container.bounds.y + spaceSm - 0.01
      );

      // Children start on/after the reserved header band (strictly no overlap)
      expect(c1.bounds.y).toBeGreaterThanOrEqual(
        title.bounds.y + title.bounds.height
      );
      expect(boxesOverlap(title.bounds, c1.bounds)).toBe(false);

      // Reserved width prevents horizontal overflow with symmetric max(space.sm, pad) insets
      const inset = Math.max(spaceSm, pad);
      expect(container.bounds.width).toBeGreaterThanOrEqual(
        title.bounds.width + 2 * inset - 0.01
      );
      expect(title.bounds.x).toBeGreaterThanOrEqual(container.bounds.x + inset - 0.01);
      expect(title.bounds.x + title.bounds.width).toBeLessThanOrEqual(
        container.bounds.x + container.bounds.width - inset + 0.01
      );

      // Horizontal alignment per corner preset (padding = space.md = 16 > space.sm = 8)
      if (position === "top-left") {
        expect(title.bounds.x).toBeCloseTo(container.bounds.x + 16, 0);
      } else if (position === "top-right") {
        expect(
          title.bounds.x + title.bounds.width
        ).toBeCloseTo(container.bounds.x + container.bounds.width - 16, 0);
      } else {
        expect(title.bounds.x + title.bounds.width / 2).toBeCloseTo(
          container.bounds.x + container.bounds.width / 2,
          0
        );
      }
    }
  });

  it("does not reserve a header band for leaf Regions whose ContainConstraint holds only Glyphs", () => {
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_leaf: {
            id: "reg_leaf",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle" },
          },
        },
        paths: {},
        glyphs: {
          glyph_title: {
            id: "glyph_title",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Leaf Title" },
          },
          glyph_body: {
            id: "glyph_body",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "x" },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_contain_leaf",
            type: "contain",
            parentRegionId: "reg_leaf",
            childIds: ["glyph_body"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          },
          {
            id: "cst_anchor_title",
            type: "anchor",
            entityId: "glyph_title",
            targetId: "reg_leaf",
            position: "top",
          },
        ],
      },
    };

    assertValidSceneGraph(scene);
    const resolver = createResolver();
    const spaceSm = resolver.resolveNumericToken("space.sm", 8);
    const pad = resolver.resolveNumericToken("space.md", 16);
    const solved = solveSceneGraph(scene, resolver);
    const leaf = solved.regions.reg_leaf!;
    const title = solved.glyphs.glyph_title!;

    // Leaf (glyph-only) region: plain `top` anchor uses the space.sm inset, NOT a header band
    expect(title.bounds.y).toBeCloseTo(leaf.bounds.y + spaceSm, 1);
    expect(title.bounds.y).toBeLessThan(leaf.bounds.y + pad - 0.5);
  });

  it("insets non-container corner anchors (top-left/top-right/bottom-left/bottom-right) inward by space.sm on both axes", () => {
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_panel: {
            id: "reg_panel",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle", width: 300, height: 200 },
          },
        },
        paths: {},
        glyphs: {
          g_tl: {
            id: "g_tl",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "TL" },
          },
          g_tr: {
            id: "g_tr",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "TR" },
          },
          g_bl: {
            id: "g_bl",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "BL" },
          },
          g_br: {
            id: "g_br",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "BR" },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "a_tl", type: "anchor", entityId: "g_tl", targetId: "reg_panel", position: "top-left" },
          { id: "a_tr", type: "anchor", entityId: "g_tr", targetId: "reg_panel", position: "top-right" },
          { id: "a_bl", type: "anchor", entityId: "g_bl", targetId: "reg_panel", position: "bottom-left" },
          { id: "a_br", type: "anchor", entityId: "g_br", targetId: "reg_panel", position: "bottom-right" },
        ],
      },
    };

    assertValidSceneGraph(scene);
    const resolver = createResolver();
    const spaceSm = resolver.resolveNumericToken("space.sm", 8);
    const solved = solveSceneGraph(scene, resolver);
    const b = solved.regions.reg_panel!.bounds;

    const tl = solved.glyphs.g_tl!.bounds;
    const tr = solved.glyphs.g_tr!.bounds;
    const bl = solved.glyphs.g_bl!.bounds;
    const br = solved.glyphs.g_br!.bounds;

    expect(tl.x).toBeCloseTo(b.x + spaceSm, 1);
    expect(tl.y).toBeCloseTo(b.y + spaceSm, 1);
    expect(tr.x + tr.width).toBeCloseTo(b.x + b.width - spaceSm, 1);
    expect(tr.y).toBeCloseTo(b.y + spaceSm, 1);
    expect(bl.x).toBeCloseTo(b.x + spaceSm, 1);
    expect(bl.y + bl.height).toBeCloseTo(b.y + b.height - spaceSm, 1);
    expect(br.x + br.width).toBeCloseTo(b.x + b.width - spaceSm, 1);
    expect(br.y + br.height).toBeCloseTo(b.y + b.height - spaceSm, 1);
  });

  it("produces finite trapezoid geometry for frustum/apex/funnel ratios and projects BOTH left and right connectors onto sloped walls", () => {
    const resolver = createResolver();
    const buildScene = (topWidthRatio: number): UniversalDiagramSceneGraph => ({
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
          reg_left: {
            id: "reg_left",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle", width: 100, height: 120 },
          },
          reg_trap: {
            id: "reg_trap",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            clipChildren: false,
            definition: {
              mode: "parametric",
              shape: "trapezoid",
              topWidthRatio,
              width: 220,
              height: 160,
            },
          },
          reg_right: {
            id: "reg_right",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            clipChildren: false,
            definition: { mode: "parametric", shape: "rectangle", width: 100, height: 120 },
          },
        },
        paths: {
          path_l2t: {
            id: "path_l2t",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_left"], port: "right" },
            end: { targetIds: ["reg_trap"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          path_t2r: {
            id: "path_t2r",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_trap"], port: "right" },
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
            id: "cst_dist",
            type: "distribute",
            entityIds: ["reg_left", "reg_trap", "reg_right"],
            axis: "x",
            monotonic: true,
            gapToken: "space.lg",
          },
        ],
      },
    });

    for (const ratio of [0.6, 0, 1.8]) {
      assertValidSceneGraph(buildScene(ratio));
      const solved = solveSceneGraph(buildScene(ratio), resolver);
      const trap = solved.regions.reg_trap!;
      const b = trap.bounds;

      // All coordinates/vertices are finite (no NaN / Infinity division-by-zero)
      for (const v of [b.x, b.y, b.width, b.height]) {
        expect(Number.isFinite(v)).toBe(true);
      }
      const ring = trap.polygons[0]![0]!;
      for (const [px, py] of ring) {
        expect(Number.isFinite(px)).toBe(true);
        expect(Number.isFinite(py)).toBe(true);
      }

      const isFunnel = ratio > 1;
      const topY = b.y;
      const botY = b.y + b.height;
      const widthAt = (yy: number): number => {
        const xs = ring
          .filter((p) => Math.abs(p[1] - yy) < 0.01)
          .map((p) => p[0]);
        return Math.max(...xs) - Math.min(...xs);
      };
      if (ratio === 0) {
        // Triangle apex: 3 unique vertices, top edge collapsed to a single point
        expect(ring.length - 1).toBe(3);
        expect(widthAt(topY)).toBeCloseTo(0, 1);
      } else if (isFunnel) {
        expect(widthAt(topY)).toBeGreaterThan(widthAt(botY));
      } else {
        expect(widthAt(topY)).toBeLessThan(widthAt(botY));
      }

      // Left connector endpoint attaches to the sloped left wall (not the AABB edge)
      const leftPts = solved.paths.path_l2t!.points;
      const leftAttach = leftPts[leftPts.length - 1]!;
      expect(leftAttach.x).toBeGreaterThan(b.x + 1);
      expect(leftAttach.x).toBeLessThan(b.x + b.width / 2);

      // Right connector start attaches to the sloped right wall (not the AABB edge)
      const rightAttach = solved.paths.path_t2r!.points[0]!;
      expect(rightAttach.x).toBeLessThan(b.x + b.width - 1);
      expect(rightAttach.x).toBeGreaterThan(b.x + b.width / 2);
    }
  });

  it("locks explicit cardinal port faces ahead of auto-selection and slot spreading", () => {
    const buildScene = (
      explicitPort: "top" | "bottom" | "left" | "right"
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
        },
        regions: {
          reg_a: {
            id: "reg_a",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 100, height: 60 },
            clipChildren: false,
          },
          reg_b: {
            id: "reg_b",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 100, height: 60 },
            clipChildren: false,
          },
        },
        paths: {
          path_ab: {
            id: "path_ab",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_a"], port: explicitPort },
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
            id: "off_b",
            type: "offset",
            entityId: "reg_b",
            referenceEntityId: "reg_a",
            delta: { dx: 250, dy: 0 },
          },
        ],
      },
    });

    const resolver = createResolver();
    for (const port of ["top", "bottom", "left", "right"] as const) {
      const scene = buildScene(port);
      assertValidSceneGraph(scene);
      const solved = solveSceneGraph(scene, resolver);
      const a = solved.regions.reg_a!.bounds;
      const start = solved.paths.path_ab!.points[0]!;

      if (port === "top") {
        expect(start.x).toBeCloseTo(a.x + a.width / 2, 1);
        expect(start.y).toBeCloseTo(a.y, 1);
      } else if (port === "bottom") {
        expect(start.x).toBeCloseTo(a.x + a.width / 2, 1);
        expect(start.y).toBeCloseTo(a.y + a.height, 1);
      } else if (port === "left") {
        expect(start.x).toBeCloseTo(a.x, 1);
        expect(start.y).toBeCloseTo(a.y + a.height / 2, 1);
      } else {
        expect(start.x).toBeCloseTo(a.x + a.width, 1);
        expect(start.y).toBeCloseTo(a.y + a.height / 2, 1);
      }
    }
  });

  it("spreads [0.2, 0.8] slots across an explicitly locked non-diamond face", () => {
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_hub: {
            id: "reg_hub",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.accent",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 120, height: 120 },
            clipChildren: false,
          },
          reg_t1: {
            id: "reg_t1",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_t2: {
            id: "reg_t2",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_t3: {
            id: "reg_t3",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
        },
        paths: {
          p1: {
            id: "p1",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_hub"], port: "bottom" },
            end: { targetIds: ["reg_t1"] },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          p2: {
            id: "p2",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_hub"], port: "bottom" },
            end: { targetIds: ["reg_t2"] },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          p3: {
            id: "p3",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_hub"], port: "bottom" },
            end: { targetIds: ["reg_t3"] },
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
            id: "off_t1",
            type: "offset",
            entityId: "reg_t1",
            referenceEntityId: "reg_hub",
            delta: { dx: 240, dy: -90 },
          },
          {
            id: "off_t2",
            type: "offset",
            entityId: "reg_t2",
            referenceEntityId: "reg_hub",
            delta: { dx: 240, dy: 0 },
          },
          {
            id: "off_t3",
            type: "offset",
            entityId: "reg_t3",
            referenceEntityId: "reg_hub",
            delta: { dx: 240, dy: 90 },
          },
        ],
      },
    };

    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const hub = solved.regions.reg_hub!.bounds;

    // All three explicit-bottom endpoints stay on the bottom face ...
    const starts = ["p1", "p2", "p3"].map((id) => solved.paths[id]!.points[0]!);
    for (const s of starts) {
      expect(s.y).toBeCloseTo(hub.y + hub.height, 1);
    }

    // ... while still spreading across [0.2, 0.8] (explicit `port` locks the face, not `t`)
    const xs = starts.map((s) => s.x).sort((u, v) => u - v);
    expect(xs[0]).toBeCloseTo(hub.x + hub.width * 0.2, 1);
    expect(xs[1]).toBeCloseTo(hub.x + hub.width * 0.5, 1);
    expect(xs[2]).toBeCloseTo(hub.x + hub.width * 0.8, 1);
  });

  it("routes explicit non-right self-loop ports around the node body via channel A*", () => {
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_n: {
            id: "reg_n",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 120, height: 70 },
            clipChildren: false,
          },
        },
        paths: {
          loop: {
            id: "loop",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_n"], port: "bottom" },
            end: { targetIds: ["reg_n"], port: "left" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
        },
        glyphs: {},
      },
      operators: { booleans: [], constraints: [] },
    };

    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const box = solved.regions.reg_n!.bounds;
    const pts = solved.paths.loop!.points;

    // The explicit bottom -> left self-loop cannot use the right-face shortcut
    expect(pts.length).toBeGreaterThanOrEqual(4);
    expect(pts[0]!.y).toBeCloseTo(box.y + box.height, 1); // bottom face
    expect(pts[pts.length - 1]!.x).toBeCloseTo(box.x, 1); // left face

    // Every segment is strictly orthogonal and never crosses the node interior
    for (let i = 0; i + 1 < pts.length; i++) {
      const dx = Math.abs(pts[i + 1]!.x - pts[i]!.x);
      const dy = Math.abs(pts[i + 1]!.y - pts[i]!.y);
      expect(Math.min(dx, dy)).toBeLessThanOrEqual(0.01);
      expect(segmentCrossesBoxInterior(pts[i]!, pts[i + 1]!, box)).toBe(false);
    }
  });

  it("pins diamond cardinal ports to sharp t=0.5 vertices while rectangle faces spread", () => {
    const buildHubScene = (
      shape: "diamond" | "rectangle"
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
        },
        regions: {
          reg_hub: {
            id: "reg_hub",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.accent",
            fieldId: "field_root",
            definition: { mode: "parametric", shape, width: 100, height: 80 },
            clipChildren: false,
          },
          reg_c1: {
            id: "reg_c1",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_c2: {
            id: "reg_c2",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_c3: {
            id: "reg_c3",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
        },
        paths: {
          p1: {
            id: "p1",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_hub"] },
            end: { targetIds: ["reg_c1"] },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          p2: {
            id: "p2",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_hub"] },
            end: { targetIds: ["reg_c2"] },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
          p3: {
            id: "p3",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_hub"] },
            end: { targetIds: ["reg_c3"] },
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
            id: "off_c1",
            type: "offset",
            entityId: "reg_c1",
            referenceEntityId: "reg_hub",
            delta: { dx: 240, dy: -60 },
          },
          {
            id: "off_c2",
            type: "offset",
            entityId: "reg_c2",
            referenceEntityId: "reg_hub",
            delta: { dx: 240, dy: 0 },
          },
          {
            id: "off_c3",
            type: "offset",
            entityId: "reg_c3",
            referenceEntityId: "reg_hub",
            delta: { dx: 240, dy: 60 },
          },
        ],
      },
    });

    const resolver = createResolver();

    // Diamond: all three connectors pin to the sharp right vertex (t = 0.5)
    const diamondScene = buildHubScene("diamond");
    assertValidSceneGraph(diamondScene);
    const diamondSolved = solveSceneGraph(diamondScene, resolver);
    const db = diamondSolved.regions.reg_hub!.bounds;
    for (const id of ["p1", "p2", "p3"]) {
      const s = diamondSolved.paths[id]!.points[0]!;
      expect(s.x).toBeCloseTo(db.x + db.width, 1);
      expect(s.y).toBeCloseTo(db.y + db.height / 2, 1);
    }

    // Rectangle: the same three connectors spread across [0.2, 0.8] on the right face
    const rectScene = buildHubScene("rectangle");
    assertValidSceneGraph(rectScene);
    const rectSolved = solveSceneGraph(rectScene, resolver);
    const rb = rectSolved.regions.reg_hub!.bounds;
    const ys = ["p1", "p2", "p3"]
      .map((id) => rectSolved.paths[id]!.points[0]!.y)
      .sort((u, v) => u - v);
    expect(ys[0]).toBeCloseTo(rb.y + rb.height * 0.2, 1);
    expect(ys[1]).toBeCloseTo(rb.y + rb.height * 0.5, 1);
    expect(ys[2]).toBeCloseTo(rb.y + rb.height * 0.8, 1);
  });

  it("snaps opposing <= 16px near-collinear paths and preserves sharp diamond tip coordinates", () => {
    const buildSnapScene = (opts: {
      topShape: "diamond" | "rectangle";
      blocker?: boolean;
    }): UniversalDiagramSceneGraph => ({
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
          reg_top: {
            id: "reg_top",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: opts.topShape, width: 100, height: 60 },
            clipChildren: false,
          },
          reg_bottom: {
            id: "reg_bottom",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 100, height: 50 },
            clipChildren: false,
          },
          ...(opts.blocker
            ? {
                reg_blocker: {
                  id: "reg_blocker",
                  kind: "region" as const,
                  zIndex: 5,
                  semanticRole: "entity.status.danger",
                  fieldId: "field_root",
                  definition: {
                    mode: "parametric" as const,
                    shape: "rectangle" as const,
                    width: 40,
                    height: 40,
                  },
                  clipChildren: false,
                },
              }
            : {}),
        },
        paths: {
          path_down: {
            id: "path_down",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_top"], port: "bottom" },
            end: { targetIds: ["reg_bottom"], port: "top" },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
        },
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          // 12px center offset: > old 4px threshold, <= new 16px threshold
          {
            id: "off_bottom",
            type: "offset",
            entityId: "reg_bottom",
            referenceEntityId: "reg_top",
            delta: { dx: 12, dy: 160 },
          },
          ...(opts.blocker
            ? [
                {
                  id: "off_block",
                  type: "offset" as const,
                  entityId: "reg_blocker",
                  referenceEntityId: "reg_top",
                  delta: { dx: 6, dy: 70 },
                },
              ]
            : []),
        ],
      },
    });

    const resolver = createResolver();

    // 1. Plain rectangles: 12px offset snaps to a crisp 2-point vertical line
    const rectSolved = solveSceneGraph(
      buildSnapScene({ topShape: "rectangle" }),
      resolver
    );
    const rectPts = rectSolved.paths.path_down!.points;
    expect(rectPts).toHaveLength(2);
    expect(rectPts[0]!.x).toBe(rectPts[1]!.x);

    // 2. Diamond tip guardrail: shared X follows the sharp diamond vertex, not the midpoint
    const diamondSolved = solveSceneGraph(
      buildSnapScene({ topShape: "diamond" }),
      resolver
    );
    const db = diamondSolved.regions.reg_top!.bounds;
    const rb = diamondSolved.regions.reg_bottom!.bounds;
    const diamondCx = db.x + db.width / 2;
    const rectCx = rb.x + rb.width / 2;
    expect(Math.abs(diamondCx - rectCx)).toBeCloseTo(12, 0);

    const dPts = diamondSolved.paths.path_down!.points;
    expect(dPts).toHaveLength(2);
    expect(dPts[0]!.x).toBeCloseTo(diamondCx, 1);
    expect(dPts[1]!.x).toBeCloseTo(diamondCx, 1);
    // Strictly the diamond vertex, not the (diamondCx + rectCx) / 2 midpoint
    expect(Math.abs(dPts[0]!.x - (diamondCx + rectCx) / 2)).toBeGreaterThan(1);

    // 3. When an obstacle blocks the corridor, the snap re-selects a clear straight
    // lane within the faces' overlap (M21 §3) — a 0-bend lane that clears the blocker
    // rather than a multi-bend A* detour.
    const blockedSolved = solveSceneGraph(
      buildSnapScene({ topShape: "diamond", blocker: true }),
      resolver
    );
    const blockedPts = blockedSolved.paths.path_down!.points;
    const blockerBox = blockedSolved.regions.reg_blocker!.bounds;
    expect(blockedPts).toHaveLength(2);
    expect(blockedPts[0]!.x).toBe(blockedPts[1]!.x);
    for (let i = 0; i + 1 < blockedPts.length; i++) {
      expect(
        segmentCrossesBoxInterior(blockedPts[i]!, blockedPts[i + 1]!, blockerBox)
      ).toBe(false);
    }
    expect(blockedSolved.warnings).toEqual([]);
  });

  it("tightens polar field bounds around placed members while preserving angles and radii", () => {
    const scene: UniversalDiagramSceneGraph = {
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
            polarConfig: { startAngleDeg: -90, endAngleDeg: 90, innerRadiusRatio: 0 },
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_0: {
            id: "reg_0",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_1: {
            id: "reg_1",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
          reg_2: {
            id: "reg_2",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "circle", width: 40, height: 40 },
            clipChildren: false,
          },
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "c_ring",
            type: "distribute",
            entityIds: ["reg_0", "reg_1", "reg_2"],
            axis: "angular",
            monotonic: true,
            gapToken: "space.lg",
          },
        ],
      },
    };

    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const f = solved.fields.field_polar!;
    const origin = f.polarOrigin!;
    const outerR = f.polarOuterRadius!;
    const fieldPad = 32;

    const boxes = ["reg_0", "reg_1", "reg_2"].map((id) => solved.regions[id]!.bounds);

    // Tight box: min member edge sits exactly at fieldPad, no full-circle moat
    const minLeft = Math.min(...boxes.map((b) => b.x));
    const minTop = Math.min(...boxes.map((b) => b.y));
    const maxRight = Math.max(...boxes.map((b) => b.x + b.width));
    const maxBottom = Math.max(...boxes.map((b) => b.y + b.height));
    expect(minLeft).toBeCloseTo(fieldPad, 1);
    expect(minTop).toBeCloseTo(fieldPad, 1);
    expect(f.bounds.width).toBeCloseTo(maxRight - minLeft + 2 * fieldPad, 1);
    expect(f.bounds.height).toBeCloseTo(maxBottom - minTop + 2 * fieldPad, 1);

    // Partial sweep is narrower than a full-circle diameter (2 * (outerR + halfExtent + pad))
    expect(f.bounds.width).toBeLessThan(2 * (outerR + 20 + fieldPad) - 1);

    // Polar angles/radii are preserved after the tight normalization shift
    const d0 = Math.hypot(boxes[0]!.x + 20 - origin.x, boxes[0]!.y + 20 - origin.y);
    expect(d0).toBeCloseTo(outerR, 1);
    expect(solved.regions.reg_0!.centroid.x).toBeCloseTo(origin.x, 1); // -90deg (top)
    expect(solved.regions.reg_1!.centroid.y).toBeCloseTo(origin.y, 1); // 0deg (right)
    expect(solved.regions.reg_2!.centroid.x).toBeCloseTo(origin.x, 1); // +90deg (bottom)
  });

  it("bows polar arcs outward along the ring and samples the exact SVG circle with corner clearance", () => {
    const buildRing = (): UniversalDiagramSceneGraph => {
      const ids = ["reg_r0", "reg_r1", "reg_r2", "reg_r3"];
      const regions: Record<string, unknown> = {};
      for (const id of ids) {
        regions[id] = {
          id,
          kind: "region",
          zIndex: 5,
          semanticRole: "entity.primary",
          fieldId: "field_polar",
          definition: { mode: "parametric", shape: "rectangle", width: 70, height: 36 },
          clipChildren: false,
        };
      }
      const paths: Record<string, unknown> = {};
      for (let i = 0; i < ids.length; i++) {
        const id = `arc_${i}`;
        paths[id] = {
          id,
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_polar",
          curveType: "arc",
          start: { targetIds: [ids[i]!] },
          end: { targetIds: [ids[(i + 1) % ids.length]!] },
          startMarker: "none",
          endMarker: "arrow_filled",
        };
      }
      return {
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
              polarConfig: { startAngleDeg: -90, endAngleDeg: 270, innerRadiusRatio: 0 },
              collisionPolicy: "permeable",
            },
          },
          regions,
          paths,
          glyphs: {},
        },
        operators: {
          booleans: [],
          constraints: [
            {
              id: "c_ring",
              type: "distribute",
              entityIds: ids,
              axis: "angular",
              monotonic: true,
              gapToken: "space.lg",
            },
          ],
        },
      } as UniversalDiagramSceneGraph;
    };

    const resolver = createResolver();
    const clearance = resolver.resolveNumericToken("space.xs", 6);
    const scene = buildRing();
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, resolver);
    const origin = solved.fields.field_polar!.polarOrigin!;

    const cornerPoints = (id: string): Point2D[] => {
      const b = solved.regions[id]!.bounds;
      return [
        { x: b.x, y: b.y },
        { x: b.x + b.width, y: b.y },
        { x: b.x, y: b.y + b.height },
        { x: b.x + b.width, y: b.y + b.height },
      ];
    };

    for (let i = 0; i < 4; i++) {
      const id = `arc_${i}`;
      const sp = solved.paths[id]!;
      const pts = sp.points;
      expect(pts.length).toBeGreaterThan(4);

      const start = pts[0]!;
      const end = pts[pts.length - 1]!;
      const mid = pts[Math.floor(pts.length / 2)]!;
      const chordMid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };

      // 1. Bows outward away from the polar origin
      const midDist = Math.hypot(mid.x - origin.x, mid.y - origin.y);
      const chordDist = Math.hypot(chordMid.x - origin.x, chordMid.y - origin.y);
      expect(midDist).toBeGreaterThan(chordDist);

      // 2. Every sample lies on the exact SVG arc circle (circumcircle of start/mid/end)
      const d = 2 * (start.x * (mid.y - end.y) + mid.x * (end.y - start.y) + end.x * (start.y - mid.y));
      const ux =
        ((start.x ** 2 + start.y ** 2) * (mid.y - end.y) +
          (mid.x ** 2 + mid.y ** 2) * (end.y - start.y) +
          (end.x ** 2 + end.y ** 2) * (start.y - mid.y)) /
        d;
      const uy =
        ((start.x ** 2 + start.y ** 2) * (end.x - mid.x) +
          (mid.x ** 2 + mid.y ** 2) * (start.x - end.x) +
          (end.x ** 2 + end.y ** 2) * (mid.x - start.x)) /
        d;
      const R = Math.hypot(start.x - ux, start.y - uy);
      for (const q of pts) {
        expect(Math.hypot(q.x - ux, q.y - uy)).toBeCloseTo(R, 1);
      }
      const rxMatch = sp.svgPathData.match(/A ([\d.]+)/);
      expect(rxMatch).not.toBeNull();
      expect(Number(rxMatch![1])).toBeCloseTo(R, 0);

      // 3. Clears adjacent ring card corners by at least space.xs
      const sTarget = sp.entity.start.targetIds[0]!;
      const eTarget = sp.entity.end.targetIds[0]!;
      for (const rid of ["reg_r0", "reg_r1", "reg_r2", "reg_r3"]) {
        if (rid === sTarget || rid === eTarget) continue;
        for (const c of cornerPoints(rid)) {
          let minDist = Number.POSITIVE_INFINITY;
          for (const q of pts) {
            minDist = Math.min(minDist, Math.hypot(q.x - c.x, q.y - c.y));
          }
          expect(minDist).toBeGreaterThanOrEqual(clearance - 0.5);
        }
      }
    }
  });

  it("snaps diamond tips in both orientations and detours around blockers", () => {
    const build = (
      orientation: "vertical" | "horizontal",
      blocker = false
    ): UniversalDiagramSceneGraph => {
      const vertical = orientation === "vertical";
      return {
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
            reg_d: {
              id: "reg_d",
              kind: "region",
              zIndex: 5,
              semanticRole: "entity.accent",
              fieldId: "field_root",
              definition: { mode: "parametric", shape: "diamond", width: 100, height: 60 },
              clipChildren: false,
            },
            reg_r: {
              id: "reg_r",
              kind: "region",
              zIndex: 5,
              semanticRole: "entity.primary",
              fieldId: "field_root",
              definition: { mode: "parametric", shape: "rectangle", width: 100, height: 50 },
              clipChildren: false,
            },
            ...(blocker
              ? {
                  reg_blocker: {
                    id: "reg_blocker",
                    kind: "region" as const,
                    zIndex: 5,
                    semanticRole: "entity.status.danger",
                    fieldId: "field_root",
                    definition: {
                      mode: "parametric" as const,
                      shape: "rectangle" as const,
                      width: 40,
                      height: 40,
                    },
                    clipChildren: false,
                  },
                }
              : {}),
          },
          paths: {
            path_snap: {
              id: "path_snap",
              kind: "path",
              zIndex: 6,
              semanticRole: "connector.sync",
              fieldId: "field_root",
              curveType: "orthogonal",
              start: vertical
                ? { targetIds: ["reg_d"], port: "bottom" }
                : { targetIds: ["reg_d"], port: "right" },
              end: vertical
                ? { targetIds: ["reg_r"], port: "top" }
                : { targetIds: ["reg_r"], port: "left" },
              startMarker: "none",
              endMarker: "arrow_filled",
            },
          },
          glyphs: {},
        },
        operators: {
          booleans: [],
          constraints: [
            vertical
              ? {
                  id: "off_r",
                  type: "offset",
                  entityId: "reg_r",
                  referenceEntityId: "reg_d",
                  delta: { dx: 12, dy: 160 },
                }
              : {
                  id: "off_r",
                  type: "offset",
                  entityId: "reg_r",
                  referenceEntityId: "reg_d",
                  delta: { dx: 220, dy: 12 },
                },
            ...(blocker
              ? [
                  vertical
                    ? {
                        id: "off_block",
                        type: "offset" as const,
                        entityId: "reg_blocker",
                        referenceEntityId: "reg_d",
                        delta: { dx: 6, dy: 70 },
                      }
                    : {
                        id: "off_block",
                        type: "offset" as const,
                        entityId: "reg_blocker",
                        referenceEntityId: "reg_d",
                        delta: { dx: 110, dy: 6 },
                      },
                ]
              : []),
          ],
        },
      };
    };

    const resolver = createResolver();

    // Vertical: diamond bottom tip (cx, y + h) is preserved; rectangle top snaps to cx
    const vSolved = solveSceneGraph(build("vertical"), resolver);
    const vd = vSolved.regions.reg_d!.bounds;
    const vPts = vSolved.paths.path_snap!.points;
    expect(vPts).toHaveLength(2);
    expect(vPts[0]!.x).toBeCloseTo(vd.x + vd.width / 2, 1);
    expect(vPts[0]!.y).toBeCloseTo(vd.y + vd.height, 1);
    expect(vPts[1]!.x).toBeCloseTo(vd.x + vd.width / 2, 1);

    // Horizontal: diamond right tip (x + w, cy) is preserved; rectangle left snaps to cy
    const hSolved = solveSceneGraph(build("horizontal"), resolver);
    const hd = hSolved.regions.reg_d!.bounds;
    const hPts = hSolved.paths.path_snap!.points;
    expect(hPts).toHaveLength(2);
    expect(hPts[0]!.x).toBeCloseTo(hd.x + hd.width, 1);
    expect(hPts[0]!.y).toBeCloseTo(hd.y + hd.height / 2, 1);
    expect(hPts[1]!.y).toBeCloseTo(hd.y + hd.height / 2, 1);

    // Blocker blocks the direct corridor in both orientations -> the snap re-selects
    // a clear straight lane within the faces' overlap (M21 §3): 0 bends, no interior crossing
    for (const orientation of ["vertical", "horizontal"] as const) {
      const bSolved = solveSceneGraph(build(orientation, true), resolver);
      const bPts = bSolved.paths.path_snap!.points;
      const blockerBox = bSolved.regions.reg_blocker!.bounds;
      expect(bPts).toHaveLength(2);
      for (let i = 0; i + 1 < bPts.length; i++) {
        expect(segmentCrossesBoxInterior(bPts[i]!, bPts[i + 1]!, blockerBox)).toBe(
          false
        );
      }
      expect(bSolved.warnings).toEqual([]);
    }
  });

  it("pins every diamond tip at t=0.5 under multiple same-face connections", () => {
    const reg = (
      id: string,
      shape: "diamond" | "circle",
      width: number,
      height: number,
      semanticRole = "entity.primary"
    ) => ({
      id,
      kind: "region" as const,
      zIndex: 5,
      semanticRole,
      fieldId: "field_root",
      definition: { mode: "parametric" as const, shape, width, height },
      clipChildren: false,
    });

    const specs: ReadonlyArray<[string, number, number]> = [
      ["reg_right_1", 220, -50],
      ["reg_right_2", 220, 50],
      ["reg_top", 0, -200],
      ["reg_bottom", 0, 200],
      ["reg_left", -220, 0],
    ];

    const regions: Record<string, unknown> = {
      reg_d: reg("reg_d", "diamond", 100, 80, "entity.accent"),
    };
    const paths: Record<string, unknown> = {};
    const constraints: unknown[] = [];
    for (const [id, dx, dy] of specs) {
      regions[id] = reg(id, "circle", 40, 40);
      constraints.push({
        id: `off_${id}`,
        type: "offset",
        entityId: id,
        referenceEntityId: "reg_d",
        delta: { dx, dy },
      });
      paths[`p_${id}`] = {
        id: `p_${id}`,
        kind: "path",
        zIndex: 6,
        semanticRole: "connector.sync",
        fieldId: "field_root",
        curveType: "linear",
        start: { targetIds: ["reg_d"] },
        end: { targetIds: [id] },
        startMarker: "none",
        endMarker: "arrow_filled",
      };
    }

    const scene = {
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
        regions,
        paths,
        glyphs: {},
      },
      operators: { booleans: [], constraints },
    } as unknown as UniversalDiagramSceneGraph;

    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const db = solved.regions.reg_d!.bounds;
    const cx = db.x + db.width / 2;
    const cy = db.y + db.height / 2;

    // Two connectors share the right face and both pin to the exact right vertex
    for (const id of ["p_reg_right_1", "p_reg_right_2"]) {
      const s = solved.paths[id]!.points[0]!;
      expect(s.x).toBeCloseTo(db.x + db.width, 1);
      expect(s.y).toBeCloseTo(cy, 1);
    }
    const topStart = solved.paths.p_reg_top!.points[0]!;
    expect(topStart.x).toBeCloseTo(cx, 1);
    expect(topStart.y).toBeCloseTo(db.y, 1);
    const botStart = solved.paths.p_reg_bottom!.points[0]!;
    expect(botStart.x).toBeCloseTo(cx, 1);
    expect(botStart.y).toBeCloseTo(db.y + db.height, 1);
    const leftStart = solved.paths.p_reg_left!.points[0]!;
    expect(leftStart.x).toBeCloseTo(db.x, 1);
    expect(leftStart.y).toBeCloseTo(cy, 1);
  });

  it("produces tight symmetric bounds for an embedded odd-node polar ring with co-circular perimeter-clipped arcs", () => {
    const n = 5;
    const ids = Array.from({ length: n }, (_, i) => `reg_r${i}`);
    const regions: Record<string, unknown> = {
      reg_parent: {
        id: "reg_parent",
        kind: "region",
        zIndex: 1,
        semanticRole: "zone.boundary",
        fieldId: "field_root",
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
      },
    };
    const paths: Record<string, unknown> = {};
    for (let i = 0; i < n; i++) {
      regions[ids[i]!] = {
        id: ids[i]!,
        kind: "region",
        zIndex: 5,
        semanticRole: "entity.primary",
        fieldId: "field_polar",
        definition: { mode: "parametric", shape: "rectangle", width: 70, height: 36 },
        clipChildren: false,
      };
      paths[`arc_${i}`] = {
        id: `arc_${i}`,
        kind: "path",
        zIndex: 3,
        semanticRole: "connector.sync",
        fieldId: "field_polar",
        curveType: "arc",
        start: { targetIds: [ids[i]!] },
        end: { targetIds: [ids[(i + 1) % n]!] },
        startMarker: "none",
        endMarker: "arrow_filled",
      };
    }

    const scene = {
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
          field_polar: {
            id: "field_polar",
            kind: "field",
            zIndex: 1,
            semanticRole: "canvas.root",
            parentRegionId: "reg_parent",
            mode: "polar",
            polarConfig: { startAngleDeg: -90, endAngleDeg: 270, innerRadiusRatio: 0 },
            collisionPolicy: "permeable",
          },
        },
        regions,
        paths,
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "c_ring",
            type: "distribute",
            entityIds: ids,
            axis: "angular",
            monotonic: true,
            gapToken: "space.lg",
          },
        ],
      },
    } as unknown as UniversalDiagramSceneGraph;

    assertValidSceneGraph(scene);
    const resolver = createResolver();
    const solved = solveSceneGraph(scene, resolver);
    const f = solved.fields.field_polar!;
    const origin = f.polarOrigin!;
    const fieldPad = 32;

    const boxes = ids.map((id) => solved.regions[id]!.bounds);
    const minL = Math.min(...boxes.map((b) => b.x));
    const minT = Math.min(...boxes.map((b) => b.y));
    const maxR = Math.max(...boxes.map((b) => b.x + b.width));
    const maxB = Math.max(...boxes.map((b) => b.y + b.height));

    // Tight & symmetric: every side margin equals fieldPad, no excess top/bottom whitespace
    expect(minL - f.bounds.x).toBeCloseTo(fieldPad, 1);
    expect(minT - f.bounds.y).toBeCloseTo(fieldPad, 1);
    expect(f.bounds.x + f.bounds.width - maxR).toBeCloseTo(fieldPad, 1);
    expect(f.bounds.y + f.bounds.height - maxB).toBeCloseTo(fieldPad, 1);
    expect(f.bounds.width).toBeCloseTo(maxR - minL + 2 * fieldPad, 1);
    expect(f.bounds.height).toBeCloseTo(maxB - minT + 2 * fieldPad, 1);

    // All same-radius cards sit on the shared solved ring.
    const radii = ids.map((id) => {
      const b = solved.regions[id]!.bounds;
      return Math.hypot(b.x + b.width / 2 - origin.x, b.y + b.height / 2 - origin.y);
    });
    const ringR = radii[0]!;
    for (const r of radii) {
      expect(r).toBeCloseTo(ringR, 1);
    }

    // Distance from a point to a solved Region polygon boundary.
    const distanceToPerimeter = (pt: Point2D, id: string): number => {
      let best = Number.POSITIVE_INFINITY;
      for (const poly of solved.regions[id]!.polygons) {
        for (const ring of poly) {
          for (let k = 0; k + 1 < ring.length; k++) {
            const ax = ring[k]![0];
            const ay = ring[k]![1];
            const bx = ring[k + 1]![0];
            const by = ring[k + 1]![1];
            const dx = bx - ax;
            const dy = by - ay;
            const len2 = dx * dx + dy * dy;
            const t =
              len2 > 0
                ? Math.max(
                    0,
                    Math.min(1, ((pt.x - ax) * dx + (pt.y - ay) * dy) / len2)
                  )
                : 0;
            best = Math.min(
              best,
              Math.hypot(pt.x - (ax + dx * t), pt.y - (ay + dy * t))
            );
          }
        }
      }
      return best;
    };

    // §1: same-radius auto `arc`s route co-circularly, clipped at each card perimeter.
    for (let i = 0; i < n; i++) {
      const sp = solved.paths[`arc_${i}`]!;
      const pts = sp.points;
      expect(pts.length).toBeGreaterThan(4);

      // Every sampled point lies on the shared circle within 0.5px.
      for (const q of pts) {
        expect(
          Math.abs(Math.hypot(q.x - origin.x, q.y - origin.y) - ringR)
        ).toBeLessThanOrEqual(0.5);
      }

      const cg = sp.curveGeometry;
      expect(cg.kind).toBe("arc");
      if (cg.kind === "arc") {
        expect(cg.radius).toBeCloseTo(ringR, 1);
        expect(cg.rx).toBeCloseTo(ringR, 1);
        expect(cg.center?.x).toBeCloseTo(origin.x, 1);
        expect(cg.center?.y).toBeCloseTo(origin.y, 1);
      }

      // Endpoints sit on the source/target cards' solved perimeters.
      expect(distanceToPerimeter(pts[0]!, ids[i]!)).toBeLessThanOrEqual(0.5);
      expect(
        distanceToPerimeter(pts[pts.length - 1]!, ids[(i + 1) % n]!)
      ).toBeLessThanOrEqual(0.5);

      // Outward bow: the arc mid-point is farther from the origin than the chord midpoint.
      const start = pts[0]!;
      const end = pts[pts.length - 1]!;
      const mid = pts[Math.floor(pts.length / 2)]!;
      const chordMid = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      expect(Math.hypot(mid.x - origin.x, mid.y - origin.y)).toBeGreaterThan(
        Math.hypot(chordMid.x - origin.x, chordMid.y - origin.y)
      );
    }
  });

  it("keeps explicit port:center hub-to-spoke arcs locked to the hub centroid", () => {
    const scene = {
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
            polarConfig: { startAngleDeg: -90, endAngleDeg: 270, innerRadiusRatio: 0 },
            tracks: [
              { id: "rad_hub", index: 0, axis: "radial", size: 0 },
              { id: "rad_ring", index: 1, axis: "radial", size: "auto" },
            ],
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_hub: {
            id: "reg_hub",
            kind: "region",
            zIndex: 6,
            semanticRole: "entity.accent",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "circle", width: 50, height: 50 },
            clipChildren: false,
          },
          reg_a: {
            id: "reg_a",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "rectangle", width: 60, height: 34 },
            clipChildren: false,
          },
          reg_b: {
            id: "reg_b",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "rectangle", width: 60, height: 34 },
            clipChildren: false,
          },
        },
        paths: {
          arc_a: {
            id: "arc_a",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.async",
            fieldId: "field_polar",
            curveType: "arc",
            start: { targetIds: ["reg_hub"], port: "center" },
            end: { targetIds: ["reg_a"] },
            startMarker: "none",
            endMarker: "arrow_open",
          },
          arc_b: {
            id: "arc_b",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.async",
            fieldId: "field_polar",
            curveType: "arc",
            start: { targetIds: ["reg_hub"], port: "center" },
            end: { targetIds: ["reg_b"] },
            startMarker: "none",
            endMarker: "arrow_open",
          },
        },
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "t_hub", type: "track", entityId: "reg_hub", fieldId: "field_polar", trackId: "rad_hub", alignInTrack: "center" },
          { id: "t_a", type: "track", entityId: "reg_a", fieldId: "field_polar", trackId: "rad_ring", alignInTrack: "center" },
          { id: "t_b", type: "track", entityId: "reg_b", fieldId: "field_polar", trackId: "rad_ring", alignInTrack: "center" },
          { id: "c_ring", type: "distribute", entityIds: ["reg_a", "reg_b"], axis: "angular", monotonic: true, gapToken: "space.lg" },
        ],
      },
    } as unknown as UniversalDiagramSceneGraph;

    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const hub = solved.regions.reg_hub!;
    const origin = solved.fields.field_polar!.polarOrigin!;

    // Hub is pinned at the polar origin; explicit `center` ports are never auto-overridden
    expect(hub.centroid.x).toBeCloseTo(origin.x, 1);
    expect(hub.centroid.y).toBeCloseTo(origin.y, 1);
    for (const id of ["arc_a", "arc_b"]) {
      const start = solved.paths[id]!.points[0]!;
      expect(start.x).toBeCloseTo(hub.centroid.x, 1);
      expect(start.y).toBeCloseTo(hub.centroid.y, 1);
    }
  });

  it("evaluates AlignConstraint after Distribute/Interval placement (first entity anchors, interval-locked axis frozen)", () => {
    const makeRegion = (id: string, zIndex: number) => ({
      id,
      kind: "region" as const,
      zIndex,
      semanticRole: "entity.primary",
      fieldId: "field_root",
      definition: {
        mode: "parametric" as const,
        shape: "rectangle" as const,
        width: 120,
        height: 60,
      },
      clipChildren: false,
    });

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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_a: makeRegion("reg_a", 1),
          reg_b: makeRegion("reg_b", 2),
          reg_c: makeRegion("reg_c", 3),
          reg_d: makeRegion("reg_d", 4),
          reg_e: makeRegion("reg_e", 5),
          reg_f: makeRegion("reg_f", 6),
          reg_g: makeRegion("reg_g", 7),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "cst_dist_x_ab", type: "distribute", entityIds: ["reg_a", "reg_b"], axis: "x", monotonic: true, gapToken: "space.lg" },
          { id: "cst_dist_y_ac", type: "distribute", entityIds: ["reg_a", "reg_c"], axis: "y", monotonic: true, gapToken: "space.lg" },
          { id: "cst_dist_y_bd", type: "distribute", entityIds: ["reg_b", "reg_d"], axis: "y", monotonic: true, gapToken: "space.md" },
          { id: "cst_interval_e", type: "interval", targetRegionId: "reg_e", axis: "y", startRefId: "reg_a", endRefId: "reg_c", thickness: 12 },
          { id: "cst_align_ac_center", type: "align", entityIds: ["reg_a", "reg_c"], axis: "x", mode: "center" },
          { id: "cst_align_ad_end", type: "align", entityIds: ["reg_a", "reg_d"], axis: "x", mode: "end" },
          { id: "cst_align_f_e_lock", type: "align", entityIds: ["reg_f", "reg_e"], axis: "y", mode: "center" },
          { id: "cst_align_e_f_center", type: "align", entityIds: ["reg_e", "reg_f"], axis: "y", mode: "center" },
          { id: "cst_align_dg_start", type: "align", entityIds: ["reg_d", "reg_g"], axis: "y", mode: "start" },
        ],
      },
    };

    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());

    const boxA = solved.regions.reg_a!.bounds;
    const boxC = solved.regions.reg_c!.bounds;
    const boxD = solved.regions.reg_d!.bounds;
    const boxE = solved.regions.reg_e!.bounds;
    const boxF = solved.regions.reg_f!.bounds;
    const boxG = solved.regions.reg_g!.bounds;

    // `center`: reg_c centers on the reg_a anchor without shifting the anchor
    expect(boxC.x + boxC.width / 2).toBeCloseTo(boxA.x + boxA.width / 2, 5);

    // `end`: reg_d right edge snaps to the reg_a anchor right edge
    expect(boxD.x + boxD.width).toBeCloseTo(boxA.x + boxA.width, 5);

    // `start`: reg_g left edge snaps to the reg_d anchor left edge
    expect(boxG.x).toBeCloseTo(boxD.x, 5);

    // Interval-locked reg_e is skipped as a movable member (keeps its derived Y span),
    // then acts as the reference anchor for reg_f (center alignment onto a locked box)
    expect(boxE.y).toBeCloseTo(boxA.y + boxA.height / 2, 5);
    expect(boxE.y + boxE.height / 2).toBeCloseTo(
      (boxA.y + boxA.height / 2 + boxC.y + boxC.height / 2) / 2,
      5
    );
    expect(boxF.y + boxF.height / 2).toBeCloseTo(boxE.y + boxE.height / 2, 5);
  });

  it("keeps the AlignConstraint entityIds[0] anchor invariant across start/center/end modes", () => {
    const buildAnchorScene = (
      mode: "start" | "center" | "end",
      includeAlign: boolean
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
        },
        regions: {
          reg_anchor: {
            id: "reg_anchor",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 120, height: 60 },
            clipChildren: false,
          },
          reg_member: {
            id: "reg_member",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 60 },
            clipChildren: false,
          },
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          { id: "cst_dist_x", type: "distribute", entityIds: ["reg_anchor", "reg_member"], axis: "x", monotonic: true, gapToken: "space.lg" },
          ...(includeAlign
            ? [
                {
                  id: "cst_align",
                  type: "align" as const,
                  entityIds: ["reg_anchor", "reg_member"],
                  axis: "x" as const,
                  mode,
                },
              ]
            : []),
        ],
      },
    });

    for (const mode of ["start", "center", "end"] as const) {
      const baseline = solveSceneGraph(buildAnchorScene(mode, false), createResolver());
      const aligned = solveSceneGraph(buildAnchorScene(mode, true), createResolver());

      // Anchor (`entityIds[0]`) is bit-identical with and without the align constraint
      expect(aligned.regions.reg_anchor!.bounds).toEqual(
        baseline.regions.reg_anchor!.bounds
      );

      const boxA = aligned.regions.reg_anchor!.bounds;
      const boxB = aligned.regions.reg_member!.bounds;
      if (mode === "start") {
        expect(boxB.x).toBeCloseTo(boxA.x, 5);
      } else if (mode === "center") {
        expect(boxB.x + boxB.width / 2).toBeCloseTo(boxA.x + boxA.width / 2, 5);
      } else {
        expect(boxB.x + boxB.width).toBeCloseTo(boxA.x + boxA.width, 5);
      }

      // Member genuinely moved away from its distribute-derived baseline position
      const baseB = baseline.regions.reg_member!.bounds;
      expect(Math.hypot(boxB.x - baseB.x, boxB.y - baseB.y)).toBeGreaterThan(1);
    }
  });

  it("strips consecutive duplicate polyline vertices below 1e-3 before emitting SolvedPath points and svgPathData", () => {
    // Unit: exact and sub-threshold duplicates collapse; >= 1e-3 spacing survives
    expect(
      dedupeConsecutivePoints([
        { x: 0, y: 0 },
        { x: 0, y: 0 },
        { x: 0.0005, y: 0.0005 },
        { x: 10, y: 0 },
        { x: 10, y: 0 },
        { x: 20, y: 5 },
      ])
    ).toEqual([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 5 },
    ]);
    expect(
      dedupeConsecutivePoints([
        { x: 0, y: 0 },
        { x: 0.002, y: 0 },
        { x: 0.004, y: 0 },
      ])
    ).toHaveLength(3);

    // Integration: an authored micro-reversal waypoint cluster (< 1e-3) is collapsed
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
            mode: "cartesian",
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_src: {
            id: "reg_src",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 120, height: 60 },
            clipChildren: false,
          },
          reg_dst: {
            id: "reg_dst",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 120, height: 60 },
            clipChildren: false,
          },
        },
        paths: {
          path_micro: {
            id: "path_micro",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_src"] },
            end: { targetIds: ["reg_dst"] },
            waypoints: [
              { x: 1000, y: 1000 },
              { x: 1000, y: 1000 },
              { x: 1000.0004, y: 1000 },
            ],
            startMarker: "none",
            endMarker: "arrow_filled",
          },
        },
        glyphs: {},
      },
      operators: { booleans: [], constraints: [] },
    };

    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const microPath = solved.paths.path_micro!;

    // [start, (1000, 1000), end]: the third < 1e-3 waypoint never reaches the emission
    expect(microPath.points).toHaveLength(3);
    expect((microPath.svgPathData.match(/ L /g) ?? []).length).toBe(2);
    for (let i = 1; i < microPath.points.length; i++) {
      const prev = microPath.points[i - 1]!;
      const curr = microPath.points[i]!;
      expect(curr.x !== prev.x || curr.y !== prev.y).toBe(true);
    }

    // Generic invariant: every path in a columned swimlane macro is zero-length-segment-free
    const columnSceneGraph = compileMacro({
      macro: "flowchart",
      direction: "LR",
      lanes: [
        { id: "client", label: "Client Layer" },
        { id: "api", label: "API Layer" },
        { id: "worker", label: "Worker Pool" },
      ],
      nodes: [
        { id: "submit", label: "Submit Request", laneId: "client", column: 0 },
        { id: "validate", label: "Validate Token", laneId: "api", column: 0 },
        { id: "process", label: "Process Job", laneId: "worker", column: 1 },
        { id: "retry", label: "Retry Policy", laneId: "api", column: 1 },
        { id: "store", label: "Persist Result", laneId: "worker", column: 2 },
        { id: "notify", label: "Notify Client", laneId: "client", column: 2 },
      ],
      edges: [
        { from: "submit", to: "validate" },
        { from: "validate", to: "process" },
        { from: "process", to: "retry", label: "on failure", kind: "async" },
        { from: "retry", to: "process", label: "re-run", kind: "async" },
        { from: "process", to: "store" },
        { from: "store", to: "notify" },
        { from: "notify", to: "submit", label: "ack", kind: "async" },
      ],
    });
    const columnSolved = solveSceneGraph(columnSceneGraph, createResolver());
    for (const path of Object.values(columnSolved.paths)) {
      expect(pathHasConsecutiveDuplicateVertices(path.points)).toBe(false);
      expect(svgPathDataHasConsecutiveDuplicateCommands(path.svgPathData)).toBe(false);
    }
  });
});
