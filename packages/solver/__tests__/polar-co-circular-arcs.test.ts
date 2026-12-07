import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph, type Point2D } from "@udsg/solver";

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

const START_ANGLE = -90;

/** Builds a polar `Field` hosting `n` bare rectangular cards evenly distributed by angle. */
function buildPolarRingScene(widths: number[], height = 40): UniversalDiagramSceneGraph {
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
          polarConfig: { startAngleDeg: START_ANGLE, endAngleDeg: 270, innerRadiusRatio: 0 },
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
  };
}

function forwardDeltaDeg(fromDeg: number, toDeg: number, sign: 1 | -1): number {
  const raw = sign * (toDeg - fromDeg);
  return ((raw % 360) + 360) % 360;
}

function nodeAngles(n: number): number[] {
  return Array.from({ length: n }, (_, i) => START_ANGLE + (360 * i) / n);
}

describe("4-Pass Solver — Co-Circular Polar Arc Routing (Milestone-14 §1)", () => {
  it("routes same-radius auto arcs on the exact shared circle, clipped at each card perimeter", () => {
    const widths = [110, 125, 140, 160, 180];
    const n = widths.length;
    const scene = buildPolarRingScene(widths);
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const origin = solved.fields.field_polar!.polarOrigin!;

    const centers = widths.map((_, i) => {
      const b = solved.regions[`reg_n${i}`]!.bounds;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    });
    const radii = centers.map((c) => Math.hypot(c.x - origin.x, c.y - origin.y));
    const R = radii[0]!;
    for (const r of radii) expect(r).toBeCloseTo(R, 1);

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
                ? Math.max(0, Math.min(1, ((pt.x - ax) * dx + (pt.y - ay) * dy) / len2))
                : 0;
            best = Math.min(best, Math.hypot(pt.x - (ax + dx * t), pt.y - (ay + dy * t)));
          }
        }
      }
      return best;
    };

    const angles = nodeAngles(n);

    for (let i = 0; i < n; i++) {
      const sp = solved.paths[`arc_${i}`]!;
      const pts = sp.points;

      // (a) Every point on the shared circle; endpoints on each card's perimeter.
      for (const q of pts) {
        expect(Math.abs(Math.hypot(q.x - origin.x, q.y - origin.y) - R)).toBeLessThanOrEqual(0.5);
      }
      expect(distanceToPerimeter(pts[0]!, `reg_n${i}`)).toBeLessThanOrEqual(0.5);
      expect(distanceToPerimeter(pts[pts.length - 1]!, `reg_n${(i + 1) % n}`)).toBeLessThanOrEqual(0.5);

      // (b) Circular curveGeometry centered on the polar origin at radius R.
      const cg = sp.curveGeometry;
      expect(cg.kind).toBe("arc");
      if (cg.kind === "arc") {
        expect(cg.radius).toBeCloseTo(R, 1);
        expect(cg.rx).toBeCloseTo(R, 1);
        expect(cg.ry).toBeCloseTo(R, 1);
        expect(cg.center?.x).toBeCloseTo(origin.x, 1);
        expect(cg.center?.y).toBeCloseTo(origin.y, 1);

        // Large-arc flag matches the traversed angular span.
        const startDeg =
          (Math.atan2(cg.start.y - origin.y, cg.start.x - origin.x) * 180) / Math.PI;
        const endDeg =
          (Math.atan2(cg.end.y - origin.y, cg.end.x - origin.x) * 180) / Math.PI;
        const deltaRad = (forwardDeltaDeg(startDeg, endDeg, 1) * Math.PI) / 180;
        expect(cg.largeArcFlag).toBe(deltaRad > Math.PI ? 1 : 0);
        // Clockwise polarConfig ⇒ SVG sweep-flag 1 (increasing angle in screen coords).
        expect(cg.sweepFlag).toBe(1);
      }

      // (c) Stage order: the arc advances forward from Ni toward Ni+1 (never backwards).
      const startDeg =
        (Math.atan2(pts[0]!.y - origin.y, pts[0]!.x - origin.x) * 180) / Math.PI;
      const endDeg =
        (Math.atan2(
          pts[pts.length - 1]!.y - origin.y,
          pts[pts.length - 1]!.x - origin.x
        ) * 180) /
        Math.PI;
      const advance = forwardDeltaDeg(startDeg, endDeg, 1);
      expect(advance).toBeGreaterThan(0);
      expect(advance).toBeLessThan(180);
      // Arc mid-point is closer to the forward stage angle than to the previous stage.
      const mid = pts[Math.floor(pts.length / 2)]!;
      const midDeg = (Math.atan2(mid.y - origin.y, mid.x - origin.x) * 180) / Math.PI;
      const distForward = forwardDeltaDeg(midDeg, angles[(i + 1) % n]!, 1);
      const distToSelf = forwardDeltaDeg(midDeg, angles[i]!, 1);
      expect(Math.min(distForward, distToSelf)).toBeLessThanOrEqual(90);
    }

    // Deterministic across repeated runs.
    const rerun = solveSceneGraph(scene, createResolver());
    expect(JSON.stringify(rerun.paths)).toBe(JSON.stringify(solved.paths));
  });

  it("keeps unequal-radius hub-to-spoke arcs on chord-bulge routing (no shared circle)", () => {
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
            polarConfig: { startAngleDeg: -90, endAngleDeg: 270, innerRadiusRatio: 0 },
            tracks: [
              { id: "rad_hub", index: 0, axis: "radial", size: 0 },
              { id: "rad_spokes", index: 1, axis: "radial", size: 140 },
            ],
            collisionPolicy: "permeable",
          },
        },
        regions: {
          reg_hub: {
            id: "reg_hub",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.accent",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "ellipse", width: 90, height: 60 },
            clipChildren: false,
          },
          reg_spoke: {
            id: "reg_spoke",
            kind: "region",
            zIndex: 5,
            semanticRole: "entity.primary",
            fieldId: "field_polar",
            definition: { mode: "parametric", shape: "rectangle", width: 120, height: 50 },
            clipChildren: false,
          },
        },
        paths: {
          p_hub_spoke: {
            id: "p_hub_spoke",
            kind: "path",
            zIndex: 3,
            semanticRole: "connector.sync",
            fieldId: "field_polar",
            curveType: "arc",
            start: { targetIds: ["reg_hub"] },
            end: { targetIds: ["reg_spoke"] },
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
            id: "t_hub",
            type: "track",
            entityId: "reg_hub",
            fieldId: "field_polar",
            trackId: "rad_hub",
            alignInTrack: "start",
          },
          {
            id: "t_spoke",
            type: "track",
            entityId: "reg_spoke",
            fieldId: "field_polar",
            trackId: "rad_spokes",
            alignInTrack: "center",
          },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const cg = solved.paths.p_hub_spoke!.curveGeometry;
    expect(cg.kind).toBe("arc");
    if (cg.kind === "arc") {
      // Chord-bulge routing does not carry the exact co-circular center/radius.
      expect(cg.center).toBeUndefined();
    }
  });
});
