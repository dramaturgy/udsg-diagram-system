// ============================================================================
// NON-FATAL LAYOUT DIAGNOSTICS (Milestone-10 §3)
// ============================================================================
//
// Pure, deterministic post-layout health checks surfaced on `SolvedSceneGraph.warnings`.
// Warnings never throw, never mutate geometry, and never write to `console` (stdout
// must stay clean for MCP JSON-RPC framing / CLI output); they exist so agents and
// callers can inspect layout quality directly from solved geometry.

import type { EntityID, UniversalDiagramSceneGraph } from "@udsg/schema";
import type { DesignTokenResolver } from "@udsg/tokens";
import * as polygonClippingNs from "polygon-clipping";
import {
  roundCoord,
  type BoundingBox,
  type MultiPolygonGeometry,
  type Point2D,
  type PolygonRing,
} from "./geometry.js";
import type { Pass3State } from "./pass3-booleans.js";
import {
  collectOwnedDescendantRegionIds,
  collectPathTargetEntityIds,
  collectRegionLabelGlyphBoxes,
  segmentIntersectsBoxInterior,
  type Pass4State,
  type RoutedPathResult,
} from "./pass4-routing.js";

type PolygonClippingModule = typeof polygonClippingNs;
const polygonClipping: PolygonClippingModule =
  "default" in polygonClippingNs && polygonClippingNs.default
    ? (polygonClippingNs.default as PolygonClippingModule)
    : polygonClippingNs;

export type LayoutWarningCode =
  | "LABEL_OVERLAP"
  | "LABEL_ON_HAIRLINE"
  | "WAYPOINT_STALE"
  | "SEGMENT_ON_BORDER"
  | "PATH_COLLINEAR_OVERLAP"
  | "PATH_CROSSING"
  | "PATH_THROUGH_LABEL"
  | "PATH_THROUGH_PORT"
  | "SHORT_SEGMENT"
  | "REGION_OVERLAP";

export interface LayoutWarning {
  code: LayoutWarningCode;
  /** Deterministic, human-readable summary for agents and CLI output */
  message: string;
  /** Sorted, unique `EntityID`s involved in the warning */
  entityIds: EntityID[];
  /** Optional 0-based offending indices (waypoint index / segment index) */
  indices?: number[];
}

/**
 * Builds a normalized warning with sorted, de-duplicated `entityIds` / `indices`.
 */
export function createLayoutWarning(
  code: LayoutWarningCode,
  message: string,
  entityIds: readonly EntityID[],
  indices?: readonly number[]
): LayoutWarning {
  const sortedIds = [...new Set(entityIds)].sort((a, b) => a.localeCompare(b));
  const sortedIndices =
    indices && indices.length > 0
      ? [...new Set(indices)].sort((a, b) => a - b)
      : undefined;
  return {
    code,
    message,
    entityIds: sortedIds,
    ...(sortedIndices ? { indices: sortedIndices } : {}),
  };
}

/**
 * De-duplicates and sorts warnings by `(code, entityIds, indices, message)` so solved
 * output stays byte-identical across entity key permutations and repeated runs.
 */
export function sortLayoutWarnings(
  warnings: readonly LayoutWarning[]
): LayoutWarning[] {
  const unique = new Map<string, LayoutWarning>();
  for (const warning of warnings) {
    const key = [
      warning.code,
      warning.entityIds.join("\u0000"),
      (warning.indices ?? []).join(","),
      warning.message,
    ].join("\u0001");
    if (!unique.has(key)) {
      unique.set(key, warning);
    }
  }
  return [...unique.values()].sort(
    (a, b) =>
      a.code.localeCompare(b.code) ||
      a.entityIds.join("\u0000").localeCompare(b.entityIds.join("\u0000")) ||
      (a.indices ?? []).join(",").localeCompare((b.indices ?? []).join(",")) ||
      a.message.localeCompare(b.message)
  );
}

// ============================================================================
// POST-LAYOUT DETECTORS
// (WAYPOINT_STALE / SEGMENT_ON_BORDER / PATH_COLLINEAR_OVERLAP / PATH_CROSSING)
// ============================================================================

const BORDER_EPS = 0.5;
const COLLINEAR_EPS = 0.5;
const AXIS_EPS = 1e-4;
/** Parameter-space tolerance for a "proper" (strictly interior) segment crossing. */
const INTERIOR_EPS = 1e-3;
/** Absolute distance (px) below which two points count as coincident endpoints. */
const SHARED_ENDPOINT_EPS = 0.5;
/** Minimum routed connector length (px) before `SHORT_SEGMENT` fires. */
export const MIN_CONNECTOR_SEGMENT_PX = 48;

interface AxisSegment {
  pathId: EntityID;
  index: number;
  orientation: "horizontal" | "vertical";
  cross: number;
  lo: number;
  hi: number;
}

function collectAxisAlignedSegments(
  paths: ReadonlyMap<EntityID, { points: readonly { x: number; y: number }[] }>,
  pathIds: readonly EntityID[]
): AxisSegment[] {
  const segments: AxisSegment[] = [];
  for (const pathId of pathIds) {
    const routed = paths.get(pathId);
    if (!routed) continue;
    for (let i = 0; i + 1 < routed.points.length; i++) {
      const p0 = routed.points[i]!;
      const p1 = routed.points[i + 1]!;
      if (Math.abs(p1.y - p0.y) <= AXIS_EPS) {
        segments.push({
          pathId,
          index: i,
          orientation: "horizontal",
          cross: p0.y,
          lo: Math.min(p0.x, p1.x),
          hi: Math.max(p0.x, p1.x),
        });
      } else if (Math.abs(p1.x - p0.x) <= AXIS_EPS) {
        segments.push({
          pathId,
          index: i,
          orientation: "vertical",
          cross: p0.x,
          lo: Math.min(p0.y, p1.y),
          hi: Math.max(p0.y, p1.y),
        });
      }
    }
  }
  return segments;
}

/**
 * Union AABB of a routed path's resolved start/end targets, using `Region` bounds when
 * the target is a Region and routed `Path` bounds when the target is another Path
 * (e.g. UML lifeline stems). Returns `null` when neither endpoint resolves.
 */
function resolveEndpointsUnionAabb(
  routed: { resolvedStartTargetId: EntityID; resolvedEndTargetId: EntityID },
  pass3: Pass3State,
  pass4: Pass4State
): BoundingBox | null {
  const boxes: BoundingBox[] = [];
  for (const targetId of [
    routed.resolvedStartTargetId,
    routed.resolvedEndTargetId,
  ]) {
    const region = pass3.regions.get(targetId);
    if (region) {
      boxes.push(region.bounds);
      continue;
    }
    const refPath = pass4.paths.get(targetId);
    if (refPath) {
      boxes.push(refPath.bounds);
    }
  }
  if (boxes.length === 0) return null;

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const box of boxes) {
    if (box.x < minX) minX = box.x;
    if (box.y < minY) minY = box.y;
    if (box.x + box.width > maxX) maxX = box.x + box.width;
    if (box.y + box.height > maxY) maxY = box.y + box.height;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function detectWaypointStale(
  sceneGraph: UniversalDiagramSceneGraph,
  pass3: Pass3State,
  pass4: Pass4State,
  margin: number,
  pathIds: readonly EntityID[]
): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];

  for (const pathId of pathIds) {
    const path = sceneGraph.entities.paths[pathId]!;
    if (!path.waypoints || path.waypoints.length === 0) continue;
    const routed = pass4.paths.get(pathId);
    if (!routed) continue;

    const union = resolveEndpointsUnionAabb(routed, pass3, pass4);
    if (!union) continue;

    const minX = union.x - margin;
    const minY = union.y - margin;
    const maxX = union.x + union.width + margin;
    const maxY = union.y + union.height + margin;

    const staleIndices: number[] = [];
    path.waypoints.forEach((waypoint, index) => {
      if (
        waypoint.x < minX ||
        waypoint.x > maxX ||
        waypoint.y < minY ||
        waypoint.y > maxY
      ) {
        staleIndices.push(index);
      }
    });

    if (staleIndices.length > 0) {
      warnings.push(
        createLayoutWarning(
          "WAYPOINT_STALE",
          `Path "${pathId}" has ${staleIndices.length} explicit waypoint(s) outside the start/end union bounds expanded by ${roundCoord(margin)}px.`,
          [pathId],
          staleIndices
        )
      );
    }
  }

  return warnings;
}

function detectSegmentsOnBorder(
  sceneGraph: UniversalDiagramSceneGraph,
  pass3: Pass3State,
  pass4: Pass4State,
  minOverlap: number,
  pathIds: readonly EntityID[],
  regionIds: readonly EntityID[]
): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];
  const pathTargetIds = collectPathTargetEntityIds(sceneGraph);

  for (const pathId of pathIds) {
    const routed = pass4.paths.get(pathId);
    if (!routed || routed.points.length < 2) continue;
    const ownTargets = new Set<EntityID>([
      routed.resolvedStartTargetId,
      routed.resolvedEndTargetId,
    ]);
    // §0: a connector legitimately runs along/through its own target node's interior
    // compartments and decorative tabs; only unrelated Regions count here.
    const ownExcludedRegionIds = collectOwnedDescendantRegionIds(
      sceneGraph,
      ownTargets,
      pathTargetIds,
      pass3.regions
    );

    for (const regionId of regionIds) {
      if (ownTargets.has(regionId)) continue;
      if (ownExcludedRegionIds.has(regionId)) continue;
      const geom = pass3.regions.get(regionId);
      if (!geom) continue;
      const b = geom.bounds;
      if (b.width <= 0 || b.height <= 0) continue;

      const hitSegments: number[] = [];
      for (let i = 0; i + 1 < routed.points.length; i++) {
        const p0 = routed.points[i]!;
        const p1 = routed.points[i + 1]!;

        if (Math.abs(p1.y - p0.y) <= AXIS_EPS) {
          const y = p0.y;
          const onEdge =
            Math.abs(y - b.y) <= BORDER_EPS ||
            Math.abs(y - (b.y + b.height)) <= BORDER_EPS;
          if (!onEdge) continue;
          const overlap =
            Math.min(Math.max(p0.x, p1.x), b.x + b.width) -
            Math.max(Math.min(p0.x, p1.x), b.x);
          if (overlap > minOverlap) hitSegments.push(i);
        } else if (Math.abs(p1.x - p0.x) <= AXIS_EPS) {
          const x = p0.x;
          const onEdge =
            Math.abs(x - b.x) <= BORDER_EPS ||
            Math.abs(x - (b.x + b.width)) <= BORDER_EPS;
          if (!onEdge) continue;
          const overlap =
            Math.min(Math.max(p0.y, p1.y), b.y + b.height) -
            Math.max(Math.min(p0.y, p1.y), b.y);
          if (overlap > minOverlap) hitSegments.push(i);
        }
      }

      if (hitSegments.length > 0) {
        warnings.push(
          createLayoutWarning(
            "SEGMENT_ON_BORDER",
            `Path "${pathId}" runs along the border of Region "${regionId}" for ${hitSegments.length} segment(s).`,
            [pathId, regionId],
            hitSegments
          )
        );
      }
    }
  }

  return warnings;
}

function detectPathCollinearOverlap(
  pass4: Pass4State,
  minOverlap: number,
  pathIds: readonly EntityID[]
): LayoutWarning[] {
  const segments = collectAxisAlignedSegments(pass4.paths, pathIds);
  const overlappingPairs = new Map<
    string,
    { entityIds: EntityID[]; indices: number[] }
  >();

  for (let i = 0; i < segments.length; i++) {
    const a = segments[i]!;
    for (let j = i + 1; j < segments.length; j++) {
      const b = segments[j]!;
      if (a.orientation !== b.orientation) continue;
      if (Math.abs(a.cross - b.cross) > COLLINEAR_EPS) continue;

      // Milestone-15 §3: same-group shared-trunk bus pairs legitimately overlap on
      // their shared stem (index 0) and crossbar (index 1); everything else stays strict.
      if (a.pathId !== b.pathId) {
        const groupA = pass4.sharedTrunkGroups.get(a.pathId);
        const groupB = pass4.sharedTrunkGroups.get(b.pathId);
        if (
          groupA !== undefined &&
          groupA === groupB &&
          ((a.index === 0 && b.index === 0) ||
            (a.index === 1 && b.index === 1))
        ) {
          continue;
        }
      }

      const overlap = Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
      if (overlap <= minOverlap) continue;

      const entityIds =
        a.pathId === b.pathId
          ? [a.pathId]
          : [a.pathId, b.pathId].sort((x, y) => x.localeCompare(y));
      const key = entityIds.join("\u0000");
      const entry = overlappingPairs.get(key) ?? { entityIds, indices: [] };
      entry.indices.push(a.index, b.index);
      overlappingPairs.set(key, entry);
    }
  }

  return [...overlappingPairs.values()]
    .sort((a, b) =>
      a.entityIds.join("\u0000").localeCompare(b.entityIds.join("\u0000"))
    )
    .map((entry) =>
      createLayoutWarning(
        "PATH_COLLINEAR_OVERLAP",
        entry.entityIds.length === 1
          ? `Path "${entry.entityIds[0]}" has self-overlapping collinear segments.`
          : `Paths "${entry.entityIds[0]}" and "${entry.entityIds[1]}" share collinear overlapping segments.`,
        entry.entityIds,
        entry.indices
      )
    );
}

interface SegmentIntersection {
  /** Parameter of the intersection along segment A (`0..1`). */
  t: number;
  /** Parameter of the intersection along segment B (`0..1`). */
  u: number;
}

/**
 * Solves the intersection parameters of two 2D segments. Parallel / collinear
 * segments return `null` (collinear overlaps are covered by `PATH_COLLINEAR_OVERLAP`).
 */
function solveSegmentIntersection(
  p0: Point2D,
  p1: Point2D,
  q0: Point2D,
  q1: Point2D
): SegmentIntersection | null {
  const rx = p1.x - p0.x;
  const ry = p1.y - p0.y;
  const sx = q1.x - q0.x;
  const sy = q1.y - q0.y;
  const denom = rx * sy - ry * sx;
  if (Math.abs(denom) <= 1e-9) return null;

  const qpx = q0.x - p0.x;
  const qpy = q0.y - p0.y;
  const t = (qpx * sy - qpy * sx) / denom;
  const u = (qpx * ry - qpy * rx) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u };
}

/** Whether `point` coincides (within `SHARED_ENDPOINT_EPS`) with a path endpoint. */
function isPathEndpoint(point: Point2D, points: readonly Point2D[]): boolean {
  const first = points[0]!;
  const last = points[points.length - 1]!;
  return (
    Math.hypot(first.x - point.x, first.y - point.y) <= SHARED_ENDPOINT_EPS ||
    Math.hypot(last.x - point.x, last.y - point.y) <= SHARED_ENDPOINT_EPS
  );
}

/**
 * Detects pairs of distinct Paths whose routed segments properly cross: the
 * intersection must be strictly interior to both segments and must not be a shared
 * endpoint of both paths (fan-out connectors meeting at one node are not crossings).
 * T-junctions (a path endpoint landing on another path's interior) and collinear
 * overlaps are intentionally excluded.
 */
function detectPathCrossings(
  pass4: Pass4State,
  pathIds: readonly EntityID[]
): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];

  for (let i = 0; i < pathIds.length; i++) {
    const pathAId = pathIds[i]!;
    const pathA = pass4.paths.get(pathAId);
    if (!pathA || pathA.points.length < 2) continue;

    for (let j = i + 1; j < pathIds.length; j++) {
      const pathBId = pathIds[j]!;
      const pathB = pass4.paths.get(pathBId);
      if (!pathB || pathB.points.length < 2) continue;

      let count = 0;
      const indices: number[] = [];

      for (let si = 0; si + 1 < pathA.points.length; si++) {
        const p0 = pathA.points[si]!;
        const p1 = pathA.points[si + 1]!;
        for (let sj = 0; sj + 1 < pathB.points.length; sj++) {
          const q0 = pathB.points[sj]!;
          const q1 = pathB.points[sj + 1]!;

          const hit = solveSegmentIntersection(p0, p1, q0, q1);
          if (!hit) continue;
          const interiorA =
            hit.t > INTERIOR_EPS && hit.t < 1 - INTERIOR_EPS;
          const interiorB =
            hit.u > INTERIOR_EPS && hit.u < 1 - INTERIOR_EPS;
          if (!interiorA || !interiorB) continue;

          const point: Point2D = {
            x: p0.x + (p1.x - p0.x) * hit.t,
            y: p0.y + (p1.y - p0.y) * hit.t,
          };
          if (
            isPathEndpoint(point, pathA.points) &&
            isPathEndpoint(point, pathB.points)
          ) {
            continue;
          }

          count++;
          indices.push(si, sj);
        }
      }

      if (count > 0) {
        warnings.push(
          createLayoutWarning(
            "PATH_CROSSING",
            `Paths "${pathAId}" and "${pathBId}" cross at ${count} interior segment intersection(s).`,
            [pathAId, pathBId],
            indices
          )
        );
      }
    }
  }

  return warnings;
}

/**
 * Whether a routed Path belongs to a UML sequence diagram: it is a dashed
 * `connector.lifeline` stem itself, or one of its endpoint reference lists (the
 * ordered target fallbacks) resolves to a `connector.lifeline` Path or Region.
 * These routings are intentionally exempt from connector-length hygiene
 * (`SHORT_SEGMENT`) and keep the legacy deterministic label placement.
 *
 * A `derived` Region target alone no longer implies a UML sequence path — a
 * general `derived` bar (fork/join, Gantt span) is only treated as sequence
 * routing when the Path or one of its endpoints is a lifeline, so such bars
 * remain subject to `SHORT_SEGMENT` and collision-aware label placement.
 */
export function isUmlSequenceRoutedPath(
  sceneGraph: UniversalDiagramSceneGraph,
  routed: RoutedPathResult
): boolean {
  const pathEntity = sceneGraph.entities.paths[routed.id];
  if (pathEntity?.semanticRole === "connector.lifeline") return true;

  const isLifelineRef = (refId: EntityID): boolean => {
    const refPath = sceneGraph.entities.paths[refId];
    if (refPath?.semanticRole === "connector.lifeline") return true;
    const refRegion = sceneGraph.entities.regions[refId];
    if (refRegion?.semanticRole === "connector.lifeline") return true;
    return false;
  };

  const endpointRefs = [
    ...(pathEntity?.start.targetIds ?? []),
    ...(pathEntity?.end.targetIds ?? []),
    routed.resolvedStartTargetId,
    routed.resolvedEndTargetId,
  ];
  return endpointRefs.some(isLifelineRef);
}

/**
 * Flags non-UML polyline connectors whose total routed length is shorter than
 * `MIN_CONNECTOR_SEGMENT_PX` (48px). Measuring the connector's overall span (rather
 * than every interior vertex) keeps well-spaced nodes free of false positives while
 * still catching genuinely cramped connectors; a long connector that merely contains a
 * short interior Z-jog/stub is not "too short". Explicit `waypoints[]` (an authored
 * route) and sampled `bezier`/`arc` geometry (whose 3-6px samples would otherwise flood
 * warnings) are intentionally excluded, as are UML lifelines / activation targets.
 */
function detectShortSegments(
  sceneGraph: UniversalDiagramSceneGraph,
  pass4: Pass4State,
  pathIds: readonly EntityID[]
): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];

  for (const pathId of pathIds) {
    const path = sceneGraph.entities.paths[pathId];
    if (!path) continue;
    if (path.waypoints && path.waypoints.length > 0) continue;

    const routed = pass4.paths.get(pathId);
    if (!routed || routed.points.length < 2) continue;
    if (routed.curveGeometry.kind !== "polyline") continue;
    if (isUmlSequenceRoutedPath(sceneGraph, routed)) continue;

    let total = 0;
    const segmentIndices: number[] = [];
    for (let i = 0; i + 1 < routed.points.length; i++) {
      const p0 = routed.points[i]!;
      const p1 = routed.points[i + 1]!;
      total += Math.hypot(p1.x - p0.x, p1.y - p0.y);
      segmentIndices.push(i);
    }

    const rounded = roundCoord(total);
    if (rounded < MIN_CONNECTOR_SEGMENT_PX) {
      warnings.push(
        createLayoutWarning(
          "SHORT_SEGMENT",
          `Path "${pathId}" routes only ${rounded}px (< ${MIN_CONNECTOR_SEGMENT_PX}px) between its endpoints; widen node/lane spacing or adjust start.port / end.port.`,
          [pathId],
          segmentIndices
        )
      );
    }
  }

  return warnings;
}

// ============================================================================
// REGION_OVERLAP: LAYOUT-INTEGRITY DIAGNOSTIC (Milestone-14 §2)
// ============================================================================

/** Signed-area sum of a closed ring (shoelace). */
function ringArea(ring: PolygonRing): number {
  let area = 0;
  for (let i = 0; i + 1 < ring.length; i++) {
    const [x0, y0] = ring[i]!;
    const [x1, y1] = ring[i + 1]!;
    area += x0 * y1 - x1 * y0;
  }
  return area / 2;
}

/** Net area (outer rings minus holes) of a `MultiPolygonGeometry`. */
function multiPolygonArea(multiPoly: MultiPolygonGeometry): number {
  let total = 0;
  for (const poly of multiPoly) {
    if (poly.length === 0) continue;
    total += Math.abs(ringArea(poly[0]!));
    for (let r = 1; r < poly.length; r++) {
      total -= Math.abs(ringArea(poly[r]!));
    }
  }
  return Math.max(0, total);
}

/**
 * Builds a transitive ancestry map (`Region` -> ancestor `Region` IDs) across
 * `ContainConstraint` parent/child links and nested `Field.parentRegionId` hosting.
 */
function buildRegionAncestors(
  sceneGraph: UniversalDiagramSceneGraph
): Map<EntityID, Set<EntityID>> {
  const parentOf = new Map<EntityID, EntityID>();

  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "contain") continue;
    for (const childId of cst.childIds) {
      if (!sceneGraph.entities.regions[childId]) continue;
      if (!parentOf.has(childId)) {
        parentOf.set(childId, cst.parentRegionId);
      }
    }
  }

  // §2: a border-mounted sub-Region intentionally straddles its host's border, so
  // register the declared mount as a containment ancestry link (exempts the pair
  // from `REGION_OVERLAP` without a new exemption rule).
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "mount") continue;
    if (!sceneGraph.entities.regions[cst.entityId]) continue;
    if (!parentOf.has(cst.entityId)) {
      parentOf.set(cst.entityId, cst.parentRegionId);
    }
  }

  // Nested composite Fields host all of their member Regions inside `parentRegionId`.
  for (const field of Object.values(sceneGraph.entities.fields)) {
    if (!field.parentRegionId) continue;
    for (const region of Object.values(sceneGraph.entities.regions)) {
      if (region.fieldId !== field.id) continue;
      if (!parentOf.has(region.id)) {
        parentOf.set(region.id, field.parentRegionId);
      }
    }
  }

  const ancestorsOf = new Map<EntityID, Set<EntityID>>();
  for (const regionId of Object.keys(sceneGraph.entities.regions)) {
    const chain = new Set<EntityID>();
    const seen = new Set<EntityID>([regionId]);
    let cursor = parentOf.get(regionId);
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      chain.add(cursor);
      cursor = parentOf.get(cursor);
    }
    ancestorsOf.set(regionId, chain);
  }
  return ancestorsOf;
}

/**
 * Flags pairs of `Region`s in the same `Field` whose true polygon intersection area
 * exceeds `1px²`. Direct/transitive containment (`ContainConstraint` + nested `Field`
 * hosting) is exempt, as are `derived` / `boundary_driven` (Venn) Regions and
 * `zone.overlap.*` semantic roles. A zone (`zone.*`) overlapping a non-zone is treated
 * as grouping/containment (exempt); two zones overlapping still warn.
 */
function detectRegionOverlaps(
  sceneGraph: UniversalDiagramSceneGraph,
  pass3: Pass3State,
  regionIds: readonly EntityID[]
): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];
  const ancestorsOf = buildRegionAncestors(sceneGraph);

  const isExemptRole = (rid: EntityID): boolean => {
    const reg = sceneGraph.entities.regions[rid];
    if (!reg) return true;
    if (reg.definition.mode === "derived") return true;
    if (reg.definition.mode === "boundary_driven") return true;
    if (reg.semanticRole.startsWith("zone.overlap.")) return true;
    return false;
  };

  const isZone = (rid: EntityID): boolean =>
    (sceneGraph.entities.regions[rid]?.semanticRole ?? "").startsWith("zone.");

  const byField = new Map<EntityID, EntityID[]>();
  for (const rid of regionIds) {
    const reg = sceneGraph.entities.regions[rid];
    if (!reg) continue;
    const list = byField.get(reg.fieldId) ?? [];
    list.push(rid);
    byField.set(reg.fieldId, list);
  }

  for (const fieldRegionIds of byField.values()) {
    const ids = [...fieldRegionIds].sort((a, b) => a.localeCompare(b));
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        const a = ids[i]!;
        const b = ids[j]!;
        if (isExemptRole(a) || isExemptRole(b)) continue;
        if (isZone(a) !== isZone(b)) continue;
        if (ancestorsOf.get(a)?.has(b) || ancestorsOf.get(b)?.has(a)) continue;

        const ga = pass3.regions.get(a);
        const gb = pass3.regions.get(b);
        if (!ga || !gb || ga.polygons.length === 0 || gb.polygons.length === 0) {
          continue;
        }

        const ab = ga.bounds;
        const bb = gb.bounds;
        const overlapX =
          Math.min(ab.x + ab.width, bb.x + bb.width) - Math.max(ab.x, bb.x);
        const overlapY =
          Math.min(ab.y + ab.height, bb.y + bb.height) - Math.max(ab.y, bb.y);
        if (overlapX <= 0.5 || overlapY <= 0.5) continue;

        let area = 0;
        try {
          area = multiPolygonArea(
            polygonClipping.intersection(ga.polygons, gb.polygons)
          );
        } catch {
          area = 0;
        }

        if (area > 1) {
          warnings.push(
            createLayoutWarning(
              "REGION_OVERLAP",
              `Regions "${a}" and "${b}" overlap by ~${roundCoord(area)}px².`,
              [a, b]
            )
          );
        }
      }
    }
  }

  return warnings;
}

/**
 * §Iteration-1: a routed connector must not run through a **decorative** (un-targeted)
 * mounted port on its own endpoint host — that would make the port look wired to a
 * connection it does not carry. Pass-4 nudges the face endpoint off such footprints;
 * this flags any case it cannot clear (e.g. a fully-occupied face).
 */
function detectPathsThroughPorts(
  sceneGraph: UniversalDiagramSceneGraph,
  pass3: Pass3State,
  pass4: Pass4State,
  pathIds: readonly EntityID[]
): LayoutWarning[] {
  const pathTargetIds = collectPathTargetEntityIds(sceneGraph);
  const decorativeByHost = new Map<EntityID, EntityID[]>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "mount") continue;
    if (pathTargetIds.has(cst.entityId)) continue;
    if (!sceneGraph.entities.regions[cst.entityId]) continue;
    const list = decorativeByHost.get(cst.parentRegionId) ?? [];
    list.push(cst.entityId);
    decorativeByHost.set(cst.parentRegionId, list);
  }

  const warnings: LayoutWarning[] = [];
  for (const pathId of pathIds) {
    const routed = pass4.paths.get(pathId);
    if (!routed || routed.points.length < 2) continue;
    for (const hostId of [
      routed.resolvedStartTargetId,
      routed.resolvedEndTargetId,
    ]) {
      for (const mountId of decorativeByHost.get(hostId) ?? []) {
        const box = pass3.regions.get(mountId)?.bounds;
        if (!box || box.width <= 0 || box.height <= 0) continue;
        const indices: number[] = [];
        for (let i = 0; i + 1 < routed.points.length; i++) {
          if (
            segmentIntersectsBoxInterior(routed.points[i]!, routed.points[i + 1]!, box)
          ) {
            indices.push(i);
          }
        }
        if (indices.length > 0) {
          warnings.push(
            createLayoutWarning(
              "PATH_THROUGH_PORT",
              `Path "${pathId}" runs through decorative port "${mountId}" mounted on its host "${hostId}".`,
              [pathId, mountId],
              indices
            )
          );
        }
      }
    }
  }
  return warnings;
}

/**
 * §Iteration-1: a routed connector must not cross another node's label Glyph.
 * Pass-4 treats uncovered label boxes (permeable containers / wrappers / endpoint
 * hosts) as obstacles; this flags any path that still crosses one. UML lifeline
 * stems (which intentionally span a whole column) and labels living inside a
 * mounted sub-Region (port / tab text) are exempt.
 */
function detectPathsThroughLabels(
  sceneGraph: UniversalDiagramSceneGraph,
  pass4: Pass4State,
  pathIds: readonly EntityID[]
): LayoutWarning[] {
  const labelBoxes = collectRegionLabelGlyphBoxes(sceneGraph, pass4.glyphBounds);
  const mountedRegionIds = new Set<EntityID>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type === "mount") mountedRegionIds.add(cst.entityId);
  }

  const warnings: LayoutWarning[] = [];
  for (const pathId of pathIds) {
    const path = sceneGraph.entities.paths[pathId];
    if (path?.semanticRole === "connector.lifeline") continue;
    const routed = pass4.paths.get(pathId);
    if (!routed || routed.points.length < 2) continue;
    const endpoints = new Set<EntityID>([
      routed.resolvedStartTargetId,
      routed.resolvedEndTargetId,
    ]);
    for (const [regionId, boxes] of labelBoxes) {
      if (endpoints.has(regionId) || mountedRegionIds.has(regionId)) continue;
      const indices: number[] = [];
      for (const box of boxes) {
        for (let i = 0; i + 1 < routed.points.length; i++) {
          if (
            segmentIntersectsBoxInterior(routed.points[i]!, routed.points[i + 1]!, box)
          ) {
            indices.push(i);
          }
        }
      }
      if (indices.length > 0) {
        warnings.push(
          createLayoutWarning(
            "PATH_THROUGH_LABEL",
            `Path "${pathId}" crosses the label of node "${regionId}".`,
            [pathId, regionId],
            indices
          )
        );
      }
    }
  }
  return warnings;
}

/**
 * Milestone-22 §5: a mounted port (`MountConstraint.entityId`) that carries its own
 * contained label `Glyph`s must not overlap a **non-descendant** contained/anchored
 * label `Glyph` of its host `Region` (`MountConstraint.parentRegionId`). Pass 1/2
 * reserve the port's per-face inward footprint (`mountInsets` + the same-edge
 * `minMountWidth` / `minMountHeight` span floor) so this holds by construction; the
 * check flags any regression that silently reintroduces Finding 6A (a wide named
 * `left`/`right` port overlapping the host's own header/name). Glyphs owned by the
 * port (its contained descendants) are excluded from the host set.
 */
export function detectMountedPortGlyphOverlaps(
  sceneGraph: UniversalDiagramSceneGraph,
  glyphBounds: ReadonlyMap<EntityID, BoundingBox>
): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];
  const mounts = sceneGraph.operators.constraints.filter((c) => c.type === "mount");
  if (mounts.length === 0) return warnings;

  // Transitive contained label Glyphs of a Region (via `ContainConstraint`).
  const containedGlyphs = (regionId: EntityID): EntityID[] => {
    const out: EntityID[] = [];
    const seen = new Set<EntityID>();
    const walk = (parentId: EntityID): void => {
      for (const cst of sceneGraph.operators.constraints) {
        if (cst.type !== "contain" || cst.parentRegionId !== parentId) continue;
        for (const cid of cst.childIds) {
          if (sceneGraph.entities.glyphs[cid]) {
            out.push(cid);
          } else if (sceneGraph.entities.regions[cid] && !seen.has(cid)) {
            seen.add(cid);
            walk(cid);
          }
        }
      }
    };
    walk(regionId);
    return out;
  };

  const anchoredGlyphs = (targetId: EntityID): EntityID[] => {
    const out: EntityID[] = [];
    for (const cst of sceneGraph.operators.constraints) {
      if (cst.type !== "anchor" || cst.targetId !== targetId) continue;
      if (sceneGraph.entities.glyphs[cst.entityId]) out.push(cst.entityId);
    }
    return out;
  };

  for (const mount of mounts) {
    const portGlyphs = containedGlyphs(mount.entityId);
    if (portGlyphs.length === 0) continue;
    const portOwned = new Set<EntityID>(portGlyphs);
    const hostGlyphs = [
      ...containedGlyphs(mount.parentRegionId),
      ...anchoredGlyphs(mount.parentRegionId),
    ].filter((gid) => !portOwned.has(gid));

    for (const portGlyphId of portGlyphs) {
      const portBox = glyphBounds.get(portGlyphId);
      if (!portBox || portBox.width <= 0 || portBox.height <= 0) continue;
      for (const hostGlyphId of hostGlyphs) {
        const hostBox = glyphBounds.get(hostGlyphId);
        if (!hostBox || hostBox.width <= 0 || hostBox.height <= 0) continue;
        const overlapX =
          Math.min(portBox.x + portBox.width, hostBox.x + hostBox.width) -
          Math.max(portBox.x, hostBox.x);
        const overlapY =
          Math.min(portBox.y + portBox.height, hostBox.y + hostBox.height) -
          Math.max(portBox.y, hostBox.y);
        if (overlapX > BORDER_EPS && overlapY > BORDER_EPS) {
          warnings.push(
            createLayoutWarning(
              "LABEL_OVERLAP",
              `Mounted port label "${portGlyphId}" overlaps host label "${hostGlyphId}" on Region "${mount.parentRegionId}".`,
              [portGlyphId, hostGlyphId]
            )
          );
        }
      }
    }
  }
  return warnings;
}

/**
 * Computes solver-level layout warnings after Pass 4 has routed all Paths and placed
 * all anchored Glyphs. Anchored-label collision warnings (`LABEL_OVERLAP`,
 * `LABEL_ON_HAIRLINE`) are emitted inside Pass 4 where the avoidance context is still
 * available; this function covers the remaining path-geometry diagnostics plus the
 * mounted-port/host-glyph `LABEL_OVERLAP` check (which needs no Pass-4 context).
 */
export function detectPostLayoutWarnings(
  sceneGraph: UniversalDiagramSceneGraph,
  pass3: Pass3State,
  pass4: Pass4State,
  resolver: DesignTokenResolver
): LayoutWarning[] {
  const pathIds = Object.keys(sceneGraph.entities.paths).sort((a, b) =>
    a.localeCompare(b)
  );
  const regionIds = Object.keys(sceneGraph.entities.regions).sort((a, b) =>
    a.localeCompare(b)
  );

  const staleMargin = resolver.resolveNumericToken("space.lg", 24);
  const minOverlap = resolver.resolveNumericToken("space.xs", 4);

  return [
    ...detectWaypointStale(sceneGraph, pass3, pass4, staleMargin, pathIds),
    ...detectSegmentsOnBorder(sceneGraph, pass3, pass4, minOverlap, pathIds, regionIds),
    ...detectPathCollinearOverlap(pass4, minOverlap, pathIds),
    ...detectPathCrossings(pass4, pathIds),
    ...detectPathsThroughPorts(sceneGraph, pass3, pass4, pathIds),
    ...detectPathsThroughLabels(sceneGraph, pass4, pathIds),
    ...detectMountedPortGlyphOverlaps(sceneGraph, pass4.glyphBounds),
    ...detectShortSegments(sceneGraph, pass4, pathIds),
    ...detectRegionOverlaps(sceneGraph, pass3, regionIds),
  ];
}
