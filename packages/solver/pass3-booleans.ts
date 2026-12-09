import * as polygonClippingNs from "polygon-clipping";
import type {
  BooleanGeometry,
  EntityID,
  Region,
  UniversalDiagramSceneGraph,
} from "@udsg/schema";

type PolygonClippingModule = typeof polygonClippingNs;
const polygonClipping: PolygonClippingModule =
  "default" in polygonClippingNs && polygonClippingNs.default
    ? (polygonClippingNs.default as PolygonClippingModule)
    : polygonClippingNs;
import {
  closeRing,
  computeMultiPolygonBounds,
  computeMultiPolygonCentroid,
  discretizeParametricShape,
  type BoundingBox,
  type MultiPolygonGeometry,
  type Point2D,
  type PolygonPair,
} from "./geometry.js";
import type { Pass2State } from "./pass2-fields.js";

// ============================================================================
// PASS 3 STATE & CONTRACTS
// ============================================================================

export interface Pass3RegionGeometry {
  id: EntityID;
  bounds: BoundingBox;
  polygons: MultiPolygonGeometry;
  centroid: Point2D;
}

export interface Pass3State {
  regions: Map<EntityID, Pass3RegionGeometry>;
}

// ============================================================================
// BOUNDARY-DRIVEN POLYGON ASSEMBLY
// ============================================================================

/**
 * Assembles a closed 2D polygon perimeter from an ordered list of `Path` point chains.
 * Reverses individual segments if needed so end-to-end chains connect continuously.
 */
export function assembleBoundaryLoopPolygon(
  pathPointChains: ReadonlyArray<readonly Point2D[]>
): MultiPolygonGeometry {
  const validChains = pathPointChains.filter((pts) => pts.length > 0);
  if (validChains.length === 0) return [];

  const ringPoints: PolygonPair[] = [];

  for (let c = 0; c < validChains.length; c++) {
    let chain = [...validChains[c]!];
    if (ringPoints.length > 0 && chain.length > 1) {
      const prev = ringPoints[ringPoints.length - 1]!;
      const distStart = Math.hypot(chain[0]!.x - prev[0], chain[0]!.y - prev[1]);
      const distEnd = Math.hypot(
        chain[chain.length - 1]!.x - prev[0],
        chain[chain.length - 1]!.y - prev[1]
      );
      if (distEnd + 1e-3 < distStart) {
        chain = chain.reverse();
      }
    }

    for (const pt of chain) {
      if (ringPoints.length > 0) {
        const prev = ringPoints[ringPoints.length - 1]!;
        if (Math.hypot(pt.x - prev[0], pt.y - prev[1]) <= 1e-4) {
          continue;
        }
      }
      ringPoints.push([pt.x, pt.y]);
    }
  }

  if (ringPoints.length < 3) {
    return [];
  }

  return [[closeRing(ringPoints)]];
}

function estimateInitialBoundaryChains(
  boundaryPathIds: readonly EntityID[],
  sceneGraph: UniversalDiagramSceneGraph,
  regionBounds: ReadonlyMap<EntityID, BoundingBox>
): Point2D[][] {
  const chains: Point2D[][] = [];

  const resolveCenter = (targetIds: readonly EntityID[]): Point2D | null => {
    for (const tid of targetIds) {
      const rb = regionBounds.get(tid);
      if (rb) {
        return { x: rb.x + rb.width / 2, y: rb.y + rb.height / 2 };
      }
    }
    return null;
  };

  for (const pid of boundaryPathIds) {
    const path = sceneGraph.entities.paths[pid];
    if (!path) continue;
    const pts: Point2D[] = [];
    const s = resolveCenter(path.start.targetIds);
    if (s) pts.push(s);
    if (path.waypoints) {
      for (const wp of path.waypoints) {
        pts.push({ x: wp.x, y: wp.y });
      }
    }
    const e = resolveCenter(path.end.targetIds);
    if (e) pts.push(e);
    if (pts.length > 0) chains.push(pts);
  }

  return chains;
}

function sortBooleansTopologically(
  booleans: readonly BooleanGeometry[]
): BooleanGeometry[] {
  const byOutput = new Map<EntityID, BooleanGeometry>();
  for (const op of booleans) {
    byOutput.set(op.outputRegionId, op);
  }

  const visited = new Set<EntityID>();
  const visiting = new Set<EntityID>();
  const ordered: BooleanGeometry[] = [];

  const visit = (op: BooleanGeometry): void => {
    if (visited.has(op.id) || visiting.has(op.id)) return;
    visiting.add(op.id);
    for (const operandId of op.operandRegionIds) {
      const dep = byOutput.get(operandId);
      if (dep) visit(dep);
    }
    visiting.delete(op.id);
    visited.add(op.id);
    ordered.push(op);
  };

  for (const op of booleans) {
    visit(op);
  }
  return ordered;
}

// ============================================================================
// PASS 3 ENTRY POINT
// ============================================================================

/**
 * Pass 3 — Boolean Geometry Evaluation:
 * 1. Discretizes solved `parametric`, `IntervalConstraint`-derived, and `boundary_driven`
 *    `Region`s into closed 2D polygon rings.
 * 2. Evaluates `operators.booleans` (`union`, `intersect`, `subtract`) in topological
 *    dependency order via `polygon-clipping`, materializing `MultiPolygon` rings,
 *    tight bounding boxes, and interior-verified visual centroids.
 */
export function runPass3Booleans(
  sceneGraph: UniversalDiagramSceneGraph,
  pass2: Pass2State
): Pass3State {
  const regions = new Map<EntityID, Pass3RegionGeometry>();
  const booleanOutputIds = new Set(
    sceneGraph.operators.booleans.map((op) => op.outputRegionId)
  );

  // 1. Discretize all non-BooleanGeometry Regions
  for (const regionId of Object.keys(sceneGraph.entities.regions).sort()) {
    if (booleanOutputIds.has(regionId)) continue;

    const region: Region = sceneGraph.entities.regions[regionId]!;
    const box = pass2.regionBounds.get(regionId) ?? {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
    };

    let polygons: MultiPolygonGeometry = [];

    if (region.definition.mode === "parametric") {
      polygons = discretizeParametricShape(region.definition.shape, box, {
        ...(region.definition.topWidthRatio !== undefined
          ? { topWidthRatio: region.definition.topWidthRatio }
          : {}),
        ...(region.definition.foldRatio !== undefined
          ? { foldRatio: region.definition.foldRatio }
          : {}),
        ...(region.definition.cutRatio !== undefined
          ? { cutRatio: region.definition.cutRatio }
          : {}),
        ...(region.definition.cutCorner !== undefined
          ? { cutCorner: region.definition.cutCorner }
          : {}),
      });
    } else if (region.definition.mode === "derived") {
      // IntervalConstraint-derived Region (e.g. activation bar or Gantt span)
      polygons = discretizeParametricShape("rectangle", box);
    } else if (region.definition.mode === "boundary_driven") {
      const chains = estimateInitialBoundaryChains(
        region.definition.boundaryPathIds,
        sceneGraph,
        pass2.regionBounds
      );
      polygons = assembleBoundaryLoopPolygon(chains);
    }

    const polyBounds = computeMultiPolygonBounds(polygons);
    const finalBounds =
      region.definition.mode === "boundary_driven" && polyBounds
        ? polyBounds
        : { ...box };

    if (region.definition.mode === "boundary_driven" && polyBounds) {
      pass2.regionBounds.set(regionId, { ...polyBounds });
    }

    const centroid = computeMultiPolygonCentroid(polygons, finalBounds);

    regions.set(regionId, {
      id: regionId,
      bounds: finalBounds,
      polygons,
      centroid,
    });
  }

  // 2. Evaluate BooleanGeometry operators in topological dependency order
  const orderedBooleans = sortBooleansTopologically(
    sceneGraph.operators.booleans
  );

  for (const op of orderedBooleans) {
    const operandGeoms: MultiPolygonGeometry[] = [];
    let fallbackX = 0;
    let fallbackY = 0;

    op.operandRegionIds.forEach((opId, idx) => {
      const solvedOp = regions.get(opId);
      if (solvedOp) {
        if (idx === 0) {
          fallbackX = solvedOp.centroid.x;
          fallbackY = solvedOp.centroid.y;
        }
        operandGeoms.push(solvedOp.polygons);
      } else {
        operandGeoms.push([]);
      }
    });

    let clipped: MultiPolygonGeometry = [];

    if (operandGeoms.length >= 2) {
      const [first, ...rest] = operandGeoms;
      if (op.operation === "union") {
        clipped = polygonClipping.union(first!, ...rest);
      } else if (op.operation === "intersect") {
        const anyEmpty = operandGeoms.some((g) => g.length === 0);
        clipped = anyEmpty
          ? []
          : polygonClipping.intersection(first!, ...rest);
      } else {
        // subtract
        clipped =
          first!.length === 0
            ? []
            : polygonClipping.difference(first!, ...rest);
      }
    }

    const derivedBounds: BoundingBox = computeMultiPolygonBounds(clipped) ?? {
      x: fallbackX,
      y: fallbackY,
      width: 0,
      height: 0,
    };

    const centroid = computeMultiPolygonCentroid(clipped, derivedBounds);

    pass2.regionBounds.set(op.outputRegionId, { ...derivedBounds });
    regions.set(op.outputRegionId, {
      id: op.outputRegionId,
      bounds: derivedBounds,
      polygons: clipped,
      centroid,
    });
  }

  // Ensure any unreferenced derived Region still has a valid deterministic entry
  for (const regionId of Object.keys(sceneGraph.entities.regions).sort()) {
    if (!regions.has(regionId)) {
      const box = pass2.regionBounds.get(regionId) ?? {
        x: 0,
        y: 0,
        width: 0,
        height: 0,
      };
      regions.set(regionId, {
        id: regionId,
        bounds: { ...box },
        polygons: [],
        centroid: { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      });
    }
  }

  return { regions };
}
