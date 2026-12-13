import type {
  AnchorConstraint,
  EntityID,
  Field,
  Path,
  PathEndpoint,
  Region,
  UniversalDiagramSceneGraph,
} from "@udsg/schema";
import type { DesignTokenResolver } from "@udsg/tokens";
import {
  boxesOverlap,
  buildPolylineSvgPath,
  clamp,
  computeMultiPolygonBounds,
  computeMultiPolygonCentroid,
  computePointsBounds,
  computePolylineLength,
  pointAndTangentAtFraction,
  pointInMultiPolygon,
  roundCoord,
  sampleCubicBezier,
  simplifyPolyline,
  type BoundingBox,
  type MultiPolygonGeometry,
  type Point2D,
} from "./geometry.js";
import type { Pass1MeasurementState } from "./pass1-measure.js";
import type { Pass2State } from "./pass2-fields.js";
import {
  createLayoutWarning,
  isUmlSequenceRoutedPath,
  MIN_CONNECTOR_SEGMENT_PX,
  type LayoutWarning,
} from "./diagnostics.js";
import {
  assembleBoundaryLoopPolygon,
  type Pass3RegionGeometry,
  type Pass3State,
} from "./pass3-booleans.js";

// ============================================================================
// PASS 4 STATE & CONTRACTS
// ============================================================================

export type PathCurveGeometry =
  | { kind: "polyline" }
  | { kind: "bezier"; p0: Point2D; c1: Point2D; c2: Point2D; p3: Point2D }
  | {
      kind: "arc";
      start: Point2D;
      end: Point2D;
      rx: number;
      ry: number;
      largeArcFlag: 0 | 1;
      sweepFlag: 0 | 1;
      /**
       * Exact circle center / radius for co-circular polar arcs (Milestone-14 §1).
       * Carried for tests/telemetry; `formatCurveSvgPath` emits from `start`/`end`/`rx`/`ry`.
       */
      center?: Point2D;
      radius?: number;
    };

export interface RoutedPathResult {
  id: EntityID;
  resolvedStartTargetId: EntityID;
  resolvedEndTargetId: EntityID;
  startPort: CardinalPort;
  endPort: CardinalPort;
  points: Point2D[];
  curveGeometry: PathCurveGeometry;
  svgPathData: string;
  totalLength: number;
  bounds: BoundingBox;
}

export interface Pass4State {
  paths: Map<EntityID, RoutedPathResult>;
  glyphBounds: Map<EntityID, BoundingBox>;
  warnings: LayoutWarning[];
  /**
   * Validated shared-trunk bus groups: `pathId -> group key`. Only paths whose
   * connectors were actually emitted as a unified trunk appear here (Milestone-15 §3).
   */
  sharedTrunkGroups: Map<EntityID, string>;
}

export type CardinalPort = "top" | "bottom" | "left" | "right" | "center";

/**
 * Obstacle-free opposing-port collinear snap threshold (Milestone-9 §1c):
 * near-aligned parent→child drops within this distance render as crisp 2-point
 * straight segments instead of tiny Z-jogs.
 */
const COLLINEAR_SNAP_THRESHOLD_PX = 16;

/**
 * Minimum stub/detour clearance (px) for general H/V channel routing (Milestone-13 §4b).
 * Stubs extend from each endpoint by this distance where obstacle clearance permits
 * (the 4px backoff loop degrades it only when blocked).
 */
const MIN_ORTHOGONAL_CLEARANCE_PX = 48;

/**
 * Milestone-21 §2: tolerance (px) for a routed stub endpoint / channel counting as
 * lying on an unrelated `Region` border. Mirrors `BORDER_EPS` in `diagnostics.ts` so
 * the router and the `SEGMENT_ON_BORDER` detector agree; a small `1e-6` slack absorbs
 * `1e-2` coordinate rounding.
 */
const ROUTE_BORDER_EPS = 0.5 + 1e-6;

/**
 * Milestone-21 §2: minimum border overlap (px) before a routed channel segment counts
 * as running collinear with a `Region` border. Any positive overlap is rejected so the
 * router never emits a border-coincident segment (`SEGMENT_ON_BORDER`); corner touches
 * (`0` overlap) stay allowed.
 */
const ROUTE_BORDER_OVERLAP_EPS = 1e-3;

/**
 * Whether `pt` lies within `eps` of an obstacle border *perpendicular* to the stub
 * direction `dir` while its cross-axis coordinate falls within that obstacle's span
 * (padded by `eps`). For a horizontal stub (`dir.x != 0`) the perpendicular edges are
 * the obstacle's vertical (`left`/`right`) borders; for a vertical stub they are the
 * horizontal (`top`/`bottom`) borders. Such a point is where the post-stub run would
 * turn and travel flush along that border (`SEGMENT_ON_BORDER`).
 */
function pointOnPerpendicularObstacleBorder(
  pt: Point2D,
  dir: Point2D,
  obs: BoundingBox,
  eps: number
): boolean {
  if (dir.x !== 0) {
    if (pt.y < obs.y - eps || pt.y > obs.y + obs.height + eps) return false;
    return (
      Math.abs(pt.x - obs.x) <= eps ||
      Math.abs(pt.x - (obs.x + obs.width)) <= eps
    );
  }
  if (dir.y !== 0) {
    if (pt.x < obs.x - eps || pt.x > obs.x + obs.width + eps) return false;
    return (
      Math.abs(pt.y - obs.y) <= eps ||
      Math.abs(pt.y - (obs.y + obs.height)) <= eps
    );
  }
  return false;
}

/**
 * Whether the axis-aligned segment `p0 -> p1` runs collinear (within `eps`) with any
 * obstacle border it overlaps by more than `overlapEps` px. Independent of the
 * obstacle interior: a segment hugging a border must be rejected even though
 * `segmentIntersectsBoxInterior` treats the border as clear (`SEGMENT_ON_BORDER`).
 */
function segmentRunsCollinearWithObstacleBorder(
  p0: Point2D,
  p1: Point2D,
  obstacles: readonly BoundingBox[],
  eps: number,
  overlapEps = ROUTE_BORDER_OVERLAP_EPS
): boolean {
  const horizontal = Math.abs(p0.y - p1.y) <= 1e-4;
  const vertical = Math.abs(p0.x - p1.x) <= 1e-4;
  if (!horizontal && !vertical) return false;

  for (const obs of obstacles) {
    if (horizontal) {
      const y = p0.y;
      if (Math.abs(y - obs.y) > eps && Math.abs(y - (obs.y + obs.height)) > eps) {
        continue;
      }
      const overlap =
        Math.min(Math.max(p0.x, p1.x), obs.x + obs.width) -
        Math.max(Math.min(p0.x, p1.x), obs.x);
      if (overlap > overlapEps) return true;
    } else {
      const x = p0.x;
      if (Math.abs(x - obs.x) > eps && Math.abs(x - (obs.x + obs.width)) > eps) {
        continue;
      }
      const overlap =
        Math.min(Math.max(p0.y, p1.y), obs.y + obs.height) -
        Math.max(Math.min(p0.y, p1.y), obs.y);
      if (overlap > overlapEps) return true;
    }
  }
  return false;
}

/** Whether a coordinate `v` lies within `eps` of any `Region`-border obstacle's edge on an axis. */
function coordOnObstacleBorder(
  v: number,
  borderObstacles: readonly BoundingBox[],
  axis: "x" | "y",
  eps: number
): boolean {
  for (const obs of borderObstacles) {
    const lo = axis === "x" ? obs.x : obs.y;
    const size = axis === "x" ? obs.width : obs.height;
    if (Math.abs(v - lo) <= eps || Math.abs(v - (lo + size)) <= eps) return true;
  }
  return false;
}

/** Whether a `Region` is a parametric rhombus whose cardinal faces are sharp tips. */
function isDiamondRegion(
  sceneGraph: UniversalDiagramSceneGraph,
  regionId: EntityID
): boolean {
  const reg = sceneGraph.entities.regions[regionId];
  return reg?.definition.mode === "parametric" && reg.definition.shape === "diamond";
}

/**
 * Whether a `Region` presents a single "pointed" cardinal attach point (its
 * axis-aligned extreme at `t = 0.5`) rather than a flat face: `diamond` (sharp
 * rhombus tips) plus `circle` / `ellipse` (a single tangent point per cardinal
 * side). Used by the §1c collinear-snap guardrail so a straight connector aims
 * at the shape's center cross-axis coordinate instead of an off-center midpoint.
 */
function hasPointedCardinalFace(
  sceneGraph: UniversalDiagramSceneGraph,
  regionId: EntityID
): boolean {
  const shape = parametricShape(sceneGraph, regionId);
  return shape === "diamond" || shape === "circle" || shape === "ellipse";
}

function parametricShape(
  sceneGraph: UniversalDiagramSceneGraph,
  regionId: EntityID
): string | undefined {
  const reg = sceneGraph.entities.regions[regionId];
  return reg?.definition.mode === "parametric" ? reg.definition.shape : undefined;
}

/**
 * Whether a `Region` presents a flat (non-pointed) face on the given side.
 * Used by the §1c guardrail so diamond tips survive collinear snapping when the
 * opposing side is flat, while two pointed shapes still meet at their midpoint.
 */
function hasFlatFace(
  sceneGraph: UniversalDiagramSceneGraph,
  regionId: EntityID,
  side: "left" | "right" | "top" | "bottom"
): boolean {
  switch (parametricShape(sceneGraph, regionId)) {
    case "rectangle":
    case "cylinder":
    // `folded_corner` cut `f < 0.5 * min(w, h)`, so all four `t = 0.5` midpoints
    // sit on flat edges (the fold only clips the top-right corner).
    case "folded_corner":
    // `cut_corner` clamps `f <= 0.5 * min(w, h)`, so `t = 0.5` midpoints stay flat.
    case "cut_corner":
      return true;
    case "trapezoid":
    case "hexagon":
      return side === "top" || side === "bottom";
    default:
      return false;
  }
}

export function formatCurveSvgPath(
  points: readonly Point2D[],
  curveGeometry: PathCurveGeometry
): string {
  if (curveGeometry.kind === "bezier") {
    const { p0, c1, c2, p3 } = curveGeometry;
    return `M ${roundCoord(p0.x)} ${roundCoord(p0.y)} C ${roundCoord(c1.x)} ${roundCoord(c1.y)}, ${roundCoord(c2.x)} ${roundCoord(c2.y)}, ${roundCoord(p3.x)} ${roundCoord(p3.y)}`;
  }
  if (curveGeometry.kind === "arc") {
    const { start, end, rx, ry, largeArcFlag, sweepFlag } = curveGeometry;
    return `M ${roundCoord(start.x)} ${roundCoord(start.y)} A ${roundCoord(rx)} ${roundCoord(ry)} 0 ${largeArcFlag} ${sweepFlag} ${roundCoord(end.x)} ${roundCoord(end.y)}`;
  }
  return buildPolylineSvgPath(points);
}

/**
 * Strips consecutive duplicate vertices (`distance < eps`) from an emitted
 * polyline so `SolvedPath.points` / polyline `svgPathData` never contain
 * zero-length `L` segments.
 */
export function dedupeConsecutivePoints(
  points: readonly Point2D[],
  eps = 1e-3
): Point2D[] {
  if (points.length === 0) return [];
  const deduped: Point2D[] = [{ ...points[0]! }];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1]!;
    const curr = points[i]!;
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) >= eps) {
      deduped.push({ ...curr });
    }
  }
  return deduped;
}

/**
 * Removes collinear *reversal* spikes (`A → B → C` where `C` lies back between
 * `A` and `B`), which obstacle-avoidance detours can introduce and which would
 * otherwise register as `PATH_COLLINEAR_OVERLAP` self-overlaps. Genuine
 * straight runs (where `B` is between `A` and `C`) are preserved.
 */
export function removeReversalSpikes(points: readonly Point2D[]): Point2D[] {
  if (points.length < 3) return points.map((p) => ({ ...p }));
  const out: Point2D[] = [];
  for (const p of points) {
    out.push({ ...p });
    while (out.length >= 3) {
      const a = out[out.length - 3]!;
      const b = out[out.length - 2]!;
      const c = out[out.length - 1]!;
      const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      const collinear = Math.abs(cross) <= 1e-6;
      const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
      if (collinear && dot < 0) {
        out.splice(out.length - 2, 1);
      } else {
        break;
      }
    }
  }
  return out;
}

// ============================================================================
// TOPOLOGICAL PATH ORDERING & FALLBACK TARGET RESOLUTION
// ============================================================================

function sortPathsTopologically(
  paths: readonly Path[],
  pathIdSet: ReadonlySet<EntityID>
): Path[] {
  const byId = new Map<EntityID, Path>();
  for (const p of paths) byId.set(p.id, p);

  const visited = new Set<EntityID>();
  const visiting = new Set<EntityID>();
  const ordered: Path[] = [];

  const visit = (p: Path): void => {
    if (visited.has(p.id) || visiting.has(p.id)) return;
    visiting.add(p.id);
    for (const tid of [...p.start.targetIds, ...p.end.targetIds]) {
      if (pathIdSet.has(tid) && tid !== p.id) {
        const dep = byId.get(tid);
        if (dep) visit(dep);
      }
    }
    visiting.delete(p.id);
    visited.add(p.id);
    ordered.push(p);
  };

  for (const p of paths) {
    visit(p);
  }
  return ordered;
}

function resolveEndpointTargetId(
  endpoint: PathEndpoint,
  sceneGraph: UniversalDiagramSceneGraph,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  routedPaths: ReadonlyMap<EntityID, RoutedPathResult>
): EntityID {
  for (const candidateId of endpoint.targetIds) {
    const regionEntity = sceneGraph.entities.regions[candidateId];
    if (regionEntity) {
      const geom = pass3Regions.get(candidateId);
      if (!geom) continue;
      // Skip unmaterialized derived Regions (e.g. empty BooleanGeometry intersections)
      if (
        regionEntity.definition.mode === "derived" &&
        geom.polygons.length === 0 &&
        geom.bounds.width <= 0 &&
        geom.bounds.height <= 0
      ) {
        continue;
      }
      return candidateId;
    }

    if (routedPaths.has(candidateId) || sceneGraph.entities.paths[candidateId]) {
      if (routedPaths.has(candidateId)) {
        return candidateId;
      }
    }
  }

  // Second pass if a referenced Path had a cycle and wasn't routed yet
  for (const candidateId of endpoint.targetIds) {
    if (
      sceneGraph.entities.regions[candidateId] ||
      sceneGraph.entities.paths[candidateId]
    ) {
      return candidateId;
    }
  }

  return endpoint.targetIds[0] ?? "";
}

// ============================================================================
// ENDPOINT PORT & COORDINATE ATTACHMENT (WITH GUARDRAIL #3)
// ============================================================================

function getTargetHintPoint(
  targetId: EntityID,
  axial: { x?: number; y?: number } | undefined,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  routedPaths: ReadonlyMap<EntityID, RoutedPathResult>,
  explicitPort?: CardinalPort
): Point2D {
  const reg = pass3Regions.get(targetId);
  if (reg) {
    const b = reg.bounds;
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;

    // §1a: honor an explicitly locked cardinal face so an `auto` opposite endpoint
    // aims at the actual locked face rather than the region centroid.
    if (explicitPort && explicitPort !== "center") {
      switch (explicitPort) {
        case "top":
          return {
            x: axial?.x !== undefined ? clamp(axial.x, b.x, b.x + b.width) : cx,
            y: b.y,
          };
        case "bottom":
          return {
            x: axial?.x !== undefined ? clamp(axial.x, b.x, b.x + b.width) : cx,
            y: b.y + b.height,
          };
        case "left":
          return {
            x: b.x,
            y: axial?.y !== undefined ? clamp(axial.y, b.y, b.y + b.height) : cy,
          };
        case "right":
          return {
            x: b.x + b.width,
            y: axial?.y !== undefined ? clamp(axial.y, b.y, b.y + b.height) : cy,
          };
      }
    }

    return {
      x:
        axial?.x !== undefined
          ? clamp(axial.x, b.x, b.x + b.width)
          : reg.centroid.x,
      y:
        axial?.y !== undefined
          ? clamp(axial.y, b.y, b.y + b.height)
          : reg.centroid.y,
    };
  }

  const rp = routedPaths.get(targetId);
  if (rp && rp.points.length > 0) {
    if (axial?.y !== undefined && rp.bounds.height >= rp.bounds.width) {
      return interpolatePathAtAxis(rp.points, "y", axial.y);
    }
    if (axial?.x !== undefined && rp.bounds.width > rp.bounds.height) {
      return interpolatePathAtAxis(rp.points, "x", axial.x);
    }
    return pointAndTangentAtFraction(rp.points, 0.5).point;
  }

  return { x: axial?.x ?? 0, y: axial?.y ?? 0 };
}

function interpolatePathAtAxis(
  points: readonly Point2D[],
  axis: "x" | "y",
  targetCoord: number
): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return { ...points[0]! };

  const bounds = computePointsBounds(points);
  const clamped =
    axis === "y"
      ? clamp(targetCoord, bounds.y, bounds.y + bounds.height)
      : clamp(targetCoord, bounds.x, bounds.x + bounds.width);

  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    const c0 = axis === "y" ? p0.y : p0.x;
    const c1 = axis === "y" ? p1.y : p1.x;
    const lo = Math.min(c0, c1);
    const hi = Math.max(c0, c1);
    if (clamped >= lo - 1e-4 && clamped <= hi + 1e-4) {
      const span = c1 - c0;
      const t = Math.abs(span) > 1e-6 ? clamp((clamped - c0) / span, 0, 1) : 0;
      return {
        x: p0.x + (p1.x - p0.x) * t,
        y: p0.y + (p1.y - p0.y) * t,
      };
    }
  }

  return pointAndTangentAtFraction(points, 0.5).point;
}

function intersectPolygonHorizontal(
  polygons: MultiPolygonGeometry,
  y: number,
  side: "left" | "right",
  fallbackX: number
): number {
  const xs: number[] = [];
  for (const poly of polygons) {
    for (const ring of poly) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const [x0, y0] = ring[i]!;
        const [x1, y1] = ring[i + 1]!;
        const lo = Math.min(y0, y1);
        const hi = Math.max(y0, y1);
        if (y >= lo - 1e-4 && y <= hi + 1e-4) {
          if (Math.abs(y1 - y0) <= 1e-6) {
            xs.push(x0, x1);
          } else {
            const t = clamp((y - y0) / (y1 - y0), 0, 1);
            xs.push(x0 + (x1 - x0) * t);
          }
        }
      }
    }
  }
  if (xs.length === 0) return fallbackX;
  return side === "left" ? Math.min(...xs) : Math.max(...xs);
}

function intersectPolygonVertical(
  polygons: MultiPolygonGeometry,
  x: number,
  side: "top" | "bottom",
  fallbackY: number
): number {
  const ys: number[] = [];
  for (const poly of polygons) {
    for (const ring of poly) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const [x0, y0] = ring[i]!;
        const [x1, y1] = ring[i + 1]!;
        const lo = Math.min(x0, x1);
        const hi = Math.max(x0, x1);
        if (x >= lo - 1e-4 && x <= hi + 1e-4) {
          if (Math.abs(x1 - x0) <= 1e-6) {
            ys.push(y0, y1);
          } else {
            const t = clamp((x - x0) / (x1 - x0), 0, 1);
            ys.push(y0 + (y1 - y0) * t);
          }
        }
      }
    }
  }
  if (ys.length === 0) return fallbackY;
  return side === "top" ? Math.min(...ys) : Math.max(...ys);
}

/**
 * §Iteration-1: when a connector attaches to a host Region's face at the default
 * centre (`t = 0.5`, no explicit `t` / slot / Pass-2 axial lock), nudge it along
 * the face so it never lands on a decorative (un-targeted) mounted port's
 * footprint — which would make the port look wired to a connector that does not
 * actually target it. Returns a normalized `t`, or `undefined` to keep the centre.
 */
function softFaceAvoidT(
  face: Exclude<CardinalPort, "center">,
  hostBox: BoundingBox,
  avoidBoxes: readonly BoundingBox[],
  clearance: number
): number | undefined {
  const horizontal = face === "left" || face === "right";
  const start = horizontal ? hostBox.y : hostBox.x;
  const size = horizontal ? hostBox.height : hostBox.width;
  if (size <= 0) return undefined;
  const end = start + size;
  const base = start + size * 0.5;

  const blocked = (coord: number): boolean =>
    avoidBoxes.some((box) => {
      const lo = (horizontal ? box.y : box.x) - clearance;
      const hi = (horizontal ? box.y + box.height : box.x + box.width) + clearance;
      return coord >= lo && coord <= hi;
    });

  if (!blocked(base)) return undefined;

  for (let d = 1; d <= size; d += 1) {
    const up = base - d;
    if (up >= start && !blocked(up)) return (up - start) / size;
    const down = base + d;
    if (down <= end && !blocked(down)) return (down - start) / size;
  }
  return undefined;
}

/** A cardinal (non-`center`) attachment face. */
type CardinalFace = Exclude<CardinalPort, "center">;

/** The four cardinal faces in a fixed deterministic order (for stable tie-breaks). */
const CARDINAL_FACES: readonly CardinalFace[] = ["top", "bottom", "left", "right"];

/** Outward unit normal of a cardinal face. */
function faceNormal(face: CardinalFace): Point2D {
  switch (face) {
    case "left":
      return { x: -1, y: 0 };
    case "right":
      return { x: 1, y: 0 };
    case "top":
      return { x: 0, y: -1 };
    case "bottom":
      return { x: 0, y: 1 };
  }
}

function faceIsHorizontal(face: CardinalFace): boolean {
  return face === "left" || face === "right";
}

/** Cross-axis attachment interval of a face (`y` span for lateral faces, `x` span otherwise). */
function faceCrossInterval(face: CardinalFace, b: BoundingBox): [number, number] {
  return faceIsHorizontal(face) ? [b.y, b.y + b.height] : [b.x, b.x + b.width];
}

/** Whether two cross-axis intervals overlap (touching counts, mirroring the §3 lane test). */
function crossIntervalsOverlap(
  a: [number, number],
  b: [number, number],
  eps = 1e-4
): boolean {
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0]) >= -eps;
}

/**
 * M21 §5: whether an orthogonal face pair (one horizontal, one vertical) forms an
 * L-quadrant match — a single-bend route that exits the horizontal face, turns once,
 * and enters the vertical face from outside without crossing either box.
 */
function orthogonalLMatch(
  faceA: CardinalFace,
  boxA: BoundingBox,
  faceB: CardinalFace,
  boxB: BoundingBox
): boolean {
  const aHorizontal = faceIsHorizontal(faceA);
  const hFace = aHorizontal ? faceA : faceB;
  const hBox = aHorizontal ? boxA : boxB;
  const vFace = aHorizontal ? faceB : faceA;
  const vBox = aHorizontal ? boxB : boxA;

  // The horizontal run sits at the horizontal face's cross coordinate; it must clear
  // the vertical face's box on the approach side (`top` ⇒ above, `bottom` ⇒ below).
  const clearsVertically =
    vFace === "top"
      ? hBox.y <= vBox.y + 1e-4
      : hBox.y + hBox.height >= vBox.y + vBox.height - 1e-4;
  if (!clearsVertically) return false;

  // A turning `x` must exist inside the vertical face's span, outward from the
  // horizontal face, so the L never doubles back.
  const hx = hFace === "right" ? hBox.x + hBox.width : hBox.x;
  return hFace === "right"
    ? vBox.x + vBox.width >= hx - 1e-4
    : vBox.x <= hx + 1e-4;
}

/**
 * M21 §5: deterministic `O(1)` analytic orthogonal bend estimate between two
 * attachment faces:
 *   - `0` = opposing faces (`right↔left` / `top↔bottom`) that point at each other
 *     with a clear cross-axis overlap (straight lane);
 *   - `1` = orthogonal faces forming an L-quadrant match (single bend);
 *   - `2` = detour (same-direction parallel, reversed opposing, or non-matching L).
 */
function estimateFacePairBends(
  faceA: CardinalFace,
  boxA: BoundingBox,
  faceB: CardinalFace,
  boxB: BoundingBox
): 0 | 1 | 2 {
  const aHorizontal = faceIsHorizontal(faceA);
  const bHorizontal = faceIsHorizontal(faceB);

  if (aHorizontal === bHorizontal) {
    if (faceA !== oppositeCardinalPort(faceB)) return 2;
    const forward = aHorizontal
      ? faceA === "right"
        ? boxA.x + boxA.width <= boxB.x + 1e-4
        : boxA.x >= boxB.x + boxB.width - 1e-4
      : faceA === "bottom"
        ? boxA.y + boxA.height <= boxB.y + 1e-4
        : boxA.y >= boxB.y + boxB.height - 1e-4;
    if (
      forward &&
      crossIntervalsOverlap(faceCrossInterval(faceA, boxA), faceCrossInterval(faceB, boxB))
    ) {
      return 0;
    }
    return 2;
  }

  return orthogonalLMatch(faceA, boxA, faceB, boxB) ? 1 : 2;
}

/** Lowest bend estimate for `face` against a free opposite box (its best face). */
function minBendsAgainstFreeOpposite(
  face: CardinalFace,
  b: BoundingBox,
  oppositeBox: BoundingBox
): 0 | 1 | 2 {
  let min: 0 | 1 | 2 = 2;
  for (const g of CARDINAL_FACES) {
    const bends = estimateFacePairBends(face, b, g, oppositeBox);
    if (bends < min) min = bends;
  }
  return min;
}

/**
 * M21 §5: deterministic bend-aware auto-port selection, replacing the pure
 * `|dx| / width` vs. `|dy| / height` tie-breaker. Prefers the host-facing face when
 * the boxes overlap perpendicularly (wide/short `folded_corner` notes), selects the
 * lower-bend lateral/vertical entry on anisotropic diagonal targets (wide/short
 * `PaymentGateway`), and scores candidate faces against an already-locked opposite
 * port so a `right -> top` 1-bend L strictly beats a `right -> left` 2-bend Z on a
 * below-right disjoint-`y` target (`class-model` `path_rel_implements`).
 *
 * The pre-§5 `normX`/`normY` heuristic is retained as the tie-breaker among
 * equal-bend faces, so every port choice that is already minimal is preserved. When
 * no opposite box is available (e.g. a routed-Path opposite endpoint) the legacy
 * heuristic is used unchanged.
 */
function selectAutoPort(
  b: BoundingBox,
  centroid: Point2D,
  oppositeHint: Point2D,
  opposite?: { port?: CardinalPort; bounds?: BoundingBox }
): CardinalPort {
  const dx = oppositeHint.x - centroid.x;
  const dy = oppositeHint.y - centroid.y;
  const normX = Math.abs(dx) / Math.max(16, b.width);
  const normY = Math.abs(dy) / Math.max(16, b.height);
  const legacyPort: CardinalFace =
    normX > normY ? (dx >= 0 ? "right" : "left") : dy >= 0 ? "bottom" : "top";

  const oppositeBox = opposite?.bounds;
  if (!oppositeBox || oppositeBox.width <= 0 || oppositeBox.height <= 0) {
    return legacyPort;
  }

  const oppositePort =
    opposite?.port && opposite.port !== "center" ? opposite.port : undefined;
  const bendsFor = (face: CardinalFace): 0 | 1 | 2 =>
    oppositePort
      ? estimateFacePairBends(face, b, oppositePort, oppositeBox)
      : minBendsAgainstFreeOpposite(face, b, oppositeBox);

  let bestBends: 0 | 1 | 2 = 2;
  for (const face of CARDINAL_FACES) {
    const bends = bendsFor(face);
    if (bends < bestBends) bestBends = bends;
  }

  const candidates = CARDINAL_FACES.filter((face) => bendsFor(face) === bestBends);
  if (candidates.includes(legacyPort)) return legacyPort;

  let chosen = candidates[0]!;
  let bestAlign = -Infinity;
  for (const face of candidates) {
    const n = faceNormal(face);
    const align = n.x * dx + n.y * dy;
    if (align > bestAlign) {
      bestAlign = align;
      chosen = face;
    }
  }
  return chosen;
}

function resolveEndpointPointAndPort(
  endpoint: PathEndpoint,
  resolvedTargetId: EntityID,
  oppositeHint: Point2D,
  axial: { x?: number; y?: number } | undefined,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  routedPaths: ReadonlyMap<EntityID, RoutedPathResult>,
  overridePort?: CardinalPort,
  slotT?: number,
  softAvoid?: {
    boundsByHost: ReadonlyMap<EntityID, readonly BoundingBox[]>;
    clearance: number;
  },
  opposite?: { port?: CardinalPort; bounds?: BoundingBox }
): { point: Point2D; port: CardinalPort } {
  const reg = pass3Regions.get(resolvedTargetId);
  if (reg) {
    const b = reg.bounds;
    let port: CardinalPort;

    if (endpoint.port && endpoint.port !== "auto") {
      // §1a: an explicit cardinal port locks the face before any slot override,
      // Pass-2 axial lock, or the M21 §5 bend-aware auto-port selection.
      port = endpoint.port;
    } else if (overridePort) {
      port = overridePort;
    } else if (axial?.y !== undefined) {
      // Guardrail #3: Horizontal axial path attaches to left/right side face
      if (oppositeHint.x < reg.centroid.x - 1e-3) port = "left";
      else if (oppositeHint.x > reg.centroid.x + 1e-3) port = "right";
      else port = "right";
    } else if (axial?.x !== undefined) {
      if (oppositeHint.y < reg.centroid.y - 1e-3) port = "top";
      else if (oppositeHint.y > reg.centroid.y + 1e-3) port = "bottom";
      else port = "bottom";
    } else {
      // M21 §5: bend-aware analytic auto-port selection (with the pre-§5
      // `normX`/`normY` heuristic retained as the equal-bend tie-breaker).
      port = selectAutoPort(b, reg.centroid, oppositeHint, opposite);
    }

    if (port === "center" || (b.width <= 0 && b.height <= 0)) {
      return { point: { ...reg.centroid }, port: "center" };
    }

    let effectiveT = endpoint.t ?? slotT;
    if (effectiveT === undefined && softAvoid) {
      const crossLocked =
        port === "left" || port === "right"
          ? axial?.y !== undefined
          : axial?.x !== undefined;
      if (!crossLocked) {
        const avoidBoxes = softAvoid.boundsByHost.get(resolvedTargetId);
        if (avoidBoxes && avoidBoxes.length > 0) {
          effectiveT = softFaceAvoidT(
            port as Exclude<CardinalPort, "center">,
            b,
            avoidBoxes,
            softAvoid.clearance
          );
        }
      }
    }

    if (port === "left" || port === "right") {
      // Guardrail #3: Preserve Pass-2 solved Y instead of snapping to height / 2
      const y =
        axial?.y !== undefined && effectiveT === undefined
          ? clamp(axial.y, b.y, b.y + b.height)
          : b.y + b.height * (effectiveT ?? 0.5);
      const fallbackX = port === "left" ? b.x : b.x + b.width;
      const x = intersectPolygonHorizontal(reg.polygons, y, port, fallbackX);
      return { point: { x, y }, port };
    }

    // top | bottom
    const x =
      axial?.x !== undefined && effectiveT === undefined
        ? clamp(axial.x, b.x, b.x + b.width)
        : b.x + b.width * (effectiveT ?? 0.5);
    const fallbackY = port === "top" ? b.y : b.y + b.height;
    const y = intersectPolygonVertical(reg.polygons, x, port, fallbackY);
    return { point: { x, y }, port };
  }

  // Target is a routed Path (e.g. lifeline stem)
  const targetPath = routedPaths.get(resolvedTargetId);
  if (targetPath && targetPath.points.length > 0) {
    let pt: Point2D;
    if (endpoint.t !== undefined) {
      pt = pointAndTangentAtFraction(targetPath.points, endpoint.t).point;
    } else if (
      axial?.y !== undefined &&
      targetPath.bounds.height >= targetPath.bounds.width
    ) {
      // Guardrail #3: Clamp attachment Y along vertical target Path
      pt = interpolatePathAtAxis(targetPath.points, "y", axial.y);
    } else if (
      axial?.x !== undefined &&
      targetPath.bounds.width > targetPath.bounds.height
    ) {
      pt = interpolatePathAtAxis(targetPath.points, "x", axial.x);
    } else {
      pt = pointAndTangentAtFraction(targetPath.points, 0.5).point;
    }

    const port: CardinalPort =
      endpoint.port && endpoint.port !== "auto"
        ? endpoint.port
        : Math.abs(oppositeHint.x - pt.x) >= Math.abs(oppositeHint.y - pt.y)
          ? oppositeHint.x >= pt.x
            ? "right"
            : "left"
          : oppositeHint.y >= pt.y
            ? "bottom"
            : "top";

    return { point: pt, port };
  }

  return { point: { x: axial?.x ?? 0, y: axial?.y ?? 0 }, port: "center" };
}

interface FaceSlotAssignment {
  port: Exclude<CardinalPort, "center">;
  t: number;
}

interface FaceSlotCandidate {
  key: string;
  pathId: EntityID;
  role: "start" | "end";
  port: Exclude<CardinalPort, "center">;
  /**
   * M21 §4: sort key for the `[0.2, 0.8]` slot ordering. For a path whose two
   * opposing attachment faces overlap (so the §3 straight-lane widening will
   * re-project it into a shared lane) this is the *resolved straight-lane
   * coordinate*; otherwise it is the opposite endpoint's default cross-axis
   * coordinate. Using the resolved lane keeps non-overlapping lateral fan-ins on
   * the clear outer side of an aligned sibling (`Finding 5`, `PATH_CROSSING`-free).
   */
  sortCrossCoord: number;
  /** M21 §6: the host `Region` this endpoint attaches to and its solved bounds. */
  hostRegionId: EntityID;
  hostBounds: BoundingBox;
  /** M21 §6: the opposite endpoint's resolved target id + bounds (may be a Path). */
  oppositeRegionId: EntityID;
  oppositeBounds: BoundingBox | undefined;
  /** M21 §6: the opposite endpoint's resolved attachment port. */
  oppositePort: CardinalPort;
  /** M21 §6: the opposite endpoint carries an explicit non-`auto` port lock. */
  oppositeExplicit: boolean;
  /** M21 §6: this endpoint carries an explicit non-`auto` port lock (never re-homed). */
  explicitLock: boolean;
}

/** Whether an endpoint's `port` locks a specific face (`"auto"`/unset do not). */
function isExplicitFaceLock(port: PathEndpoint["port"] | undefined): boolean {
  return port !== undefined && port !== "auto";
}

/**
 * M21 §6: the two adjacent cardinal faces a lateral face re-homes onto (or the
 * adjacent lateral faces a vertical face re-homes onto).
 */
function adjacentCardinalFaces(
  face: Exclude<CardinalPort, "center">
): readonly [Exclude<CardinalPort, "center">, Exclude<CardinalPort, "center">] {
  return face === "top" || face === "bottom" ? ["left", "right"] : ["top", "bottom"];
}

/** Deterministic ordering of a shared-face slot group (M21 §4). */
function sortFaceSlotGroup(group: FaceSlotCandidate[]): void {
  group.sort((a, b) => {
    const diff = a.sortCrossCoord - b.sortCrossCoord;
    if (Math.abs(diff) > 1e-6) return diff;
    const idCmp = a.pathId.localeCompare(b.pathId);
    if (idCmp !== 0) return idCmp;
    return a.role === b.role ? 0 : a.role === "start" ? -1 : 1;
  });
}

/** Evenly spreads `N >= 2` slots across `[0.2, 0.8]` (`t = 0.5` when `N = 1`). */
function assignFaceSlots(
  group: readonly FaceSlotCandidate[],
  port: Exclude<CardinalPort, "center">,
  assignments: Map<string, FaceSlotAssignment>
): void {
  const count = group.length;
  group.forEach((cand, index) => {
    assignments.set(cand.key, {
      port,
      t: count === 1 ? 0.5 : 0.2 + (0.6 * index) / (count - 1),
    });
  });
}

/**
 * M21 §6: deterministic `O(1)` bend estimate for a candidate attached on `face`,
 * scoring the *opposite locked port* when known (else the opposite box's best
 * face) — mirrors `selectAutoPort`'s `§5` estimator.
 */
function estimatedCandidateFaceBends(
  cand: FaceSlotCandidate,
  face: Exclude<CardinalPort, "center">
): 0 | 1 | 2 {
  const opp = cand.oppositeBounds;
  if (!opp || opp.width <= 0 || opp.height <= 0) return 2;
  // Score against the opposite endpoint's *resolved* port (the pre-`§5` legacy
  // resolution `computeMultiPortFaceSlots` already uses for grouping); when it is
  // `center` (a routed Path / unconstrained target) fall back to the free best face.
  if (cand.oppositePort === "center") {
    return minBendsAgainstFreeOpposite(face, cand.hostBounds, opp);
  }
  return estimateFacePairBends(face, cand.hostBounds, cand.oppositePort, opp);
}

/** The straight-lane segment a candidate would occupy if its faces overlap on the cross axis. */
function estimateStraightLane(
  cand: FaceSlotCandidate
): [Point2D, Point2D] | undefined {
  const opp = cand.oppositeBounds;
  if (!opp) return undefined;
  const port = cand.port;
  const opposite = cand.oppositePort;
  const horizontalFaces =
    (port === "right" && opposite === "left") || (port === "left" && opposite === "right");
  const verticalFaces =
    (port === "bottom" && opposite === "top") || (port === "top" && opposite === "bottom");
  if (horizontalFaces) {
    const lo = Math.max(cand.hostBounds.y, opp.y);
    const hi = Math.min(
      cand.hostBounds.y + cand.hostBounds.height,
      opp.y + opp.height
    );
    if (lo > hi + 1e-4) return undefined;
    const y = clamp((cand.hostBounds.y + cand.hostBounds.height / 2 + opp.y + opp.height / 2) / 2, lo, hi);
    const xA = port === "right" ? cand.hostBounds.x + cand.hostBounds.width : cand.hostBounds.x;
    const xB = opposite === "left" ? opp.x : opp.x + opp.width;
    return [{ x: xA, y }, { x: xB, y }];
  }
  if (verticalFaces) {
    const lo = Math.max(cand.hostBounds.x, opp.x);
    const hi = Math.min(
      cand.hostBounds.x + cand.hostBounds.width,
      opp.x + opp.width
    );
    if (lo > hi + 1e-4) return undefined;
    const x = clamp((cand.hostBounds.x + cand.hostBounds.width / 2 + opp.x + opp.width / 2) / 2, lo, hi);
    const yA = port === "bottom" ? cand.hostBounds.y + cand.hostBounds.height : cand.hostBounds.y;
    const yB = opposite === "top" ? opp.y : opp.y + opp.height;
    return [{ x, y: yA }, { x, y: yB }];
  }
  return undefined;
}

/** The outward exit stub of a re-homed candidate from `hostBounds` on `face`. */
function estimateOutwardStub(
  hostBounds: BoundingBox,
  face: Exclude<CardinalPort, "center">
): [Point2D, Point2D] {
  const cx = hostBounds.x + hostBounds.width / 2;
  const cy = hostBounds.y + hostBounds.height / 2;
  const len = MIN_ORTHOGONAL_CLEARANCE_PX;
  switch (face) {
    case "left":
      return [{ x: hostBounds.x, y: cy }, { x: hostBounds.x - len, y: cy }];
    case "right":
      return [
        { x: hostBounds.x + hostBounds.width, y: cy },
        { x: hostBounds.x + hostBounds.width + len, y: cy },
      ];
    case "top":
      return [{ x: cx, y: hostBounds.y }, { x: cx, y: hostBounds.y - len }];
    case "bottom":
      return [
        { x: cx, y: hostBounds.y + hostBounds.height },
        { x: cx, y: hostBounds.y + hostBounds.height + len },
      ];
  }
}

/** Orientation of `(a,b,c)` for a general segment-intersection test. */
function orient2d(a: Point2D, b: Point2D, c: Point2D): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** Whether segments `p1q1` and `p2q2` properly intersect (strict crossing, excluding endpoint touches). */
function segmentsProperlyIntersect(
  p1: Point2D,
  q1: Point2D,
  p2: Point2D,
  q2: Point2D
): boolean {
  const o1 = orient2d(p1, q1, p2);
  const o2 = orient2d(p1, q1, q2);
  const o3 = orient2d(p2, q2, p1);
  const o4 = orient2d(p2, q2, q1);
  const oppositeSign = (a: number, b: number): boolean =>
    (a > 0 && b < 0) || (a < 0 && b > 0);
  return oppositeSign(o1, o2) && oppositeSign(o3, o4);
}

/**
 * M21 §6: whether atomically re-homing `eligible` members would make a re-homed
 * exit stub cross a straight sibling's lane (`PATH_CROSSING` guard).
 */
function sharedFaceRehomeIntroducesCrossing(
  group: readonly FaceSlotCandidate[],
  eligible: readonly { cand: FaceSlotCandidate; newFace: Exclude<CardinalPort, "center"> }[]
): boolean {
  const eligibleKeys = new Set(eligible.map((e) => e.cand.key));
  const lanes: [Point2D, Point2D][] = [];
  for (const cand of group) {
    if (eligibleKeys.has(cand.key)) continue;
    if (estimatedCandidateFaceBends(cand, cand.port) !== 0) continue;
    const lane = estimateStraightLane(cand);
    if (lane) lanes.push(lane);
  }
  if (lanes.length === 0) return false;
  for (const e of eligible) {
    const stub = estimateOutwardStub(e.cand.hostBounds, e.newFace);
    for (const lane of lanes) {
      if (segmentsProperlyIntersect(stub[0], stub[1], lane[0], lane[1])) return true;
    }
  }
  return false;
}

/**
 * M21 §6: atomic shared-face auto-group re-homing. For each multi-edge `auto`
 * face group (after M15 bus-group exclusion), re-home every eligible edge whose
 * estimated bends strictly improve on an adjacent lateral/vertical face onto that
 * face **as a whole group**, preserving the base `t` of the members that stay so a
 * straight sibling is never re-spread/broken (`Finding 3`). Explicit `endpoint.port`
 * locks and bus paths are never re-homed; a group is skipped when the re-homed exit
 * stubs would cross a straight sibling's lane (`PATH_CROSSING` guard).
 *
 * Scope (justified deviation): re-homing is applied only to shared **vertical**
 * (`top`/`bottom`) faces whose group carries **>= 2** eligible edges. Lateral
 * (`left`/`right`) shared faces and single-edge faces are already coordinated by
 * `§4` (crossing-aware straight lanes / `[0.2, 0.8]` slot ordering) and `§5`
 * (analytic host-facing auto-port); re-homing them regressed `§1` mounted-port slots
 * (collinear overlap) and `§4` `browse.left` / `domain.top` fan-ins. Keeping the
 * legacy grouping for those faces preserves every already-minimal shared-face choice
 * while the multi-edge vertical case (the `stress-ecommerce-class` `Order.bottom`
 * group) is re-homed atomically.
 */
function applyAtomicSharedFaceRehoming(
  candidatesByFace: ReadonlyMap<string, FaceSlotCandidate[]>,
  assignments: Map<string, FaceSlotAssignment>,
  excludedPathIds: ReadonlySet<EntityID>
): void {
  const faceKeys = [...candidatesByFace.keys()].sort((a, b) => a.localeCompare(b));
  for (const faceKey of faceKeys) {
    const group = candidatesByFace.get(faceKey)!;
    if (group.length < 2) continue;
    const face = group[0]!.port;
    // §6 re-homing is scoped to a shared vertical face (`top`/`bottom`), whose
    // members re-home onto the adjacent lateral faces. Lateral (`left`/`right`)
    // shared faces are already coordinated by §4/§5 (crossing-aware straight lanes
    // + analytic host-facing auto-port) and must stay byte-identical.
    if (face !== "bottom" && face !== "top") continue;
    const adjacent = adjacentCardinalFaces(face);

    const eligible: { cand: FaceSlotCandidate; newFace: Exclude<CardinalPort, "center"> }[] = [];
    for (const cand of group) {
      if (cand.explicitLock || excludedPathIds.has(cand.pathId)) continue;
      const currentBends = estimatedCandidateFaceBends(cand, face);
      if (currentBends === 0) continue;
      let bestFace: Exclude<CardinalPort, "center"> | undefined;
      let bestBends: 0 | 1 | 2 = currentBends;
      for (const candidateFace of adjacent) {
        const bends = estimatedCandidateFaceBends(cand, candidateFace);
        if (bends < bestBends) {
          bestBends = bends;
          bestFace = candidateFace;
        }
      }
      if (!bestFace || !cand.oppositeBounds) continue;

      // Outward half-plane guard: the target must lie in the new face's outward
      // half-plane, so the route never wraps around the host and crosses the
      // group's forward lanes.
      const n = faceNormal(bestFace);
      const hcx = cand.hostBounds.x + cand.hostBounds.width / 2;
      const hcy = cand.hostBounds.y + cand.hostBounds.height / 2;
      const ocx = cand.oppositeBounds.x + cand.oppositeBounds.width / 2;
      const ocy = cand.oppositeBounds.y + cand.oppositeBounds.height / 2;
      if (n.x * (ocx - hcx) + n.y * (ocy - hcy) <= 1e-6) continue;

      // Never join an existing group on the target face (which would re-spread
      // and destabilize its members).
      const newFaceKey = `${cand.hostRegionId}::${bestFace}`;
      if (newFaceKey !== faceKey && candidatesByFace.has(newFaceKey)) continue;

      eligible.push({ cand, newFace: bestFace });
    }
    if (eligible.length === 0) continue;
    if (eligible.length < 2) continue; // a single edge stays on §4/§5's crossing-aware slot behaviour
    if (sharedFaceRehomeIntroducesCrossing(group, eligible)) continue;

    const byNewFace = new Map<Exclude<CardinalPort, "center">, FaceSlotCandidate[]>();
    for (const e of eligible) {
      const list = byNewFace.get(e.newFace) ?? [];
      list.push(e.cand);
      byNewFace.set(e.newFace, list);
    }
    for (const [newFace, list] of [...byNewFace.entries()].sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      sortFaceSlotGroup(list);
      assignFaceSlots(list, newFace, assignments);
    }
  }
}

function getPreliminaryTargetHintPoint(
  targetId: EntityID,
  axial: { x?: number; y?: number } | undefined,
  sceneGraph: UniversalDiagramSceneGraph,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  emptyPaths: ReadonlyMap<EntityID, RoutedPathResult>,
  explicitPort?: CardinalPort,
  depth = 0
): Point2D {
  if (pass3Regions.has(targetId) || depth > 3) {
    return getTargetHintPoint(targetId, axial, pass3Regions, emptyPaths, explicitPort);
  }
  const refPath = sceneGraph.entities.paths[targetId];
  if (refPath) {
    const sId = resolveEndpointTargetId(
      refPath.start,
      sceneGraph,
      pass3Regions,
      emptyPaths
    );
    const eId = resolveEndpointTargetId(
      refPath.end,
      sceneGraph,
      pass3Regions,
      emptyPaths
    );
    const sPt = getPreliminaryTargetHintPoint(
      sId,
      undefined,
      sceneGraph,
      pass3Regions,
      emptyPaths,
      undefined,
      depth + 1
    );
    const ePt = getPreliminaryTargetHintPoint(
      eId,
      undefined,
      sceneGraph,
      pass3Regions,
      emptyPaths,
      undefined,
      depth + 1
    );
    const minX = Math.min(sPt.x, ePt.x);
    const maxX = Math.max(sPt.x, ePt.x);
    const minY = Math.min(sPt.y, ePt.y);
    const maxY = Math.max(sPt.y, ePt.y);
    return {
      x: axial?.x !== undefined ? clamp(axial.x, minX, maxX) : (sPt.x + ePt.x) / 2,
      y: axial?.y !== undefined ? clamp(axial.y, minY, maxY) : (sPt.y + ePt.y) / 2,
    };
  }
  return { x: axial?.x ?? 0, y: axial?.y ?? 0 };
}

/**
 * M21 §4: the cross-axis coordinate the §3 straight-lane widening will re-project an
 * opposing cardinal pair onto — the clamped midpoint of the two attachment faces'
 * cross-axis overlap. Returns `undefined` when the pair is not eligible (polar field,
 * Pass-2 axial lock on the cross axis, non-opposing faces, disjoint faces, or a missing
 * `Region` geometry), so the slot ordering falls back to the opposite endpoint's default
 * cross coordinate.
 */
function computeAlignedLaneCrossCoord(
  path: Path,
  startTargetId: EntityID,
  endTargetId: EntityID,
  startInitial: { point: Point2D; port: CardinalPort },
  endInitial: { point: Point2D; port: CardinalPort },
  axial: { x?: number; y?: number } | undefined,
  sceneGraph: UniversalDiagramSceneGraph,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>
): number | undefined {
  if (sceneGraph.entities.fields[path.fieldId]?.mode === "polar") return undefined;
  const startReg = pass3Regions.get(startTargetId);
  const endReg = pass3Regions.get(endTargetId);
  if (!startReg || !endReg) return undefined;

  const sp = startInitial.port;
  const ep = endInitial.port;
  const opposingHorizontal =
    (sp === "right" && ep === "left") || (sp === "left" && ep === "right");
  const opposingVertical =
    (sp === "bottom" && ep === "top") || (sp === "top" && ep === "bottom");

  if (opposingHorizontal && axial?.y === undefined) {
    const lo = Math.max(startReg.bounds.y, endReg.bounds.y);
    const hi = Math.min(
      startReg.bounds.y + startReg.bounds.height,
      endReg.bounds.y + endReg.bounds.height
    );
    if (lo > hi + 1e-4) return undefined;
    return clamp(
      (startInitial.point.y + endInitial.point.y) / 2,
      lo,
      Math.max(lo, hi)
    );
  }
  if (opposingVertical && axial?.x === undefined) {
    const lo = Math.max(startReg.bounds.x, endReg.bounds.x);
    const hi = Math.min(
      startReg.bounds.x + startReg.bounds.width,
      endReg.bounds.x + endReg.bounds.width
    );
    if (lo > hi + 1e-4) return undefined;
    return clamp(
      (startInitial.point.x + endInitial.point.x) / 2,
      lo,
      Math.max(lo, hi)
    );
  }
  return undefined;
}

/**
 * Pre-groups eligible Path endpoints sharing a `(regionId, port)` cardinal face
 * (`top`, `bottom`, `left`, `right`) and distributes N >= 2 slots evenly across `[0.2, 0.8]`
 * sorted by each path's resolved straight-lane cross coordinate (M21 §4).
 *
 * Guardrail: Endpoints with an explicit `endpoint.t` or a Pass-2 `pathAxialCoords`
 * lock on the face's cross-axis are left untouched.
 *
 * M21 §6: after this base spread (and after M15 `computeSharedTrunkGroups` excludes
 * bus groups), `applyAtomicSharedFaceRehoming` re-homes a multi-edge `"auto"`
 * **vertical** (`top`/`bottom`) face group atomically onto its adjacent lateral
 * faces when that strictly reduces the group's estimated bends.
 */
function computeMultiPortFaceSlots(
  orderedPaths: readonly Path[],
  sceneGraph: UniversalDiagramSceneGraph,
  pass2: Pass2State,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  excludedStartPathIds: ReadonlySet<EntityID> = new Set()
): Map<string, FaceSlotAssignment> {
  const emptyPaths = new Map<EntityID, RoutedPathResult>();
  const candidatesByFace = new Map<string, FaceSlotCandidate[]>();
  const assignments = new Map<string, FaceSlotAssignment>();

  for (const path of orderedPaths) {
    const startTargetId = resolveEndpointTargetId(
      path.start,
      sceneGraph,
      pass3Regions,
      emptyPaths
    );
    const endTargetId = resolveEndpointTargetId(
      path.end,
      sceneGraph,
      pass3Regions,
      emptyPaths
    );

    if (path.curveType === "orthogonal" && startTargetId === endTargetId) {
      continue;
    }

    const axial = pass2.pathAxialCoords.get(path.id);
    const startHint = getPreliminaryTargetHintPoint(
      startTargetId,
      axial,
      sceneGraph,
      pass3Regions,
      emptyPaths,
      path.start.port === "auto" ? undefined : path.start.port
    );
    const endHint = getPreliminaryTargetHintPoint(
      endTargetId,
      axial,
      sceneGraph,
      pass3Regions,
      emptyPaths,
      path.end.port === "auto" ? undefined : path.end.port
    );

    const startInitial = resolveEndpointPointAndPort(
      path.start,
      startTargetId,
      endHint,
      axial,
      pass3Regions,
      emptyPaths
    );
    const endInitial = resolveEndpointPointAndPort(
      path.end,
      endTargetId,
      startInitial.point,
      axial,
      pass3Regions,
      emptyPaths
    );

    // M21 §4: the §3 straight-lane widening re-projects an opposing cardinal pair
    // into the clamped midpoint of their faces' cross-axis overlap. Compute that
    // resolved lane coordinate once per path and use it as the slot sort key, so a
    // shared-face sibling is ordered against where an aligned path actually lands
    // (its lane) rather than its raw box-centroid attachment.
    const alignedCrossCoord = computeAlignedLaneCrossCoord(
      path,
      startTargetId,
      endTargetId,
      startInitial,
      endInitial,
      axial,
      sceneGraph,
      pass3Regions
    );

    if (
      pass3Regions.has(startTargetId) &&
      startInitial.port !== "center" &&
      path.start.t === undefined &&
      !isDiamondRegion(sceneGraph, startTargetId) &&
      !excludedStartPathIds.has(path.id)
    ) {
      const isHorizontalFace =
        startInitial.port === "left" || startInitial.port === "right";
      const hasAxialCrossLock = isHorizontalFace
        ? axial?.y !== undefined
        : axial?.x !== undefined;
      if (!hasAxialCrossLock) {
        const faceKey = `${startTargetId}::${startInitial.port}`;
        const list = candidatesByFace.get(faceKey) ?? [];
        list.push({
          key: `${path.id}:start`,
          pathId: path.id,
          role: "start",
          port: startInitial.port,
          sortCrossCoord:
            alignedCrossCoord ??
            (isHorizontalFace ? endInitial.point.y : endInitial.point.x),
          hostRegionId: startTargetId,
          hostBounds: pass3Regions.get(startTargetId)!.bounds,
          oppositeRegionId: endTargetId,
          oppositeBounds: pass3Regions.get(endTargetId)?.bounds,
          oppositePort: endInitial.port,
          oppositeExplicit: isExplicitFaceLock(path.end.port),
          explicitLock: isExplicitFaceLock(path.start.port),
        });
        candidatesByFace.set(faceKey, list);
      }
    }

    if (
      pass3Regions.has(endTargetId) &&
      endInitial.port !== "center" &&
      path.end.t === undefined &&
      !isDiamondRegion(sceneGraph, endTargetId)
    ) {
      const isHorizontalFace =
        endInitial.port === "left" || endInitial.port === "right";
      const hasAxialCrossLock = isHorizontalFace
        ? axial?.y !== undefined
        : axial?.x !== undefined;
      if (!hasAxialCrossLock) {
        const faceKey = `${endTargetId}::${endInitial.port}`;
        const list = candidatesByFace.get(faceKey) ?? [];
        list.push({
          key: `${path.id}:end`,
          pathId: path.id,
          role: "end",
          port: endInitial.port,
          sortCrossCoord:
            alignedCrossCoord ??
            (isHorizontalFace ? startInitial.point.y : startInitial.point.x),
          hostRegionId: endTargetId,
          hostBounds: pass3Regions.get(endTargetId)!.bounds,
          oppositeRegionId: startTargetId,
          oppositeBounds: pass3Regions.get(startTargetId)?.bounds,
          oppositePort: startInitial.port,
          oppositeExplicit: isExplicitFaceLock(path.start.port),
          explicitLock: isExplicitFaceLock(path.end.port),
        });
        candidatesByFace.set(faceKey, list);
      }
    }
  }

  // Base `[0.2, 0.8]` shared-face slot spreading (M21 §4).
  for (const group of candidatesByFace.values()) {
    if (group.length < 2) continue;
    sortFaceSlotGroup(group);
    assignFaceSlots(group, group[0]!.port, assignments);
  }

  // M21 §6: atomically re-home multi-edge `auto` faces that reduce their group's
  // total estimated bends, preserving explicit locks, bus groups and straight
  // siblings (the members that stay keep their base `t`).
  applyAtomicSharedFaceRehoming(candidatesByFace, assignments, excludedStartPathIds);

  return assignments;
}

function collectEntityFieldLineage(
  entityId: EntityID,
  sceneGraph: UniversalDiagramSceneGraph
): Set<EntityID> {
  const lineage = new Set<EntityID>();
  const reg = sceneGraph.entities.regions[entityId];
  const p = sceneGraph.entities.paths[entityId];
  const g = sceneGraph.entities.glyphs[entityId];

  let fieldId: EntityID | undefined = reg?.fieldId ?? p?.fieldId ?? g?.fieldId;
  while (fieldId) {
    if (lineage.has(fieldId)) break;
    lineage.add(fieldId);
    const f: Field | undefined = sceneGraph.entities.fields[fieldId];
    if (!f || !f.parentRegionId) break;
    fieldId = sceneGraph.entities.regions[f.parentRegionId]?.fieldId;
  }
  return lineage;
}

function pointStrictlyInsideBox(
  pt: Point2D,
  box: BoundingBox,
  eps = 0.5
): boolean {
  return (
    pt.x > box.x + eps &&
    pt.x < box.x + box.width - eps &&
    pt.y > box.y + eps &&
    pt.y < box.y + box.height - eps
  );
}

/**
 * Every `Region`/`Path` `EntityID` referenced as a `Path` endpoint target. Used to
 * distinguish connectable mounted sub-Regions (ports/pins) from purely decorative
 * tabs that carry no connector.
 */
export function collectPathTargetEntityIds(
  sceneGraph: UniversalDiagramSceneGraph
): Set<EntityID> {
  const ids = new Set<EntityID>();
  for (const path of Object.values(sceneGraph.entities.paths)) {
    for (const id of path.start.targetIds) ids.add(id);
    for (const id of path.end.targetIds) ids.add(id);
  }
  return ids;
}

/** Tolerance for a contained `Region` counting as flush with its host border. */
const FLUSH_BORDER_EPS = 1;

/** Whether `child` touches (or exceeds) any edge of its `parent`'s bounding box. */
function isBorderFlush(
  parent: BoundingBox,
  child: BoundingBox,
  eps = FLUSH_BORDER_EPS
): boolean {
  return (
    child.x <= parent.x + eps ||
    child.y <= parent.y + eps ||
    child.x + child.width >= parent.x + parent.width - eps ||
    child.y + child.height >= parent.y + parent.height - eps
  );
}

/**
 * Collects `Region` IDs that are structurally "owned" by a routed Path's resolved
 * targets and therefore must NOT act as external obstacles, label obstacles, or
 * border segments:
 *   - transitive non-free `ContainConstraint` child `Region` descendants that are
 *     **flush with their host's border** (interior compartments of a compartmented
 *     node — their 10px inflation otherwise spills outside the host face), and
 *   - decorative (un-targeted) `MountConstraint` sub-regions of those owners
 *     (ports/tabs that carry no connector, which straddle the border by design).
 *
 * Inset descendants that sit strictly inside their host (e.g. badges) are kept as
 * obstacles so connectors still avoid them. Connectable mounted sub-Regions
 * (targeted by some `Path`) are likewise kept. Shared by routing
 * (`collectObstaclesForPath` / `collectLabelObstacles`) and `diagnostics.ts`.
 */
export function collectOwnedDescendantRegionIds(
  sceneGraph: UniversalDiagramSceneGraph,
  ownTargetIds: ReadonlySet<EntityID>,
  pathTargetIds: ReadonlySet<EntityID>,
  regionBounds: ReadonlyMap<EntityID, { bounds: BoundingBox }>
): Set<EntityID> {
  const containChildren = new Map<EntityID, EntityID[]>();
  const decorativeMountChildren = new Map<EntityID, EntityID[]>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type === "contain") {
      if (cst.layout === "free") continue;
      const list = containChildren.get(cst.parentRegionId) ?? [];
      for (const cid of cst.childIds) {
        if (sceneGraph.entities.regions[cid]) list.push(cid);
      }
      containChildren.set(cst.parentRegionId, list);
    } else if (cst.type === "mount") {
      if (!sceneGraph.entities.regions[cst.entityId]) continue;
      if (pathTargetIds.has(cst.entityId)) continue;
      const list = decorativeMountChildren.get(cst.parentRegionId) ?? [];
      list.push(cst.entityId);
      decorativeMountChildren.set(cst.parentRegionId, list);
    }
  }

  const owned = new Set<EntityID>();
  const queue: EntityID[] = [...ownTargetIds];
  const seen = new Set<EntityID>(queue);
  while (queue.length > 0) {
    const cursor = queue.shift()!;
    const parentBox = regionBounds.get(cursor)?.bounds;
    for (const childId of containChildren.get(cursor) ?? []) {
      if (seen.has(childId)) continue;
      const childBox = regionBounds.get(childId)?.bounds;
      // Only border-flush compartments spill their inflation outside the host.
      if (!parentBox || !childBox || !isBorderFlush(parentBox, childBox)) {
        continue;
      }
      seen.add(childId);
      owned.add(childId);
      queue.push(childId);
    }
    for (const mountId of decorativeMountChildren.get(cursor) ?? []) {
      if (seen.has(mountId)) continue;
      seen.add(mountId);
      owned.add(mountId);
      queue.push(mountId);
    }
  }
  return owned;
}

/**
 * §Iteration-1: bounding boxes of node label Glyphs keyed by their owning Region
 * (via `ContainConstraint`). A connector must not be drawn through another node's
 * label even when that Region is excluded as a routing obstacle (a permeable
 * container, a free wrapper, or a Region containing the path endpoint — e.g. a
 * container the path enters to reach a nested child). Shared by routing and
 * `diagnostics.ts`.
 */
export function collectRegionLabelGlyphBoxes(
  sceneGraph: UniversalDiagramSceneGraph,
  glyphBounds: ReadonlyMap<EntityID, BoundingBox>
): Map<EntityID, BoundingBox[]> {
  const byRegion = new Map<EntityID, BoundingBox[]>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "contain") continue;
    for (const cid of cst.childIds) {
      const box = glyphBounds.get(cid);
      if (!box || box.width <= 0 || box.height <= 0) continue;
      const list = byRegion.get(cst.parentRegionId) ?? [];
      list.push(box);
      byRegion.set(cst.parentRegionId, list);
    }
  }
  return byRegion;
}

function collectObstaclesForPath(
  startTargetId: EntityID,
  endTargetId: EntityID,
  startPt: Point2D,
  endPt: Point2D,
  sceneGraph: UniversalDiagramSceneGraph,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  freeWrapperIds: ReadonlySet<EntityID>,
  stretchRegionIds: ReadonlySet<EntityID>,
  childFieldsByRegion: ReadonlyMap<EntityID, Field[]>,
  ownExcludedRegionIds: ReadonlySet<EntityID> = new Set()
): BoundingBox[] {
  const startLineage = collectEntityFieldLineage(startTargetId, sceneGraph);
  const endLineage = collectEntityFieldLineage(endTargetId, sceneGraph);
  const obstacles: BoundingBox[] = [];

  // M21 §1: an external connector into a mounted port must route around its host body
  // even when the host is a `free` wrapper or geometrically contains the outward
  // endpoint (a port straddles the host border). Internal targets — strictly inside
  // the host or a `ContainConstraint`/nested-`Field` descendant — keep the existing
  // permeable-host behaviour so composite `part -> port` wiring is unchanged.
  const externalMountHostIds = new Set<EntityID>();
  for (const [ownId, oppositeId] of [
    [startTargetId, endTargetId],
    [endTargetId, startTargetId],
  ] as const) {
    for (const cst of sceneGraph.operators.constraints) {
      if (cst.type !== "mount" || cst.entityId !== ownId) continue;
      if (
        isInternalMountTarget(sceneGraph, oppositeId, cst.parentRegionId, pass3Regions)
      ) {
        continue;
      }
      externalMountHostIds.add(cst.parentRegionId);
    }
  }

  for (const regionId of Object.keys(sceneGraph.entities.regions).sort()) {
    if (regionId === startTargetId || regionId === endTargetId) continue;
    // §0: interior compartments / decorative tabs owned by the target node are part
    // of its own body and must not inflate past its face as external obstacles.
    if (ownExcludedRegionIds.has(regionId)) continue;

    const geom = pass3Regions.get(regionId);
    if (!geom || geom.bounds.width <= 0 || geom.bounds.height <= 0) continue;

    // M21 §1: keep an external mounted-port host opaque regardless of `free`
    // wrapper / endpoint-inside exclusions below.
    if (externalMountHostIds.has(regionId)) {
      obstacles.push(geom.bounds);
      continue;
    }

    const childFields = childFieldsByRegion.get(regionId) ?? [];

    if (childFields.length > 0) {
      const hasStrictChildField = childFields.some(
        (cf) => cf.collisionPolicy === "strict"
      );
      if (!hasStrictChildField) {
        // Permeable Field container: external & cross-boundary Paths may traverse its border
        continue;
      }
      // Strict Field container: opaque obstacle UNLESS an endpoint lives inside one of its child Fields
      const endpointInside = childFields.some(
        (cf) => startLineage.has(cf.id) || endLineage.has(cf.id)
      );
      if (endpointInside) {
        continue;
      }
      obstacles.push(geom.bounds);
      continue;
    }

    // Exclude spatial group wrappers & background stretch swimlane bands
    if (freeWrapperIds.has(regionId) || stretchRegionIds.has(regionId)) {
      continue;
    }

    // Exclude enclosing parent regions that already contain startPt or endPt
    if (
      pointStrictlyInsideBox(startPt, geom.bounds) ||
      pointStrictlyInsideBox(endPt, geom.bounds)
    ) {
      continue;
    }

    obstacles.push(geom.bounds);
  }

  return obstacles;
}

/**
 * Thin AABB keep-out boxes around every already-routed connector segment.
 * Used to make satellite callouts (`connector.async`) avoid crossing the ring
 * arcs / other callouts placed before them.
 */
function routedPathSegmentObstacles(
  routedPaths: ReadonlyMap<EntityID, RoutedPathResult>,
  pad: number
): BoundingBox[] {
  const boxes: BoundingBox[] = [];
  for (const rp of routedPaths.values()) {
    const pts = rp.points;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      const minX = Math.min(a.x, b.x) - pad;
      const minY = Math.min(a.y, b.y) - pad;
      const maxX = Math.max(a.x, b.x) + pad;
      const maxY = Math.max(a.y, b.y) + pad;
      boxes.push({ x: minX, y: minY, width: maxX - minX, height: maxY - minY });
    }
  }
  return boxes;
}

export function segmentIntersectsBoxInterior(
  p0: Point2D,
  p1: Point2D,
  box: BoundingBox,
  eps = 0.05
): boolean {
  const bx0 = box.x + eps;
  const by0 = box.y + eps;
  const bx1 = box.x + box.width - eps;
  const by1 = box.y + box.height - eps;
  if (bx1 <= bx0 || by1 <= by0) return false;

  // Axis-aligned horizontal segment
  if (Math.abs(p0.y - p1.y) <= 1e-4) {
    const y = p0.y;
    if (y <= by0 || y >= by1) return false;
    const minX = Math.min(p0.x, p1.x);
    const maxX = Math.max(p0.x, p1.x);
    return maxX > bx0 && minX < bx1;
  }

  // Axis-aligned vertical segment
  if (Math.abs(p0.x - p1.x) <= 1e-4) {
    const x = p0.x;
    if (x <= bx0 || x >= bx1) return false;
    const minY = Math.min(p0.y, p1.y);
    const maxY = Math.max(p0.y, p1.y);
    return maxY > by0 && minY < by1;
  }

  // General Liang-Barsky clipping check
  let t0 = 0;
  let t1 = 1;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const p = [-dx, dx, -dy, dy];
  const q = [p0.x - bx0, bx1 - p0.x, p0.y - by0, by1 - p0.y];

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]!) <= 1e-8) {
      if (q[i]! <= 0) return false;
    } else {
      const r = q[i]! / p[i]!;
      if (p[i]! < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 < t1;
}

function portUnitVector(port: CardinalPort): Point2D {
  switch (port) {
    case "left":
      return { x: -1, y: 0 };
    case "right":
      return { x: 1, y: 0 };
    case "top":
      return { x: 0, y: -1 };
    case "bottom":
      return { x: 0, y: 1 };
    case "center":
      return { x: 0, y: 0 };
  }
}

function computeSafeStubPoint(
  origin: Point2D,
  port: CardinalPort,
  obstacles: readonly BoundingBox[],
  desiredLen = 16,
  borderObstacles: readonly BoundingBox[] = obstacles
): Point2D {
  const dir = portUnitVector(port);
  if (dir.x === 0 && dir.y === 0) return { ...origin };

  // Reject a candidate that is strictly inside an obstacle, cuts through its
  // interior, OR lands within `ROUTE_BORDER_EPS` of a `Region` border perpendicular
  // to the stub direction (where the post-stub run would travel flush along it).
  const blockedAt = (candidate: Point2D): boolean =>
    obstacles.some(
      (obs) =>
        pointStrictlyInsideBox(candidate, obs, 0.1) ||
        segmentIntersectsBoxInterior(origin, candidate, obs, 0.1)
    ) ||
    borderObstacles.some((obs) =>
      pointOnPerpendicularObstacleBorder(candidate, dir, obs, ROUTE_BORDER_EPS)
    );

  let len = desiredLen;
  while (len >= 4) {
    const candidate = { x: origin.x + dir.x * len, y: origin.y + dir.y * len };
    if (!blockedAt(candidate)) return candidate;
    len -= 4;
  }
  // No room for a clear stub: keep the minimal 4px exit.
  return { x: origin.x + dir.x * 4, y: origin.y + dir.y * 4 };
}

/**
 * Caps a stub length so it never reaches (or crosses) the opposite endpoint's
 * Region: the stub consumes at most half of the available gap along its port
 * direction, so a `48px` desired clearance degrades gracefully in tight layouts
 * (Milestone-13 §4b). Returns `desiredLen` when the opposite Region is not ahead.
 */
function capStubToOppositeRegion(
  origin: Point2D,
  port: CardinalPort,
  opposite: BoundingBox | undefined,
  desiredLen: number
): number {
  if (!opposite) return desiredLen;
  const dir = portUnitVector(port);
  let available = Number.POSITIVE_INFINITY;
  if (dir.x > 0) available = opposite.x - origin.x;
  else if (dir.x < 0) available = origin.x - (opposite.x + opposite.width);
  else if (dir.y > 0) available = opposite.y - origin.y;
  else if (dir.y < 0) available = origin.y - (opposite.y + opposite.height);
  if (!Number.isFinite(available) || available <= 0) return desiredLen;
  return Math.max(4, Math.min(desiredLen, available / 2));
}

function uniqueSortedNumbers(values: readonly number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const v of sorted) {
    if (out.length === 0 || Math.abs(v - out[out.length - 1]!) > 0.05) {
      out.push(v);
    }
  }
  return out;
}

function findCoordIndex(coords: readonly number[], target: number): number {
  let bestIdx = 0;
  let bestDist = Math.abs((coords[0] ?? 0) - target);
  for (let i = 1; i < coords.length; i++) {
    const d = Math.abs(coords[i]! - target);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function portExitDir(port: CardinalPort): number {
  switch (port) {
    case "right":
      return 1;
    case "left":
      return 2;
    case "bottom":
      return 3;
    case "top":
      return 4;
    case "center":
      return 0;
  }
}

function portApproachDir(port: CardinalPort): number {
  switch (port) {
    case "left":
      return 1;
    case "right":
      return 2;
    case "top":
      return 3;
    case "bottom":
      return 4;
    case "center":
      return 0;
  }
}

/**
 * Deterministic H/V channel A* search between `startStub` and `endStub`.
 *
 * `borderObstacles` (defaults to `rawObstacles`) is the set of `Region` borders the
 * `SEGMENT_ON_BORDER` detector checks: grid candidates that land on one of its edges
 * are nudged clear, and any intermediate segment running collinear with one is
 * rejected, so A* never emits a border-coincident lane.
 */
function runOrthogonalChannelAStar(
  startStub: Point2D,
  endStub: Point2D,
  startPort: CardinalPort,
  endPort: CardinalPort,
  inflatedObstacles: readonly BoundingBox[],
  rawObstacles: readonly BoundingBox[],
  allowSoftInflation: boolean,
  borderObstacles: readonly BoundingBox[] = rawObstacles
): Point2D[] | null {
  const activeObstacles = allowSoftInflation ? rawObstacles : inflatedObstacles;

  const xCandidates: number[] = [
    startStub.x,
    endStub.x,
    (startStub.x + endStub.x) / 2,
  ];
  const yCandidates: number[] = [
    startStub.y,
    endStub.y,
    (startStub.y + endStub.y) / 2,
  ];

  let minObsX = Math.min(startStub.x, endStub.x);
  let maxObsX = Math.max(startStub.x, endStub.x);
  let minObsY = Math.min(startStub.y, endStub.y);
  let maxObsY = Math.max(startStub.y, endStub.y);

  for (const obs of inflatedObstacles) {
    for (const v of [obs.x, obs.x + obs.width]) {
      xCandidates.push(
        coordOnObstacleBorder(v, borderObstacles, "x", ROUTE_BORDER_EPS)
          ? v + (v <= obs.x + obs.width / 2 ? -1 : 1) * (ROUTE_BORDER_EPS + 1)
          : v
      );
    }
    for (const v of [obs.y, obs.y + obs.height]) {
      yCandidates.push(
        coordOnObstacleBorder(v, borderObstacles, "y", ROUTE_BORDER_EPS)
          ? v + (v <= obs.y + obs.height / 2 ? -1 : 1) * (ROUTE_BORDER_EPS + 1)
          : v
      );
    }
    if (obs.x < minObsX) minObsX = obs.x;
    if (obs.x + obs.width > maxObsX) maxObsX = obs.x + obs.width;
    if (obs.y < minObsY) minObsY = obs.y;
    if (obs.y + obs.height > maxObsY) maxObsY = obs.y + obs.height;
  }

  // Outer escape channels guarantee detours around perimeter obstacles
  xCandidates.push(
    minObsX - MIN_ORTHOGONAL_CLEARANCE_PX,
    maxObsX + MIN_ORTHOGONAL_CLEARANCE_PX
  );
  yCandidates.push(
    minObsY - MIN_ORTHOGONAL_CLEARANCE_PX,
    maxObsY + MIN_ORTHOGONAL_CLEARANCE_PX
  );

  const baseXs = uniqueSortedNumbers(xCandidates);
  const baseYs = uniqueSortedNumbers(yCandidates);

  // Add mid-channel lines between adjacent grid coordinates for centered corridor routing
  const xsWithMids = [...baseXs];
  for (let i = 0; i + 1 < baseXs.length; i++) {
    if (baseXs[i + 1]! - baseXs[i]! > 12) {
      xsWithMids.push((baseXs[i]! + baseXs[i + 1]!) / 2);
    }
  }
  const ysWithMids = [...baseYs];
  for (let i = 0; i + 1 < baseYs.length; i++) {
    if (baseYs[i + 1]! - baseYs[i]! > 12) {
      ysWithMids.push((baseYs[i]! + baseYs[i + 1]!) / 2);
    }
  }

  const xs = uniqueSortedNumbers(xsWithMids);
  const ys = uniqueSortedNumbers(ysWithMids);
  const W = xs.length;
  const H = ys.length;
  const DIRS = 5; // 0=start, 1=E, 2=W, 3=S, 4=N

  const startXi = findCoordIndex(xs, startStub.x);
  const startYi = findCoordIndex(ys, startStub.y);
  const endXi = findCoordIndex(xs, endStub.x);
  const endYi = findCoordIndex(ys, endStub.y);

  const stateId = (xi: number, yi: number, dir: number): number =>
    (yi * W + xi) * DIRS + dir;

  const totalStates = W * H * DIRS;
  const gScore = new Float64Array(totalStates).fill(Number.POSITIVE_INFINITY);
  const closed = new Uint8Array(totalStates);
  const parentState = new Int32Array(totalStates).fill(-1);

  interface QueueItem {
    state: number;
    xi: number;
    yi: number;
    dir: number;
    f: number;
    g: number;
  }

  const openHeap: QueueItem[] = [];

  const compareItems = (a: QueueItem, b: QueueItem): number =>
    a.f - b.f || a.g - b.g || a.yi - b.yi || a.xi - b.xi || a.dir - b.dir;

  const heapPush = (item: QueueItem): void => {
    openHeap.push(item);
    let idx = openHeap.length - 1;
    while (idx > 0) {
      const pIdx = (idx - 1) >> 1;
      if (compareItems(openHeap[idx]!, openHeap[pIdx]!) < 0) {
        const tmp = openHeap[idx]!;
        openHeap[idx] = openHeap[pIdx]!;
        openHeap[pIdx] = tmp;
        idx = pIdx;
      } else {
        break;
      }
    }
  };

  const heapPop = (): QueueItem | undefined => {
    if (openHeap.length === 0) return undefined;
    const top = openHeap[0]!;
    const last = openHeap.pop()!;
    if (openHeap.length > 0) {
      openHeap[0] = last;
      let idx = 0;
      const len = openHeap.length;
      while (true) {
        const left = idx * 2 + 1;
        const right = left + 1;
        let smallest = idx;
        if (left < len && compareItems(openHeap[left]!, openHeap[smallest]!) < 0) {
          smallest = left;
        }
        if (
          right < len &&
          compareItems(openHeap[right]!, openHeap[smallest]!) < 0
        ) {
          smallest = right;
        }
        if (smallest !== idx) {
          const tmp = openHeap[idx]!;
          openHeap[idx] = openHeap[smallest]!;
          openHeap[smallest] = tmp;
          idx = smallest;
        } else {
          break;
        }
      }
    }
    return top;
  };

  const heuristic = (xi: number, yi: number): number =>
    Math.abs(xs[xi]! - xs[endXi]!) + Math.abs(ys[yi]! - ys[endYi]!);

  const startDir = portExitDir(startPort);
  const endApproachDir = portApproachDir(endPort);
  const initialState = stateId(startXi, startYi, startDir);
  gScore[initialState] = 0;
  heapPush({
    state: initialState,
    xi: startXi,
    yi: startYi,
    dir: startDir,
    f: heuristic(startXi, startYi),
    g: 0,
  });

  const deltas: ReadonlyArray<{ dx: number; dy: number; dir: number }> = [
    { dx: 1, dy: 0, dir: 1 },
    { dx: -1, dy: 0, dir: 2 },
    { dx: 0, dy: 1, dir: 3 },
    { dx: 0, dy: -1, dir: 4 },
  ];

  let goalState = -1;

  while (openHeap.length > 0) {
    const cur = heapPop()!;
    if (closed[cur.state]) continue;
    closed[cur.state] = 1;

    if (cur.xi === endXi && cur.yi === endYi) {
      goalState = cur.state;
      break;
    }

    const p0 = { x: xs[cur.xi]!, y: ys[cur.yi]! };

    for (const step of deltas) {
      const nxi = cur.xi + step.dx;
      const nyi = cur.yi + step.dy;
      if (nxi < 0 || nxi >= W || nyi < 0 || nyi >= H) continue;

      const nextState = stateId(nxi, nyi, step.dir);
      if (closed[nextState]) continue;

      const p1 = { x: xs[nxi]!, y: ys[nyi]! };
      let blocked = false;
      for (const obs of activeObstacles) {
        if (segmentIntersectsBoxInterior(p0, p1, obs)) {
          blocked = true;
          break;
        }
      }
      // §2: never emit an intermediate segment collinear with a `Region` border
      // (`SEGMENT_ON_BORDER`) even when the border itself is not "interior".
      if (
        !blocked &&
        segmentRunsCollinearWithObstacleBorder(
          p0,
          p1,
          borderObstacles,
          ROUTE_BORDER_EPS
        )
      ) {
        blocked = true;
      }
      if (blocked) continue;

      const dist = Math.abs(p1.x - p0.x) + Math.abs(p1.y - p0.y);
      const bendPenalty = cur.dir !== 0 && cur.dir !== step.dir ? 24 : 0;
      const goalExitPenalty =
        nxi === endXi &&
        nyi === endYi &&
        endApproachDir !== 0 &&
        step.dir !== endApproachDir
          ? 24
          : 0;
      const tentativeG = cur.g + dist + bendPenalty + goalExitPenalty;

      if (tentativeG + 1e-6 < gScore[nextState]!) {
        gScore[nextState] = tentativeG;
        parentState[nextState] = cur.state;
        heapPush({
          state: nextState,
          xi: nxi,
          yi: nyi,
          dir: step.dir,
          f: tentativeG + heuristic(nxi, nyi),
          g: tentativeG,
        });
      }
    }
  }

  if (goalState === -1) return null;

  const revPoints: Point2D[] = [];
  let st = goalState;
  while (st !== -1) {
    const cell = Math.floor(st / DIRS);
    const xi = cell % W;
    const yi = Math.floor(cell / W);
    revPoints.push({ x: xs[xi]!, y: ys[yi]! });
    st = parentState[st]!;
  }
  revPoints.reverse();
  return revPoints;
}

interface PolarArcResult {
  points: Point2D[];
  curveGeometry: PathCurveGeometry;
}

function regionContainsPoint(
  reg: Pass3RegionGeometry,
  pt: Point2D,
  eps = 1e-3
): boolean {
  return (
    pt.x >= reg.bounds.x - eps &&
    pt.x <= reg.bounds.x + reg.bounds.width + eps &&
    pt.y >= reg.bounds.y - eps &&
    pt.y <= reg.bounds.y + reg.bounds.height + eps
  );
}

/**
 * §2b: outward perimeter auto-port selection for polar `arc` ring nodes. Chooses the
 * cardinal port whose outward normal best aligns with the outward-biased ring tangent
 * (`0.75 * forwardTangent + 0.65 * outwardRadial`) rather than center-to-center dx/dy.
 */
function selectOutwardArcPort(
  regionGeom: Pass3RegionGeometry,
  oppositeCentroid: Point2D,
  origin: Point2D
): CardinalPort {
  const cx = regionGeom.centroid.x;
  const cy = regionGeom.centroid.y;
  const rlen = Math.hypot(cx - origin.x, cy - origin.y);
  if (rlen < 1e-6) return "center";
  const ux = (cx - origin.x) / rlen;
  const uy = (cy - origin.y) / rlen;

  // Ring tangent (perpendicular to the outward radial), oriented toward the opposite node
  const t1 = { x: -uy, y: ux };
  const t2 = { x: uy, y: -ux };
  const towardX = oppositeCentroid.x - cx;
  const towardY = oppositeCentroid.y - cy;
  const tangent =
    t1.x * towardX + t1.y * towardY >= t2.x * towardX + t2.y * towardY ? t1 : t2;

  const biasX = 0.75 * tangent.x + 0.65 * ux;
  const biasY = 0.75 * tangent.y + 0.65 * uy;

  const candidates: ReadonlyArray<{ port: CardinalPort; nx: number; ny: number }> = [
    { port: "top", nx: 0, ny: -1 },
    { port: "right", nx: 1, ny: 0 },
    { port: "bottom", nx: 0, ny: 1 },
    { port: "left", nx: -1, ny: 0 },
  ];
  let best = candidates[0]!;
  let bestDot = best.nx * biasX + best.ny * biasY;
  for (let i = 1; i < candidates.length; i++) {
    const c = candidates[i]!;
    const d = c.nx * biasX + c.ny * biasY;
    if (d > bestDot + 1e-9) {
      best = c;
      bestDot = d;
    }
  }
  return best.port;
}

/**
 * §2b: outward-bowing polar `arc` trajectory. Resolves an outward chord normal, scans for
 * the smallest sagitta that clears start/end/adjacent card corners by `clearance`, and
 * samples `points` from the exact SVG circle center so `points`/`bounds`/`svgPathData`
 * agree 1:1.
 */
function routePolarArc(
  startPt: Point2D,
  endPt: Point2D,
  startPort: CardinalPort,
  endPort: CardinalPort,
  startReg: Pass3RegionGeometry | undefined,
  endReg: Pass3RegionGeometry | undefined,
  adjacentRegions: readonly Pass3RegionGeometry[],
  origin: Point2D,
  clearance: number
): PolarArcResult {
  const chord = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);
  const chordMid = { x: (startPt.x + endPt.x) / 2, y: (startPt.y + endPt.y) / 2 };

  if (chord <= 1e-6) {
    return {
      points: [{ ...startPt }, { ...endPt }],
      curveGeometry: {
        kind: "arc",
        start: { ...startPt },
        end: { ...endPt },
        rx: 1,
        ry: 1,
        largeArcFlag: 0,
        sweepFlag: 1,
      },
    };
  }

  const dirX = (endPt.x - startPt.x) / chord;
  const dirY = (endPt.y - startPt.y) / chord;
  let nOutX = -dirY;
  let nOutY = dirX;
  if (nOutX * (chordMid.x - origin.x) + nOutY * (chordMid.y - origin.y) < 0) {
    nOutX = -nOutX;
    nOutY = -nOutY;
  }

  const rStart = Math.hypot(startPt.x - origin.x, startPt.y - origin.y);
  const rEnd = Math.hypot(endPt.x - origin.x, endPt.y - origin.y);
  const ringR = Math.max(1, (rStart + rEnd) / 2);

  const halfChord = chord / 2;
  const maxSagitta = halfChord;
  const sBaseRaw =
    ringR - Math.sqrt(Math.max(0, ringR * ringR - halfChord * halfChord));
  let sBase = clamp(sBaseRaw, Math.min(0.5, maxSagitta), maxSagitta);
  if (!(sBase > 0)) sBase = Math.min(1, maxSagitta);

  const clearancePoints: Point2D[] = [];
  const pushCorners = (box: BoundingBox): void => {
    clearancePoints.push(
      { x: box.x, y: box.y },
      { x: box.x + box.width, y: box.y },
      { x: box.x, y: box.y + box.height },
      { x: box.x + box.width, y: box.y + box.height }
    );
  };
  if (startReg && startPort !== "center") pushCorners(startReg.bounds);
  if (endReg && endPort !== "center") pushCorners(endReg.bounds);
  for (const adj of adjacentRegions) pushCorners(adj.bounds);

  const buildArc = (
    s: number
  ): { points: Point2D[]; R: number; sweepFlag: 0 | 1 } => {
    const R = s / 2 + (chord * chord) / (8 * s);
    const cx = chordMid.x - (R - s) * nOutX;
    const cy = chordMid.y - (R - s) * nOutY;
    const theta0 = Math.atan2(startPt.y - cy, startPt.x - cx);
    const theta1 = Math.atan2(endPt.y - cy, endPt.x - cx);
    let delta = theta1 - theta0;
    while (delta <= -Math.PI) delta += 2 * Math.PI;
    while (delta > Math.PI) delta -= 2 * Math.PI;
    const sweepFlag: 0 | 1 = delta >= 0 ? 1 : 0;
    const segs = 24;
    const points: Point2D[] = [];
    for (let i = 0; i <= segs; i++) {
      const th = theta0 + delta * (i / segs);
      points.push({ x: cx + R * Math.cos(th), y: cy + R * Math.sin(th) });
    }
    points[0] = { ...startPt };
    points[points.length - 1] = { ...endPt };
    return { points, R, sweepFlag };
  };

  const clearsAll = (points: readonly Point2D[]): boolean => {
    for (const p of clearancePoints) {
      let minDist = Number.POSITIVE_INFINITY;
      for (const q of points) {
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d < minDist) minDist = d;
      }
      if (minDist < clearance - 1e-6) return false;
    }
    return true;
  };

  const steps = 32;
  let arc = buildArc(maxSagitta);
  for (let i = 0; i <= steps; i++) {
    const s = sBase + ((maxSagitta - sBase) * i) / steps;
    if (!(s > 0)) continue;
    const candidate = buildArc(s);
    if (clearsAll(candidate.points)) {
      arc = candidate;
      break;
    }
  }

  return {
    points: arc.points,
    curveGeometry: {
      kind: "arc",
      start: { ...startPt },
      end: { ...endPt },
      rx: arc.R,
      ry: arc.R,
      largeArcFlag: 0,
      sweepFlag: arc.sweepFlag,
    },
  };
}

// ============================================================================
// §1: CO-CIRCULAR POLAR ARC ROUTING (Milestone-14)
// ============================================================================

const TAU = Math.PI * 2;
/** Same-radius tolerance for co-circular arc activation (`|rStart - rEnd|`). */
const CO_CIRCULAR_RADIUS_EPS = 0.01;

/**
 * Intersects a circle (`origin`, `R`) with a line segment `[p0, p1]`, returning the
 * (0..2) intersection points.
 */
function intersectSegmentCircle(
  p0: Point2D,
  p1: Point2D,
  origin: Point2D,
  R: number
): Point2D[] {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const fx = p0.x - origin.x;
  const fy = p0.y - origin.y;
  const a = dx * dx + dy * dy;
  if (a <= 1e-12) return [];
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - R * R;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return [];
  const sq = Math.sqrt(disc);
  const out: Point2D[] = [];
  for (const t of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
    if (t >= -1e-9 && t <= 1 + 1e-9) {
      out.push({ x: p0.x + dx * t, y: p0.y + dy * t });
    }
  }
  return out;
}

/** Sweep-direction angular parameter (`[0, 2π)`) of `pt` relative to `thetaStart`. */
function sweepParamOf(
  pt: Point2D,
  origin: Point2D,
  thetaStart: number,
  sweepSign: 1 | -1
): number {
  const theta = Math.atan2(pt.y - origin.y, pt.x - origin.x);
  const delta = sweepSign > 0 ? theta - thetaStart : thetaStart - theta;
  return ((delta % TAU) + TAU) % TAU;
}

/** Point on the circle at sweep parameter `s` (advancing from `thetaStart`). */
function pointAtSweep(
  s: number,
  origin: Point2D,
  R: number,
  thetaStart: number,
  sweepSign: 1 | -1
): Point2D {
  const theta = thetaStart + sweepSign * s;
  return {
    x: origin.x + R * Math.cos(theta),
    y: origin.y + R * Math.sin(theta),
  };
}

interface CircleCrossing {
  s: number;
  point: Point2D;
}

/** Collects all circle-vs-region-perimeter crossings with their sweep parameters. */
function collectCircleCrossings(
  reg: Pass3RegionGeometry,
  origin: Point2D,
  R: number,
  thetaStart: number,
  sweepSign: 1 | -1
): CircleCrossing[] {
  const crossings: CircleCrossing[] = [];
  for (const poly of reg.polygons) {
    for (const ring of poly) {
      for (let i = 0; i + 1 < ring.length; i++) {
        const p0 = { x: ring[i]![0], y: ring[i]![1] };
        const p1 = { x: ring[i + 1]![0], y: ring[i + 1]![1] };
        for (const hit of intersectSegmentCircle(p0, p1, origin, R)) {
          crossings.push({
            s: sweepParamOf(hit, origin, thetaStart, sweepSign),
            point: hit,
          });
        }
      }
    }
  }
  return crossings;
}

/**
 * §1: resolves a true co-circular polar `arc` between two same-radius `Region`s by
 * intersecting the shared solved circle directly against each card's solved perimeter.
 * Returns `null` when the arc is not eligible (explicit port lock, authored `waypoints`,
 * unequal radii, inverted sweep, or a sibling-card graze) so the caller falls back to
 * standard chord-bulge routing.
 */
function resolveCoCircularArc(
  path: Path,
  startTargetId: EntityID,
  endTargetId: EntityID,
  origin: Point2D,
  field: Field | undefined,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  regionEntities: Readonly<Record<EntityID, Region>>
): PolarArcResult | null {
  if (path.waypoints && path.waypoints.length > 0) return null;
  if (path.start.port && path.start.port !== "auto") return null;
  if (path.end.port && path.end.port !== "auto") return null;

  const A = pass3Regions.get(startTargetId);
  const B = pass3Regions.get(endTargetId);
  if (!A || !B || A.polygons.length === 0 || B.polygons.length === 0) return null;

  const rStart = Math.hypot(A.centroid.x - origin.x, A.centroid.y - origin.y);
  const rEnd = Math.hypot(B.centroid.x - origin.x, B.centroid.y - origin.y);
  if (rStart <= 1e-6 || Math.abs(rStart - rEnd) > CO_CIRCULAR_RADIUS_EPS) {
    return null;
  }
  const R = (rStart + rEnd) / 2;

  const startAngleDeg = field?.polarConfig?.startAngleDeg ?? 0;
  const endAngleDeg = field?.polarConfig?.endAngleDeg ?? 360;
  const sweepSign: 1 | -1 = endAngleDeg >= startAngleDeg ? 1 : -1;

  const thetaA = Math.atan2(A.centroid.y - origin.y, A.centroid.x - origin.x);

  const isInsideAt = (
    s: number,
    reg: Pass3RegionGeometry,
    eps: number
  ): boolean => {
    const pt = pointAtSweep(s + eps, origin, R, thetaA, sweepSign);
    return pointInMultiPolygon(pt, reg.polygons);
  };

  // P_end: the first crossing that enters B along the sweep direction (near edge of B).
  const bCrossings = collectCircleCrossings(
    B,
    origin,
    R,
    thetaA,
    sweepSign
  ).sort((a, b) => a.s - b.s);
  let endCrossing: CircleCrossing | null = null;
  for (const c of bCrossings) {
    if (!isInsideAt(c.s, B, -1e-3) && isInsideAt(c.s, B, 1e-3)) {
      endCrossing = c;
      break;
    }
  }
  if (!endCrossing) return null;

  // P_start: the last exit crossing of A encountered before entering B (far edge of A).
  const aCrossings = collectCircleCrossings(A, origin, R, thetaA, sweepSign)
    .filter((c) => c.s < endCrossing!.s - 1e-6)
    .sort((a, b) => a.s - b.s);
  let startCrossing: CircleCrossing | null = null;
  for (const c of aCrossings) {
    if (isInsideAt(c.s, A, -1e-3) && !isInsideAt(c.s, A, 1e-3)) {
      startCrossing = c;
    }
  }
  if (!startCrossing) return null;

  const arcDelta = endCrossing.s - startCrossing.s;
  if (arcDelta <= 1e-6) return null;

  const largeArcFlag: 0 | 1 = arcDelta > Math.PI ? 1 : 0;
  const sweepFlag: 0 | 1 = sweepSign > 0 ? 1 : 0;

  const segs = Math.max(12, Math.ceil(arcDelta / (Math.PI / 16)));
  const points: Point2D[] = [];
  for (let i = 0; i <= segs; i++) {
    const s = startCrossing.s + arcDelta * (i / segs);
    points.push(pointAtSweep(s, origin, R, thetaA, sweepSign));
  }
  points[0] = { ...startCrossing.point };
  points[points.length - 1] = { ...endCrossing.point };

  // Sibling-card graze fallback: only same-ring Regions ("the same ring") count.
  for (const [rid, reg] of pass3Regions) {
    if (rid === startTargetId || rid === endTargetId) continue;
    if (regionEntities[rid]?.fieldId !== path.fieldId) continue;
    if (reg.polygons.length === 0) continue;
    const r = Math.hypot(reg.centroid.x - origin.x, reg.centroid.y - origin.y);
    if (Math.abs(r - R) > CO_CIRCULAR_RADIUS_EPS) continue;
    for (const pt of points) {
      if (pointInMultiPolygon(pt, reg.polygons)) {
        return null;
      }
    }
  }

  return {
    points,
    curveGeometry: {
      kind: "arc",
      start: { ...startCrossing.point },
      end: { ...endCrossing.point },
      rx: R,
      ry: R,
      largeArcFlag,
      sweepFlag,
      center: { x: origin.x, y: origin.y },
      radius: R,
    },
  };
}

/**
 * §Iteration-2 / M21 §3: re-select a straight (0-bend) lane's cross-axis coordinate
 * within the two attachment faces' overlap so it clears every obstacle — a container
 * title label, a region `MountConstraint` tab (`class-model`'s `reg_pkg_tab_auth`),
 * or any other blocking `Region`. Returns the shifted `[start, end]` points, or
 * `undefined` when no clear lane exists (the caller then falls through to the A*
 * channel router).
 *
 * `borderObstacles` (raw `Region` bounds) additionally rejects any candidate whose
 * lane would run collinear with an unrelated `Region` border within `BORDER_EPS`
 * (`SEGMENT_ON_BORDER`), even when that border is interior-clear.
 *
 * `crossingObstacles` (M21 §4) are thin keep-outs around already-routed connector
 * segments: a straight lane must never cross a sibling path (`PATH_CROSSING`), so the
 * caller passes these so a blocked default lane can still re-select a clear one.
 */
function shiftStraightLane(
  axis: "x" | "y",
  base: number,
  lo: number,
  hi: number,
  startReg: Pass3RegionGeometry | undefined,
  startPort: CardinalPort,
  endReg: Pass3RegionGeometry | undefined,
  endPort: CardinalPort,
  obstacles: readonly BoundingBox[],
  borderObstacles: readonly BoundingBox[] = [],
  crossingObstacles: readonly BoundingBox[] = []
): [Point2D, Point2D] | undefined {
  if (hi < lo) return undefined;

  const laneAt = (cross: number): [Point2D, Point2D] => {
    if (axis === "x") {
      const yStart = startReg
        ? intersectPolygonVertical(
            startReg.polygons,
            cross,
            startPort as "top" | "bottom",
            startPort === "top"
              ? startReg.bounds.y
              : startReg.bounds.y + startReg.bounds.height
          )
        : 0;
      const yEnd = endReg
        ? intersectPolygonVertical(
            endReg.polygons,
            cross,
            endPort as "top" | "bottom",
            endPort === "top"
              ? endReg.bounds.y
              : endReg.bounds.y + endReg.bounds.height
          )
        : 0;
      return [
        { x: cross, y: yStart },
        { x: cross, y: yEnd },
      ];
    }
    const xStart = startReg
      ? intersectPolygonHorizontal(
          startReg.polygons,
          cross,
          startPort as "left" | "right",
          startPort === "left"
            ? startReg.bounds.x
            : startReg.bounds.x + startReg.bounds.width
        )
      : 0;
    const xEnd = endReg
      ? intersectPolygonHorizontal(
          endReg.polygons,
          cross,
          endPort as "left" | "right",
          endPort === "left"
            ? endReg.bounds.x
            : endReg.bounds.x + endReg.bounds.width
        )
      : 0;
    return [
      { x: xStart, y: cross },
      { x: xEnd, y: cross },
    ];
  };

  const clearAt = (cross: number): [Point2D, Point2D] | undefined => {
    const [a, b] = laneAt(cross);
    const ordered =
      axis === "x"
        ? startPort === "bottom"
          ? a.y <= b.y
          : a.y >= b.y
        : startPort === "right"
          ? a.x <= b.x
          : a.x >= b.x;
    if (!ordered) return undefined;
    if (obstacles.some((obs) => segmentIntersectsBoxInterior(a, b, obs))) {
      return undefined;
    }
    // M21 §4: never re-select a lane that would cross an already-routed sibling path.
    if (
      crossingObstacles.length > 0 &&
      crossingObstacles.some((obs) => segmentIntersectsBoxInterior(a, b, obs))
    ) {
      return undefined;
    }
    // M21 §3: never emit a lane flush against an unrelated `Region` border.
    if (
      borderObstacles.length > 0 &&
      segmentRunsCollinearWithObstacleBorder(a, b, borderObstacles, ROUTE_BORDER_EPS)
    ) {
      return undefined;
    }
    return [a, b];
  };

  const baseLane = clearAt(base);
  if (baseLane) return baseLane;

  const span = Math.max(hi - lo, 1);
  for (let d = 1; d <= span; d += 1) {
    const up = base - d;
    if (up >= lo) {
      const lane = clearAt(up);
      if (lane) return lane;
    }
    const down = base + d;
    if (down <= hi) {
      const lane = clearAt(down);
      if (lane) return lane;
    }
  }
  return undefined;
}

/**
 * Routes one orthogonal `Path`: self-loop shortcuts, authored `waypoints`, the
 * opposing-port collinear snap fast-path, shared-lane shifting, then H/V channel A*.
 *
 * `borderObstacles` is the region-only obstacle set whose borders must stay clear of
 * stubs and A* lanes (`SEGMENT_ON_BORDER`); it defaults to `obstacles` when omitted.
 *
 * `crossingObstacles` (M21 §4) are thin keep-outs around already-routed connector
 * segments. The §3 straight-lane fast-path must never cross a sibling path, so an
 * aligned lane that would cross one is rejected (and `shiftStraightLane` re-selects a
 * clear lane) before falling through to the A* channel router.
 */
function routeOrthogonalPath(
  path: Path,
  startPt: Point2D,
  startPort: CardinalPort,
  endPt: Point2D,
  endPort: CardinalPort,
  startTargetId: EntityID,
  endTargetId: EntityID,
  axial: { x?: number; y?: number } | undefined,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  obstacles: readonly BoundingBox[],
  sceneGraph: UniversalDiagramSceneGraph,
  nonInflatedObstacleBounds: readonly BoundingBox[] = [],
  borderObstacles: readonly BoundingBox[] = [],
  crossingObstacles: readonly BoundingBox[] = []
): Point2D[] {
  // 1. Self-referential or right-to-right nested activation self-loop
  const isSameEntitySelfLoop = startTargetId === endTargetId;
  const isSameFaceRightLoop =
    startPort === "right" &&
    endPort === "right" &&
    Math.abs(startPt.x - endPt.x) <= 32 &&
    Math.abs(startPt.y - endPt.y) <= 24;

  // §1a: explicitly locked non-`right` cardinal ports on a self-loop must route around
  // the node body via the channel A* rather than the hardcoded right-face loop geometry.
  // (Auto-resolved ports keep the compact right-face loop, as before.)
  const locksNonRightPort = (p: PathEndpoint["port"]): boolean =>
    p === "top" || p === "bottom" || p === "left";
  const useHardcodedSelfLoop =
    (isSameEntitySelfLoop || isSameFaceRightLoop) &&
    !locksNonRightPort(path.start.port) &&
    !locksNonRightPort(path.end.port);

  if (useHardcodedSelfLoop) {
    const loopOutset = 28;
    const startReg = pass3Regions.get(startTargetId);
    const endReg = pass3Regions.get(endTargetId);

    if (isSameEntitySelfLoop && startReg && axial?.y === undefined) {
      const b = startReg.bounds;
      const rx = b.x + b.width;
      const cy = b.y + b.height / 2;
      const halfSpan = Math.min(12, Math.max(6, b.height / 4));
      return [
        { x: rx, y: cy - halfSpan },
        { x: rx + loopOutset, y: cy - halfSpan },
        { x: rx + loopOutset, y: cy + halfSpan },
        { x: rx, y: cy + halfSpan },
      ];
    }

    const baseY = axial?.y ?? startPt.y;
    const loopX = Math.max(startPt.x, endPt.x) + loopOutset;
    const stepH = 14;

    // Closing return self-call (baseY sits at bottom of startReg)
    if (
      startReg &&
      startReg.bounds.height >= stepH &&
      Math.abs(baseY - (startReg.bounds.y + startReg.bounds.height)) <= 1
    ) {
      const y0 = Math.max(startReg.bounds.y, baseY - stepH);
      const y1 = endReg
        ? clamp(baseY, endReg.bounds.y, endReg.bounds.y + endReg.bounds.height)
        : baseY;
      return [
        { x: startPt.x, y: y0 },
        { x: loopX, y: y0 },
        { x: loopX, y: y1 },
        { x: endPt.x, y: y1 },
      ];
    }

    // Opening self-call (baseY sits at top/interior of endReg)
    const y0 = startReg
      ? clamp(baseY, startReg.bounds.y, startReg.bounds.y + startReg.bounds.height)
      : baseY;
    const y1 = endReg
      ? clamp(
          baseY + stepH,
          endReg.bounds.y,
          endReg.bounds.y + Math.max(stepH, endReg.bounds.height)
        )
      : baseY + stepH;
    return [
      { x: startPt.x, y: y0 },
      { x: loopX, y: y0 },
      { x: loopX, y: y1 },
      { x: endPt.x, y: y1 },
    ];
  }

  // §1a: same-entity self-loops with explicit non-`right` ports route around the node
  // body, so the node's own bounds must act as an obstacle between the stubs.
  if (isSameEntitySelfLoop) {
    const selfReg = pass3Regions.get(startTargetId);
    if (selfReg && selfReg.bounds.width > 0 && selfReg.bounds.height > 0) {
      obstacles = [...obstacles, selfReg.bounds];
    }
  }

  // 2. Explicit waypoints if authored
  if (path.waypoints && path.waypoints.length > 0) {
    const chain: Point2D[] = [startPt, ...path.waypoints, endPt];
    const orthChain: Point2D[] = [chain[0]!];
    for (let i = 1; i < chain.length; i++) {
      const prev = orthChain[orthChain.length - 1]!;
      const next = chain[i]!;
      if (Math.abs(prev.x - next.x) > 1e-3 && Math.abs(prev.y - next.y) > 1e-3) {
        orthChain.push({ x: next.x, y: prev.y });
      }
      orthChain.push(next);
    }
    return simplifyPolyline(orthChain);
  }

  const clearance = 10;
  // §2: a mounted port straddling its host's border overhangs by ~6–8px, which
  // falls inside the 10px obstacle inflation and would break the collinear
  // straight-line fast-path. Keep the host Region's raw bounds (still blocking
  // connectors from cutting through the host body from the far side).
  const isNonInflated = (obs: BoundingBox): boolean =>
    nonInflatedObstacleBounds.some(
      (pb) =>
        Math.abs(pb.x - obs.x) < 1e-6 &&
        Math.abs(pb.y - obs.y) < 1e-6 &&
        Math.abs(pb.width - obs.width) < 1e-6 &&
        Math.abs(pb.height - obs.height) < 1e-6
    );
  const inflatedObstacles: BoundingBox[] = obstacles.map((obs) =>
    isNonInflated(obs)
      ? { ...obs }
      : {
          x: obs.x - clearance,
          y: obs.y - clearance,
          width: obs.width + 2 * clearance,
          height: obs.height + 2 * clearance,
        }
  );

  // §Iteration-2 / M21 §3: label boxes are already merged into `obstacles` by the
  // caller (so `inflatedObstacles` covers them); the straight-lane shift below scans
  // clear of both labels and blocking `Region` obstacles.

  // 3. Collinear fast-path for opposing cardinal ports when unobstructed. M21 §3
  // widens the snap beyond `COLLINEAR_SNAP_THRESHOLD_PX` (16px) for every non-`polar`
  // field without a Pass-2 axial lock on the face cross axis, so a connector whose two
  // attachment faces' cross-axis intervals overlap renders as a single clear lane
  // instead of a multi-bend Z (dual-endpoint re-projection is handled below).
  const isOpposingHorizontal =
    (startPort === "right" && endPort === "left" && startPt.x <= endPt.x) ||
    (startPort === "left" && endPort === "right" && startPt.x >= endPt.x);
  const isOpposingVertical =
    (startPort === "bottom" && endPort === "top" && startPt.y <= endPt.y) ||
    (startPort === "top" && endPort === "bottom" && startPt.y >= endPt.y);

  const startReg = pass3Regions.get(startTargetId);
  const endReg = pass3Regions.get(endTargetId);
  // §3: the raw `Region` borders the `SEGMENT_ON_BORDER` detector checks (`borderSet`)
  // plus the un-inflated mount-host bounds that must also keep border-coincident
  // straight lanes clear.
  const borderSet = borderObstacles.length > 0 ? borderObstacles : obstacles;
  const laneBorderObstacles: BoundingBox[] = [
    ...borderSet,
    ...nonInflatedObstacleBounds,
  ];
  const isNonPolarField =
    sceneGraph.entities.fields[path.fieldId]?.mode !== "polar";
  const widenHorizontalLane =
    isNonPolarField &&
    axial?.y === undefined &&
    startReg !== undefined &&
    endReg !== undefined;
  const widenVerticalLane =
    isNonPolarField &&
    axial?.x === undefined &&
    startReg !== undefined &&
    endReg !== undefined;

  if (
    isOpposingHorizontal &&
    (Math.abs(startPt.y - endPt.y) <= COLLINEAR_SNAP_THRESHOLD_PX ||
      widenHorizontalLane)
  ) {
    let alignedStart = startPt;
    let alignedEnd = endPt;
    let validSnap = true;

    const sInset = startReg ? Math.min(2, startReg.bounds.height * 0.2) : 0;
    const eInset = endReg ? Math.min(2, endReg.bounds.height * 0.2) : 0;
    const sLo = startReg ? startReg.bounds.y + sInset : startPt.y;
    const sHi = startReg
      ? startReg.bounds.y + startReg.bounds.height - sInset
      : startPt.y;
    const eLo = endReg ? endReg.bounds.y + eInset : endPt.y;
    const eHi = endReg
      ? endReg.bounds.y + endReg.bounds.height - eInset
      : endPt.y;

    let overlapLo = Math.max(sLo, eLo);
    let overlapHi = Math.min(sHi, eHi);
    if (overlapLo > overlapHi) {
      const rawSLo = startReg ? startReg.bounds.y : startPt.y;
      const rawSHi = startReg
        ? startReg.bounds.y + startReg.bounds.height
        : startPt.y;
      const rawELo = endReg ? endReg.bounds.y : endPt.y;
      const rawEHi = endReg
        ? endReg.bounds.y + endReg.bounds.height
        : endPt.y;
      overlapLo = Math.max(rawSLo, rawELo);
      overlapHi = Math.min(rawSHi, rawEHi);
    }

    if (Math.abs(startPt.y - endPt.y) > 1e-4) {
      if (overlapLo <= overlapHi + 1e-4) {
        // §3: an explicit `endpoint.t` pins that endpoint's own cross coordinate, so
        // only the un-pinned endpoint may be re-projected onto the shared lane.
        const startFixed = path.start.t !== undefined;
        const endFixed = path.end.t !== undefined;
        let preferredY = axial?.y ?? (startPt.y + endPt.y) / 2;
        if (startFixed && endFixed) {
          validSnap = false;
        } else if (startFixed) {
          preferredY = startPt.y;
          if (startPt.y < overlapLo - 1e-4 || startPt.y > overlapHi + 1e-4) {
            validSnap = false;
          }
        } else if (endFixed) {
          preferredY = endPt.y;
          if (endPt.y < overlapLo - 1e-4 || endPt.y > overlapHi + 1e-4) {
            validSnap = false;
          }
        }
        if (validSnap) {
          // §1c guardrail: keep a sharp diamond tip / circle-ellipse cardinal point
          // when the opposite face is flat and covers it
          const startIsPointed =
            hasPointedCardinalFace(sceneGraph, startTargetId) && path.start.t === undefined;
          const endIsPointed =
            hasPointedCardinalFace(sceneGraph, endTargetId) && path.end.t === undefined;
          if (
            !startFixed &&
            !endFixed &&
            startIsPointed !== endIsPointed &&
            axial?.y === undefined
          ) {
            const pointedY = startIsPointed ? startPt.y : endPt.y;
            const flatId = startIsPointed ? endTargetId : startTargetId;
            const flatReg = pass3Regions.get(flatId);
            if (
              flatReg &&
              hasFlatFace(sceneGraph, flatId, "left") &&
              pointedY >= flatReg.bounds.y - 1e-4 &&
              pointedY <= flatReg.bounds.y + flatReg.bounds.height + 1e-4 &&
              pointedY >= overlapLo - 1e-4 &&
              pointedY <= overlapHi + 1e-4
            ) {
              preferredY = pointedY;
            }
          }
          // M22 carry-over (§1c): two pointed shapes (a `diamond` tip meeting a
          // `circle` / `ellipse` tangent) would otherwise fall back to the clamped
          // bbox midpoint, which lands off-center on the narrower shape. Aim the
          // straight lane at a cardinal tip instead — the target (`end`) tip when it
          // lies inside the faces' overlap, else the source (`start`) tip — so the
          // connector still enters/exits a shape center. The tip is the Region's
          // center cross coordinate (a pointed shape's cardinal point), *not* the
          // possibly pre-projected `startPt` / `endPt`.
          if (
            !startFixed &&
            !endFixed &&
            startIsPointed &&
            endIsPointed &&
            axial?.y === undefined &&
            startReg &&
            endReg
          ) {
            const startTipY = startReg.bounds.y + startReg.bounds.height / 2;
            const endTipY = endReg.bounds.y + endReg.bounds.height / 2;
            if (endTipY >= overlapLo - 1e-4 && endTipY <= overlapHi + 1e-4) {
              preferredY = endTipY;
            } else if (
              startTipY >= overlapLo - 1e-4 &&
              startTipY <= overlapHi + 1e-4
            ) {
              preferredY = startTipY;
            }
          }
          const sharedY = clamp(preferredY, overlapLo, Math.max(overlapLo, overlapHi));
          const startSide = startPort as "left" | "right";
          const endSide = endPort as "left" | "right";
          const alignedStartX = startReg
            ? intersectPolygonHorizontal(
                startReg.polygons,
                sharedY,
                startSide,
                startSide === "left"
                  ? startReg.bounds.x
                  : startReg.bounds.x + startReg.bounds.width
              )
            : startPt.x;
          const alignedEndX = endReg
            ? intersectPolygonHorizontal(
                endReg.polygons,
                sharedY,
                endSide,
                endSide === "left"
                  ? endReg.bounds.x
                  : endReg.bounds.x + endReg.bounds.width
              )
            : endPt.x;

          validSnap =
            (startPort === "right" &&
              endPort === "left" &&
              alignedStartX <= alignedEndX) ||
            (startPort === "left" &&
              endPort === "right" &&
              alignedStartX >= alignedEndX);
          alignedStart = { x: alignedStartX, y: sharedY };
          alignedEnd = { x: alignedEndX, y: sharedY };
        }
      } else {
        validSnap = false;
      }
    }

    if (validSnap) {
      const clear =
        !inflatedObstacles.some((obs) =>
          segmentIntersectsBoxInterior(alignedStart, alignedEnd, obs)
        ) &&
        !crossingObstacles.some((obs) =>
          segmentIntersectsBoxInterior(alignedStart, alignedEnd, obs)
        );
      if (clear) {
        return [alignedStart, alignedEnd];
      }
      // §3: whenever the straight lane is blocked — by a label box or any inflated
      // `Region` obstacle (`class-model`'s `reg_pkg_tab_auth`) — re-select a clear
      // lane within the faces' overlap before falling through to the A* router.
      const shifted = shiftStraightLane(
        "y",
        alignedStart.y,
        overlapLo,
        overlapHi,
        startReg,
        startPort,
        endReg,
        endPort,
        inflatedObstacles,
        laneBorderObstacles,
        crossingObstacles
      );
      if (shifted) return shifted;
    }
  }

  if (
    isOpposingVertical &&
    (Math.abs(startPt.x - endPt.x) <= COLLINEAR_SNAP_THRESHOLD_PX ||
      widenVerticalLane)
  ) {
    let alignedStart = startPt;
    let alignedEnd = endPt;
    let validSnap = true;

    const sInset = startReg ? Math.min(2, startReg.bounds.width * 0.2) : 0;
    const eInset = endReg ? Math.min(2, endReg.bounds.width * 0.2) : 0;
    const sLo = startReg ? startReg.bounds.x + sInset : startPt.x;
    const sHi = startReg
      ? startReg.bounds.x + startReg.bounds.width - sInset
      : startPt.x;
    const eLo = endReg ? endReg.bounds.x + eInset : endPt.x;
    const eHi = endReg
      ? endReg.bounds.x + endReg.bounds.width - eInset
      : endPt.x;

    let overlapLo = Math.max(sLo, eLo);
    let overlapHi = Math.min(sHi, eHi);
    if (overlapLo > overlapHi) {
      const rawSLo = startReg ? startReg.bounds.x : startPt.x;
      const rawSHi = startReg
        ? startReg.bounds.x + startReg.bounds.width
        : startPt.x;
      const rawELo = endReg ? endReg.bounds.x : endPt.x;
      const rawEHi = endReg
        ? endReg.bounds.x + endReg.bounds.width
        : endPt.x;
      overlapLo = Math.max(rawSLo, rawELo);
      overlapHi = Math.min(rawSHi, rawEHi);
    }

    if (Math.abs(startPt.x - endPt.x) > 1e-4) {
      if (overlapLo <= overlapHi + 1e-4) {
        // §3: an explicit `endpoint.t` pins that endpoint's own cross coordinate, so
        // only the un-pinned endpoint may be re-projected onto the shared lane.
        const startFixed = path.start.t !== undefined;
        const endFixed = path.end.t !== undefined;
        let preferredX = axial?.x ?? (startPt.x + endPt.x) / 2;
        if (startFixed && endFixed) {
          validSnap = false;
        } else if (startFixed) {
          preferredX = startPt.x;
          if (startPt.x < overlapLo - 1e-4 || startPt.x > overlapHi + 1e-4) {
            validSnap = false;
          }
        } else if (endFixed) {
          preferredX = endPt.x;
          if (endPt.x < overlapLo - 1e-4 || endPt.x > overlapHi + 1e-4) {
            validSnap = false;
          }
        }
        if (validSnap) {
          // §1c guardrail: keep a sharp diamond tip / circle-ellipse cardinal point
          // when the opposite face is flat and covers it
          const startIsPointed =
            hasPointedCardinalFace(sceneGraph, startTargetId) && path.start.t === undefined;
          const endIsPointed =
            hasPointedCardinalFace(sceneGraph, endTargetId) && path.end.t === undefined;
          if (
            !startFixed &&
            !endFixed &&
            startIsPointed !== endIsPointed &&
            axial?.x === undefined
          ) {
            const pointedX = startIsPointed ? startPt.x : endPt.x;
            const flatId = startIsPointed ? endTargetId : startTargetId;
            const flatReg = pass3Regions.get(flatId);
            if (
              flatReg &&
              hasFlatFace(sceneGraph, flatId, "top") &&
              pointedX >= flatReg.bounds.x - 1e-4 &&
              pointedX <= flatReg.bounds.x + flatReg.bounds.width + 1e-4 &&
              pointedX >= overlapLo - 1e-4 &&
              pointedX <= overlapHi + 1e-4
            ) {
              preferredX = pointedX;
            }
          }
          // M22 carry-over (§1c): two pointed shapes (a `diamond` tip meeting a
          // `circle` / `ellipse` tangent) would otherwise fall back to the clamped
          // bbox midpoint, which lands off-center on the narrower shape. Aim the
          // straight lane at a cardinal tip instead — the target (`end`) tip when it
          // lies inside the faces' overlap, else the source (`start`) tip — so the
          // connector still enters/exits a shape center. The tip is the Region's
          // center cross coordinate (a pointed shape's cardinal point), *not* the
          // possibly pre-projected `startPt` / `endPt`.
          if (
            !startFixed &&
            !endFixed &&
            startIsPointed &&
            endIsPointed &&
            axial?.x === undefined &&
            startReg &&
            endReg
          ) {
            const startTipX = startReg.bounds.x + startReg.bounds.width / 2;
            const endTipX = endReg.bounds.x + endReg.bounds.width / 2;
            if (endTipX >= overlapLo - 1e-4 && endTipX <= overlapHi + 1e-4) {
              preferredX = endTipX;
            } else if (
              startTipX >= overlapLo - 1e-4 &&
              startTipX <= overlapHi + 1e-4
            ) {
              preferredX = startTipX;
            }
          }
          const sharedX = clamp(preferredX, overlapLo, Math.max(overlapLo, overlapHi));
          const startSide = startPort as "top" | "bottom";
          const endSide = endPort as "top" | "bottom";
          const alignedStartY = startReg
            ? intersectPolygonVertical(
                startReg.polygons,
                sharedX,
                startSide,
                startSide === "top"
                  ? startReg.bounds.y
                  : startReg.bounds.y + startReg.bounds.height
              )
            : startPt.y;
          const alignedEndY = endReg
            ? intersectPolygonVertical(
                endReg.polygons,
                sharedX,
                endSide,
                endSide === "top"
                  ? endReg.bounds.y
                  : endReg.bounds.y + endReg.bounds.height
              )
            : endPt.y;

          validSnap =
            (startPort === "bottom" &&
              endPort === "top" &&
              alignedStartY <= alignedEndY) ||
            (startPort === "top" &&
              endPort === "bottom" &&
              alignedStartY >= alignedEndY);
          alignedStart = { x: sharedX, y: alignedStartY };
          alignedEnd = { x: sharedX, y: alignedEndY };
        }
      } else {
        validSnap = false;
      }
    }

    if (validSnap) {
      const clear =
        !inflatedObstacles.some((obs) =>
          segmentIntersectsBoxInterior(alignedStart, alignedEnd, obs)
        ) &&
        !crossingObstacles.some((obs) =>
          segmentIntersectsBoxInterior(alignedStart, alignedEnd, obs)
        );
      if (clear) {
        return [alignedStart, alignedEnd];
      }
      // §3: whenever the straight lane is blocked — by a label box or any inflated
      // `Region` obstacle (`class-model`'s `reg_pkg_tab_auth`) — re-select a clear
      // lane within the faces' overlap before falling through to the A* router.
      const shifted = shiftStraightLane(
        "x",
        alignedStart.x,
        overlapLo,
        overlapHi,
        startReg,
        startPort,
        endReg,
        endPort,
        inflatedObstacles,
        laneBorderObstacles,
        crossingObstacles
      );
      if (shifted) return shifted;
    }
  }

  // 4. General H/V channel A* routing around obstacles
  const startStub = computeSafeStubPoint(
    startPt,
    startPort,
    obstacles,
    capStubToOppositeRegion(
      startPt,
      startPort,
      pass3Regions.get(endTargetId)?.bounds,
      MIN_ORTHOGONAL_CLEARANCE_PX
    ),
    borderSet
  );
  const endStub = computeSafeStubPoint(
    endPt,
    endPort,
    obstacles,
    capStubToOppositeRegion(
      endPt,
      endPort,
      pass3Regions.get(startTargetId)?.bounds,
      MIN_ORTHOGONAL_CLEARANCE_PX
    ),
    borderSet
  );

  const routedCore =
    runOrthogonalChannelAStar(
      startStub,
      endStub,
      startPort,
      endPort,
      inflatedObstacles,
      obstacles,
      false,
      borderSet
    ) ??
    runOrthogonalChannelAStar(
      startStub,
      endStub,
      startPort,
      endPort,
      inflatedObstacles,
      obstacles,
      true,
      borderSet
    );

  if (routedCore && routedCore.length > 0) {
    return simplifyPolyline([startPt, ...routedCore, endPt]);
  }

  // Deterministic L/Z fallback
  const midX = (startStub.x + endStub.x) / 2;
  return simplifyPolyline([
    startPt,
    startStub,
    { x: midX, y: startStub.y },
    { x: midX, y: endStub.y },
    endStub,
    endPt,
  ]);
}

// ============================================================================
// ANCHOR CONSTRAINT PLACEMENT & DETERMINISTIC COLLISION AVOIDANCE
// ============================================================================

function positionAtPolygonFraction(
  polygons: MultiPolygonGeometry,
  fallbackBounds: BoundingBox,
  t: number
): Point2D {
  if (polygons.length > 0 && polygons[0] && polygons[0][0]!.length > 1) {
    const ringPts = polygons[0][0]!.map(([x, y]) => ({ x, y }));
    return pointAndTangentAtFraction(ringPts, t).point;
  }
  const rectPts: Point2D[] = [
    { x: fallbackBounds.x, y: fallbackBounds.y },
    { x: fallbackBounds.x + fallbackBounds.width, y: fallbackBounds.y },
    {
      x: fallbackBounds.x + fallbackBounds.width,
      y: fallbackBounds.y + fallbackBounds.height,
    },
    { x: fallbackBounds.x, y: fallbackBounds.y + fallbackBounds.height },
    { x: fallbackBounds.x, y: fallbackBounds.y },
  ];
  return pointAndTangentAtFraction(rectPts, t).point;
}

// ----------------------------------------------------------------------------
// EDGE-LABEL OBSTACLE & LANE-HAIRLINE AVOIDANCE (Milestone-10 §2)
// ----------------------------------------------------------------------------

/** Extra interior clearance (px) required before a label counts as colliding. */
const LABEL_COLLISION_CLEARANCE = 0.5;

interface LaneDivider {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  regionIds: EntityID[];
}

interface LabelObstacle {
  regionId: EntityID;
  bounds: BoundingBox;
}

interface LabelPlacement {
  x: number;
  y: number;
}

/** A single routed path segment, part of the per-run label collision registry. */
interface LabelSegment {
  pathId: EntityID;
  index: number;
  p0: Point2D;
  p1: Point2D;
}

interface PathLabelContext {
  glyphId: EntityID;
  pathId: EntityID;
  obstacles: LabelObstacle[];
  dividers: readonly LaneDivider[];
  hostSegmentIndex: number;
}

/**
 * Flattens every routed Path into consecutive-point segments once per run so
 * label placement can reject candidates penetrated by a connector stroke.
 */
function buildLabelSegments(
  routedPaths: ReadonlyMap<EntityID, RoutedPathResult>
): LabelSegment[] {
  const segments: LabelSegment[] = [];
  for (const pathId of [...routedPaths.keys()].sort((a, b) =>
    a.localeCompare(b)
  )) {
    const routed = routedPaths.get(pathId)!;
    for (let i = 0; i + 1 < routed.points.length; i++) {
      segments.push({
        pathId,
        index: i,
        p0: routed.points[i]!,
        p1: routed.points[i + 1]!,
      });
    }
  }
  return segments;
}

/**
 * Returns the 0-based index of the polyline segment containing the arc-length
 * sample at normalized `t` (clamped `0..1`), mirroring `pointAndTangentAtFraction`.
 */
function segmentIndexAtFraction(
  points: readonly Point2D[],
  t: number
): number {
  if (points.length < 2) return 0;

  const clampedT = clamp(t, 0, 1);
  const segLengths: number[] = [];
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(
      points[i]!.x - points[i - 1]!.x,
      points[i]!.y - points[i - 1]!.y
    );
    segLengths.push(len);
    total += len;
  }

  if (total <= 1e-6) return 0;

  const targetDist = clampedT * total;
  let acc = 0;
  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i]!;
    if (acc + segLen >= targetDist || i === segLengths.length - 1) {
      return i;
    }
    acc += segLen;
  }
  return segLengths.length - 1;
}

function isLaneLikeRegion(
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  stretchRegionIds: ReadonlySet<EntityID>,
  regionId: EntityID
): boolean {
  const region = sceneGraph.entities.regions[regionId];
  if (!region) return false;
  if (region.semanticRole === "zone.lane") return true;
  if (stretchRegionIds.has(regionId)) {
    return (pass1.regions.get(regionId)?.style.cornerRadius ?? 0) === 0;
  }
  return false;
}

/**
 * Whether a Region is a transparent grouping/annotation surface (`zone.*`:
 * `zone.boundary`, `zone.lane`, `zone.overlap.*`, and the new `zone.frame`).
 * Grouping zones already behave as transparent overlap surfaces for
 * `REGION_OVERLAP`; letting in-content edge labels sit inside them is the same
 * general annotation semantics (frames, flowchart groups, and Venn zones all
 * legitimately contain labels).
 */
function isGroupingZoneRegion(
  sceneGraph: UniversalDiagramSceneGraph,
  regionId: EntityID
): boolean {
  const region = sceneGraph.entities.regions[regionId];
  return Boolean(region && region.semanticRole.startsWith("zone."));
}

/**
 * Collects `zone.lane` / zero-corner stretch Region border edges as lane divider
 * "hairlines". Coincident edges (flush stacked lanes share one boundary) collapse
 * into a single divider carrying every contributing Region ID.
 */
function collectLaneDividers(
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  pass3: Pass3State,
  stretchRegionIds: ReadonlySet<EntityID>
): LaneDivider[] {
  const byKey = new Map<string, LaneDivider>();
  const regionIds = Object.keys(sceneGraph.entities.regions).sort((a, b) =>
    a.localeCompare(b)
  );

  for (const regionId of regionIds) {
    if (!isLaneLikeRegion(sceneGraph, pass1, stretchRegionIds, regionId)) {
      continue;
    }
    const geom = pass3.regions.get(regionId);
    if (!geom) continue;
    const b = geom.bounds;
    if (b.width <= 0 || b.height <= 0) continue;

    const edges = [
      { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y },
      { x0: b.x, y0: b.y + b.height, x1: b.x + b.width, y1: b.y + b.height },
      { x0: b.x, y0: b.y, x1: b.x, y1: b.y + b.height },
      { x0: b.x + b.width, y0: b.y, x1: b.x + b.width, y1: b.y + b.height },
    ];

    for (const edge of edges) {
      const key = [edge.x0, edge.y0, edge.x1, edge.y1]
        .map((value) => roundCoord(value))
        .join(":");
      const existing = byKey.get(key);
      if (existing) {
        existing.regionIds.push(regionId);
      } else {
        byKey.set(key, {
          x0: edge.x0,
          y0: edge.y0,
          x1: edge.x1,
          y1: edge.y1,
          regionIds: [regionId],
        });
      }
    }
  }

  return [...byKey.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, divider]) => ({
      ...divider,
      regionIds: [...new Set(divider.regionIds)].sort((a, b) =>
        a.localeCompare(b)
      ),
    }));
}

/**
 * Whether an axis-aligned divider line crosses the strict interior of `box`
 * (a "hairline straddle").
 */
function boxStraddlesDivider(
  box: BoundingBox,
  divider: LaneDivider,
  eps = 0.5
): boolean {
  if (box.width <= 0 || box.height <= 0) return false;

  if (Math.abs(divider.y0 - divider.y1) <= 1e-4) {
    const y = divider.y0;
    const x0 = Math.min(divider.x0, divider.x1);
    const x1 = Math.max(divider.x0, divider.x1);
    if (box.x >= x1 - 1e-6 || box.x + box.width <= x0 + 1e-6) return false;
    return box.y + eps < y && y < box.y + box.height - eps;
  }

  if (Math.abs(divider.x0 - divider.x1) <= 1e-4) {
    const x = divider.x0;
    const y0 = Math.min(divider.y0, divider.y1);
    const y1 = Math.max(divider.y0, divider.y1);
    if (box.y >= y1 - 1e-6 || box.y + box.height <= y0 + 1e-6) return false;
    return box.x + eps < x && x < box.x + box.width - eps;
  }

  return false;
}

/**
 * Non-lane, non-container Region AABBs a Path-anchored label pill must not overlap.
 * Free layout wrappers, stretch swimlane bands, lane-like Regions, and the anchored
 * Path's own start/end targets are excluded (labels legitimately sit near/inside them).
 */
function collectLabelObstacles(
  sceneGraph: UniversalDiagramSceneGraph,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>,
  laneRegionIds: ReadonlySet<EntityID>,
  freeWrapperIds: ReadonlySet<EntityID>,
  stretchRegionIds: ReadonlySet<EntityID>,
  ownTargetIds: ReadonlySet<EntityID>,
  ownExcludedRegionIds: ReadonlySet<EntityID> = new Set()
): LabelObstacle[] {
  const obstacles: LabelObstacle[] = [];
  const regionIds = Object.keys(sceneGraph.entities.regions).sort((a, b) =>
    a.localeCompare(b)
  );

  for (const regionId of regionIds) {
    if (ownTargetIds.has(regionId)) continue;
    // §0: a label attached to a path touching a compartmented node legitimately
    // sits over that node's own interior compartments / decorative tabs.
    if (ownExcludedRegionIds.has(regionId)) continue;
    if (freeWrapperIds.has(regionId)) continue;
    if (stretchRegionIds.has(regionId)) continue;
    if (laneRegionIds.has(regionId)) continue;
    if (isGroupingZoneRegion(sceneGraph, regionId)) continue;

    const geom = pass3Regions.get(regionId);
    if (!geom) continue;
    if (geom.bounds.width <= 0 || geom.bounds.height <= 0) continue;

    obstacles.push({ regionId, bounds: geom.bounds });
  }

  return obstacles;
}

/**
 * UML sequence message Paths anchor to dashed `connector.lifeline` stems or `derived`
 * activation bars; their labels keep the legacy deterministic placement byte-for-byte.
 */
function isUmlSequenceMessagePath(
  sceneGraph: UniversalDiagramSceneGraph,
  targetPath: RoutedPathResult
): boolean {
  return isUmlSequenceRoutedPath(sceneGraph, targetPath);
}

function pathLabelDefaultPlacement(
  point: Point2D,
  tangent: Point2D,
  width: number,
  height: number,
  strokeClearance: number,
  lateral?: { side: 1 | -1; clearance: number }
): LabelPlacement {
  if (Math.abs(tangent.x) >= Math.abs(tangent.y)) {
    // Horizontal segment -> center horizontally, lift above path stroke
    return { x: point.x - width / 2, y: point.y - height - strokeClearance };
  }
  if (lateral) {
    // Vertical segment -> offset laterally by exactly the supplied clearance so the
    // near pill edge sits flush beside the stroke (Milestone-13 §2).
    return {
      x:
        lateral.side > 0
          ? point.x + lateral.clearance
          : point.x - width - lateral.clearance,
      y: point.y - height / 2,
    };
  }
  // Vertical segment (including self-call loops) -> place cleanly to the right of stroke
  return { x: point.x + strokeClearance + 4, y: point.y - height / 2 };
}

/**
 * Deterministically searches collision-free path-label placements: the legacy default
 * position first, then candidate positions sliding `t` along the Path and nudging
 * perpendicularly by `±(extent / 2 + space.xs)`. Returns the lowest-displacement
 * collision-free placement, falling back to the legacy default when none is clear.
 */
function searchPathLabelPlacement(
  points: readonly Point2D[],
  width: number,
  height: number,
  strokeClearance: number,
  baseT: number,
  spaceXs: number,
  obstacles: readonly LabelObstacle[],
  dividers: readonly LaneDivider[],
  segments: readonly LabelSegment[],
  hostPathId: EntityID,
  hostSegmentIndex: number,
  lateral?: { side: 1 | -1; clearance: number }
): LabelPlacement {
  const baseSample = pointAndTangentAtFraction(points, baseT);
  const base = pathLabelDefaultPlacement(
    baseSample.point,
    baseSample.tangent,
    width,
    height,
    strokeClearance,
    lateral
  );

  const isCollisionFree = (placement: LabelPlacement): boolean => {
    const box: BoundingBox = {
      x: placement.x,
      y: placement.y,
      width,
      height,
    };
    for (const obstacle of obstacles) {
      if (boxesOverlap(box, obstacle.bounds, LABEL_COLLISION_CLEARANCE)) {
        return false;
      }
    }
    for (const divider of dividers) {
      if (boxStraddlesDivider(box, divider)) {
        return false;
      }
    }
    for (const segment of segments) {
      if (
        segment.pathId === hostPathId &&
        segment.index === hostSegmentIndex
      ) {
        continue;
      }
      if (
        segmentIntersectsBoxInterior(
          segment.p0,
          segment.p1,
          box,
          LABEL_COLLISION_CLEARANCE
        )
      ) {
        return false;
      }
    }
    return true;
  };

  if (isCollisionFree(base)) return base;

  const baseCenter = { x: base.x + width / 2, y: base.y + height / 2 };
  const sampleTs: number[] = [baseT];
  for (let i = 1; i <= 19; i++) {
    sampleTs.push(i * 0.05);
  }

  let best: LabelPlacement | null = null;
  let bestDisplacement = Number.POSITIVE_INFINITY;

  for (const t of sampleTs) {
    const { point, tangent } = pointAndTangentAtFraction(points, t);
    const isHorizontal = Math.abs(tangent.x) >= Math.abs(tangent.y);
    const candidates: LabelPlacement[] = [
      pathLabelDefaultPlacement(
        point,
        tangent,
        width,
        height,
        strokeClearance,
        lateral
      ),
    ];

    if (isHorizontal) {
      const offset = height / 2 + spaceXs;
      candidates.push(
        { x: point.x - width / 2, y: point.y - offset - height / 2 },
        { x: point.x - width / 2, y: point.y + offset - height / 2 }
      );
    } else {
      const offset = width / 2 + spaceXs;
      candidates.push(
        { x: point.x + offset - width / 2, y: point.y - height / 2 },
        { x: point.x - offset - width / 2, y: point.y - height / 2 }
      );
    }

    for (const candidate of candidates) {
      if (!isCollisionFree(candidate)) continue;
      const displacement = Math.hypot(
        candidate.x + width / 2 - baseCenter.x,
        candidate.y + height / 2 - baseCenter.y
      );
      if (displacement < bestDisplacement - 1e-9) {
        best = candidate;
        bestDisplacement = displacement;
      }
    }
  }

  return best ?? base;
}

function resolveAllAnchorConstraints(
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  pass3: Pass3State,
  routedPaths: ReadonlyMap<EntityID, RoutedPathResult>,
  resolver: DesignTokenResolver,
  glyphBounds: Map<EntityID, BoundingBox>,
  freeWrapperIds: ReadonlySet<EntityID>,
  stretchRegionIds: ReadonlySet<EntityID>
): LayoutWarning[] {
  const anchors = sceneGraph.operators.constraints.filter(
    (c): c is AnchorConstraint => c.type === "anchor"
  );
  const inset = resolver.resolveNumericToken("space.sm", 8);
  const spaceXs = resolver.resolveNumericToken("space.xs", 4);
  const pathTargetIds = collectPathTargetEntityIds(sceneGraph);

  const anchoredGlyphIds: EntityID[] = [];
  const laneDividers = collectLaneDividers(
    sceneGraph,
    pass1,
    pass3,
    stretchRegionIds
  );
  const laneRegionIds = new Set<EntityID>();
  for (const divider of laneDividers) {
    for (const regionId of divider.regionIds) {
      laneRegionIds.add(regionId);
    }
  }
  const pathLabelContexts: PathLabelContext[] = [];
  const labelSegments = buildLabelSegments(routedPaths);

  for (const anc of anchors) {
    const mg = pass1.glyphs.get(anc.entityId);
    if (!mg) continue;
    const w = mg.width;
    const h = mg.height;
    const dx = anc.offset?.dx ?? 0;
    const dy = anc.offset?.dy ?? 0;

    // 1. Target is a Region (including Pass-3 BooleanGeometry derived Regions!)
    const targetReg = pass3.regions.get(anc.targetId);
    if (targetReg) {
      const b = targetReg.bounds;
      const insetX = Math.min(inset, Math.max(0, (b.width - w) / 2));
      const insetY = Math.min(inset, Math.max(0, (b.height - h) / 2));
      let x = targetReg.centroid.x - w / 2;
      let y = targetReg.centroid.y - h / 2;

      const pos = anc.position;
      const headerBandHeight =
        pass1.regions.get(anc.targetId)?.headerBandHeight ?? 0;
      const isTopHeader =
        pos === "top" || pos === "top-left" || pos === "top-right";

      if (typeof pos === "number") {
        const pt = positionAtPolygonFraction(targetReg.polygons, b, pos);
        x = clamp(pt.x - w / 2, b.x + insetX, b.x + b.width - w - insetX);
        y = clamp(pt.y - h / 2, b.y + insetY, b.y + b.height - h - insetY);
      } else if (pos === "center") {
        x = targetReg.centroid.x - w / 2;
        y = targetReg.centroid.y - h / 2;
      } else if (headerBandHeight > 0 && isTopHeader) {
        // Container title: place cleanly inside the reserved top header band so it
        // never straddles the top border stroke or collides with child Regions.
        const measured = pass1.regions.get(anc.targetId)!;
        const contain = pass1.containByParent.get(anc.targetId);
        const pad = contain
          ? resolver.resolveNumericToken(
              contain.paddingToken,
              measured.style.padding
            )
          : measured.style.padding;
        const bandTop = b.y + inset;
        const bandBottom = b.y + Math.max(inset, pad) + headerBandHeight - h;
        y = clamp(
          b.y + Math.max(inset, pad),
          bandTop,
          Math.max(bandTop, bandBottom)
        );
        if (pos === "top-left") {
          x = b.x + Math.max(insetX, pad);
        } else if (pos === "top-right") {
          x = b.x + b.width - w - Math.max(insetX, pad);
        } else {
          x = b.x + (b.width - w) / 2;
        }
      } else if (pos === "top") {
        x = b.x + (b.width - w) / 2;
        y = b.y + insetY;
      } else if (pos === "bottom") {
        x = b.x + (b.width - w) / 2;
        y = b.y + b.height - h - insetY;
      } else if (pos === "left") {
        x = b.x + insetX;
        y = b.y + (b.height - h) / 2;
      } else if (pos === "right") {
        x = b.x + b.width - w - insetX;
        y = b.y + (b.height - h) / 2;
      } else if (pos === "top-left") {
        x = b.x + insetX;
        y = b.y + insetY;
      } else if (pos === "top-right") {
        x = b.x + b.width - w - insetX;
        y = b.y + insetY;
      } else if (pos === "bottom-left") {
        x = b.x + insetX;
        y = b.y + b.height - h - insetY;
      } else if (pos === "bottom-right") {
        x = b.x + b.width - w - insetX;
        y = b.y + b.height - h - insetY;
      }

      glyphBounds.set(anc.entityId, {
        x: x + dx,
        y: y + dy,
        width: w,
        height: h,
      });
      anchoredGlyphIds.push(anc.entityId);
      continue;
    }

    // 2. Target is a routed Path
    const targetPath = routedPaths.get(anc.targetId);
    if (targetPath) {
      const t =
        typeof anc.position === "number"
          ? anc.position
          : anc.position === "left" || anc.position === "top"
            ? 0.2
            : anc.position === "right" || anc.position === "bottom"
              ? 0.8
              : 0.5;

      const pathStyle = pass1.pathStyles.get(anc.targetId);
      const strokeClearance = Math.ceil((pathStyle?.strokeWidth ?? 1.5) / 2) + 4;

      // Milestone-10 §2: authored offsets and UML sequence message labels keep the
      // legacy placement byte-for-byte; everything else avoids Region AABBs and
      // `zone.lane` divider hairlines via a deterministic lowest-displacement search.
      const skipAvoidance =
        dx !== 0 || dy !== 0 || isUmlSequenceMessagePath(sceneGraph, targetPath);

      const ownTargetIds = new Set<EntityID>([
        targetPath.resolvedStartTargetId,
        targetPath.resolvedEndTargetId,
      ]);
      const ownExcludedRegionIds = collectOwnedDescendantRegionIds(
        sceneGraph,
        ownTargetIds,
        pathTargetIds,
        pass3.regions
      );
      const obstacles = collectLabelObstacles(
        sceneGraph,
        pass3.regions,
        laneRegionIds,
        freeWrapperIds,
        stretchRegionIds,
        ownTargetIds,
        ownExcludedRegionIds
      );

      const hostSegmentIndex =
        targetPath.points.length >= 2
          ? segmentIndexAtFraction(targetPath.points, t)
          : 0;

      // Milestone-13 §2: when there is no authored offset, a label hosted by a
      // vertical segment defaults to a tight lateral clearance (`space.xs`) on the
      // side clear of neighboring Regions and routed connector segments.
      let lateral: { side: 1 | -1; clearance: number } | undefined;
      if (
        !skipAvoidance &&
        dx === 0 &&
        dy === 0 &&
        targetPath.points.length >= 2
      ) {
        const p0 = targetPath.points[hostSegmentIndex];
        const p1 = targetPath.points[hostSegmentIndex + 1];
        if (p0 && p1 && Math.abs(p1.x - p0.x) < 1e-3) {
          const sample = pointAndTangentAtFraction(targetPath.points, t);
          const rightBox: BoundingBox = {
            x: sample.point.x + spaceXs,
            y: sample.point.y - h / 2,
            width: w,
            height: h,
          };
          const leftBox: BoundingBox = {
            x: sample.point.x - spaceXs - w,
            y: sample.point.y - h / 2,
            width: w,
            height: h,
          };
          const sideFree = (box: BoundingBox): boolean => {
            for (const obstacle of obstacles) {
              if (
                boxesOverlap(box, obstacle.bounds, LABEL_COLLISION_CLEARANCE)
              ) {
                return false;
              }
            }
            for (const divider of laneDividers) {
              if (boxStraddlesDivider(box, divider)) return false;
            }
            for (const segment of labelSegments) {
              if (
                segment.pathId === anc.targetId &&
                segment.index === hostSegmentIndex
              ) {
                continue;
              }
              if (
                segmentIntersectsBoxInterior(
                  segment.p0,
                  segment.p1,
                  box,
                  LABEL_COLLISION_CLEARANCE
                )
              ) {
                return false;
              }
            }
            return true;
          };
          if (sideFree(rightBox)) {
            lateral = { side: 1, clearance: spaceXs };
          } else if (sideFree(leftBox)) {
            lateral = { side: -1, clearance: spaceXs };
          } else {
            lateral = { side: 1, clearance: spaceXs };
          }
        }
      }

      let placement: LabelPlacement;
      if (skipAvoidance || targetPath.points.length === 0) {
        const baseSample = pointAndTangentAtFraction(targetPath.points, t);
        placement = pathLabelDefaultPlacement(
          baseSample.point,
          baseSample.tangent,
          w,
          h,
          strokeClearance
        );
      } else {
        placement = searchPathLabelPlacement(
          targetPath.points,
          w,
          h,
          strokeClearance,
          t,
          spaceXs,
          obstacles,
          laneDividers,
          labelSegments,
          anc.targetId,
          hostSegmentIndex,
          lateral
        );
      }

      glyphBounds.set(anc.entityId, {
        x: placement.x + dx,
        y: placement.y + dy,
        width: w,
        height: h,
      });
      anchoredGlyphIds.push(anc.entityId);
      pathLabelContexts.push({
        glyphId: anc.entityId,
        pathId: anc.targetId,
        obstacles,
        dividers: laneDividers,
        hostSegmentIndex,
      });
    }
  }

  // 3. Deterministic overlap nudging among anchored Glyphs
  const sortedIds = [...new Set(anchoredGlyphIds)].sort((a, b) => {
    const ba = glyphBounds.get(a)!;
    const bb = glyphBounds.get(b)!;
    return ba.y - bb.y || ba.x - bb.x || a.localeCompare(b);
  });

  for (let i = 0; i < sortedIds.length; i++) {
    const idA = sortedIds[i]!;
    const boxA = glyphBounds.get(idA)!;
    if (boxA.width <= 0 || boxA.height <= 0) continue;

    for (let j = i + 1; j < sortedIds.length; j++) {
      const idB = sortedIds[j]!;
      const boxB = glyphBounds.get(idB)!;
      if (boxB.width <= 0 || boxB.height <= 0) continue;

      if (boxesOverlap(boxA, boxB, LABEL_COLLISION_CLEARANCE)) {
        boxB.y = boxA.y + boxA.height + 4;
      }
    }
  }

  // 4. Final-placement diagnostics (post-avoidance / post-nudge)
  const warnings: LayoutWarning[] = [];

  for (const context of pathLabelContexts) {
    const box = glyphBounds.get(context.glyphId);
    if (!box) continue;

    for (const obstacle of context.obstacles) {
      if (boxesOverlap(box, obstacle.bounds, LABEL_COLLISION_CLEARANCE)) {
        warnings.push(
          createLayoutWarning(
            "LABEL_OVERLAP",
            `Edge label "${context.glyphId}" overlaps Region "${obstacle.regionId}".`,
            [context.glyphId, context.pathId, obstacle.regionId]
          )
        );
      }
    }

    for (const divider of context.dividers) {
      if (boxStraddlesDivider(box, divider)) {
        warnings.push(
          createLayoutWarning(
            "LABEL_ON_HAIRLINE",
            `Edge label "${context.glyphId}" straddles a zone.lane divider (${divider.regionIds.join(", ")}).`,
            [context.glyphId, context.pathId, ...divider.regionIds]
          )
        );
      }
    }

    // Milestone-13 §3: a label must not sit on any routed connector stroke except
    // its own host segment (other connectors, and non-host segments of the host
    // connector, all count).
    const segmentHits = new Map<EntityID, number[]>();
    for (const segment of labelSegments) {
      if (
        segment.pathId === context.pathId &&
        segment.index === context.hostSegmentIndex
      ) {
        continue;
      }
      if (
        segmentIntersectsBoxInterior(
          segment.p0,
          segment.p1,
          box,
          LABEL_COLLISION_CLEARANCE
        )
      ) {
        const hits = segmentHits.get(segment.pathId) ?? [];
        hits.push(segment.index);
        segmentHits.set(segment.pathId, hits);
      }
    }
    for (const [otherPathId, indices] of [...segmentHits.entries()].sort((a, b) =>
      a[0].localeCompare(b[0])
    )) {
      warnings.push(
        createLayoutWarning(
          "LABEL_OVERLAP",
          `Edge label "${context.glyphId}" overlaps routed Path "${otherPathId}" segment(s) [${indices.join(", ")}].`,
          [context.glyphId, context.pathId, otherPathId],
          indices
        )
      );
    }
  }

  // Residual anchored-label overlaps after the deterministic nudge
  for (let i = 0; i < sortedIds.length; i++) {
    const idA = sortedIds[i]!;
    const boxA = glyphBounds.get(idA)!;
    if (boxA.width <= 0 || boxA.height <= 0) continue;

    for (let j = i + 1; j < sortedIds.length; j++) {
      const idB = sortedIds[j]!;
      const boxB = glyphBounds.get(idB)!;
      if (boxB.width <= 0 || boxB.height <= 0) continue;

      if (boxesOverlap(boxA, boxB, LABEL_COLLISION_CLEARANCE)) {
        warnings.push(
          createLayoutWarning(
            "LABEL_OVERLAP",
            `Anchored labels "${idA}" and "${idB}" overlap.`,
            [idA, idB]
          )
        );
      }
    }
  }

  return warnings;
}

// ============================================================================
// SHARED-TRUNK ORTHOGONAL BUS ROUTING (Milestone-15 §3)
// ============================================================================

/** Whether a port is one of the 4 explicit cardinal faces. */
function isExplicitCardinalPort(
  port: PathEndpoint["port"] | undefined
): port is "top" | "bottom" | "left" | "right" {
  return port === "top" || port === "bottom" || port === "left" || port === "right";
}

/** The cardinal face directly opposite `port` (used for bus fan-out pairing). */
function oppositeCardinalPort(
  port: "top" | "bottom" | "left" | "right"
): "top" | "bottom" | "left" | "right" {
  switch (port) {
    case "top":
      return "bottom";
    case "bottom":
      return "top";
    case "left":
      return "right";
    case "right":
      return "left";
  }
}

/**
 * M21 §1: whether `targetId` is *internal* to `hostId` — i.e. its solved bounds sit
 * strictly inside the host `Region`, or it is a `ContainConstraint` descendant of the
 * host (any layout, including `free` wraps) or reached through a nested embedded
 * `Field` (`parentRegionId` chain). Used to decide whether a connector into a mounted
 * port should attach on the port's inward (host-facing) or outward face.
 */
function isInternalMountTarget(
  sceneGraph: UniversalDiagramSceneGraph,
  targetId: EntityID,
  hostId: EntityID,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>
): boolean {
  if (targetId === hostId) return false;

  const targetGeom = pass3Regions.get(targetId);
  const hostGeom = pass3Regions.get(hostId);
  if (targetGeom && hostGeom) {
    const t = targetGeom.bounds;
    const h = hostGeom.bounds;
    const eps = 0.5;
    if (
      t.x >= h.x + eps &&
      t.y >= h.y + eps &&
      t.x + t.width <= h.x + h.width - eps &&
      t.y + t.height <= h.y + h.height - eps
    ) {
      return true;
    }
  }

  // Structural ancestry: ContainConstraint parent edges, else the `Field` hosting the
  // Region (a nested Field declares `parentRegionId` = its host Region).
  const containParent = new Map<EntityID, EntityID>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "contain") continue;
    for (const cid of cst.childIds) {
      if (!sceneGraph.entities.regions[cid]) continue;
      if (!containParent.has(cid)) containParent.set(cid, cst.parentRegionId);
    }
  }

  let cursor: EntityID | undefined = targetId;
  const seen = new Set<EntityID>();
  while (cursor && !seen.has(cursor)) {
    if (cursor === hostId) return true;
    seen.add(cursor);
    let next = containParent.get(cursor);
    if (!next) {
      const fieldId: EntityID | undefined = sceneGraph.entities.regions[cursor]?.fieldId;
      const field: Field | undefined = fieldId
        ? sceneGraph.entities.fields[fieldId]
        : undefined;
      next = field?.parentRegionId ?? undefined;
    }
    cursor = next;
  }
  return false;
}

/**
 * M21 §1: biases `port: "auto"` on a mounted Region. The inward face
 * (`oppositeCardinalPort(mount.position)`) is used **only** when the opposite endpoint
 * target is internal to the host (`isInternalMountTarget`), preserving composite
 * `part -> port` wiring. Every external target — including diagonal/lateral targets
 * outside the outward half-plane — attaches on the outward `mount.position` face so the
 * connector never enters or runs occluded behind the host `parentRegionId` body.
 * Prevents auto-port selection from picking a border-parallel face that would trip
 * `SEGMENT_ON_BORDER` against the host.
 */
function resolveMountPortBias(
  sceneGraph: UniversalDiagramSceneGraph,
  regionId: EntityID,
  oppositeTargetId: EntityID,
  pass3Regions: ReadonlyMap<EntityID, Pass3RegionGeometry>
): CardinalPort | undefined {
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "mount" || cst.entityId !== regionId) continue;
    if (!pass3Regions.has(cst.parentRegionId)) return undefined;
    return isInternalMountTarget(
      sceneGraph,
      oppositeTargetId,
      cst.parentRegionId,
      pass3Regions
    )
      ? oppositeCardinalPort(cst.position)
      : cst.position;
  }
  return undefined;
}

/** Forward clearance (px) from a `startPort` face to the opposite `Region`'s near face. */
function forwardClearanceFromFace(
  port: "top" | "bottom" | "left" | "right",
  startBounds: BoundingBox,
  endBounds: BoundingBox
): number {
  switch (port) {
    case "bottom":
      return endBounds.y - (startBounds.y + startBounds.height);
    case "top":
      return startBounds.y - (endBounds.y + endBounds.height);
    case "right":
      return endBounds.x - (startBounds.x + startBounds.width);
    case "left":
      return startBounds.x - (endBounds.x + endBounds.width);
  }
}

interface SharedTrunkRoute {
  pathId: EntityID;
  startTargetId: EntityID;
  endTargetId: EntityID;
  startPort: CardinalPort;
  endPort: CardinalPort;
  points: Point2D[];
}

interface SharedTrunkResult {
  /** pathId -> group key (only emitted bus paths). */
  groupByPath: Map<EntityID, string>;
  /** pathId -> precomputed bus route (only emitted bus paths). */
  routes: Map<EntityID, SharedTrunkRoute>;
}

/**
 * Detects multi-child `orthogonal` `connector.sync` fan-outs that share one
 * explicit cardinal start face and unifies their stems into a single trunk with
 * a shared crossbar (Milestone-15 §3). Groups are only emitted when the bus owns
 * the face, every target is at least `MIN_CONNECTOR_SEGMENT_PX` forward, and the
 * trunk/crossbar/drops clear every member's obstacle set; otherwise the group
 * re-enters the existing `[0.2, 0.8]` face-slot spreading (per-edge stems).
 *
 * The crossbar is placed by bisecting the widest divider-free sub-corridor
 * (ties toward the child side), which generalizes the 0/1-divider rule and never
 * lands on a `zone.lane` hairline even when the corridor contains two dividers.
 */
function computeSharedTrunkGroups(
  orderedPaths: readonly Path[],
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  pass2: Pass2State,
  pass3: Pass3State,
  resolver: DesignTokenResolver,
  freeWrapperIds: ReadonlySet<EntityID>,
  stretchRegionIds: ReadonlySet<EntityID>,
  childFieldsByRegion: ReadonlyMap<EntityID, Field[]>
): SharedTrunkResult {
  const groupByPath = new Map<EntityID, string>();
  const routes = new Map<EntityID, SharedTrunkRoute>();
  const emptyPaths = new Map<EntityID, RoutedPathResult>();
  const spaceXs = resolver.resolveNumericToken("space.xs", 4);
  const busPathTargetIds = collectPathTargetEntityIds(sceneGraph);

  interface BusCandidate {
    path: Path;
    startTargetId: EntityID;
    endTargetId: EntityID;
    startPort: "top" | "bottom" | "left" | "right";
    endPort: "top" | "bottom" | "left" | "right";
    startPoint: Point2D;
    endPoint: Point2D;
  }

  const faceAttachmentPaths = new Map<string, Set<EntityID>>();
  const addFaceAttachment = (
    regionId: EntityID,
    port: CardinalPort,
    pathId: EntityID
  ): void => {
    const key = `${regionId}::${port}`;
    const set = faceAttachmentPaths.get(key) ?? new Set<EntityID>();
    set.add(pathId);
    faceAttachmentPaths.set(key, set);
  };

  const candidatesByFace = new Map<string, BusCandidate[]>();

  for (const path of orderedPaths) {
    if (path.curveType !== "orthogonal") continue;

    const startTargetId = resolveEndpointTargetId(
      path.start,
      sceneGraph,
      pass3.regions,
      emptyPaths
    );
    const endTargetId = resolveEndpointTargetId(
      path.end,
      sceneGraph,
      pass3.regions,
      emptyPaths
    );
    const axial = pass2.pathAxialCoords.get(path.id);
    const startHint = getPreliminaryTargetHintPoint(
      startTargetId,
      axial,
      sceneGraph,
      pass3.regions,
      emptyPaths,
      path.start.port === "auto" ? undefined : path.start.port
    );
    const endHint = getPreliminaryTargetHintPoint(
      endTargetId,
      axial,
      sceneGraph,
      pass3.regions,
      emptyPaths,
      path.end.port === "auto" ? undefined : path.end.port
    );
    const startAttach = resolveEndpointPointAndPort(
      path.start,
      startTargetId,
      endHint,
      axial,
      pass3.regions,
      emptyPaths,
      undefined,
      undefined,
      undefined,
      { bounds: pass3.regions.get(endTargetId)?.bounds }
    );
    const endAttach = resolveEndpointPointAndPort(
      path.end,
      endTargetId,
      startAttach.point,
      axial,
      pass3.regions,
      emptyPaths,
      undefined,
      undefined,
      undefined,
      {
        port: startAttach.port,
        bounds: pass3.regions.get(startTargetId)?.bounds,
      }
    );

    if (pass3.regions.has(startTargetId) && startAttach.port !== "center") {
      addFaceAttachment(startTargetId, startAttach.port, path.id);
    }
    if (pass3.regions.has(endTargetId) && endAttach.port !== "center") {
      addFaceAttachment(endTargetId, endAttach.port, path.id);
    }

    if (
      path.semanticRole === "connector.sync" &&
      isExplicitCardinalPort(path.start.port) &&
      isExplicitCardinalPort(path.end.port) &&
      oppositeCardinalPort(path.start.port) === path.end.port &&
      pass3.regions.has(startTargetId)
    ) {
      const faceKey = `${path.fieldId}::${startTargetId}::${path.start.port}`;
      const list = candidatesByFace.get(faceKey) ?? [];
      list.push({
        path,
        startTargetId,
        endTargetId,
        startPort: path.start.port,
        endPort: path.end.port,
        startPoint: startAttach.point,
        endPoint: endAttach.point,
      });
      candidatesByFace.set(faceKey, list);
    }
  }

  if (candidatesByFace.size === 0) return { groupByPath, routes };

  const anchoredPathIds = new Set<EntityID>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type === "anchor" && sceneGraph.entities.paths[cst.targetId]) {
      anchoredPathIds.add(cst.targetId);
    }
  }

  const laneDividers = collectLaneDividers(
    sceneGraph,
    pass1,
    pass3,
    stretchRegionIds
  );

  for (const [faceKey, group] of [...candidatesByFace.entries()].sort((a, b) =>
    a[0].localeCompare(b[0])
  )) {
    if (group.length < 2) continue;

    const [, startRegionId, startPortRaw] = faceKey.split("::");
    if (!startRegionId) continue;
    const startPort = startPortRaw as "top" | "bottom" | "left" | "right";
    const startRegion = sceneGraph.entities.regions[startRegionId];
    if (!startRegion) continue;

    // Bus owns the face: no orthogonal path outside the group attaches here.
    const groupIds = new Set(group.map((c) => c.path.id));
    const attached = faceAttachmentPaths.get(`${startRegionId}::${startPort}`) ?? new Set();
    let ownsFace = true;
    for (const pid of attached) {
      if (!groupIds.has(pid)) {
        ownsFace = false;
        break;
      }
    }
    if (!ownsFace) continue;

    // No sibling has authored waypoints, an explicit start.t, a path-anchored
    // AnchorConstraint, or a Pass-2 axial lock.
    let eligible = true;
    for (const c of group) {
      if (
        (c.path.waypoints && c.path.waypoints.length > 0) ||
        c.path.start.t !== undefined ||
        anchoredPathIds.has(c.path.id) ||
        pass2.pathAxialCoords.has(c.path.id)
      ) {
        eligible = false;
        break;
      }
    }
    if (!eligible) continue;

    // Every target region lies >= 48px strictly forward of the start face
    // (a small tolerance absorbs flush-lane rounding: the shared-border clearance
    // is exactly `2 * laneInnerPad` and can compute as 47.998…).
    const startBounds = pass3.regions.get(startRegionId)!.bounds;
    for (const c of group) {
      const endReg = pass3.regions.get(c.endTargetId);
      if (!endReg) {
        eligible = false;
        break;
      }
      if (
        roundCoord(
          forwardClearanceFromFace(startPort, startBounds, endReg.bounds)
        ) < MIN_CONNECTOR_SEGMENT_PX
      ) {
        eligible = false;
        break;
      }
    }
    if (!eligible) continue;

    const isVertical = startPort === "bottom" || startPort === "top";
    const crossOf = (p: Point2D): number => (isVertical ? p.x : p.y);
    const normalOf = (p: Point2D): number => (isVertical ? p.y : p.x);

    // Sort members deterministically by opposite cross-axis coordinate then path id.
    group.sort((a, b) => {
      const diff = crossOf(a.endPoint) - crossOf(b.endPoint);
      if (Math.abs(diff) > 1e-6) return diff;
      return a.path.id.localeCompare(b.path.id);
    });

    const trunkStart = group[0]!.startPoint;
    const childEnds = group.map((c) => c.endPoint);
    const parentEdge = normalOf(trunkStart);
    const childIsHigh = startPort === "bottom" || startPort === "right";
    const childEdge = childIsHigh
      ? Math.min(...childEnds.map(normalOf))
      : Math.max(...childEnds.map(normalOf));
    const corridorLo = Math.min(parentEdge, childEdge);
    const corridorHi = Math.max(parentEdge, childEdge);

    const crossVals = [crossOf(trunkStart), ...childEnds.map(crossOf)];
    const crossMin = Math.min(...crossVals);
    const crossMax = Math.max(...crossVals);

    // Perpendicular dividers inside the corridor whose span covers the cross range.
    const dividerCoords: number[] = [];
    for (const d of laneDividers) {
      const isHorizontalDivider = Math.abs(d.y0 - d.y1) <= 1e-4;
      if (isVertical !== isHorizontalDivider) continue;
      if (!d.regionIds.every((rid) => sceneGraph.entities.regions[rid]?.fieldId === group[0]!.path.fieldId)) {
        continue;
      }
      const c = isVertical ? d.y0 : d.x0;
      if (!(c > corridorLo + 1e-6 && c < corridorHi - 1e-6)) continue;
      const dLo = isVertical ? Math.min(d.x0, d.x1) : Math.min(d.y0, d.y1);
      const dHi = isVertical ? Math.max(d.x0, d.x1) : Math.max(d.y0, d.y1);
      if (!(dLo <= crossMin + 1e-6 && dHi >= crossMax - 1e-6)) continue;
      dividerCoords.push(c);
    }

    // Bisect the widest divider-free sub-corridor. Equal-width sub-corridors tie
    // toward the PARENT side so the end segment (the arrow run into the target
    // region) stays long; a wider sub-corridor still wins outright.
    const cuts = [corridorLo, ...uniqueSortedNumbers(dividerCoords), corridorHi];
    let bestLo = corridorLo;
    let bestHi = corridorHi;
    let bestWidth = Number.NEGATIVE_INFINITY;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i]!;
      const b = cuts[i + 1]!;
      const w = b - a;
      if (w > bestWidth + 1e-6) {
        bestWidth = w;
        bestLo = a;
        bestHi = b;
      } else if (Math.abs(w - bestWidth) <= 1e-6) {
        const subParentDist = childIsHigh ? a - corridorLo : corridorHi - b;
        const bestParentDist = childIsHigh
          ? bestLo - corridorLo
          : corridorHi - bestHi;
        if (subParentDist < bestParentDist - 1e-6) {
          bestWidth = w;
          bestLo = a;
          bestHi = b;
        }
      }
    }
    const busCoord = (bestLo + bestHi) / 2;
    const trunkSplit: Point2D = isVertical
      ? { x: trunkStart.x, y: busCoord }
      : { x: busCoord, y: trunkStart.y };

    // Build candidate routes.
    const candidateRoutes = new Map<EntityID, SharedTrunkRoute>();
    for (const c of group) {
      const childTurn: Point2D = isVertical
        ? { x: c.endPoint.x, y: busCoord }
        : { x: busCoord, y: c.endPoint.y };
      const aligned =
        Math.abs(crossOf(c.endPoint) - crossOf(trunkStart)) <= 0.5;
      const points = aligned
        ? [{ ...trunkStart }, { ...c.endPoint }]
        : [
            { ...trunkStart },
            { ...trunkSplit },
            { ...childTurn },
            { ...c.endPoint },
          ];
      candidateRoutes.set(c.path.id, {
        pathId: c.path.id,
        startTargetId: c.startTargetId,
        endTargetId: c.endTargetId,
        startPort: c.startPort,
        endPort: c.endPort,
        points,
      });
    }

    // Obstacle validation: shared stem + each member's crossbar/drop must clear
    // every member's inflated obstacle set (space.xs).
    let valid = true;
    for (const c of group) {
      const obstacles = collectObstaclesForPath(
        c.startTargetId,
        c.endTargetId,
        trunkStart,
        c.endPoint,
        sceneGraph,
        pass3.regions,
        freeWrapperIds,
        stretchRegionIds,
        childFieldsByRegion,
        collectOwnedDescendantRegionIds(
          sceneGraph,
          new Set<EntityID>([c.startTargetId, c.endTargetId]),
          busPathTargetIds,
          pass3.regions
        )
      );
      const inflated = obstacles.map((o) => ({
        x: o.x - spaceXs,
        y: o.y - spaceXs,
        width: o.width + 2 * spaceXs,
        height: o.height + 2 * spaceXs,
      }));
      const pts = candidateRoutes.get(c.path.id)!.points;
      for (let i = 0; i + 1 < pts.length && valid; i++) {
        for (const obs of inflated) {
          if (segmentIntersectsBoxInterior(pts[i]!, pts[i + 1]!, obs, 0.05)) {
            valid = false;
            break;
          }
        }
      }
      if (!valid) break;
    }
    if (!valid) continue;

    for (const [pid, route] of candidateRoutes) {
      groupByPath.set(pid, faceKey);
      routes.set(pid, route);
    }
  }

  return { groupByPath, routes };
}

// ============================================================================
// PASS 4 ENTRY POINT
// ============================================================================

/**
 * Pass 4 — Obstacle-Aware Routing & Anchor Placement:
 * 1. Resolves `PathEndpoint.targetIds` fallback lists in topological wave order,
 *    preserving Pass-2 solved axial coordinates on horizontal/vertical sequence Paths.
 * 2. Routes `orthogonal`, `linear`, `bezier`, and `arc` trajectories around `strict`
 *    Field containers and sibling obstacles while crossing `permeable` Field borders.
 * 3. Refines `boundary_driven` Region polygons from exact routed perimeter Paths.
 * 4. Resolves all `AnchorConstraint`s (including labels on Pass-3 `BooleanGeometry`
 *    derived Regions) with normal stroke clearance and deterministic collision nudging.
 */
export function runPass4Routing(
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  pass2: Pass2State,
  pass3: Pass3State,
  resolver: DesignTokenResolver
): Pass4State {
  const routedPaths = new Map<EntityID, RoutedPathResult>();
  const glyphBounds = new Map<EntityID, BoundingBox>();

  // §2b: outward polar `arc` corner clearance (token-driven, `6px` fallback)
  const arcClearance = resolver.resolveNumericToken("space.xs", 6);

  for (const [gid, box] of pass2.glyphBounds.entries()) {
    glyphBounds.set(gid, { ...box });
  }

  const freeWrapperIds = new Set<EntityID>();
  const stretchRegionIds = new Set<EntityID>();

  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type === "contain" && cst.layout === "free") {
      const hasRegionChild = cst.childIds.some(
        (cid) => Boolean(sceneGraph.entities.regions[cid])
      );
      if (hasRegionChild) {
        freeWrapperIds.add(cst.parentRegionId);
      }
    } else if (cst.type === "track" && cst.alignInTrack === "stretch") {
      stretchRegionIds.add(cst.entityId);
    }
  }

  const childFieldsByRegion = new Map<EntityID, Field[]>();
  for (const f of Object.values(sceneGraph.entities.fields)) {
    if (f.parentRegionId) {
      const list = childFieldsByRegion.get(f.parentRegionId) ?? [];
      list.push(f);
      childFieldsByRegion.set(f.parentRegionId, list);
    }
  }

  // §0: connectable endpoint targets across all Paths (used to keep mounted ports
  // as obstacles while exempting decorative, un-targeted tabs owned by a target).
  const pathTargetIds = collectPathTargetEntityIds(sceneGraph);

  // §Iteration-1: decorative (un-targeted) mounted ports per host Region, so a
  // connector attaching to the host face avoids landing on a port it does not
  // target (which would visually impersonate a connection).
  // §Iteration-2: clear a nudged endpoint by `space.sm` so it does not sit
  // uncomfortably close to the port footprint.
  const softClearance = resolver.resolveNumericToken("space.sm", 8);
  const decorativeMountBounds = new Map<EntityID, BoundingBox[]>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "mount") continue;
    if (pathTargetIds.has(cst.entityId)) continue;
    const box = pass3.regions.get(cst.entityId)?.bounds;
    if (!box) continue;
    const list = decorativeMountBounds.get(cst.parentRegionId) ?? [];
    list.push(box);
    decorativeMountBounds.set(cst.parentRegionId, list);
  }
  const softAvoid = { boundsByHost: decorativeMountBounds, clearance: softClearance };

  // §Iteration-1: node label Glyph boxes per owning Region (a connector must not be
  // drawn through another node's label).
  const regionLabelBoxes = collectRegionLabelGlyphBoxes(sceneGraph, glyphBounds);

  const allPaths = Object.values(sceneGraph.entities.paths).sort((a, b) =>
    a.id.localeCompare(b.id)
  );
  const pathIdSet = new Set(allPaths.map((p) => p.id));
  const topoPaths = sortPathsTopologically(allPaths, pathIdSet);
  // Stable partition: route satellite/annotation callouts (`connector.async`)
  // *last* so they can treat the already-placed flow connectors (ring arcs,
  // other callouts) as obstacles and route around them. Non-async paths keep
  // their topological order; async paths do not depend on routed paths, so
  // their standalone routes are unchanged except where avoidance now applies.
  const orderedPaths = [
    ...topoPaths.filter((p) => p.semanticRole !== "connector.async"),
    ...topoPaths.filter((p) => p.semanticRole === "connector.async"),
  ];

  // Milestone-15 §3: detect eligible multi-child fan-outs and unify their stems
  // into a shared orthogonal trunk (validated groups bypass per-edge routing).
  const sharedTrunk = computeSharedTrunkGroups(
    orderedPaths,
    sceneGraph,
    pass1,
    pass2,
    pass3,
    resolver,
    freeWrapperIds,
    stretchRegionIds,
    childFieldsByRegion
  );

  const faceSlotAssignments = computeMultiPortFaceSlots(
    orderedPaths,
    sceneGraph,
    pass2,
    pass3.regions,
    new Set(sharedTrunk.routes.keys())
  );

  // 1. Route Paths in topological wave order
  for (const path of orderedPaths) {
    const startTargetId = resolveEndpointTargetId(
      path.start,
      sceneGraph,
      pass3.regions,
      routedPaths
    );
    const endTargetId = resolveEndpointTargetId(
      path.end,
      sceneGraph,
      pass3.regions,
      routedPaths
    );

    // Milestone-15 §3: emit the precomputed shared-trunk bus route verbatim.
    const busRoute = sharedTrunk.routes.get(path.id);
    if (busRoute) {
      const points = removeReversalSpikes(
        dedupeConsecutivePoints(busRoute.points)
      );
      routedPaths.set(path.id, {
        id: path.id,
        resolvedStartTargetId: busRoute.startTargetId,
        resolvedEndTargetId: busRoute.endTargetId,
        startPort: busRoute.startPort,
        endPort: busRoute.endPort,
        points,
        curveGeometry: { kind: "polyline" },
        svgPathData: formatCurveSvgPath(points, { kind: "polyline" }),
        totalLength: computePolylineLength(points),
        bounds: computePointsBounds(points),
      });
      continue;
    }

    const axial = pass2.pathAxialCoords.get(path.id);
    const startHint = getTargetHintPoint(
      startTargetId,
      axial,
      pass3.regions,
      routedPaths,
      path.start.port === "auto" ? undefined : path.start.port
    );
    const endHint = getTargetHintPoint(
      endTargetId,
      axial,
      pass3.regions,
      routedPaths,
      path.end.port === "auto" ? undefined : path.end.port
    );

    const startSlot = faceSlotAssignments.get(`${path.id}:start`);
    const endSlot = faceSlotAssignments.get(`${path.id}:end`);

    // §2b: outward perimeter auto-port selection for polar `arc` ring nodes
    let arcStartOverride: CardinalPort | undefined;
    let arcEndOverride: CardinalPort | undefined;
    const arcOrigin =
      path.curveType === "arc"
        ? pass2.fields.get(path.fieldId)?.polarOrigin
        : undefined;
    if (arcOrigin) {
      const sReg = pass3.regions.get(startTargetId);
      const eReg = pass3.regions.get(endTargetId);
      if (
        sReg &&
        !regionContainsPoint(sReg, arcOrigin) &&
        (!path.start.port || path.start.port === "auto")
      ) {
        arcStartOverride = selectOutwardArcPort(
          sReg,
          eReg?.centroid ?? endHint,
          arcOrigin
        );
      }
      if (
        eReg &&
        !regionContainsPoint(eReg, arcOrigin) &&
        (!path.end.port || path.end.port === "auto")
      ) {
        arcEndOverride = selectOutwardArcPort(
          eReg,
          sReg?.centroid ?? startHint,
          arcOrigin
        );
      }
    }

    // §1: co-circular polar arc — same-radius auto `arc`s route along the exact shared circle.
    const coCircularArc =
      arcOrigin && path.curveType === "arc"
        ? resolveCoCircularArc(
            path,
            startTargetId,
            endTargetId,
            arcOrigin,
            sceneGraph.entities.fields[path.fieldId],
            pass3.regions,
            sceneGraph.entities.regions
          )
        : null;

    // M21 §1: bias `auto` ports on mounted Regions — inward (host-facing) only for
    // internal descendants, outward (the straddled host edge) for every external
    // target, so connectors never run border-parallel to / behind the host.
    const mountStartPort =
      !path.start.port || path.start.port === "auto"
        ? resolveMountPortBias(sceneGraph, startTargetId, endTargetId, pass3.regions)
        : undefined;

    const startAttach = resolveEndpointPointAndPort(
      path.start,
      startTargetId,
      endHint,
      axial,
      pass3.regions,
      routedPaths,
      mountStartPort ?? arcStartOverride ?? startSlot?.port,
      startSlot?.t,
      softAvoid,
      { bounds: pass3.regions.get(endTargetId)?.bounds }
    );
    const mountEndPort =
      !path.end.port || path.end.port === "auto"
        ? resolveMountPortBias(
            sceneGraph,
            endTargetId,
            startTargetId,
            pass3.regions
          )
        : undefined;
    const endAttach = resolveEndpointPointAndPort(
      path.end,
      endTargetId,
      startAttach.point,
      axial,
      pass3.regions,
      routedPaths,
      mountEndPort ?? arcEndOverride ?? endSlot?.port,
      endSlot?.t,
      softAvoid,
      {
        port: startAttach.port,
        bounds: pass3.regions.get(startTargetId)?.bounds,
      }
    );

    const startPt = startAttach.point;
    const endPt = endAttach.point;

    let points: Point2D[];
    let curveGeometry: PathCurveGeometry;

    if (path.curveType === "linear") {
      points = simplifyPolyline([startPt, ...(path.waypoints ?? []), endPt]);
      if (points.length === 1) {
        points = [startPt, endPt];
      }
      curveGeometry = { kind: "polyline" };
    } else if (path.curveType === "bezier") {
      const dist = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);
      const ctrlDist = Math.max(24, dist * 0.4);
      const sVec = portUnitVector(startAttach.port);
      const eVec = portUnitVector(endAttach.port);

      const c1: Point2D =
        path.waypoints && path.waypoints.length >= 1
          ? { ...path.waypoints[0]! }
          : sVec.x !== 0 || sVec.y !== 0
            ? { x: startPt.x + sVec.x * ctrlDist, y: startPt.y + sVec.y * ctrlDist }
            : { x: startPt.x + (endPt.x - startPt.x) * 0.4, y: startPt.y };

      const c2: Point2D =
        path.waypoints && path.waypoints.length >= 2
          ? { ...path.waypoints[path.waypoints.length - 1]! }
          : eVec.x !== 0 || eVec.y !== 0
            ? { x: endPt.x + eVec.x * ctrlDist, y: endPt.y + eVec.y * ctrlDist }
            : { x: endPt.x - (endPt.x - startPt.x) * 0.4, y: endPt.y };

      points = sampleCubicBezier(startPt, c1, c2, endPt, 24);
      curveGeometry = { kind: "bezier", p0: startPt, c1, c2, p3: endPt };
    } else if (path.curveType === "arc") {
      const fieldLayout = pass2.fields.get(path.fieldId);
      const origin = fieldLayout?.polarOrigin;

      if (coCircularArc) {
        // §1: exact co-circular trajectory on the shared solved circle.
        points = coCircularArc.points;
        curveGeometry = coCircularArc.curveGeometry;
      } else if (origin) {
        const adjacentIds = Object.keys(sceneGraph.entities.regions)
          .filter(
            (rid) =>
              rid !== startTargetId &&
              rid !== endTargetId &&
              sceneGraph.entities.regions[rid]?.fieldId === path.fieldId
          )
          .sort();
        const adjacentRegions: Pass3RegionGeometry[] = [];
        for (const rid of adjacentIds) {
          const geom = pass3.regions.get(rid);
          if (geom) adjacentRegions.push(geom);
        }

        const arc = routePolarArc(
          startPt,
          endPt,
          startAttach.port,
          endAttach.port,
          pass3.regions.get(startTargetId),
          pass3.regions.get(endTargetId),
          adjacentRegions,
          origin,
          arcClearance
        );
        points = arc.points;
        curveGeometry = arc.curveGeometry;
      } else {
        const chord = Math.hypot(endPt.x - startPt.x, endPt.y - startPt.y);
        const radius = Math.max(16, chord * 0.85);
        const midX = (startPt.x + endPt.x) / 2;
        const midY = (startPt.y + endPt.y) / 2;
        const nx = chord > 1e-6 ? -(endPt.y - startPt.y) / chord : 0;
        const ny = chord > 1e-6 ? (endPt.x - startPt.x) / chord : -1;
        const sagitta =
          radius - Math.sqrt(Math.max(0, radius * radius - (chord * chord) / 4));
        const apex = { x: midX + nx * sagitta, y: midY + ny * sagitta };
        points = sampleCubicBezier(
          startPt,
          { x: (startPt.x + 2 * apex.x) / 3, y: (startPt.y + 2 * apex.y) / 3 },
          { x: (endPt.x + 2 * apex.x) / 3, y: (endPt.y + 2 * apex.y) / 3 },
          endPt,
          20
        );
        curveGeometry = {
          kind: "arc",
          start: startPt,
          end: endPt,
          rx: radius,
          ry: radius,
          largeArcFlag: 0,
          sweepFlag: 1,
        };
      }
    } else {
      // orthogonal
      // §2: region-only obstacles define the "real" `Region` borders the
      // `SEGMENT_ON_BORDER` detector checks; synthetic routed-segment keep-outs and
      // label glyph boxes must NOT gate the border-clear channel guard.
      const regionObstacles = collectObstaclesForPath(
        startTargetId,
        endTargetId,
        startPt,
        endPt,
        sceneGraph,
        pass3.regions,
        freeWrapperIds,
        stretchRegionIds,
        childFieldsByRegion,
        collectOwnedDescendantRegionIds(
          sceneGraph,
          new Set<EntityID>([startTargetId, endTargetId]),
          pathTargetIds,
          pass3.regions
        )
      );
      let obstacles = [...regionObstacles];
      // Satellite callouts route last and avoid crossing the connectors already
      // placed before them (ring arcs, other callouts) by treating each routed
      // segment as a thin keep-out obstacle.
      if (path.semanticRole === "connector.async") {
        obstacles = [
          ...obstacles,
          ...routedPathSegmentObstacles(routedPaths, arcClearance),
        ];
      }

      // §Iteration-1: a connector must not be drawn through another node's label.
      // Only add label boxes whose owning Region is NOT already a routing obstacle
      // (i.e. excluded permeable containers / wrappers / endpoint-hosting Regions) —
      // labels inside a blocked Region are already protected by its inflation.
      const labelBoxes: BoundingBox[] = [];
      for (const [regionId, boxes] of regionLabelBoxes) {
        if (regionId === startTargetId || regionId === endTargetId) continue;
        for (const box of boxes) {
          const covered = obstacles.some(
            (o) =>
              box.x >= o.x - 1e-6 &&
              box.y >= o.y - 1e-6 &&
              box.x + box.width <= o.x + o.width + 1e-6 &&
              box.y + box.height <= o.y + o.height + 1e-6
          );
          if (!covered) labelBoxes.push(box);
        }
      }
      if (labelBoxes.length > 0) {
        obstacles = [...obstacles, ...labelBoxes];
      }

      // §2: the host Region of a mounted target keeps its raw (un-inflated) bounds
      // so a 12–16px port's 6–8px overhang stays clear of the 10px inflation.
      // §0: also include the host's non-free contained child Regions (compartments)
      // so a small port on a compartmented node is never swallowed by their inflation.
      const nonInflatedObstacleBounds: BoundingBox[] = [];
      for (const targetId of [startTargetId, endTargetId]) {
        for (const cst of sceneGraph.operators.constraints) {
          if (cst.type !== "mount" || cst.entityId !== targetId) continue;
          const hostId = cst.parentRegionId;
          const hostOwned = collectOwnedDescendantRegionIds(
            sceneGraph,
            new Set<EntityID>([hostId]),
            pathTargetIds,
            pass3.regions
          );
          for (const rid of [hostId, ...hostOwned]) {
            const bounds = pass3.regions.get(rid)?.bounds;
            if (bounds) nonInflatedObstacleBounds.push(bounds);
          }
        }
      }

      // M21 §4: a straight-lane alignment must never cross an already-routed sibling
      // connector (`PATH_CROSSING`). Thin keep-outs around each routed segment let the
      // §3 fast-path reject a crossing lane and fall through to the A* router, which
      // re-selects a clear lane (or detours) instead.
      const crossingObstacles = routedPathSegmentObstacles(
        routedPaths,
        ROUTE_BORDER_EPS
      );

      points = routeOrthogonalPath(
        path,
        startPt,
        startAttach.port,
        endPt,
        endAttach.port,
        startTargetId,
        endTargetId,
        axial,
        pass3.regions,
        obstacles,
        sceneGraph,
        nonInflatedObstacleBounds,
        regionObstacles,
        crossingObstacles
      );
      curveGeometry = { kind: "polyline" };
    }

    // Polyline hygiene: strip consecutive duplicate vertices (`< 1e-3`) and any
    // collinear reversal spikes before emission.
    points = removeReversalSpikes(dedupeConsecutivePoints(points));

    const totalLength = computePolylineLength(points);
    const bounds = computePointsBounds(points);
    const svgPathData = formatCurveSvgPath(points, curveGeometry);

    routedPaths.set(path.id, {
      id: path.id,
      resolvedStartTargetId: startTargetId,
      resolvedEndTargetId: endTargetId,
      startPort: startAttach.port,
      endPort: endAttach.port,
      points,
      curveGeometry,
      svgPathData,
      totalLength,
      bounds,
    });
  }

  // 2. Refine `boundary_driven` Regions from exact routed Path point chains before resolving Anchors
  for (const regionId of Object.keys(sceneGraph.entities.regions).sort()) {
    const region = sceneGraph.entities.regions[regionId]!;
    if (region.definition.mode !== "boundary_driven") continue;

    const chains: Point2D[][] = [];
    for (const pid of region.definition.boundaryPathIds) {
      const rp = routedPaths.get(pid);
      if (rp && rp.points.length > 0) {
        chains.push(rp.points);
      }
    }
    const polygons = assembleBoundaryLoopPolygon(chains);
    const polyBounds = computeMultiPolygonBounds(polygons);
    if (polyBounds) {
      const centroid = computeMultiPolygonCentroid(polygons, polyBounds);
      pass3.regions.set(regionId, {
        id: regionId,
        bounds: polyBounds,
        polygons,
        centroid,
      });
    }
  }

  // 3. Resolve all AnchorConstraints (Guardrail #4: runs post-Pass 3 & post-routing)
  const warnings = resolveAllAnchorConstraints(
    sceneGraph,
    pass1,
    pass3,
    routedPaths,
    resolver,
    glyphBounds,
    freeWrapperIds,
    stretchRegionIds
  );

  return {
    paths: routedPaths,
    glyphBounds,
    warnings,
    sharedTrunkGroups: sharedTrunk.groupByPath,
  };
}
