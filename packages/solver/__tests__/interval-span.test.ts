import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph, type SolvedSceneGraph } from "@udsg/solver";

const EXAMPLES_DIR = resolve(import.meta.dirname, "../../../examples");

function createResolver(themeId = "blueprint-light"): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary(themeId));
}

function paramRegion(
  id: string,
  width: number,
  height: number,
  semanticRole = "entity.primary"
): Region {
  return {
    id,
    kind: "region",
    zIndex: 1,
    semanticRole,
    fieldId: "field_root",
    definition: { mode: "parametric", shape: "rectangle", width, height },
    clipChildren: false,
  };
}

interface IntervalSceneOptions {
  axis?: "x" | "y";
  paddingToken?: string;
  paddingStartToken?: string;
  paddingEndToken?: string;
  spanMode?: "span" | "at-start" | "at-end" | "center";
  thickness?: number | string;
}

/**
 * Two `reg_a`/`reg_b` Regions distributed along `axis` plus a `derived` `reg_band`
 * driven by a single `IntervalConstraint` between their centers.
 */
function buildIntervalScene(
  options: IntervalSceneOptions = {}
): UniversalDiagramSceneGraph {
  const axis = options.axis ?? "x";
  const interval: Extract<SpatialConstraint, { type: "interval" }> = {
    id: "cst_interval_band",
    type: "interval",
    targetRegionId: "reg_band",
    axis,
    startRefId: "reg_a",
    endRefId: "reg_b",
    thickness: options.thickness ?? 8,
  };
  if (options.paddingToken !== undefined) {
    interval.paddingToken = options.paddingToken;
  }
  if (options.paddingStartToken !== undefined) {
    interval.paddingStartToken = options.paddingStartToken;
  }
  if (options.paddingEndToken !== undefined) {
    interval.paddingEndToken = options.paddingEndToken;
  }
  if (options.spanMode !== undefined) {
    interval.spanMode = options.spanMode;
  }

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
        reg_a: paramRegion("reg_a", 120, 60),
        reg_b: paramRegion("reg_b", 120, 60),
        reg_band: {
          id: "reg_band",
          kind: "region",
          zIndex: 2,
          semanticRole: "entity.accent",
          fieldId: "field_root",
          definition: { mode: "derived", sourceOperatorId: "cst_interval_band" },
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
          id: "cst_dist_axis",
          type: "distribute",
          entityIds: ["reg_a", "reg_b"],
          axis,
          monotonic: true,
          gapToken: "space.xxl",
        },
        interval,
      ],
    },
  };
}

/**
 * A single `reg_a` Region plus a `derived` `reg_band` driven by a
 * single-reference (`startRefId === endRefId`) `IntervalConstraint`.
 */
function buildSingleRefIntervalScene(
  options: IntervalSceneOptions = {}
): UniversalDiagramSceneGraph {
  const axis = options.axis ?? "x";
  const interval: Extract<SpatialConstraint, { type: "interval" }> = {
    id: "cst_interval_band",
    type: "interval",
    targetRegionId: "reg_band",
    axis,
    startRefId: "reg_a",
    endRefId: "reg_a",
    thickness: options.thickness ?? 8,
  };
  if (options.paddingToken !== undefined) {
    interval.paddingToken = options.paddingToken;
  }
  if (options.paddingStartToken !== undefined) {
    interval.paddingStartToken = options.paddingStartToken;
  }
  if (options.paddingEndToken !== undefined) {
    interval.paddingEndToken = options.paddingEndToken;
  }
  if (options.spanMode !== undefined) {
    interval.spanMode = options.spanMode;
  }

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
        reg_a: paramRegion("reg_a", 120, 60),
        reg_band: {
          id: "reg_band",
          kind: "region",
          zIndex: 2,
          semanticRole: "entity.accent",
          fieldId: "field_root",
          definition: { mode: "derived", sourceOperatorId: "cst_interval_band" },
          clipChildren: false,
        },
      },
      paths: {},
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [interval],
    },
  };
}

function axisCoords(
  solved: SolvedSceneGraph,
  axis: "x" | "y"
): { minCoord: number; maxCoord: number } {
  const a = solved.regions.reg_a!.bounds;
  const b = solved.regions.reg_b!.bounds;
  const cA = axis === "x" ? a.x + a.width / 2 : a.y + a.height / 2;
  const cB = axis === "x" ? b.x + b.width / 2 : b.y + b.height / 2;
  return { minCoord: Math.min(cA, cB), maxCoord: Math.max(cA, cB) };
}

describe("4-Pass Solver — IntervalConstraint span generalization (Milestone-16 §3)", () => {
  it("spans between reference centers by default (legacy behavior preserved)", () => {
    const graph = buildIntervalScene();
    assertValidSceneGraph(graph);
    const solved = solveSceneGraph(graph, createResolver());
    const { minCoord, maxCoord } = axisCoords(solved, "x");
    const band = solved.regions.reg_band!.bounds;

    expect(band.x).toBeCloseTo(minCoord, 2);
    expect(band.width).toBeCloseTo(maxCoord - minCoord, 2);
    // Cross-axis size is still `thickness`
    expect(band.height).toBeCloseTo(8, 2);
  });

  it("expands both ends by paddingToken under spanMode 'span'", () => {
    const graph = buildIntervalScene({ paddingToken: "space.xl" });
    assertValidSceneGraph(graph);
    const solved = solveSceneGraph(graph, createResolver());
    const { minCoord, maxCoord } = axisCoords(solved, "x");
    const band = solved.regions.reg_band!.bounds;

    expect(band.x).toBeCloseTo(minCoord - 32, 2);
    expect(band.width).toBeCloseTo(maxCoord - minCoord + 64, 2);
    expect(band.height).toBeCloseTo(8, 2);
  });

  it("treats explicit spanMode 'span' identically to the omitted default", () => {
    const omitted = solveSceneGraph(buildIntervalScene(), createResolver());
    const explicit = solveSceneGraph(
      buildIntervalScene({ spanMode: "span" }),
      createResolver()
    );
    expect(explicit.regions.reg_band!.bounds).toEqual(
      omitted.regions.reg_band!.bounds
    );
  });

  it("applies asymmetric per-end padding under spanMode 'span'", () => {
    const graph = buildIntervalScene({
      paddingStartToken: "space.xxl",
      paddingEndToken: "space.xs",
    });
    assertValidSceneGraph(graph);
    const solved = solveSceneGraph(graph, createResolver());
    const { minCoord, maxCoord } = axisCoords(solved, "x");
    const band = solved.regions.reg_band!.bounds;

    expect(band.x).toBeCloseTo(minCoord - 48, 2);
    expect(band.width).toBeCloseTo(maxCoord - minCoord + 48 + 4, 2);
  });

  it("applies asymmetric per-end padding to a single-reference span", () => {
    const graph = buildSingleRefIntervalScene({
      paddingStartToken: "space.xxl",
      paddingEndToken: "space.xs",
    });
    assertValidSceneGraph(graph);
    const solved = solveSceneGraph(graph, createResolver());
    const a = solved.regions.reg_a!.bounds;
    const band = solved.regions.reg_band!.bounds;

    expect(band.x).toBeCloseTo(a.x + a.width / 2 - 48, 2);
    expect(band.width).toBeCloseTo(52, 2);
  });

  it("routes per-end padding to the matching side for positional bands", () => {
    const thickness = 8;
    const start = solveSceneGraph(
      buildIntervalScene({ paddingStartToken: "space.xxl", spanMode: "at-start" }),
      createResolver()
    );
    const startCoords = axisCoords(start, "x");
    expect(start.regions.reg_band!.bounds.x).toBeCloseTo(
      startCoords.minCoord - 48,
      2
    );

    const end = solveSceneGraph(
      buildIntervalScene({
        paddingEndToken: "space.sm",
        spanMode: "at-end",
        thickness,
      }),
      createResolver()
    );
    const endCoords = axisCoords(end, "x");
    expect(end.regions.reg_band!.bounds.x).toBeCloseTo(
      endCoords.maxCoord + 8 - thickness,
      2
    );
  });

  it("keeps the legacy minSpan when a single reference omits paddingToken", () => {
    const graph = buildSingleRefIntervalScene();
    assertValidSceneGraph(graph);
    const solved = solveSceneGraph(graph, createResolver());
    const a = solved.regions.reg_a!.bounds;
    const band = solved.regions.reg_band!.bounds;

    // Legacy: `pos = center`, `dim = space.md` (16px) on the locked axis
    expect(band.x).toBeCloseTo(a.x + a.width / 2, 2);
    expect(band.width).toBeCloseTo(16, 2);
    // Cross-axis stays `thickness`
    expect(band.height).toBeCloseTo(8, 2);
  });

  it("expands a single-reference span symmetrically around the shared coordinate when paddingToken is provided (§0)", () => {
    for (const axis of ["x", "y"] as const) {
      const graph = buildSingleRefIntervalScene({ axis, paddingToken: "space.xl" });
      assertValidSceneGraph(graph);
      const solved = solveSceneGraph(graph, createResolver());
      const a = solved.regions.reg_a!.bounds;
      const band = solved.regions.reg_band!.bounds;

      if (axis === "x") {
        const center = a.x + a.width / 2;
        expect(band.x).toBeCloseTo(center - 32, 2);
        expect(band.width).toBeCloseTo(64, 2);
        expect(band.height).toBeCloseTo(8, 2);
      } else {
        const center = a.y + a.height / 2;
        expect(band.y).toBeCloseTo(center - 32, 2);
        expect(band.height).toBeCloseTo(64, 2);
        expect(band.width).toBeCloseTo(8, 2);
      }
    }
  });

  it("emits thin positional bands for at-start / at-end / center (axis x)", () => {
    const thickness = 8;
    for (const spanMode of ["at-start", "at-end", "center"] as const) {
      const graph = buildIntervalScene({ paddingToken: "space.xl", spanMode });
      assertValidSceneGraph(graph);
      const solved = solveSceneGraph(graph, createResolver());
      const { minCoord, maxCoord } = axisCoords(solved, "x");
      const band = solved.regions.reg_band!.bounds;

      expect(band.width, spanMode).toBeCloseTo(thickness, 2);
      if (spanMode === "at-start") {
        expect(band.x).toBeCloseTo(minCoord - 32, 2);
      } else if (spanMode === "at-end") {
        expect(band.x).toBeCloseTo(maxCoord + 32 - thickness, 2);
      } else {
        expect(band.x).toBeCloseTo(
          (minCoord + maxCoord - thickness) / 2,
          2
        );
      }
      expect(band.height).toBeCloseTo(thickness, 2);
    }
  });

  it("applies positional span modes on axis y symmetrically", () => {
    const thickness = 12;
    for (const spanMode of ["at-start", "at-end", "center"] as const) {
      const graph = buildIntervalScene({
        axis: "y",
        paddingToken: "space.sm",
        spanMode,
        thickness,
      });
      assertValidSceneGraph(graph);
      const solved = solveSceneGraph(graph, createResolver());
      const { minCoord, maxCoord } = axisCoords(solved, "y");
      const band = solved.regions.reg_band!.bounds;

      expect(band.height, spanMode).toBeCloseTo(thickness, 2);
      if (spanMode === "at-start") {
        expect(band.y).toBeCloseTo(minCoord - 8, 2);
      } else if (spanMode === "at-end") {
        expect(band.y).toBeCloseTo(maxCoord + 8 - thickness, 2);
      } else {
        expect(band.y).toBeCloseTo(
          (minCoord + maxCoord - thickness) / 2,
          2
        );
      }
      expect(band.width).toBeCloseTo(thickness, 2);
    }
  });

  it("derives an order-independent 2-D span from paired per-axis intervals (4 references)", () => {
    const buildFrame = (order: "xy" | "yx"): UniversalDiagramSceneGraph => {
      const xInterval: Extract<SpatialConstraint, { type: "interval" }> = {
        id: "cst_frame_x",
        type: "interval",
        targetRegionId: "reg_frame",
        axis: "x",
        startRefId: "reg_a",
        endRefId: "reg_b",
        thickness: "space.none",
      };
      const yInterval: Extract<SpatialConstraint, { type: "interval" }> = {
        id: "cst_frame_y",
        type: "interval",
        targetRegionId: "reg_frame",
        axis: "y",
        startRefId: "reg_c",
        endRefId: "reg_d",
        thickness: "space.none",
      };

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
            reg_a: paramRegion("reg_a", 100, 40),
            reg_b: paramRegion("reg_b", 100, 40),
            reg_c: paramRegion("reg_c", 40, 80),
            reg_d: paramRegion("reg_d", 40, 80),
            reg_frame: {
              id: "reg_frame",
              kind: "region",
              zIndex: 2,
              semanticRole: "zone.frame",
              fieldId: "field_root",
              definition: { mode: "derived", sourceOperatorId: "cst_frame_x" },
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
              id: "cst_dist_x",
              type: "distribute",
              entityIds: ["reg_a", "reg_b"],
              axis: "x",
              monotonic: true,
              gapToken: "space.xxl",
            },
            {
              id: "cst_dist_y",
              type: "distribute",
              entityIds: ["reg_c", "reg_d"],
              axis: "y",
              monotonic: true,
              gapToken: "space.xxl",
            },
            ...(order === "xy" ? [xInterval, yInterval] : [yInterval, xInterval]),
          ],
        },
      };
    };

    const xy = solveSceneGraph(buildFrame("xy"), createResolver());
    const yx = solveSceneGraph(buildFrame("yx"), createResolver());

    const a = xy.regions.reg_a!.bounds;
    const b = xy.regions.reg_b!.bounds;
    const c = xy.regions.reg_c!.bounds;
    const d = xy.regions.reg_d!.bounds;

    const minX = Math.min(a.x + a.width / 2, b.x + b.width / 2);
    const maxX = Math.max(a.x + a.width / 2, b.x + b.width / 2);
    const minY = Math.min(c.y + c.height / 2, d.y + d.height / 2);
    const maxY = Math.max(c.y + c.height / 2, d.y + d.height / 2);

    const frame = xy.regions.reg_frame!.bounds;
    expect(frame.x).toBeCloseTo(minX, 2);
    expect(frame.width).toBeCloseTo(maxX - minX, 2);
    expect(frame.y).toBeCloseTo(minY, 2);
    expect(frame.height).toBeCloseTo(maxY - minY, 2);

    // Constraint array order does not change the 2-D span
    expect(yx.regions.reg_frame!.bounds).toEqual(frame);
  });

  it("keeps the golden auth-sequence activation bars warning-free (legacy span preserved)", () => {
    const authGraph = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
    ) as UniversalDiagramSceneGraph;
    assertValidSceneGraph(authGraph);

    const solved = solveSceneGraph(authGraph, createResolver());
    expect(solved.warnings).toEqual([]);

    // Interval-derived activation bars still span their refs (non-zero on both axes)
    const derived = Object.values(solved.regions).filter(
      (r) => r.entity.definition.mode === "derived"
    );
    expect(derived.length).toBeGreaterThan(0);
    for (const region of derived) {
      expect(region.bounds.width).toBeGreaterThan(0);
      expect(region.bounds.height).toBeGreaterThan(0);
    }
  });
});
