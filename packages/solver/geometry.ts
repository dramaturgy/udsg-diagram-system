// ============================================================================
// PURE DETERMINISTIC 2D GEOMETRY & POLYGON UTILITIES
// ============================================================================

export interface Point2D {
  x: number;
  y: number;
}

export interface BoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PolygonPair = [number, number];
export type PolygonRing = PolygonPair[];
export type PolygonShape = PolygonRing[];
export type MultiPolygonGeometry = PolygonShape[];

const ELLIPSE_SEGMENTS = 48;

/**
 * Rounds floating-point numbers to 1e-2 precision and normalizes `-0` to `0`
 * for strict cross-platform byte-identical determinism.
 */
export function roundCoord(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function roundPoint(pt: Point2D): Point2D {
  return { x: roundCoord(pt.x), y: roundCoord(pt.y) };
}

export function roundBox(box: BoundingBox): BoundingBox {
  return {
    x: roundCoord(box.x),
    y: roundCoord(box.y),
    width: roundCoord(Math.max(0, box.width)),
    height: roundCoord(Math.max(0, box.height)),
  };
}

export function clamp(value: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.min(Math.max(value, min), max);
}

/**
 * Strict interior bounding-box overlap check (`eps` tolerance avoids false positives on shared borders).
 */
export function boxesOverlap(
  a: BoundingBox,
  b: BoundingBox,
  eps = 0.01
): boolean {
  if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) {
    return false;
  }
  return (
    a.x + eps < b.x + b.width &&
    a.x + a.width - eps > b.x &&
    a.y + eps < b.y + b.height &&
    a.y + a.height - eps > b.y
  );
}

export function closeRing(points: PolygonPair[]): PolygonRing {
  if (points.length === 0) return [];
  const first = points[0]!;
  const last = points[points.length - 1]!;
  if (first[0] === last[0] && first[1] === last[1]) {
    return points;
  }
  return [...points, [first[0], first[1]]];
}

/**
 * Resolves the `folded_corner` cut size `f` for a solved region, clamped to
 * `[0.05, 0.45] * min(width, height)` so the fold never eats more than half the
 * shorter edge (keeping all four `t = 0.5` face midpoints on flat edges).
 */
export function foldedCornerFoldSize(
  foldRatio: number | undefined,
  width: number,
  height: number
): number {
  const r = clamp(foldRatio ?? 0.18, 0.05, 0.45);
  return r * Math.min(width, height);
}

/** Which corner a `cut_corner` polygon clips (default `"bottom-right"`). */
export type CutCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/**
 * Resolves the `cut_corner` cut size `f` for a solved region, clamped to
 * `[0.05, 0.5] * min(width, height)`.
 */
export function cutCornerCutSize(
  cutRatio: number | undefined,
  width: number,
  height: number
): number {
  const r = clamp(cutRatio ?? 0.4, 0.05, 0.5);
  return r * Math.min(width, height);
}

/**
 * Discretizes a solved parametric `Region` shape into a closed polygon ring.
 */
export function discretizeParametricShape(
  shape:
    | "rectangle"
    | "circle"
    | "ellipse"
    | "diamond"
    | "hexagon"
    | "cylinder"
    | "trapezoid"
    | "folded_corner"
    | "cut_corner",
  bounds: BoundingBox,
  options?: {
    topWidthRatio?: number;
    foldRatio?: number;
    cutRatio?: number;
    cutCorner?: CutCorner;
  }
): MultiPolygonGeometry {
  const { x, y, width: w, height: h } = bounds;
  if (w <= 0 || h <= 0) {
    return [];
  }

  const cx = x + w / 2;
  const cy = y + h / 2;

  switch (shape) {
    case "rectangle": {
      return [
        [
          [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
            [x, y],
          ],
        ],
      ];
    }

    case "diamond": {
      return [
        [
          [
            [cx, y],
            [x + w, cy],
            [cx, y + h],
            [x, cy],
            [cx, y],
          ],
        ],
      ];
    }

    case "hexagon": {
      const inset = w * 0.18;
      return [
        [
          [
            [x + inset, y],
            [x + w - inset, y],
            [x + w, cy],
            [x + w - inset, y + h],
            [x + inset, y + h],
            [x, cy],
            [x + inset, y],
          ],
        ],
      ];
    }

    case "trapezoid": {
      const r = options?.topWidthRatio ?? 0.6;
      // `k <= 1` is the narrow-to-wide edge ratio; widths stay centered on `x`/`w`.
      const topW = r <= 1 ? w * r : w;
      const botW = r <= 1 ? w : w / r;
      const topLeftX = x + (w - topW) / 2;
      const topRightX = x + (w + topW) / 2;
      const botLeftX = x + (w - botW) / 2;
      const botRightX = x + (w + botW) / 2;

      const ring: PolygonRing = [];
      // Degenerate `r === 0` collapses the top edge into a single apex vertex.
      if (topW > 1e-6) {
        ring.push([topLeftX, y], [topRightX, y]);
      } else {
        ring.push([cx, y]);
      }
      ring.push([botRightX, y + h]);
      if (botW > 1e-6) {
        ring.push([botLeftX, y + h]);
      }
      ring.push([ring[0]![0], ring[0]![1]]);
      return [[ring]];
    }

    case "folded_corner": {
      // Note surface: top-right corner cut by a fold of size `f`.
      const f = foldedCornerFoldSize(options?.foldRatio, w, h);
      return [
        [
          [
            [x, y],
            [x + w - f, y],
            [x + w, y + f],
            [x + w, y + h],
            [x, y + h],
            [x, y],
          ],
        ],
      ];
    }

    case "cut_corner": {
      // Plain pentagon with one corner cut (no fold crease), e.g. a UML frame
      // operator tab.
      const f = cutCornerCutSize(options?.cutRatio, w, h);
      const cut = options?.cutCorner ?? "bottom-right";
      let ring: PolygonRing;
      switch (cut) {
        case "top-left":
          ring = [
            [x + f, y],
            [x + w, y],
            [x + w, y + h],
            [x, y + h],
            [x, y + f],
            [x + f, y],
          ];
          break;
        case "top-right":
          ring = [
            [x, y],
            [x + w - f, y],
            [x + w, y + f],
            [x + w, y + h],
            [x, y + h],
            [x, y],
          ];
          break;
        case "bottom-left":
          ring = [
            [x, y],
            [x + w, y],
            [x + w, y + h],
            [x + f, y + h],
            [x, y + h - f],
            [x, y],
          ];
          break;
        case "bottom-right":
        default:
          ring = [
            [x, y],
            [x + w, y],
            [x + w, y + h - f],
            [x + w - f, y + h],
            [x, y + h],
            [x, y],
          ];
          break;
      }
      return [[ring]];
    }

    case "circle": {
      const r = Math.min(w, h) / 2;
      const ring: PolygonRing = [];
      for (let i = 0; i < ELLIPSE_SEGMENTS; i++) {
        const theta = (2 * Math.PI * i) / ELLIPSE_SEGMENTS;
        ring.push([cx + r * Math.cos(theta), cy + r * Math.sin(theta)]);
      }
      ring.push([ring[0]![0], ring[0]![1]]);
      return [[ring]];
    }

    case "ellipse": {
      const rx = w / 2;
      const ry = h / 2;
      const ring: PolygonRing = [];
      for (let i = 0; i < ELLIPSE_SEGMENTS; i++) {
        const theta = (2 * Math.PI * i) / ELLIPSE_SEGMENTS;
        ring.push([cx + rx * Math.cos(theta), cy + ry * Math.sin(theta)]);
      }
      ring.push([ring[0]![0], ring[0]![1]]);
      return [[ring]];
    }

    case "cylinder": {
      const rx = w / 2;
      const capRy = Math.min(14, Math.max(6, h * 0.14));
      const halfSegs = ELLIPSE_SEGMENTS / 2;
      const ring: PolygonRing = [];

      // Top elliptical arc (left -> top -> right: angle PI -> 2*PI)
      const topCy = y + capRy;
      for (let i = 0; i <= halfSegs; i++) {
        const theta = Math.PI + (Math.PI * i) / halfSegs;
        ring.push([cx + rx * Math.cos(theta), topCy + capRy * Math.sin(theta)]);
      }

      // Bottom elliptical arc (right -> bottom -> left: angle 0 -> PI)
      const botCy = y + h - capRy;
      for (let i = 0; i <= halfSegs; i++) {
        const theta = (Math.PI * i) / halfSegs;
        ring.push([cx + rx * Math.cos(theta), botCy + capRy * Math.sin(theta)]);
      }

      ring.push([ring[0]![0], ring[0]![1]]);
      return [[ring]];
    }
  }
}

/**
 * Computes the tight axis-aligned bounding box of a `MultiPolygonGeometry`.
 */
export function computeMultiPolygonBounds(
  multiPoly: MultiPolygonGeometry
): BoundingBox | null {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let hasPoint = false;

  for (const poly of multiPoly) {
    for (const ring of poly) {
      for (const [px, py] of ring) {
        hasPoint = true;
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
    }
  }

  if (!hasPoint) return null;
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

function pointInRing(pt: Point2D, ring: PolygonRing): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0];
    const yi = ring[i]![1];
    const xj = ring[j]![0];
    const yj = ring[j]![1];

    const intersects =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function pointInMultiPolygon(
  pt: Point2D,
  multiPoly: MultiPolygonGeometry
): boolean {
  for (const poly of multiPoly) {
    if (poly.length === 0) continue;
    if (!pointInRing(pt, poly[0]!)) continue;
    let inHole = false;
    for (let r = 1; r < poly.length; r++) {
      if (pointInRing(pt, poly[r]!)) {
        inHole = true;
        break;
      }
    }
    if (!inHole) return true;
  }
  return false;
}

function ringSignedAreaAndCentroid(ring: PolygonRing): {
  area: number;
  cxMoment: number;
  cyMoment: number;
} {
  let crossSum = 0;
  let cxMoment = 0;
  let cyMoment = 0;
  const n = ring.length;
  if (n < 3) return { area: 0, cxMoment: 0, cyMoment: 0 };

  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[i + 1]!;
    const cross = x0 * y1 - x1 * y0;
    crossSum += cross;
    cxMoment += (x0 + x1) * cross;
    cyMoment += (y0 + y1) * cross;
  }

  // Handle unclosed ring defensively
  const first = ring[0]!;
  const last = ring[n - 1]!;
  if (first[0] !== last[0] || first[1] !== last[1]) {
    const cross = last[0] * first[1] - first[0] * last[1];
    crossSum += cross;
    cxMoment += (last[0] + first[0]) * cross;
    cyMoment += (last[1] + first[1]) * cross;
  }

  return { area: crossSum / 2, cxMoment, cyMoment };
}

/**
 * Computes a deterministic visual centroid for a `MultiPolygonGeometry`.
 * Uses area-weighted shoelace moments and verifies interior containment
 * (falling back to widest interior scanline chord for concave crescents/rings).
 */
export function computeMultiPolygonCentroid(
  multiPoly: MultiPolygonGeometry,
  fallbackBounds: BoundingBox
): Point2D {
  if (multiPoly.length === 0) {
    return {
      x: fallbackBounds.x + fallbackBounds.width / 2,
      y: fallbackBounds.y + fallbackBounds.height / 2,
    };
  }

  let totalArea = 0;
  let weightedX = 0;
  let weightedY = 0;

  for (const poly of multiPoly) {
    if (poly.length === 0) continue;
    const outer = ringSignedAreaAndCentroid(poly[0]!);
    const outerAbsArea = Math.abs(outer.area);
    if (outerAbsArea <= 1e-6) continue;

    const outerSign = outer.area >= 0 ? 1 : -1;
    let polyArea = outerAbsArea;
    let polyCxMoment = outerSign * outer.cxMoment;
    let polyCyMoment = outerSign * outer.cyMoment;

    for (let r = 1; r < poly.length; r++) {
      const hole = ringSignedAreaAndCentroid(poly[r]!);
      const holeAbsArea = Math.abs(hole.area);
      const holeSign = hole.area >= 0 ? 1 : -1;
      polyArea -= holeAbsArea;
      polyCxMoment -= holeSign * hole.cxMoment;
      polyCyMoment -= holeSign * hole.cyMoment;
    }

    if (polyArea > 1e-6) {
      const polyCx = polyCxMoment / (6 * polyArea);
      const polyCy = polyCyMoment / (6 * polyArea);
      totalArea += polyArea;
      weightedX += polyCx * polyArea;
      weightedY += polyCy * polyArea;
    }
  }

  const candidate: Point2D =
    totalArea > 1e-6
      ? { x: weightedX / totalArea, y: weightedY / totalArea }
      : {
          x: fallbackBounds.x + fallbackBounds.width / 2,
          y: fallbackBounds.y + fallbackBounds.height / 2,
        };

  if (pointInMultiPolygon(candidate, multiPoly)) {
    return candidate;
  }

  // Concave crescent / hole fallback: scan horizontal chords and pick midpoint of widest interior span
  const bounds = computeMultiPolygonBounds(multiPoly) ?? fallbackBounds;
  let bestPoint = candidate;
  let bestChordWidth = -1;
  const sampleRows = 9;

  for (let s = 1; s <= sampleRows; s++) {
    const scanY =
      s === Math.ceil(sampleRows / 2)
        ? candidate.y
        : bounds.y + (bounds.height * s) / (sampleRows + 1);

    const xIntersections: number[] = [];
    for (const poly of multiPoly) {
      for (const ring of poly) {
        for (let i = 0; i < ring.length - 1; i++) {
          const [x0, y0] = ring[i]!;
          const [x1, y1] = ring[i + 1]!;
          if (y0 > scanY !== y1 > scanY) {
            const xCross = x0 + ((scanY - y0) * (x1 - x0)) / (y1 - y0);
            xIntersections.push(xCross);
          }
        }
      }
    }

    xIntersections.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xIntersections.length; k++) {
      const midX = (xIntersections[k]! + xIntersections[k + 1]!) / 2;
      const width = xIntersections[k + 1]! - xIntersections[k]!;
      const testPt = { x: midX, y: scanY };
      if (width > bestChordWidth && pointInMultiPolygon(testPt, multiPoly)) {
        bestChordWidth = width;
        bestPoint = testPt;
      }
    }
  }

  return bestPoint;
}

export function translateMultiPolygon(
  multiPoly: MultiPolygonGeometry,
  dx: number,
  dy: number
): MultiPolygonGeometry {
  if (dx === 0 && dy === 0) return multiPoly;
  return multiPoly.map((poly) =>
    poly.map((ring) => ring.map(([x, y]) => [x + dx, y + dy] as PolygonPair))
  );
}

export function roundMultiPolygon(
  multiPoly: MultiPolygonGeometry
): MultiPolygonGeometry {
  return multiPoly.map((poly) =>
    poly.map((ring) =>
      ring.map(([x, y]) => [roundCoord(x), roundCoord(y)] as PolygonPair)
    )
  );
}

/**
 * Computes total Euclidean length of a 2D polyline.
 */
export function computePolylineLength(points: readonly Point2D[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i]!.x - points[i - 1]!.x;
    const dy = points[i]!.y - points[i - 1]!.y;
    total += Math.hypot(dx, dy);
  }
  return total;
}

/**
 * Counts direction-changing interior vertices ("bends"/elbows) along a simplified
 * polyline. Straight 2-point runs report `0`; L-corners report `1`; Z/U jogs report `2+`.
 * Unit vectors are compared with a `~0.5°` angular tolerance so floating-point noise
 * on nearly-collinear vertices never fabricates a bend.
 */
export function countPolylineBends(
  points: readonly Point2D[],
  angleTolerance = 0.99996
): number {
  if (points.length < 3) return 0;
  let bends = 0;

  for (let i = 1; i + 1 < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const c = points[i + 1]!;
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const bcx = c.x - b.x;
    const bcy = c.y - b.y;
    const abLen = Math.hypot(abx, aby);
    const bcLen = Math.hypot(bcx, bcy);
    if (abLen <= 1e-9 || bcLen <= 1e-9) continue;
    const dot =
      (abx * bcx + aby * bcy) / (abLen * bcLen);
    if (dot < angleTolerance) {
      bends++;
    }
  }

  return bends;
}

export function computePointsBounds(points: readonly Point2D[]): BoundingBox {
  if (points.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = points[0]!.x;
  let minY = points[0]!.y;
  let maxX = minX;
  let maxY = minY;

  for (let i = 1; i < points.length; i++) {
    const pt = points[i]!;
    if (pt.x < minX) minX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y > maxY) maxY = pt.y;
  }

  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

/**
 * Evaluates a point and unit tangent vector at normalized arc-length `t` in `[0, 1]`.
 */
export function pointAndTangentAtFraction(
  points: readonly Point2D[],
  t: number
): { point: Point2D; tangent: Point2D } {
  if (points.length === 0) {
    return { point: { x: 0, y: 0 }, tangent: { x: 1, y: 0 } };
  }
  if (points.length === 1) {
    return { point: { ...points[0]! }, tangent: { x: 1, y: 0 } };
  }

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

  if (total <= 1e-6) {
    return { point: { ...points[0]! }, tangent: { x: 1, y: 0 } };
  }

  const targetDist = clampedT * total;
  let acc = 0;

  for (let i = 0; i < segLengths.length; i++) {
    const segLen = segLengths[i]!;
    const p0 = points[i]!;
    const p1 = points[i + 1]!;
    if (acc + segLen >= targetDist || i === segLengths.length - 1) {
      const localT = segLen > 1e-6 ? clamp((targetDist - acc) / segLen, 0, 1) : 0;
      const tx = segLen > 1e-6 ? (p1.x - p0.x) / segLen : 1;
      const ty = segLen > 1e-6 ? (p1.y - p0.y) / segLen : 0;
      return {
        point: {
          x: p0.x + (p1.x - p0.x) * localT,
          y: p0.y + (p1.y - p0.y) * localT,
        },
        tangent: { x: tx, y: ty },
      };
    }
    acc += segLen;
  }

  const last = points[points.length - 1]!;
  return { point: { ...last }, tangent: { x: 1, y: 0 } };
}

/**
 * Samples a cubic Bézier curve `[p0, c1, c2, p3]` into deterministic polyline points.
 */
export function sampleCubicBezier(
  p0: Point2D,
  c1: Point2D,
  c2: Point2D,
  p3: Point2D,
  segments = 24
): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    const x =
      mt2 * mt * p0.x +
      3 * mt2 * t * c1.x +
      3 * mt * t2 * c2.x +
      t2 * t * p3.x;
    const y =
      mt2 * mt * p0.y +
      3 * mt2 * t * c1.y +
      3 * mt * t2 * c2.y +
      t2 * t * p3.y;
    pts.push({ x, y });
  }
  return pts;
}

export function buildPolylineSvgPath(points: readonly Point2D[]): string {
  if (points.length === 0) return "";
  const first = points[0]!;
  let d = `M ${roundCoord(first.x)} ${roundCoord(first.y)}`;
  for (let i = 1; i < points.length; i++) {
    const pt = points[i]!;
    d += ` L ${roundCoord(pt.x)} ${roundCoord(pt.y)}`;
  }
  return d;
}

/**
 * Removes redundant collinear interior vertices along a polyline.
 */
export function simplifyPolyline(points: readonly Point2D[]): Point2D[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));

  const deduped: Point2D[] = [{ ...points[0]! }];
  for (let i = 1; i < points.length; i++) {
    const prev = deduped[deduped.length - 1]!;
    const curr = points[i]!;
    if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > 1e-4) {
      deduped.push({ ...curr });
    }
  }

  if (deduped.length <= 2) return deduped;

  const simplified: Point2D[] = [deduped[0]!];
  for (let i = 1; i < deduped.length - 1; i++) {
    const a = simplified[simplified.length - 1]!;
    const b = deduped[i]!;
    const c = deduped[i + 1]!;
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    const dot = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
    if (Math.abs(cross) <= 1e-3 && dot >= 0) {
      continue;
    }
    simplified.push(b);
  }
  simplified.push(deduped[deduped.length - 1]!);
  return simplified;
}
