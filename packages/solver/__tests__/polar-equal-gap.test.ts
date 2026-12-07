import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

const START_ANGLE = -90;

interface RingOptions {
  spacingMode?: "equal-angle" | "equal-gap";
  startAngleDeg?: number;
  endAngleDeg?: number;
}

/** Builds a polar `Field` hosting `n` bare rectangular cards distributed by angle. */
function buildPolarRingScene(
  widths: number[],
  height = 60,
  options: RingOptions = {}
): UniversalDiagramSceneGraph {
  const ids = widths.map((_, i) => `reg_n${i}`);
  const regions: UniversalDiagramSceneGraph["entities"]["regions"] = {};
  const paths: UniversalDiagramSceneGraph["entities"]["paths"] = {};

  ids.forEach((id, i) => {
    regions[id] = {
      id,
      kind: "region",
      zIndex: 5,
      semanticRole: "entity.primary",
      fieldId: "field_polar",
      definition: {
        mode: "parametric",
        shape: "rectangle",
        width: widths[i]!,
        height,
      },
      clipChildren: false,
    };
    if (ids.length > 1) {
      const to = ids[(i + 1) % ids.length]!;
      paths[`arc_${i}`] = {
        id: `arc_${i}`,
        kind: "path",
        zIndex: 3,
        semanticRole: "connector.sync",
        fieldId: "field_polar",
        curveType: "arc",
        start: { targetIds: [id] },
        end: { targetIds: [to] },
        startMarker: "none",
        endMarker: "arrow_filled",
      };
    }
  });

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
          polarConfig: {
            startAngleDeg: options.startAngleDeg ?? START_ANGLE,
            endAngleDeg: options.endAngleDeg ?? START_ANGLE + 360,
            innerRadiusRatio: 0,
          },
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
          ...(options.spacingMode ? { spacingMode: options.spacingMode } : {}),
        },
      ],
    },
  };
}

/**
 * Measures the *rendered* angular span of each ring connector arc — the actual
 * visible whitespace between consecutive cards. Equal-gap should make these
 * spans match (equal arc lengths) regardless of card widths/orientations.
 */
function renderedArcSpansDeg(
  solved: ReturnType<typeof solveSceneGraph>,
  n: number,
  origin: { x: number; y: number },
  pairs: number
): number[] {
  const angDeg = (p: { x: number; y: number }): number =>
    ((Math.atan2(p.y - origin.y, p.x - origin.x) * 180) / Math.PI + 360) % 360;
  const spans: number[] = [];
  for (let i = 0; i < pairs; i++) {
    const pts = solved.paths[`arc_${i}`]!.points;
    const first = angDeg(pts[0]!);
    const last = angDeg(pts[pts.length - 1]!);
    spans.push(((last - first) % 360 + 360) % 360);
  }
  return spans;
}

describe("4-Pass Solver — Equal-Gap Polar Angular Distribution (Iteration-2)", () => {
  it("solves equal arc gaps between cards of varying widths", () => {
    const widths = [110, 140, 170, 200, 160];
    const scene = buildPolarRingScene(widths, 60, { spacingMode: "equal-gap" });
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const origin = solved.fields.field_polar!.polarOrigin!;
    const gaps = renderedArcSpansDeg(solved, widths.length, origin, widths.length);

    expect(gaps).toHaveLength(widths.length);
    const min = Math.min(...gaps);
    const max = Math.max(...gaps);
    expect(max - min).toBeLessThanOrEqual(0.5);

    // Every gap is a positive whisker of whitespace (no overlap).
    for (const g of gaps) expect(g).toBeGreaterThan(0);
  });

  it("keeps equal-angle (the default) demonstrably uneven for the same card widths", () => {
    const widths = [110, 140, 170, 200, 160];
    const scene = buildPolarRingScene(widths, 60, { spacingMode: "equal-angle" });
    const solved = solveSceneGraph(scene, createResolver());
    const origin = solved.fields.field_polar!.polarOrigin!;
    const gaps = renderedArcSpansDeg(solved, widths.length, origin, widths.length);
    const spread = Math.max(...gaps) - Math.min(...gaps);
    expect(spread).toBeGreaterThan(1);
  });

  it("is byte-identical across repeated equal-gap solves", () => {
    const scene = buildPolarRingScene([110, 155, 200, 130], 60, {
      spacingMode: "equal-gap",
    });
    const first = solveSceneGraph(scene, createResolver());
    const second = solveSceneGraph(scene, createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it("skips equal-gap when fewer than two ring members resolve (single-member guard)", () => {
    // One top-level ring member plus a child in a non-free ContainConstraint; the
    // solver filters contained children out, leaving a single angular member.
    const scene = buildPolarRingScene([140], 60, { spacingMode: "equal-gap" });
    scene.entities.regions.reg_child = {
      id: "reg_child",
      kind: "region",
      zIndex: 6,
      semanticRole: "entity.secondary",
      fieldId: "field_polar",
      definition: { mode: "parametric", shape: "rectangle", width: 40, height: 40 },
      clipChildren: false,
    };
    const dist = scene.operators.constraints[0]!;
    if (dist.type === "distribute") dist.entityIds = ["reg_n0", "reg_child"];
    scene.operators.constraints.push({
      id: "c_contain_child",
      type: "contain",
      parentRegionId: "reg_n0",
      childIds: ["reg_child"],
      layout: "stack_v",
      align: "center",
      paddingToken: "space.xs",
    });
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    expect(solved.regions.reg_n0).toBeDefined();
  });

  it("equalizes gaps on a partial sweep", () => {
    const widths = [120, 180, 150, 200];
    const scene = buildPolarRingScene(widths, 60, {
      spacingMode: "equal-gap",
      startAngleDeg: -90,
      endAngleDeg: 120,
    });
    assertValidSceneGraph(scene);
    const solved = solveSceneGraph(scene, createResolver());
    const origin = solved.fields.field_polar!.polarOrigin!;
    const gaps = renderedArcSpansDeg(solved, widths.length, origin, widths.length - 1);
    expect(gaps).toHaveLength(widths.length - 1);
    const spread = Math.max(...gaps) - Math.min(...gaps);
    expect(spread).toBeLessThanOrEqual(0.5);
  });

  it("stays even across randomized widths and counts (property)", () => {
    for (const n of [2, 3, 4, 5, 7, 10]) {
      for (let seed = 0; seed < 6; seed++) {
        // Deterministic pseudo-random widths in [90, 220]px.
        const widths = Array.from(
          { length: n },
          (_, i) => 90 + ((seed * 37 + i * 53) % 131)
        );
        const scene = buildPolarRingScene(widths, 60, { spacingMode: "equal-gap" });
        assertValidSceneGraph(scene);
        const solved = solveSceneGraph(scene, createResolver());
        const origin = solved.fields.field_polar!.polarOrigin!;
        const spans = renderedArcSpansDeg(solved, n, origin, n);
        const spread = Math.max(...spans) - Math.min(...spans);
        expect(spread).toBeLessThanOrEqual(0.5);
      }
    }
  });
});
