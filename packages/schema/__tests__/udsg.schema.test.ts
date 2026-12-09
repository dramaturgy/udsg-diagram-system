import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  createSceneGraphValidator,
  isValidSceneGraph,
  udsgSchema,
  validateSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";

function createMinimalSceneGraph(): UniversalDiagramSceneGraph {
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
      regions: {},
      paths: {},
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [],
    },
  };
}

function createComprehensiveSceneGraph(): UniversalDiagramSceneGraph {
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
          mode: "track",
          direction: "LR",
          tracks: [
            { id: "lane_client", index: 0, axis: "x", size: "auto" },
            { id: "lane_api", index: 1, axis: "x", size: 240 },
            { id: "band_time", index: 0, axis: "y", size: "auto" },
          ],
          collisionPolicy: "permeable",
          meta: { generator: "macro:sequence", revision: 1, tags: ["auth"] },
        },
        field_polar: {
          id: "field_polar",
          kind: "field",
          zIndex: 1,
          semanticRole: "zone.boundary",
          parentRegionId: "reg_radar_zone",
          mode: "polar",
          tracks: [
            { id: "spoke_0", index: 0, axis: "angular", size: 60 },
            { id: "ring_0", index: 0, axis: "radial", size: 100 },
          ],
          polarConfig: {
            startAngleDeg: -90,
            endAngleDeg: 270,
            innerRadiusRatio: 0.2,
          },
          collisionPolicy: "strict",
        },
        field_nested_dag: {
          id: "field_nested_dag",
          kind: "field",
          zIndex: 2,
          semanticRole: "zone.boundary",
          parentRegionId: "reg_composite",
          mode: "topological",
          direction: "TB",
          collisionPolicy: "permeable",
          tokenOverrides: {
            padding: "{primitives.space.lg}",
            cornerRadius: 12,
          },
        },
      },
      regions: {
        reg_composite: {
          id: "reg_composite",
          kind: "region",
          zIndex: 1,
          semanticRole: "zone.boundary",
          fieldId: "field_root",
          definition: {
            mode: "parametric",
            shape: "rectangle",
          },
          clipChildren: true,
        },
        reg_radar_zone: {
          id: "reg_radar_zone",
          kind: "region",
          zIndex: 1,
          semanticRole: "entity.secondary",
          fieldId: "field_root",
          definition: {
            mode: "parametric",
            shape: "hexagon",
            width: 320,
            height: 320,
          },
          clipChildren: false,
        },
        reg_venn_a: {
          id: "reg_venn_a",
          kind: "region",
          zIndex: 2,
          semanticRole: "zone.overlap.venn_a",
          fieldId: "field_root",
          definition: {
            mode: "parametric",
            shape: "ellipse",
            width: 180,
            height: 180,
          },
          clipChildren: false,
        },
        reg_venn_b: {
          id: "reg_venn_b",
          kind: "region",
          zIndex: 2,
          semanticRole: "zone.overlap.venn_b",
          fieldId: "field_root",
          definition: {
            mode: "parametric",
            shape: "ellipse",
            width: 180,
            height: 180,
          },
          clipChildren: false,
        },
        reg_gate: {
          id: "reg_gate",
          kind: "region",
          zIndex: 3,
          semanticRole: "entity.accent",
          fieldId: "field_nested_dag",
          definition: {
            mode: "parametric",
            shape: "diamond",
          },
          clipChildren: false,
        },
        reg_db: {
          id: "reg_db",
          kind: "region",
          zIndex: 3,
          semanticRole: "entity.primary",
          fieldId: "field_nested_dag",
          definition: {
            mode: "parametric",
            shape: "cylinder",
          },
          clipChildren: false,
          tokenOverrides: {
            fill: "{primitives.color.rose.50}",
            strokeWidth: 2,
          },
        },
        reg_sankey_ribbon: {
          id: "reg_sankey_ribbon",
          kind: "region",
          zIndex: 1,
          semanticRole: "entity.secondary",
          fieldId: "field_root",
          definition: {
            mode: "boundary_driven",
            boundaryPathIds: ["path_top_edge", "path_bottom_edge"],
          },
          clipChildren: true,
        },
        reg_venn_intersection: {
          id: "reg_venn_intersection",
          kind: "region",
          zIndex: 4,
          semanticRole: "zone.overlap.intersection",
          fieldId: "field_root",
          definition: {
            mode: "derived",
            sourceOperatorId: "bool_venn_ab",
          },
          clipChildren: false,
        },
        reg_activation: {
          id: "reg_activation",
          kind: "region",
          zIndex: 5,
          semanticRole: "entity.primary",
          fieldId: "field_root",
          definition: {
            mode: "derived",
            sourceOperatorId: "cst_interval_act",
          },
          clipChildren: false,
        },
      },
      paths: {
        path_top_edge: {
          id: "path_top_edge",
          kind: "path",
          zIndex: 2,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "bezier",
          start: { targetIds: ["reg_composite"], port: "right", t: 0.25 },
          end: { targetIds: ["reg_radar_zone"], port: "left", t: 0.25 },
          waypoints: [
            { x: 120, y: 40 },
            { x: 200, y: 80 },
          ],
          startMarker: "none",
          endMarker: "arrow_filled",
        },
        path_bottom_edge: {
          id: "path_bottom_edge",
          kind: "path",
          zIndex: 2,
          semanticRole: "connector.async",
          fieldId: "field_root",
          curveType: "orthogonal",
          start: { targetIds: ["reg_activation", "reg_gate"], port: "auto" },
          end: { targetIds: ["reg_db"], port: "top" },
          startMarker: "circle",
          endMarker: "arrow_open",
        },
        path_lifeline: {
          id: "path_lifeline",
          kind: "path",
          zIndex: 1,
          semanticRole: "connector.lifeline",
          fieldId: "field_root",
          curveType: "linear",
          start: { targetIds: ["reg_gate"], port: "bottom" },
          end: { targetIds: ["reg_db"], port: "center" },
          startMarker: "diamond",
          endMarker: "bar",
        },
        path_polar_arc: {
          id: "path_polar_arc",
          kind: "path",
          zIndex: 2,
          semanticRole: "connector.sync",
          fieldId: "field_polar",
          curveType: "arc",
          start: { targetIds: ["reg_venn_a"], t: 0 },
          end: { targetIds: ["reg_venn_b"], t: 1 },
          startMarker: "none",
          endMarker: "none",
        },
      },
      glyphs: {
        glyph_title: {
          id: "glyph_title",
          kind: "glyph",
          zIndex: 10,
          semanticRole: "glyph.label.node",
          fieldId: "field_nested_dag",
          content: {
            contentType: "text",
            text: "Primary Database",
            maxWidth: 160,
            align: "center",
          },
        },
        glyph_edge_label: {
          id: "glyph_edge_label",
          kind: "glyph",
          zIndex: 11,
          semanticRole: "glyph.label.edge",
          fieldId: "field_root",
          content: {
            contentType: "text",
            text: "POST /v1/query",
          },
        },
        glyph_icon_db: {
          id: "glyph_icon_db",
          kind: "glyph",
          zIndex: 10,
          semanticRole: "glyph.icon.default",
          fieldId: "field_nested_dag",
          content: {
            contentType: "vector_icon",
            iconKey: "database",
            aspectRatio: 1,
          },
        },
        glyph_diagram_thumb: {
          id: "glyph_diagram_thumb",
          kind: "glyph",
          zIndex: 10,
          semanticRole: "glyph.icon.default",
          fieldId: "field_root",
          content: {
            contentType: "raster_image",
            uri: "https://example.com/assets/logo.png",
            aspectRatio: 1.5,
          },
        },
      },
    },
    operators: {
      booleans: [
        {
          id: "bool_venn_ab",
          operation: "intersect",
          operandRegionIds: ["reg_venn_a", "reg_venn_b"],
          outputRegionId: "reg_venn_intersection",
        },
        {
          id: "bool_union_three",
          operation: "union",
          operandRegionIds: ["reg_venn_a", "reg_venn_b", "reg_radar_zone"],
          outputRegionId: "reg_composite",
        },
        {
          id: "bool_subtract",
          operation: "subtract",
          operandRegionIds: ["reg_venn_a", "reg_venn_b"],
          outputRegionId: "reg_gate",
        },
      ],
      constraints: [
        {
          id: "cst_contain_db",
          type: "contain",
          parentRegionId: "reg_db",
          childIds: ["glyph_icon_db", "glyph_title"],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.md",
          gapToken: "space.xs",
        },
        {
          id: "cst_track_client",
          type: "track",
          entityId: "reg_composite",
          fieldId: "field_root",
          trackId: "lane_client",
          alignInTrack: "stretch",
        },
        {
          id: "cst_anchor_edge_label",
          type: "anchor",
          entityId: "glyph_edge_label",
          targetId: "path_top_edge",
          position: 0.5,
          offset: { dx: 0, dy: -8 },
        },
        {
          id: "cst_anchor_cardinal",
          type: "anchor",
          entityId: "glyph_diagram_thumb",
          targetId: "reg_radar_zone",
          position: "top",
        },
        {
          id: "cst_interval_act",
          type: "interval",
          targetRegionId: "reg_activation",
          axis: "y",
          startRefId: "path_top_edge",
          endRefId: "path_bottom_edge",
          thickness: "{primitives.space.sm}",
        },
        {
          id: "cst_interval_numeric",
          type: "interval",
          targetRegionId: "reg_activation",
          axis: "x",
          startRefId: "reg_composite",
          endRefId: "reg_radar_zone",
          thickness: 12,
        },
        {
          id: "cst_offset_self_call",
          type: "offset",
          entityId: "reg_venn_b",
          referenceEntityId: "reg_venn_a",
          delta: { dx: 90, dy: 0 },
        },
        {
          id: "cst_distribute_nodes",
          type: "distribute",
          entityIds: ["reg_gate", "reg_db"],
          axis: "y",
          monotonic: true,
          gapToken: "space.lg",
        },
      ],
    },
  };
}

describe("UDSG JSON Schema (Draft 2020-12) <-> TypeScript parity", () => {
  it("compiles udsg.schema.json cleanly under Ajv2020 strict mode and preserves allOf/oneOf structure", () => {
    expect(udsgSchema.$schema).toBe("https://json-schema.org/draft/2020-12/schema");

    // Confirm all 4 atomic primitives inherit BaseEntityProps via allOf
    for (const primitive of ["Field", "Region", "Path", "Glyph"] as const) {
      const def = udsgSchema.$defs[primitive];
      expect(Array.isArray(def.allOf)).toBe(true);
      expect(def.allOf[0]).toEqual({ $ref: "#/$defs/BaseEntityProps" });
    }

    // Confirm discriminated unions use oneOf on Region.definition, Glyph.content, and SpatialConstraint
    expect(
      Array.isArray(udsgSchema.$defs.Region.allOf[1]?.properties?.definition.oneOf)
    ).toBe(true);
    expect(
      Array.isArray(udsgSchema.$defs.Glyph.allOf[1]?.properties?.content.oneOf)
    ).toBe(true);
    expect(Array.isArray(udsgSchema.$defs.SpatialConstraint.oneOf)).toBe(true);
    expect(udsgSchema.$defs.SpatialConstraint.oneOf).toHaveLength(10);

    const validator = createSceneGraphValidator();
    expect(typeof validator).toBe("function");
  });

  it("validates a minimal typed UniversalDiagramSceneGraph", () => {
    const minimal = createMinimalSceneGraph();
    expect(isValidSceneGraph(minimal)).toBe(true);

    const result = validateSceneGraph(minimal);
    expect(result).toEqual({ valid: true, data: minimal });
    expect(() => assertValidSceneGraph(minimal)).not.toThrow();
  });

  it("validates a comprehensive scene graph exercising all 4 primitives and 2 operators", () => {
    const graph = createComprehensiveSceneGraph();
    const result = validateSceneGraph(graph);
    expect(result.valid).toBe(true);
  });

  it("validates optional Glyph.rotation and parametric shape: 'circle' while rejecting invalid rotation types", () => {
    const graph = createMinimalSceneGraph();
    graph.entities.regions.reg_badge = {
      id: "reg_badge",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.accent",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "circle" },
    };
    graph.entities.glyphs.glyph_vertical = {
      id: "glyph_vertical",
      kind: "glyph",
      zIndex: 3,
      semanticRole: "glyph.label.node",
      fieldId: "field_root",
      rotation: -90,
      content: { contentType: "text", text: "Vertical Lane" },
    };
    expect(isValidSceneGraph(graph)).toBe(true);

    const invalidRotation = structuredClone(graph) as unknown as {
      entities: { glyphs: Record<string, Record<string, unknown>> };
    };
    invalidRotation.entities.glyphs.glyph_vertical!.rotation = "-90deg";
    expect(isValidSceneGraph(invalidRotation)).toBe(false);
  });

  it("accepts corner AnchorConstraint positions and trapezoid topWidthRatio while rejecting invalid variants", () => {
    const graph = createMinimalSceneGraph();
    graph.entities.regions.reg_tier = {
      id: "reg_tier",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.primary",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "trapezoid", topWidthRatio: 0.35 },
    };
    graph.entities.glyphs.glyph_title = {
      id: "glyph_title",
      kind: "glyph",
      zIndex: 3,
      semanticRole: "glyph.label.node",
      fieldId: "field_root",
      content: { contentType: "text", text: "Tier" },
    };
    graph.operators.constraints.push(
      {
        id: "cst_anchor_top_left",
        type: "anchor",
        entityId: "glyph_title",
        targetId: "reg_tier",
        position: "top-left",
      },
      {
        id: "cst_anchor_top_right",
        type: "anchor",
        entityId: "glyph_title",
        targetId: "reg_tier",
        position: "top-right",
      },
      {
        id: "cst_anchor_bottom_left",
        type: "anchor",
        entityId: "glyph_title",
        targetId: "reg_tier",
        position: "bottom-left",
      },
      {
        id: "cst_anchor_bottom_right",
        type: "anchor",
        entityId: "glyph_title",
        targetId: "reg_tier",
        position: "bottom-right",
      }
    );
    expect(isValidSceneGraph(graph)).toBe(true);

    // Explicit `topWidthRatio: 0` (triangle apex) and omitted ratio are both valid
    const apexRatio = createMinimalSceneGraph();
    apexRatio.entities.regions.reg_tier = {
      id: "reg_tier",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.primary",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "trapezoid", topWidthRatio: 0 },
    };
    expect(isValidSceneGraph(apexRatio)).toBe(true);

    const omittedRatio = createMinimalSceneGraph();
    omittedRatio.entities.regions.reg_tier = {
      id: "reg_tier",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.primary",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "trapezoid" },
    };
    expect(isValidSceneGraph(omittedRatio)).toBe(true);

    // Invalid trapezoid ratio type
    const badRatio = structuredClone(graph) as unknown as {
      entities: {
        regions: Record<string, { definition: Record<string, unknown> }>;
      };
    };
    badRatio.entities.regions.reg_tier!.definition.topWidthRatio = "wide";
    expect(isValidSceneGraph(badRatio)).toBe(false);

    // Negative trapezoid ratio violates minimum: 0
    const negativeRatio = structuredClone(graph) as unknown as {
      entities: {
        regions: Record<string, { definition: Record<string, unknown> }>;
      };
    };
    negativeRatio.entities.regions.reg_tier!.definition.topWidthRatio = -0.2;
    expect(isValidSceneGraph(negativeRatio)).toBe(false);

    // Unknown parametric shape
    const badShape = structuredClone(graph) as unknown as {
      entities: {
        regions: Record<string, { definition: Record<string, unknown> }>;
      };
    };
    badShape.entities.regions.reg_tier!.definition.shape = "pentagon";
    expect(isValidSceneGraph(badShape)).toBe(false);

    // Invalid corner anchor position
    const badAnchor = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    badAnchor.operators.constraints[0]!.position = "top-middle";
    expect(isValidSceneGraph(badAnchor)).toBe(false);
  });

  it("accepts the folded_corner shape with foldRatio bounds and glyph text decoration while rejecting invalid variants", () => {
    const graph = createMinimalSceneGraph();
    graph.entities.regions.reg_note = {
      id: "reg_note",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.secondary",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "folded_corner", foldRatio: 0.18 },
    };
    graph.entities.glyphs.glyph_note = {
      id: "glyph_note",
      kind: "glyph",
      zIndex: 3,
      semanticRole: "glyph.label.node",
      fieldId: "field_root",
      content: { contentType: "text", text: "Object: name", decoration: "underline" },
    };
    expect(isValidSceneGraph(graph)).toBe(true);

    // Omitted foldRatio and decoration "none" are both valid
    const omitted = createMinimalSceneGraph();
    omitted.entities.regions.reg_note = {
      id: "reg_note",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.secondary",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "folded_corner" },
    };
    omitted.entities.glyphs.glyph_note = {
      id: "glyph_note",
      kind: "glyph",
      zIndex: 3,
      semanticRole: "glyph.label.node",
      fieldId: "field_root",
      content: { contentType: "text", text: "Plain", decoration: "none" },
    };
    expect(isValidSceneGraph(omitted)).toBe(true);

    // foldRatio below the 0.05 minimum is rejected
    const tooSmall = structuredClone(graph) as unknown as {
      entities: { regions: Record<string, { definition: Record<string, unknown> }> };
    };
    tooSmall.entities.regions.reg_note!.definition.foldRatio = 0.02;
    expect(isValidSceneGraph(tooSmall)).toBe(false);

    // foldRatio above the 0.45 maximum is rejected
    const tooBig = structuredClone(graph) as unknown as {
      entities: { regions: Record<string, { definition: Record<string, unknown> }> };
    };
    tooBig.entities.regions.reg_note!.definition.foldRatio = 0.6;
    expect(isValidSceneGraph(tooBig)).toBe(false);

    // Unknown decoration keyword is rejected
    const badDecoration = structuredClone(graph) as unknown as {
      entities: { glyphs: Record<string, { content: Record<string, unknown> }> };
    };
    badDecoration.entities.glyphs.glyph_note!.content.decoration = "strikethrough";
    expect(isValidSceneGraph(badDecoration)).toBe(false);
  });

  it("accepts the cut_corner shape with cutRatio/cutCorner bounds while rejecting invalid variants", () => {
    const graph = createMinimalSceneGraph();
    graph.entities.regions.reg_cut = {
      id: "reg_cut",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.secondary",
      fieldId: "field_root",
      clipChildren: false,
      definition: {
        mode: "parametric",
        shape: "cut_corner",
        cutRatio: 0.3,
        cutCorner: "bottom-right",
      },
    };
    expect(isValidSceneGraph(graph)).toBe(true);

    // Omitted cutRatio/cutCorner are valid (renderer/solver default them)
    const omitted = createMinimalSceneGraph();
    omitted.entities.regions.reg_cut = {
      id: "reg_cut",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.secondary",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "cut_corner" },
    };
    expect(isValidSceneGraph(omitted)).toBe(true);

    type CutGraph = {
      entities: { regions: Record<string, { definition: Record<string, unknown> }> };
    };

    // cutRatio below the 0.05 minimum is rejected
    const tooSmall = structuredClone(graph) as unknown as CutGraph;
    tooSmall.entities.regions.reg_cut!.definition.cutRatio = 0.01;
    expect(isValidSceneGraph(tooSmall)).toBe(false);

    // cutRatio above the 0.5 maximum is rejected
    const tooBig = structuredClone(graph) as unknown as CutGraph;
    tooBig.entities.regions.reg_cut!.definition.cutRatio = 0.6;
    expect(isValidSceneGraph(tooBig)).toBe(false);

    // Unknown cutCorner keyword is rejected
    const badCorner = structuredClone(graph) as unknown as CutGraph;
    badCorner.entities.regions.reg_cut!.definition.cutCorner = "middle";
    expect(isValidSceneGraph(badCorner)).toBe(false);

    // Unknown extra properties are rejected (`additionalProperties: false`)
    const extra = structuredClone(graph) as unknown as CutGraph;
    extra.entities.regions.reg_cut!.definition.nope = true;
    expect(isValidSceneGraph(extra)).toBe(false);
  });

  it("validates AlignConstraint with optional id while enforcing axis/mode enums and minItems: 2", () => {
    const graph = createMinimalSceneGraph();
    graph.entities.regions.reg_align_a = {
      id: "reg_align_a",
      kind: "region",
      zIndex: 1,
      semanticRole: "entity.primary",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "rectangle" },
    };
    graph.entities.regions.reg_align_b = {
      id: "reg_align_b",
      kind: "region",
      zIndex: 2,
      semanticRole: "entity.primary",
      fieldId: "field_root",
      clipChildren: false,
      definition: { mode: "parametric", shape: "rectangle" },
    };
    graph.operators.constraints.push({
      id: "cst_align_nodes",
      type: "align",
      entityIds: ["reg_align_a", "reg_align_b"],
      axis: "x",
      mode: "center",
    });
    expect(isValidSceneGraph(graph)).toBe(true);

    // `id` is optional on AlignConstraint
    const withoutId = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    delete withoutId.operators.constraints[0]!.id;
    expect(isValidSceneGraph(withoutId)).toBe(true);

    // `entityIds` requires at least 2 entries
    const singleEntity = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    singleEntity.operators.constraints[0]!.entityIds = ["reg_align_a"];
    expect(isValidSceneGraph(singleEntity)).toBe(false);

    // `axis` is limited to "x" | "y"
    const badAxis = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    badAxis.operators.constraints[0]!.axis = "z";
    expect(isValidSceneGraph(badAxis)).toBe(false);

    // `mode` is limited to "center" | "start" | "end"
    const badMode = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    badMode.operators.constraints[0]!.mode = "middle";
    expect(isValidSceneGraph(badMode)).toBe(false);

    // Unknown properties are rejected on the align branch
    const unknownProp = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    unknownProp.operators.constraints[0]!.gapToken = "space.md";
    expect(isValidSceneGraph(unknownProp)).toBe(false);
  });

  it("validates HierarchyConstraint with optional id while enforcing parentId/childIds/axis/gapToken", () => {
    const graph = createMinimalSceneGraph();
    for (const id of ["reg_parent", "reg_c1", "reg_c2"]) {
      graph.entities.regions[id] = {
        id,
        kind: "region",
        zIndex: 1,
        semanticRole: "entity.primary",
        fieldId: "field_root",
        clipChildren: false,
        definition: { mode: "parametric", shape: "rectangle" },
      };
    }
    graph.operators.constraints.push({
      id: "cst_hierarchy",
      type: "hierarchy",
      parentId: "reg_parent",
      childIds: ["reg_c1", "reg_c2"],
      axis: "x",
      gapToken: "space.xxl",
    });
    expect(isValidSceneGraph(graph)).toBe(true);

    // `id` is optional on HierarchyConstraint
    const withoutId = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    delete withoutId.operators.constraints[0]!.id;
    expect(isValidSceneGraph(withoutId)).toBe(true);

    // `childIds` requires at least 1 entry
    const emptyChildren = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    emptyChildren.operators.constraints[0]!.childIds = [];
    expect(isValidSceneGraph(emptyChildren)).toBe(false);

    // Missing required `gapToken`
    const missingGap = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    delete missingGap.operators.constraints[0]!.gapToken;
    expect(isValidSceneGraph(missingGap)).toBe(false);

    // `axis` is limited to "x" | "y"
    const badAxis = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    badAxis.operators.constraints[0]!.axis = "angular";
    expect(isValidSceneGraph(badAxis)).toBe(false);

    // Unknown properties are rejected on the hierarchy branch
    const unknownProp = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    unknownProp.operators.constraints[0]!.mode = "center";
    expect(isValidSceneGraph(unknownProp)).toBe(false);
  });

  it("validates MountConstraint (required entityId/parentRegionId/position, optional id/at/offset) and rejects invalid variants", () => {
    const graph = createMinimalSceneGraph();
    for (const id of ["reg_comp", "reg_port"]) {
      graph.entities.regions[id] = {
        id,
        kind: "region",
        zIndex: 1,
        semanticRole: "entity.primary",
        fieldId: "field_root",
        clipChildren: false,
        definition: { mode: "parametric", shape: "rectangle" },
      };
    }
    graph.operators.constraints.push({
      id: "cst_mount",
      type: "mount",
      entityId: "reg_port",
      parentRegionId: "reg_comp",
      position: "left",
      at: 0.5,
      offset: { dx: 0, dy: 0 },
    });
    expect(isValidSceneGraph(graph)).toBe(true);

    // `id`, `at`, and `offset` are all optional.
    const minimal = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    delete minimal.operators.constraints[0]!.id;
    delete minimal.operators.constraints[0]!.at;
    delete minimal.operators.constraints[0]!.offset;
    expect(isValidSceneGraph(minimal)).toBe(true);

    // `position` is limited to the 4 cardinal faces.
    const badPosition = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    badPosition.operators.constraints[0]!.position = "center";
    expect(isValidSceneGraph(badPosition)).toBe(false);

    // `at` must be within 0..1.
    const badAt = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    badAt.operators.constraints[0]!.at = 1.5;
    expect(isValidSceneGraph(badAt)).toBe(false);

    // Missing required `position`.
    const missingPosition = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    delete missingPosition.operators.constraints[0]!.position;
    expect(isValidSceneGraph(missingPosition)).toBe(false);

    // `offset` requires both dx and dy.
    const badOffset = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    badOffset.operators.constraints[0]!.offset = { dx: 2 };
    expect(isValidSceneGraph(badOffset)).toBe(false);

    // Unknown properties are rejected on the mount branch.
    const unknownProp = structuredClone(graph) as unknown as {
      operators: { constraints: Array<Record<string, unknown>> };
    };
    unknownProp.operators.constraints[0]!.layout = "stack_v";
    expect(isValidSceneGraph(unknownProp)).toBe(false);
  });

  it("validates DistributeConstraint.spacingMode enum (equal-angle | equal-gap) and rejects unknown values", () => {    const withMode = (spacingMode: unknown): UniversalDiagramSceneGraph => {
      const g = createMinimalSceneGraph();
      g.operators.constraints.push({
        id: "cst_distribute_ring",
        type: "distribute",
        entityIds: ["reg_align_a", "reg_align_b"],
        axis: "angular",
        monotonic: true,
        gapToken: "space.lg",
        ...(spacingMode !== undefined
          ? { spacingMode: spacingMode as "equal-angle" | "equal-gap" }
          : {}),
      });
      return g;
    };

    // Omitted is valid (defaults to "equal-angle").
    expect(isValidSceneGraph(withMode(undefined))).toBe(true);
    // Both enum values are accepted.
    expect(isValidSceneGraph(withMode("equal-angle"))).toBe(true);
    expect(isValidSceneGraph(withMode("equal-gap"))).toBe(true);
    // Unknown values are rejected.
    expect(isValidSceneGraph(withMode("equal-spacing"))).toBe(false);
  });

  it("validates hollow relationship markers (triangle_hollow | diamond_hollow | circle_hollow) and rejects unknown marker types", () => {
    const graph = createMinimalSceneGraph();
    graph.entities.paths.path_rel = {
      id: "path_rel",
      kind: "path",
      zIndex: 1,
      semanticRole: "connector.sync",
      fieldId: "field_root",
      curveType: "orthogonal",
      start: { targetIds: ["reg_a"] },
      end: { targetIds: ["reg_b"] },
      startMarker: "diamond_hollow",
      endMarker: "triangle_hollow",
    };
    expect(isValidSceneGraph(graph)).toBe(true);

    // circle_hollow is also accepted on either endpoint
    const circleHollow = structuredClone(graph) as unknown as {
      entities: { paths: Record<string, Record<string, unknown>> };
    };
    circleHollow.entities.paths.path_rel!.startMarker = "circle_hollow";
    circleHollow.entities.paths.path_rel!.endMarker = "none";
    expect(isValidSceneGraph(circleHollow)).toBe(true);

    // Unknown marker type is rejected on both endpoints
    const unknownEnd = structuredClone(graph) as unknown as {
      entities: { paths: Record<string, Record<string, unknown>> };
    };
    unknownEnd.entities.paths.path_rel!.endMarker = "arrow_hollow";
    expect(isValidSceneGraph(unknownEnd)).toBe(false);

    const unknownStart = structuredClone(graph) as unknown as {
      entities: { paths: Record<string, Record<string, unknown>> };
    };
    unknownStart.entities.paths.path_rel!.startMarker = "square";
    expect(isValidSceneGraph(unknownStart)).toBe(false);
  });

  it("validates IntervalConstraint paddingToken + spanMode while rejecting invalid spanMode values", () => {
    const base = (): UniversalDiagramSceneGraph => {
      const g = createMinimalSceneGraph();
      g.entities.regions.reg_band = {
        id: "reg_band",
        kind: "region",
        zIndex: 1,
        semanticRole: "entity.primary",
        fieldId: "field_root",
        clipChildren: false,
        definition: { mode: "derived", sourceOperatorId: "cst_interval_band" },
      };
      g.operators.constraints.push({
        id: "cst_interval_band",
        type: "interval",
        targetRegionId: "reg_band",
        axis: "x",
        startRefId: "reg_a",
        endRefId: "reg_b",
        thickness: "space.none",
      });
      return g;
    };

    // Omitted optional fields remain valid (legacy "span" default)
    expect(isValidSceneGraph(base())).toBe(true);

    // paddingToken + every spanMode is accepted
    for (const spanMode of ["span", "at-start", "at-end", "center"]) {
      const g = base();
      const cst = g.operators.constraints[0] as {
        paddingToken?: string;
        spanMode?: string;
      };
      cst.paddingToken = "space.xl";
      cst.spanMode = spanMode;
      expect(isValidSceneGraph(g)).toBe(true);
    }

    // Unknown spanMode rejected
    const badMode = base();
    (
      badMode.operators.constraints[0] as { spanMode?: string }
    ).spanMode = "at-middle";
    expect(isValidSceneGraph(badMode)).toBe(false);

    // Empty paddingToken rejected
    const emptyPad = base();
    (
      emptyPad.operators.constraints[0] as { paddingToken?: string }
    ).paddingToken = "";
    expect(isValidSceneGraph(emptyPad)).toBe(false);

    // Per-end padding tokens are accepted, but must be non-empty strings
    const perEnd = base();
    Object.assign(perEnd.operators.constraints[0] as object, {
      paddingStartToken: "space.xxl",
      paddingEndToken: "space.xs",
    });
    expect(isValidSceneGraph(perEnd)).toBe(true);
    const emptyStart = base();
    Object.assign(emptyStart.operators.constraints[0] as object, {
      paddingStartToken: "",
    });
    expect(isValidSceneGraph(emptyStart)).toBe(false);
  });

  it("validates EncloseConstraint (required entityId/targetId/axis, optional id) and rejects invalid variants", () => {
    const base = (): UniversalDiagramSceneGraph => {
      const g = createMinimalSceneGraph();
      g.operators.constraints.push({
        id: "cst_enclose",
        type: "enclose",
        entityId: "reg_a",
        targetId: "reg_b",
        axis: "x",
      });
      return g;
    };

    expect(isValidSceneGraph(base())).toBe(true);

    // `id` is optional
    const noId = base();
    delete (noId.operators.constraints[0] as { id?: string }).id;
    expect(isValidSceneGraph(noId)).toBe(true);

    // Unknown axis rejected
    const badAxis = base();
    (badAxis.operators.constraints[0] as { axis?: string }).axis = "z";
    expect(isValidSceneGraph(badAxis)).toBe(false);

    // Missing required targetId rejected
    const missingTarget = base();
    delete (missingTarget.operators.constraints[0] as { targetId?: string })
      .targetId;
    expect(isValidSceneGraph(missingTarget)).toBe(false);

    // additionalProperties rejected
    const extra = base();
    (extra.operators.constraints[0] as unknown as Record<string, unknown>).bogus = 1;
    expect(isValidSceneGraph(extra)).toBe(false);
  });

  describe("rejects payloads that violate udsg.types.ts invariants", () => {
    it("rejects unsupported schema versions and missing root fields", () => {
      const wrongVersion = { ...createMinimalSceneGraph(), version: "2.0.0" };
      const res = validateSceneGraph(wrongVersion);
      expect(res.valid).toBe(false);
      if (!res.valid) {
        expect(res.message).toContain("/version");
      }

      const { operators: _omitted, ...missingOperators } = createMinimalSceneGraph();
      expect(isValidSceneGraph(missingOperators)).toBe(false);
    });

    it("enforces EntityID pattern across rootFieldId, entity IDs, and Field.parentRegionId", () => {
      const badRootId = { ...createMinimalSceneGraph(), rootFieldId: "invalid id!" };
      expect(isValidSceneGraph(badRootId)).toBe(false);

      const badParentRegionId = createMinimalSceneGraph();
      badParentRegionId.entities.fields.field_root.parentRegionId = "bad space";
      expect(isValidSceneGraph(badParentRegionId)).toBe(false);

      const emptyParentRegionId = createMinimalSceneGraph();
      emptyParentRegionId.entities.fields.field_root.parentRegionId = "";
      expect(isValidSceneGraph(emptyParentRegionId)).toBe(false);
    });

    it("rejects unknown/typo properties on root, entities, primitives, and constraints", () => {
      const unknownRoot = { ...createMinimalSceneGraph(), extraRootFlag: true };
      expect(isValidSceneGraph(unknownRoot)).toBe(false);

      const baseMinimal = createMinimalSceneGraph();
      const unknownFieldProp = {
        ...baseMinimal,
        entities: {
          ...baseMinimal.entities,
          fields: {
            field_root: {
              ...baseMinimal.entities.fields.field_root,
              typoPolicy: "strict",
            },
          },
        },
      };
      expect(isValidSceneGraph(unknownFieldProp)).toBe(false);

      const baseComp = createComprehensiveSceneGraph();
      const unknownRegionDefProp = {
        ...baseComp,
        entities: {
          ...baseComp.entities,
          regions: {
            ...baseComp.entities.regions,
            reg_radar_zone: {
              ...baseComp.entities.regions.reg_radar_zone,
              definition: {
                ...baseComp.entities.regions.reg_radar_zone.definition,
                widht: 100,
              },
            },
          },
        },
      };
      expect(isValidSceneGraph(unknownRegionDefProp)).toBe(false);

      const unknownConstraintProp = {
        ...baseComp,
        operators: {
          ...baseComp.operators,
          constraints: [
            {
              ...baseComp.operators.constraints[0],
              padToken: "space.sm",
            },
            ...baseComp.operators.constraints.slice(1),
          ],
        },
      };
      expect(isValidSceneGraph(unknownConstraintProp)).toBe(false);
    });

    it("validates numeric bounds, URI formats, and tuple/array cardinalities", () => {
      const badPolarRatio = createComprehensiveSceneGraph();
      badPolarRatio.entities.fields.field_polar.polarConfig = {
        startAngleDeg: 0,
        endAngleDeg: 360,
        innerRadiusRatio: 1.5,
      };
      expect(isValidSceneGraph(badPolarRatio)).toBe(false);

      const badEndpointT = createComprehensiveSceneGraph();
      badEndpointT.entities.paths.path_top_edge.start.t = -0.1;
      expect(isValidSceneGraph(badEndpointT)).toBe(false);

      const badRasterUri = createComprehensiveSceneGraph();
      badRasterUri.entities.glyphs.glyph_diagram_thumb.content = {
        contentType: "raster_image",
        uri: "not a valid uri ://",
        aspectRatio: 1,
      };
      expect(isValidSceneGraph(badRasterUri)).toBe(false);

      const singleBooleanOperand = createComprehensiveSceneGraph();
      (singleBooleanOperand.operators.booleans[0] as { operandRegionIds: string[] })
        .operandRegionIds = ["reg_venn_a"];
      expect(isValidSceneGraph(singleBooleanOperand)).toBe(false);

      const singleDistributeEntity = createComprehensiveSceneGraph();
      (
        singleDistributeEntity.operators.constraints[7] as { entityIds: string[] }
      ).entityIds = ["reg_gate"];
      expect(isValidSceneGraph(singleDistributeEntity)).toBe(false);
    });

    it("rejects missing required BaseEntityProps inherited via allOf", () => {
      const baseComp = createComprehensiveSceneGraph();
      const { semanticRole: _omitRole, ...regionWithoutRole } =
        baseComp.entities.regions.reg_db;
      const missingSemanticRole = {
        ...baseComp,
        entities: {
          ...baseComp.entities,
          regions: {
            ...baseComp.entities.regions,
            reg_db: regionWithoutRole,
          },
        },
      };
      expect(isValidSceneGraph(missingSemanticRole)).toBe(false);

      const { zIndex: _omitZIndex, ...glyphWithoutZIndex } =
        baseComp.entities.glyphs.glyph_title;
      const missingZIndex = {
        ...baseComp,
        entities: {
          ...baseComp.entities,
          glyphs: {
            ...baseComp.entities.glyphs,
            glyph_title: glyphWithoutZIndex,
          },
        },
      };
      expect(isValidSceneGraph(missingZIndex)).toBe(false);
    });

    it("rejects unknown constraint types and missing required properties in oneOf branches", () => {
      const baseComp = createComprehensiveSceneGraph();

      // Unknown SpatialConstraint.type
      const unknownConstraintType = {
        ...baseComp,
        operators: {
          ...baseComp.operators,
          constraints: [
            {
              id: "cst_unknown",
              type: "snap_to_grid",
              entityId: "reg_db",
            },
          ],
        },
      };
      const unknownConstraintRes = validateSceneGraph(unknownConstraintType);
      expect(unknownConstraintRes.valid).toBe(false);

      // SpatialConstraint (type: "contain") missing required paddingToken
      const containConstraint = baseComp.operators.constraints[0];
      if (containConstraint.type !== "contain") {
        throw new Error("Expected contain constraint fixture at index 0");
      }
      const { paddingToken: _omitPadding, ...containMissingPadding } = containConstraint;
      const missingConstraintProp = {
        ...baseComp,
        operators: {
          ...baseComp.operators,
          constraints: [containMissingPadding],
        },
      };
      expect(isValidSceneGraph(missingConstraintProp)).toBe(false);

      // Region.definition (oneOf): parametric missing required shape, and cross-branch contamination
      const missingParametricShape = {
        ...baseComp,
        entities: {
          ...baseComp.entities,
          regions: {
            ...baseComp.entities.regions,
            reg_gate: {
              ...baseComp.entities.regions.reg_gate,
              definition: { mode: "parametric" },
            },
          },
        },
      };
      expect(isValidSceneGraph(missingParametricShape)).toBe(false);

      const contaminatedDerivedRegion = {
        ...baseComp,
        entities: {
          ...baseComp.entities,
          regions: {
            ...baseComp.entities.regions,
            reg_activation: {
              ...baseComp.entities.regions.reg_activation,
              definition: {
                mode: "derived",
                sourceOperatorId: "cst_interval_act",
                shape: "rectangle",
              },
            },
          },
        },
      };
      expect(isValidSceneGraph(contaminatedDerivedRegion)).toBe(false);

      // Glyph.content (oneOf): unknown contentType and raster_image missing required aspectRatio
      const unknownGlyphContent = {
        ...baseComp,
        entities: {
          ...baseComp.entities,
          glyphs: {
            ...baseComp.entities.glyphs,
            glyph_title: {
              ...baseComp.entities.glyphs.glyph_title,
              content: { contentType: "markdown", body: "# Title" },
            },
          },
        },
      };
      expect(isValidSceneGraph(unknownGlyphContent)).toBe(false);

      const rasterMissingAspectRatio = {
        ...baseComp,
        entities: {
          ...baseComp.entities,
          glyphs: {
            ...baseComp.entities.glyphs,
            glyph_diagram_thumb: {
              ...baseComp.entities.glyphs.glyph_diagram_thumb,
              content: {
                contentType: "raster_image",
                uri: "https://example.com/assets/logo.png",
              },
            },
          },
        },
      };
      expect(isValidSceneGraph(rasterMissingAspectRatio)).toBe(false);
    });

    it("rejects discriminated union mismatches and throws formatted errors via assertValidSceneGraph", () => {
      const mismatchedKind = createMinimalSceneGraph();
      (mismatchedKind.entities.fields.field_root as { kind: string }).kind = "region";

      expect(() => assertValidSceneGraph(mismatchedKind)).toThrow(
        /\[UDSG Schema\] Invalid scene graph:/
      );
    });
  });
});
