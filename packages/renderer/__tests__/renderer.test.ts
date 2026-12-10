import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { assertValidSceneGraph, type UniversalDiagramSceneGraph } from "@udsg/schema";
import {
  DesignTokenResolver,
  listAvailableThemes,
  loadThemeDictionary,
} from "@udsg/tokens";
import { compileMacro, type FlowchartMacroInput } from "@udsg/compiler";
import { solveSceneGraph } from "@udsg/solver";
import {
  escapeXml,
  getBundledFontFiles,
  getBundledFontsDirectory,
  normalizeSvgFontFamily,
  renderPng,
  renderSvg,
} from "@udsg/renderer";

function readPngHeaderDimensions(pngBytes: Uint8Array): {
  width: number;
  height: number;
} {
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  expect(Array.from(pngBytes.slice(0, 8))).toEqual([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  // IHDR chunk starts at byte 8 (length 4, 'IHDR' 4, width 4, height 4)
  const view = new DataView(
    pngBytes.buffer,
    pngBytes.byteOffset,
    pngBytes.byteLength
  );
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}

describe("Deterministic SVG & PNG Renderer (@udsg/renderer)", () => {
  it("normalizes Inter font-family stacks to include 'Inter 18pt' and escapes XML entities", () => {
    expect(
      normalizeSvgFontFamily("Inter, -apple-system, BlinkMacSystemFont, sans-serif")
    ).toBe("Inter, Inter 18pt, -apple-system, BlinkMacSystemFont, sans-serif");

    expect(normalizeSvgFontFamily("Geist, Inter, sans-serif")).toBe(
      "Geist, Inter, Inter 18pt, sans-serif"
    );

    // Idempotent if Inter 18pt is already present
    expect(normalizeSvgFontFamily("Inter, Inter 18pt, sans-serif")).toBe(
      "Inter, Inter 18pt, sans-serif"
    );

    expect(normalizeSvgFontFamily("JetBrains Mono, Fira Code, monospace")).toBe(
      "JetBrains Mono, Fira Code, monospace"
    );

    expect(escapeXml(`A & B <tag> "quote" 'apos'`)).toBe(
      "A &amp; B &lt;tag&gt; &quot;quote&quot; &apos;apos&apos;"
    );
  });

  it("renders byte-identical SVG across repeated runs and permuted entity insertion orders", () => {
    const macro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      groups: [{ id: "tier", label: "Core <Tier> & Ops", nodeIds: ["api", "db"] }],
      nodes: [
        {
          id: "ingress",
          label: "Ingress\nGateway",
          shape: "ellipse",
          icon: "globe",
        },
        {
          id: "api",
          label: "Validate Signature & Route Request Across Region",
          shape: "rectangle",
          maxLabelWidth: 120,
          icon: "server",
        },
        {
          id: "gate",
          label: "Allowed?",
          shape: "diamond",
        },
        {
          id: "transform",
          label: "Transform",
          shape: "hexagon",
        },
        {
          id: "db",
          label: "Ledger DB",
          shape: "cylinder",
          icon: "database",
        },
      ],
      edges: [
        { from: "ingress", to: "api", label: "HTTPS <TLS>" },
        { from: "api", to: "gate" },
        { from: "gate", to: "transform", label: "yes" },
        { from: "transform", to: "db", kind: "async", label: "append()" },
      ],
    };

    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    const graph = compileMacro(macro);
    const solved1 = solveSceneGraph(graph, resolver);
    const svg1 = renderSvg(solved1, { title: "Architecture & Flow" });
    const svg2 = renderSvg(solved1, { title: "Architecture & Flow" });
    expect(svg1).toBe(svg2);

    // Permute dictionary key order -> still byte-identical SVG
    const reverseObj = <T>(rec: Record<string, T>): Record<string, T> =>
      Object.fromEntries(Object.entries(rec).reverse());

    const permutedGraph: UniversalDiagramSceneGraph = {
      ...graph,
      entities: {
        fields: reverseObj(graph.entities.fields),
        regions: reverseObj(graph.entities.regions),
        paths: reverseObj(graph.entities.paths),
        glyphs: reverseObj(graph.entities.glyphs),
      },
    };
    const svgPermuted = renderSvg(
      solveSceneGraph(permutedGraph, resolver),
      { title: "Architecture & Flow" }
    );
    expect(svgPermuted).toBe(svg1);

    // Verify key primitives & XML escaping in emitted SVG
    expect(svg1).toContain("<title>Architecture &amp; Flow</title>");
    expect(svg1).toContain("Core &lt;Tier&gt; &amp; Ops");
    expect(svg1).toContain("HTTPS &lt;TLS&gt;");
    expect(svg1).toContain('<ellipse id="reg_ingress"');
    expect(svg1).toContain('<g id="reg_db" data-shape="cylinder">');
    expect(svg1).toContain('data-icon-key="globe"');
    expect(svg1).toContain('data-icon-key="database"');
    expect(svg1).toContain('data-glyph="edge-label"');
    // Wrapped node text emits multiple <tspan> elements
    const apiGlyphMatch = svg1.match(/<text id="glyph_api"[^>]*>(.*?)<\/text>/);
    expect(apiGlyphMatch).toBeTruthy();
    const tspanCount = (apiGlyphMatch![1]!.match(/<tspan /g) ?? []).length;
    expect(tspanCount).toBeGreaterThanOrEqual(2);
  });

  it("enforces deterministic (zIndex ASC, primitiveOrder ASC, id ASC) paint order and all 5 marker types", () => {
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
          reg_high: {
            id: "reg_high",
            kind: "region",
            zIndex: 20,
            semanticRole: "entity.accent",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 40 },
            clipChildren: false,
          },
          reg_b: {
            id: "reg_b",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 40 },
            clipChildren: false,
          },
          reg_a: {
            id: "reg_a",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 40 },
            clipChildren: false,
          },
        },
        paths: {
          path_m1: {
            id: "path_m1",
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_a"] },
            end: { targetIds: ["reg_b"] },
            startMarker: "diamond",
            endMarker: "arrow_filled",
          },
          path_m2: {
            id: "path_m2",
            kind: "path",
            zIndex: 6,
            semanticRole: "connector.async",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_b"] },
            end: { targetIds: ["reg_high"] },
            startMarker: "circle",
            endMarker: "arrow_open",
          },
          path_m3: {
            id: "path_m3",
            kind: "path",
            zIndex: 7,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_a"] },
            end: { targetIds: ["reg_high"] },
            startMarker: "bar",
            endMarker: "bar",
          },
        },
        glyphs: {
          glyph_z5: {
            id: "glyph_z5",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Tie-Break Glyph" },
          },
          glyph_custom_icon: {
            id: "glyph_custom_icon",
            kind: "glyph",
            zIndex: 8,
            semanticRole: "glyph.icon.default",
            fieldId: "field_root",
            content: { contentType: "vector_icon", iconKey: "unknown_custom_badge" },
          },
          glyph_img: {
            id: "glyph_img",
            kind: "glyph",
            zIndex: 9,
            semanticRole: "glyph.icon.default",
            fieldId: "field_root",
            content: {
              contentType: "raster_image",
              uri: "https://example.com/diagram-asset.png",
              aspectRatio: 1.5,
            },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_dist",
            type: "distribute",
            entityIds: ["reg_a", "reg_b", "reg_high"],
            axis: "x",
            monotonic: true,
            gapToken: "space.xl",
          },
          {
            id: "cst_anc",
            type: "anchor",
            entityId: "glyph_z5",
            targetId: "reg_a",
            position: "center",
          },
        ],
      },
    };

    assertValidSceneGraph(scene);
    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    const svg = renderSvg(solveSceneGraph(scene, resolver));

    // Verify all 5 marker types exist in <defs>
    expect(svg).toContain("marker_arrow_filled_end_");
    expect(svg).toContain("marker_arrow_open_end_");
    expect(svg).toContain("marker_diamond_start_");
    expect(svg).toContain("marker_circle_start_");
    expect(svg).toContain("marker_bar_start_");
    expect(svg).toContain("marker_bar_end_");

    // Verify unknown vector icon falls back cleanly and <image> renders href
    expect(svg).toContain('data-icon-key="unknown_custom_badge"');
    expect(svg).toContain('<image id="glyph_img" href="https://example.com/diagram-asset.png"');

    // Verify paint order: at zIndex=5, reg_a < reg_b < path_m1 < glyph_z5; and reg_high (zIndex=20) is last
    const idxRegA = svg.indexOf('id="reg_a"');
    const idxRegB = svg.indexOf('id="reg_b"');
    const idxPathM1 = svg.indexOf('id="path_m1"');
    const idxGlyphZ5 = svg.indexOf('id="glyph_z5"');
    const idxRegHigh = svg.indexOf('id="reg_high"');

    expect(idxRegA).toBeGreaterThan(0);
    expect(idxRegA).toBeLessThan(idxRegB);
    expect(idxRegB).toBeLessThan(idxPathM1);
    expect(idxPathM1).toBeLessThan(idxGlyphZ5);
    expect(idxGlyphZ5).toBeLessThan(idxRegHigh);
  });

  it("emits hollow relationship marker <defs> (triangle_hollow | diamond_hollow | circle_hollow) with fill='none' and start/end orientation", () => {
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
          reg_a: {
            id: "reg_a",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 40 },
            clipChildren: false,
          },
          reg_b: {
            id: "reg_b",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 40 },
            clipChildren: false,
          },
          reg_c: {
            id: "reg_c",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 40 },
            clipChildren: false,
          },
        },
        paths: {
          path_gen: {
            id: "path_gen",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_a"] },
            end: { targetIds: ["reg_b"] },
            startMarker: "none",
            endMarker: "triangle_hollow",
          },
          path_agg: {
            id: "path_agg",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_a"] },
            end: { targetIds: ["reg_b"] },
            startMarker: "triangle_hollow",
            endMarker: "diamond_hollow",
          },
          path_lollipop: {
            id: "path_lollipop",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_b"] },
            end: { targetIds: ["reg_c"] },
            startMarker: "circle_hollow",
            endMarker: "none",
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
            entityIds: ["reg_a", "reg_b", "reg_c"],
            axis: "x",
            monotonic: true,
            gapToken: "space.xxl",
          },
        ],
      },
    };

    assertValidSceneGraph(scene);
    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    const svg = renderSvg(solveSceneGraph(scene, resolver));

    // All three hollow marker types are emitted (both orientations where used)
    expect(svg).toContain("marker_triangle_hollow_end_");
    expect(svg).toContain("marker_triangle_hollow_start_");
    expect(svg).toContain("marker_diamond_hollow_end_");
    expect(svg).toContain("marker_circle_hollow_start_");

    // triangle_hollow: closed, stroked, unfilled, rounded joins
    const tri =
      svg.match(
        /<marker id="marker_triangle_hollow_end_[^"]*"[^>]*>(.*?)<\/marker>/
      )?.[1] ?? "";
    expect(tri).toContain('fill="none"');
    expect(tri).toContain(" Z\"");
    expect(tri).toContain('stroke-linejoin="round"');
    expect(tri).not.toContain('fill="#');

    // diamond_hollow & circle_hollow are also transparent
    const diamond =
      svg.match(
        /<marker id="marker_diamond_hollow_end_[^"]*"[^>]*>(.*?)<\/marker>/
      )?.[1] ?? "";
    expect(diamond).toContain('fill="none"');
    const circle =
      svg.match(
        /<marker id="marker_circle_hollow_start_[^"]*"[^>]*>(.*?)<\/marker>/
      )?.[1] ?? "";
    expect(circle).toContain('fill="none"');

    // Deterministic output
    expect(renderSvg(solveSceneGraph(scene, resolver))).toBe(svg);
  });

  it("anchors hollow marker heads at their inner edge and trims the connector stroke so it never crosses the transparent interior", () => {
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
          reg_a: {
            id: "reg_a",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 40 },
            clipChildren: false,
          },
          reg_b: {
            id: "reg_b",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 80, height: 40 },
            clipChildren: false,
          },
        },
        paths: {
          path_gen: {
            id: "path_gen",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_a"] },
            end: { targetIds: ["reg_b"] },
            startMarker: "none",
            endMarker: "triangle_hollow",
          },
          path_agg: {
            id: "path_agg",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "orthogonal",
            start: { targetIds: ["reg_b"] },
            end: { targetIds: ["reg_a"] },
            startMarker: "diamond_hollow",
            endMarker: "none",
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
            entityIds: ["reg_a", "reg_b"],
            axis: "x",
            monotonic: true,
            gapToken: "space.xxl",
          },
        ],
      },
    };

    assertValidSceneGraph(scene);
    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    const solved = solveSceneGraph(scene, resolver);
    const svg = renderSvg(solved);

    // `refX` anchors the connector-facing inner edge (base), not the outer tip,
    // so the tip still lands on the target border after the stroke is trimmed.
    const triDef =
      svg.match(/<marker id="marker_triangle_hollow_end_[^"]*"[^>]*>/)?.[0] ?? "";
    expect(triDef).toContain('refX="0.9"'); // base edge (pad), not the 7.1 tip
    const diaDef =
      svg.match(/<marker id="marker_diamond_hollow_start_[^"]*"[^>]*>/)?.[0] ?? "";
    expect(diaDef).toContain('refX="7.1"'); // line-side vertex, not the 0.53 back

    const pointsOf = (d: string): Array<{ x: number; y: number }> =>
      [...d.matchAll(/([ML])\s*(-?[\d.]+)\s+(-?[\d.]+)/g)].map((m) => ({
        x: Number(m[2]),
        y: Number(m[3]),
      }));

    // triangle_hollow end: the terminal stroke point is pulled back by the
    // marker depth (size 8 - 2 * pad 0.9 = 6.2) from the solved endpoint.
    const genD = svg.match(/<path id="path_gen"[^>]*\bd="([^"]*)"/)?.[1] ?? "";
    const genPts = pointsOf(genD);
    const solvedGenEnd = solved.paths.path_gen!.points[solved.paths.path_gen!.points.length - 1]!;
    const trimmedGenEnd = genPts[genPts.length - 1]!;
    expect(
      Math.hypot(trimmedGenEnd.x - solvedGenEnd.x, trimmedGenEnd.y - solvedGenEnd.y)
    ).toBeCloseTo(6.2, 1);

    // diamond_hollow start: the initial stroke point is pulled forward by 6.2.
    const aggD = svg.match(/<path id="path_agg"[^>]*\bd="([^"]*)"/)?.[1] ?? "";
    const aggPts = pointsOf(aggD);
    const solvedAggStart = solved.paths.path_agg!.points[0]!;
    const trimmedAggStart = aggPts[0]!;
    expect(
      Math.hypot(
        trimmedAggStart.x - solvedAggStart.x,
        trimmedAggStart.y - solvedAggStart.y
      )
    ).toBeCloseTo(6.2, 1);

    // Filled / open heads keep the exact solved geometry (no trim).
    const openScene: UniversalDiagramSceneGraph = structuredClone(scene);
    openScene.entities.paths.path_gen!.endMarker = "arrow_open";
    const openSvg = renderSvg(solveSceneGraph(openScene, resolver));
    const openD = openSvg.match(/<path id="path_gen"[^>]*\bd="([^"]*)"/)?.[1] ?? "";
    expect(openD).toBe(solved.paths.path_gen!.svgPathData);
  });

  it("emits <clipPath> masks for clipChildren: true and fill-rule='evenodd' for BooleanGeometry & boundary_driven Regions", () => {
    const hybridScene: UniversalDiagramSceneGraph = {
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
            parentRegionId: "reg_clipped_box",
            mode: "cartesian",
            collisionPolicy: "strict",
          },
        },
        regions: {
          reg_venn_a: {
            id: "reg_venn_a",
            kind: "region",
            zIndex: 1,
            semanticRole: "zone.overlap.venn_a",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "ellipse", width: 120, height: 120 },
            clipChildren: false,
          },
          reg_venn_b: {
            id: "reg_venn_b",
            kind: "region",
            zIndex: 1,
            semanticRole: "zone.overlap.venn_b",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "ellipse", width: 120, height: 120 },
            clipChildren: false,
          },
          reg_venn_diff: {
            id: "reg_venn_diff",
            kind: "region",
            zIndex: 3,
            semanticRole: "zone.overlap.intersection",
            fieldId: "field_root",
            definition: { mode: "derived", sourceOperatorId: "bool_diff" },
            clipChildren: false,
          },
          reg_clipped_box: {
            id: "reg_clipped_box",
            kind: "region",
            zIndex: 4,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 140, height: 90 },
            clipChildren: true,
          },
          reg_inner_child: {
            id: "reg_inner_child",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.secondary",
            fieldId: "field_nested",
            definition: { mode: "parametric", shape: "rectangle", width: 60, height: 30 },
            clipChildren: false,
          },
          reg_ribbon_src: {
            id: "reg_ribbon_src",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 20, height: 40 },
            clipChildren: false,
          },
          reg_ribbon_dst: {
            id: "reg_ribbon_dst",
            kind: "region",
            zIndex: 1,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle", width: 20, height: 40 },
            clipChildren: false,
          },
          reg_ribbon: {
            id: "reg_ribbon",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.accent",
            fieldId: "field_root",
            definition: {
              mode: "boundary_driven",
              boundaryPathIds: ["p_top", "p_right", "p_bot", "p_left"],
            },
            clipChildren: false,
          },
        },
        paths: {
          p_top: {
            id: "p_top",
            kind: "path",
            zIndex: 1,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "bezier",
            start: { targetIds: ["reg_ribbon_src"], port: "right" },
            end: { targetIds: ["reg_ribbon_dst"], port: "left" },
            startMarker: "none",
            endMarker: "none",
            tokenOverrides: { strokeWidth: 0 },
          },
          p_right: {
            id: "p_right",
            kind: "path",
            zIndex: 1,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_ribbon_dst"], port: "top" },
            end: { targetIds: ["reg_ribbon_dst"], port: "bottom" },
            startMarker: "none",
            endMarker: "none",
            tokenOverrides: { strokeWidth: 0 },
          },
          p_bot: {
            id: "p_bot",
            kind: "path",
            zIndex: 1,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "bezier",
            start: { targetIds: ["reg_ribbon_dst"], port: "left" },
            end: { targetIds: ["reg_ribbon_src"], port: "right" },
            startMarker: "none",
            endMarker: "none",
            tokenOverrides: { strokeWidth: 0 },
          },
          p_left: {
            id: "p_left",
            kind: "path",
            zIndex: 1,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_ribbon_src"], port: "bottom" },
            end: { targetIds: ["reg_ribbon_src"], port: "top" },
            startMarker: "none",
            endMarker: "none",
            tokenOverrides: { strokeWidth: 0 },
          },
        },
        glyphs: {
          glyph_clipped_text: {
            id: "glyph_clipped_text",
            kind: "glyph",
            zIndex: 6,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Clipped Header" },
          },
        },
      },
      operators: {
        booleans: [
          {
            id: "bool_diff",
            operation: "subtract",
            operandRegionIds: ["reg_venn_a", "reg_venn_b"],
            outputRegionId: "reg_venn_diff",
          },
        ],
        constraints: [
          {
            id: "cst_venn_offset",
            type: "offset",
            entityId: "reg_venn_b",
            referenceEntityId: "reg_venn_a",
            delta: { dx: 50, dy: 0 },
          },
          {
            id: "cst_box_offset",
            type: "offset",
            entityId: "reg_clipped_box",
            referenceEntityId: "reg_venn_a",
            delta: { dx: 200, dy: 0 },
          },
          {
            id: "cst_ribbon_offset",
            type: "offset",
            entityId: "reg_ribbon_dst",
            referenceEntityId: "reg_ribbon_src",
            delta: { dx: 120, dy: 30 },
          },
          {
            id: "cst_contain_clipped",
            type: "contain",
            parentRegionId: "reg_clipped_box",
            childIds: ["glyph_clipped_text"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.sm",
          },
        ],
      },
    };

    assertValidSceneGraph(hybridScene);
    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    const solved = solveSceneGraph(hybridScene, resolver);
    const svg = renderSvg(solved);

    // ClipPath definition & wrapping on both ContainConstraint child and nested Field child
    expect(svg).toContain('<clipPath id="clip_reg_clipped_box">');
    expect(svg).toMatch(
      /<g clip-path="url\(#clip_reg_clipped_box\)"><rect id="reg_inner_child"/
    );
    expect(svg).toMatch(
      /<g clip-path="url\(#clip_reg_clipped_box\)"><text id="glyph_clipped_text"/
    );

    // BooleanGeometry & boundary_driven Regions use fill-rule="evenodd"
    expect(svg).toMatch(/<path id="reg_venn_diff"[^>]*fill-rule="evenodd"/);
    expect(svg).toMatch(/<path id="reg_ribbon"[^>]*fill-rule="evenodd"/);
  });

  it("rasterizes deterministic 2x HiDPI PNG buffers with real bundled OFL font glyphs across all 4 themes", async () => {
    const fontsDir = getBundledFontsDirectory();
    const fontFiles = getBundledFontFiles();
    expect(fontsDir).toContain("packages/renderer/fonts");
    expect(fontFiles.length).toBeGreaterThanOrEqual(20);

    // Verify compiled dist/ module executes natively under Node ESM and resolves ../fonts identically
    const repoRoot = resolve(import.meta.dirname, "../../..");
    const distFontsDir = execFileSync(
      process.execPath,
      [
        "-e",
        'import("./packages/renderer/dist/index.js").then((m) => process.stdout.write(m.getBundledFontsDirectory()))',
      ],
      { cwd: repoRoot, encoding: "utf8" }
    );
    expect(distFontsDir).toBe(fontsDir);

    const macro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      nodes: [
        { id: "a", label: "SPA Client", icon: "user" },
        { id: "b", label: "Auth Service", shape: "cylinder", icon: "shield" },
      ],
      edges: [{ from: "a", to: "b", label: "POST /login" }],
    };

    const baseGraph = compileMacro(macro);

    for (const themeId of listAvailableThemes()) {
      const resolver = new DesignTokenResolver(loadThemeDictionary(themeId));
      const solved = solveSceneGraph({ ...baseGraph, themeId }, resolver);

      const png2x = renderPng(solved);
      const png2xRepeat = renderPng(solved);
      expect(Buffer.compare(png2x, png2xRepeat)).toBe(0);

      const dims2x = readPngHeaderDimensions(png2x);
      expect(dims2x.width).toBe(Math.round(solved.canvasBounds.width * 2));
      expect(dims2x.height).toBe(Math.round(solved.canvasBounds.height * 2));

      const png1x = renderPng(solved, { scale: 1 });
      const dims1x = readPngHeaderDimensions(png1x);
      expect(dims1x.width).toBe(Math.round(solved.canvasBounds.width));
      expect(dims1x.height).toBe(Math.round(solved.canvasBounds.height));
    }

    // Prove bundled fonts render non-blank text pixels for Inter, Geist, JetBrains Mono & Geist Mono
    for (const family of [
      "Inter, sans-serif",
      "Geist, sans-serif",
      "JetBrains Mono, monospace",
      "Geist Mono, monospace",
    ]) {
      const normalized = normalizeSvgFontFamily(family);
      const textSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="50" viewBox="0 0 220 50"><rect x="0" y="0" width="220" height="50" fill="#FFFFFF"/><text x="12" y="32" font-family="${normalized}" font-size="16" font-weight="600" fill="#000000">UDSG 2026</text></svg>`;
      const resvg = new Resvg(textSvg, {
        logLevel: "off",
        font: {
          loadSystemFonts: false,
          fontFiles,
          defaultFontFamily: "Inter 18pt",
          sansSerifFamily: "Inter 18pt",
          monospaceFamily: "JetBrains Mono",
        },
      });
      const rendered = resvg.render();
      const pixels = rendered.pixels; // RGBA
      let darkPixelCount = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i]! < 128 && pixels[i + 1]! < 128 && pixels[i + 2]! < 128) {
          darkPixelCount++;
        }
      }
      expect(darkPixelCount, `Expected rendered glyph ink for ${family}`).toBeGreaterThan(
        150
      );
    }
  });

  it("measures rotated Glyph AABBs in Pass 1 and emits SVG rotate(<deg> <cx> <cy>) around unrotated layout boxes", () => {
    const rotatedScene: UniversalDiagramSceneGraph = {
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
          reg_unrot: {
            id: "reg_unrot",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle" },
            clipChildren: false,
          },
          reg_rot90: {
            id: "reg_rot90",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.primary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle" },
            clipChildren: false,
          },
          reg_media: {
            id: "reg_media",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            definition: { mode: "parametric", shape: "rectangle" },
            clipChildren: false,
          },
        },
        paths: {
          path_link: {
            id: "path_link",
            kind: "path",
            zIndex: 4,
            semanticRole: "connector.sync",
            fieldId: "field_root",
            curveType: "linear",
            start: { targetIds: ["reg_unrot"] },
            end: { targetIds: ["reg_rot90"] },
            startMarker: "none",
            endMarker: "arrow_filled",
          },
        },
        glyphs: {
          g_unrot: {
            id: "g_unrot",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            rotation: 0,
            content: { contentType: "text", text: "Swimlane Header", align: "center" },
          },
          g_rot90: {
            id: "g_rot90",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            rotation: -90,
            content: { contentType: "text", text: "Swimlane Header", align: "center" },
          },
          g_edge_rot: {
            id: "g_edge_rot",
            kind: "glyph",
            zIndex: 6,
            semanticRole: "glyph.label.edge",
            fieldId: "field_root",
            rotation: -45,
            content: { contentType: "text", text: "45deg", align: "center" },
          },
          g_icon_rot: {
            id: "g_icon_rot",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.icon.default",
            fieldId: "field_root",
            rotation: 90,
            content: { contentType: "vector_icon", iconKey: "zap", aspectRatio: 2 },
          },
          g_img_rot: {
            id: "g_img_rot",
            kind: "glyph",
            zIndex: 5,
            semanticRole: "glyph.icon.default",
            fieldId: "field_root",
            rotation: -90,
            content: {
              contentType: "raster_image",
              uri: "https://example.com/banner.png",
              aspectRatio: 2,
            },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "c_unrot",
            type: "contain",
            parentRegionId: "reg_unrot",
            childIds: ["g_unrot"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.sm",
          },
          {
            id: "c_rot90",
            type: "contain",
            parentRegionId: "reg_rot90",
            childIds: ["g_rot90"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.sm",
          },
          {
            id: "c_media",
            type: "contain",
            parentRegionId: "reg_media",
            childIds: ["g_icon_rot", "g_img_rot"],
            layout: "stack_h",
            align: "center",
            paddingToken: "space.sm",
            gapToken: "space.sm",
          },
          {
            id: "c_dist",
            type: "distribute",
            entityIds: ["reg_unrot", "reg_rot90", "reg_media"],
            axis: "x",
            monotonic: true,
            gapToken: "space.xl",
          },
          {
            id: "c_anc_edge",
            type: "anchor",
            entityId: "g_edge_rot",
            targetId: "path_link",
            position: 0.5,
          },
        ],
      },
    };

    assertValidSceneGraph(rotatedScene);
    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    const solved = solveSceneGraph(rotatedScene, resolver);

    // 1. -90deg rotation swaps AABB width/height while preserving unrotatedWidth & unrotatedHeight
    const unrot = solved.glyphs.g_unrot!;
    const rot90 = solved.glyphs.g_rot90!;
    expect(rot90.bounds.width).toBeCloseTo(unrot.bounds.height, 2);
    expect(rot90.bounds.height).toBeCloseTo(unrot.bounds.width, 2);
    expect(rot90.unrotatedWidth).toBeCloseTo(unrot.bounds.width, 2);
    expect(rot90.unrotatedHeight).toBeCloseTo(unrot.bounds.height, 2);

    // ContainConstraint parent reg_rot90 is tall and slim compared to reg_unrot
    expect(solved.regions.reg_rot90!.bounds.height).toBeGreaterThan(
      solved.regions.reg_rot90!.bounds.width
    );

    // 2. SVG emission omits transform on rotation: 0 and emits rotate(<deg> <cx> <cy>) on rotated glyphs
    const svg = renderSvg(solved);
    expect(svg).toMatch(/<text id="glyph_does_not_exist"|id="g_unrot"/);
    const unrotTag = svg.match(/<text id="g_unrot"[^>]*>/)?.[0] ?? "";
    expect(unrotTag).not.toContain("transform=");

    const cx90 = rot90.bounds.x + rot90.bounds.width / 2;
    const cy90 = rot90.bounds.y + rot90.bounds.height / 2;
    expect(svg).toContain(
      `<text id="g_rot90" transform="rotate(-90 ${Math.round(cx90 * 100) / 100} ${Math.round(cy90 * 100) / 100})"`
    );
    expect(svg).toMatch(
      /<g id="g_edge_rot" data-glyph="edge-label" transform="rotate\(-45 /
    );
    expect(svg).toMatch(
      /<g id="g_icon_rot" data-icon-key="zap" transform="rotate\(90 [^)]+\) translate\(/
    );

    // Raster image uses unrotated 2:1 aspect box (width > height) before -90deg rotation, preventing double-rotation distortion
    const imgMatch = svg.match(
      /<image id="g_img_rot"[^>]*width="([^"]+)" height="([^"]+)" transform="rotate\(-90 /
    );
    expect(imgMatch).not.toBeNull();
    expect(Number(imgMatch![1])).toBeCloseTo(Number(imgMatch![2]) * 2, 1);

    // Rasterizes cleanly through @resvg/resvg-js
    const pngBytes = renderPng(svg);
    expect(readPngHeaderDimensions(pngBytes).width).toBeGreaterThan(0);
  });

  it("renders parametric trapezoid Regions as <polygon> with matching <clipPath> masks (frustum, triangle apex, funnel)", () => {
    const buildTrapScene = (topWidthRatio: number): UniversalDiagramSceneGraph => ({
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
            clipChildren: true,
            definition: {
              mode: "parametric",
              shape: "trapezoid",
              topWidthRatio,
            },
          },
        },
        paths: {},
        glyphs: {
          glyph_trap_label: {
            id: "glyph_trap_label",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "Tier", align: "center" },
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
            childIds: ["glyph_trap_label"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
            gapToken: "space.sm",
          },
        ],
      },
    });

    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));

    for (const ratio of [0.45, 0, 1.8]) {
      const scene = buildTrapScene(ratio);
      assertValidSceneGraph(scene);
      const solved = solveSceneGraph(scene, resolver);
      const svg = renderSvg(solved);

      // Region surface is a <polygon> with rounded joins
      expect(svg).toMatch(
        /<polygon id="reg_trap" points="[^"]+"[^>]*stroke-linejoin="round"/
      );
      // Matching clipPath mask for clipChildren: true
      expect(svg).toContain('<clipPath id="clip_reg_trap"><polygon points="');
      // Contained label is clipped to the trapezoid
      expect(svg).toMatch(
        /<g clip-path="url\(#clip_reg_trap\)"><text id="glyph_trap_label"/
      );
      // No NaN/Infinity coordinates emitted
      expect(svg).not.toMatch(/NaN|Infinity/);

      // Triangle apex (r = 0) emits exactly 3 polygon vertices; frustum/funnel emit 4
      const clipPoints =
        svg
          .match(/<clipPath id="clip_reg_trap"><polygon points="([^"]+)"/)?.[1]
          ?.trim()
          .split(/\s+/) ?? [];
      expect(clipPoints.length).toBe(ratio === 0 ? 3 : 4);

      // Deterministic output
      expect(renderSvg(solved)).toBe(svg);
    }
  });

  it("renders parametric folded_corner notes as an outer pentagon + inner crease with a matching <clipPath>", () => {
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
          reg_note: {
            id: "reg_note",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            clipChildren: true,
            definition: { mode: "parametric", shape: "folded_corner", foldRatio: 0.2 },
          },
        },
        paths: {},
        glyphs: {
          glyph_note_label: {
            id: "glyph_note_label",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: { contentType: "text", text: "PKCE required", align: "center" },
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
            childIds: ["glyph_note_label"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
            gapToken: "space.sm",
          },
        ],
      },
    };

    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, resolver);
    const svg = renderSvg(solved);

    // Outer 5-vertex pentagon surface group + inner crease path
    expect(svg).toMatch(
      /<g id="reg_note" data-shape="folded_corner"><path d="M [^"]+"[^>]*stroke-linejoin="round"\/>/
    );
    expect(svg).toMatch(/data-shape="folded_corner"><path d="M [^"]+"[^>]*\/><path d="M [^"]+" fill="none"/);
    // Matching clipPath mask for clipChildren: true
    expect(svg).toContain('<clipPath id="clip_reg_note"><polygon points="');
    // Contained label is clipped to the note pentagon
    expect(svg).toMatch(
      /<g clip-path="url\(#clip_reg_note\)"><text id="glyph_note_label"/
    );
    // 5 unique pentagon vertices + closing duplicate
    expect(solved.regions.reg_note!.polygons[0]![0]!.length - 1).toBe(5);
    expect(svg).not.toMatch(/NaN|Infinity/);
    // Deterministic output
    expect(renderSvg(solved)).toBe(svg);
  });

  it("renders a thin non-boolean `derived` hairline rule (fill:none, thickness 1) as a single <line> while thicker bands stay <rect>", () => {
    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    const buildScene = (id: string, thickness: number, hairline: boolean) => {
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
            reg_a: {
              id: "reg_a",
              kind: "region",
              zIndex: 1,
              semanticRole: "entity.primary",
              fieldId: "field_root",
              clipChildren: false,
              definition: { mode: "parametric", shape: "rectangle", width: 60, height: 40 },
            },
            reg_b: {
              id: "reg_b",
              kind: "region",
              zIndex: 1,
              semanticRole: "entity.primary",
              fieldId: "field_root",
              clipChildren: false,
              definition: { mode: "parametric", shape: "rectangle", width: 60, height: 40 },
            },
            [id]: {
              id,
              kind: "region",
              zIndex: 3,
              semanticRole: hairline ? "zone.frame" : "entity.primary",
              fieldId: "field_root",
              clipChildren: false,
              definition: { mode: "derived", sourceOperatorId: `cst_ix_${id}` },
              ...(hairline
                ? {
                    tokenOverrides: {
                      fill: "none",
                      strokeDash: "{primitives.border.dash.dashed}",
                      strokeWidth: "{primitives.border.width.hairline}",
                    },
                  }
                : {}),
            },
          },
          paths: {},
          glyphs: {},
        },
        operators: {
          booleans: [],
          constraints: [
            {
              id: "cst_dist",
              type: "distribute",
              entityIds: ["reg_a", "reg_b"],
              axis: "x",
              monotonic: true,
              gapToken: "space.lg",
            },
            {
              id: `cst_ix_${id}`,
              type: "interval",
              targetRegionId: id,
              axis: "x",
              startRefId: "reg_a",
              endRefId: "reg_b",
              thickness: "space.none",
              paddingToken: "space.sm",
            },
            {
              id: `cst_iy_${id}`,
              type: "interval",
              targetRegionId: id,
              axis: "y",
              startRefId: "reg_a",
              endRefId: "reg_b",
              thickness,
              spanMode: "center",
            },
          ],
        },
      };
      assertValidSceneGraph(scene);
      return renderSvg(solveSceneGraph(scene, resolver));
    };

    // 1px dashed divider -> a single crisp centerline <line>, never a 1px <rect>
    const divider = buildScene("reg_div", 1, true);
    expect(divider).toMatch(
      /<line id="reg_div" x1="[^"]+" y1="[^"]+" x2="[^"]+" y2="[^"]+" stroke="#94A3B8" stroke-width="1" stroke-dasharray="6 4" stroke-linecap="round"\/>/
    );
    expect(divider).not.toContain('<rect id="reg_div"');
    expect(divider).not.toContain('fill="none" stroke="#94A3B8" stroke-width="1" stroke-dasharray="6 4"/>');

    // A thicker activation-bar-like band keeps the <rect> surface
    const bar = buildScene("reg_bar", 8, false);
    expect(bar).toContain('<rect id="reg_bar"');
    expect(bar).not.toContain('<line id="reg_bar"');
  });

  it("renders a parametric cut_corner region as a single <polygon> (no crease) with a matching <clipPath>", () => {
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
          reg_cut: {
            id: "reg_cut",
            kind: "region",
            zIndex: 2,
            semanticRole: "entity.secondary",
            fieldId: "field_root",
            clipChildren: true,
            definition: {
              mode: "parametric",
              shape: "cut_corner",
              cutRatio: 0.3,
              cutCorner: "bottom-right",
              width: 200,
              height: 120,
            },
          },
        },
        paths: {},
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
            gapToken: "space.sm",
          },
        ],
      },
    };

    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, resolver);
    const svg = renderSvg(solved);

    // Single pentagon <polygon>, no folded_corner crease <path>
    expect(svg).toMatch(
      /<polygon id="reg_cut" points="[^"]+"[^>]*stroke-linejoin="round"\/>/
    );
    expect(svg).not.toMatch(/data-shape="folded_corner"/);
    expect(svg).not.toMatch(/<g id="reg_cut"/);
    // Matching clipPath mask for clipChildren: true
    expect(svg).toContain('<clipPath id="clip_reg_cut"><polygon points="');
    // 5 unique pentagon vertices + closing duplicate
    expect(solved.regions.reg_cut!.polygons[0]![0]!.length - 1).toBe(5);
    // The cut is on the requested bottom-right corner
    const ring = solved.regions.reg_cut!.polygons[0]![0]!;
    const right = solved.regions.reg_cut!.bounds.x + solved.regions.reg_cut!.bounds.width;
    const f = ring[2]![0] - ring[3]![0];
    expect(f).toBeCloseTo(0.3 * Math.min(200, 120), 1);
    expect(ring[2]![0]).toBeCloseTo(right, 1);
    expect(svg).not.toMatch(/NaN|Infinity/);
    // Deterministic output
    expect(renderSvg(solved)).toBe(svg);
  });

  it("renders glyph text underline as explicit per-line <line> strokes (resvg ignores text-decoration) while un-underlined markup stays byte-identical", () => {
    const buildScene = (
      decoration: "none" | "underline" | undefined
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
          reg_card: {
            id: "reg_card",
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
          glyph_obj: {
            id: "glyph_obj",
            kind: "glyph",
            zIndex: 3,
            semanticRole: "glyph.label.node",
            fieldId: "field_root",
            content: {
              contentType: "text",
              text: "Object Name",
              align: "center",
              ...(decoration !== undefined ? { decoration } : {}),
            },
          },
        },
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "cst_contain_card",
            type: "contain",
            parentRegionId: "reg_card",
            childIds: ["glyph_obj"],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          },
        ],
      },
    });

    const resolver = new DesignTokenResolver(loadThemeDictionary("blueprint-light"));

    const omittedSolved = solveSceneGraph(buildScene(undefined), resolver);
    const omittedSvg = renderSvg(omittedSolved);
    const noneSolved = solveSceneGraph(buildScene("none"), resolver);
    const noneSvg = renderSvg(noneSolved);
    // Un-underlined output is byte-identical whether `decoration` is omitted or "none"
    expect(noneSvg).toBe(omittedSvg);
    expect(omittedSvg).toContain('<text id="glyph_obj"');

    const underlineSolved = solveSceneGraph(buildScene("underline"), resolver);
    const underlineSvg = renderSvg(underlineSolved);
    expect(underlineSvg).toContain('<g id="glyph_obj" data-decoration="underline">');
    expect(underlineSvg).toMatch(
      /<g id="glyph_obj" data-decoration="underline"><text [^>]*>.*<\/text><line [^>]*stroke-linecap="round"\/><\/g>/
    );
    // Underline is a real pixel difference (resvg ignores text-decoration)
    const plainPng = renderPng(omittedSolved, { scale: 1 });
    const underlinePng = renderPng(underlineSolved, { scale: 1 });
    expect(Buffer.compare(plainPng, underlinePng)).not.toBe(0);
  });
});
