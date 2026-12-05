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
import { roundCoord, type BoundingBox } from "./geometry.js";
import type { Pass3State } from "./pass3-booleans.js";
import type { Pass4State } from "./pass4-routing.js";

export type LayoutWarningCode =
  | "LABEL_OVERLAP"
  | "LABEL_ON_HAIRLINE"
  | "WAYPOINT_STALE"
  | "SEGMENT_ON_BORDER"
  | "PATH_COLLINEAR_OVERLAP";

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
// POST-LAYOUT DETECTORS (WAYPOINT_STALE / SEGMENT_ON_BORDER / PATH_COLLINEAR_OVERLAP)
// ============================================================================

const BORDER_EPS = 0.5;
const COLLINEAR_EPS = 0.5;
const AXIS_EPS = 1e-4;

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
  pass3: Pass3State,
  pass4: Pass4State,
  minOverlap: number,
  pathIds: readonly EntityID[],
  regionIds: readonly EntityID[]
): LayoutWarning[] {
  const warnings: LayoutWarning[] = [];

  for (const pathId of pathIds) {
    const routed = pass4.paths.get(pathId);
    if (!routed || routed.points.length < 2) continue;
    const ownTargets = new Set<EntityID>([
      routed.resolvedStartTargetId,
      routed.resolvedEndTargetId,
    ]);

    for (const regionId of regionIds) {
      if (ownTargets.has(regionId)) continue;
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

/**
 * Computes solver-level layout warnings after Pass 4 has routed all Paths and placed
 * all anchored Glyphs. Label-collision warnings (`LABEL_OVERLAP`, `LABEL_ON_HAIRLINE`)
 * are emitted inside Pass 4 where the avoidance context is still available; this
 * function covers the remaining path-geometry diagnostics.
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
    ...detectSegmentsOnBorder(pass3, pass4, minOverlap, pathIds, regionIds),
    ...detectPathCollinearOverlap(pass4, minOverlap, pathIds),
  ];
}
