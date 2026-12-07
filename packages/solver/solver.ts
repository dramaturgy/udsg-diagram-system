import type {
  EntityID,
  Field,
  Glyph,
  Path,
  Region,
  UniversalDiagramSceneGraph,
} from "@udsg/schema";
import type { DesignTokenResolver, ResolvedVisualStyle } from "@udsg/tokens";
import {
  computePointsBounds,
  countPolylineBends,
  roundBox,
  roundCoord,
  roundMultiPolygon,
  roundPoint,
  translateMultiPolygon,
  type BoundingBox,
  type MultiPolygonGeometry,
  type Point2D,
} from "./geometry.js";
import {
  detectPostLayoutWarnings,
  sortLayoutWarnings,
  type LayoutWarning,
} from "./diagnostics.js";
import { runPass1Measure } from "./pass1-measure.js";
import { runPass2Fields, type SolvedTrackBand } from "./pass2-fields.js";
import { runPass3Booleans } from "./pass3-booleans.js";
import {
  formatCurveSvgPath,
  runPass4Routing,
  type CardinalPort,
  type PathCurveGeometry,
} from "./pass4-routing.js";

// ============================================================================
// SOLVED SCENE GRAPH PUBLIC CONTRACT
// ============================================================================

export type {
  BoundingBox,
  MultiPolygonGeometry,
  Point2D,
  PolygonPair,
  PolygonRing,
  PolygonShape,
} from "./geometry.js";
export type { SolvedTrackBand } from "./pass2-fields.js";

export interface SolvedField {
  id: EntityID;
  entity: Field;
  bounds: BoundingBox;
  style: ResolvedVisualStyle;
  tracks: Record<string, SolvedTrackBand>;
  polarOrigin?: Point2D;
  polarOuterRadius?: number;
  polarInnerRadius?: number;
}

export interface SolvedRegion {
  id: EntityID;
  entity: Region;
  bounds: BoundingBox;
  polygons: MultiPolygonGeometry;
  centroid: Point2D;
  style: ResolvedVisualStyle;
  derivedFromBoolean?: boolean;
  clipRegionIds?: EntityID[];
}

export interface SolvedPath {
  id: EntityID;
  entity: Path;
  resolvedStartTargetId: EntityID;
  resolvedEndTargetId: EntityID;
  startPort: CardinalPort;
  endPort: CardinalPort;
  /** Direction-changing interior vertices (`0` for straight runs and non-polyline curves) */
  bendCount: number;
  points: Point2D[];
  /** Emitted curve geometry (co-circular polar arcs carry exact `center`/`radius`). */
  curveGeometry: PathCurveGeometry;
  svgPathData: string;
  totalLength: number;
  bounds: BoundingBox;
  style: ResolvedVisualStyle;
  clipRegionIds?: EntityID[];
}

export interface SolvedGlyph {
  id: EntityID;
  entity: Glyph;
  bounds: BoundingBox;
  unrotatedWidth?: number;
  unrotatedHeight?: number;
  lines: string[];
  style: ResolvedVisualStyle;
  isPathAnchored?: boolean;
  clipRegionIds?: EntityID[];
}

export interface SolvedSceneGraph {
  version: "1.0.0";
  themeId: string;
  rootFieldId: EntityID;
  canvasBounds: BoundingBox;
  fields: Record<EntityID, SolvedField>;
  regions: Record<EntityID, SolvedRegion>;
  paths: Record<EntityID, SolvedPath>;
  glyphs: Record<EntityID, SolvedGlyph>;
  /** Non-fatal layout diagnostics (empty when the layout is clean) */
  warnings: LayoutWarning[];
}

// ============================================================================
// CANVAS SHIFT HELPER FOR CURVE GEOMETRY
// ============================================================================

function shiftCurveGeometry(
  curve: PathCurveGeometry,
  dx: number,
  dy: number
): PathCurveGeometry {
  if (dx === 0 && dy === 0) return curve;
  if (curve.kind === "bezier") {
    return {
      kind: "bezier",
      p0: { x: curve.p0.x + dx, y: curve.p0.y + dy },
      c1: { x: curve.c1.x + dx, y: curve.c1.y + dy },
      c2: { x: curve.c2.x + dx, y: curve.c2.y + dy },
      p3: { x: curve.p3.x + dx, y: curve.p3.y + dy },
    };
  }
  if (curve.kind === "arc") {
    return {
      ...curve,
      start: { x: curve.start.x + dx, y: curve.start.y + dy },
      end: { x: curve.end.x + dx, y: curve.end.y + dy },
      ...(curve.center
        ? { center: { x: curve.center.x + dx, y: curve.center.y + dy } }
        : {}),
    };
  }
  return curve;
}

// ============================================================================
// 4-PASS DETERMINISTIC SOLVER ORCHESTRATOR
// ============================================================================

/**
 * Pure, synchronous, deterministic 4-pass layout solver:
 * - Pass 1 (`pass1-measure.ts`): Bottom-up intrinsic Glyph & ContainConstraint measurement
 * - Pass 2 (`pass2-fields.ts`): Top-down Field & SpatialConstraint coordinate solve
 * - Pass 3 (`pass3-booleans.ts`): Polygon discretization & BooleanGeometry evaluation
 * - Pass 4 (`pass4-routing.ts`): Obstacle-aware Path routing & AnchorConstraint placement
 */
export function solveSceneGraph(
  sceneGraph: UniversalDiagramSceneGraph,
  resolver: DesignTokenResolver
): SolvedSceneGraph {
  // Pass 1: Bottom-up intrinsic measurement
  const pass1 = runPass1Measure(sceneGraph, resolver);

  // Pass 2: Field & SpatialConstraint solve
  const pass2 = runPass2Fields(sceneGraph, pass1, resolver);

  // Pass 3: BooleanGeometry polygon clipping & centroids
  const pass3 = runPass3Booleans(sceneGraph, pass2);

  // Pass 4: Obstacle-aware routing & AnchorConstraint placement
  const pass4 = runPass4Routing(sceneGraph, pass1, pass2, pass3, resolver);

  // Non-fatal layout diagnostics (Milestone-10 §3): label avoidance warnings are
  // emitted by Pass 4; path-geometry warnings are computed over the fully routed graph.
  const warnings = sortLayoutWarnings([
    ...pass4.warnings,
    ...detectPostLayoutWarnings(sceneGraph, pass3, pass4, resolver),
  ]);

  // Compute global content envelope (including routed detour channels & anchored edge labels)
  const rootStyle = pass1.fieldStyles.get(sceneGraph.rootFieldId)!;
  const rootPad = resolver.resolveNumericToken(rootStyle.padding, 32);

  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const includeBox = (box: BoundingBox): void => {
    if (box.x < minX) minX = box.x;
    if (box.y < minY) minY = box.y;
    if (box.x + box.width > maxX) maxX = box.x + box.width;
    if (box.y + box.height > maxY) maxY = box.y + box.height;
  };

  for (const reg of pass3.regions.values()) {
    if (reg.polygons.length > 0 || reg.bounds.width > 0 || reg.bounds.height > 0) {
      includeBox(reg.bounds);
    }
  }

  for (const rp of pass4.paths.values()) {
    if (rp.points.length > 0) {
      includeBox(rp.bounds);
    }
  }

  for (const gb of pass4.glyphBounds.values()) {
    if (gb.width > 0 || gb.height > 0) {
      includeBox(gb);
    }
  }

  const shiftX = Number.isFinite(minX) && minX < rootPad ? rootPad - minX : 0;
  const shiftY = Number.isFinite(minY) && minY < rootPad ? rootPad - minY : 0;

  const rootFieldInitial = pass2.fields.get(sceneGraph.rootFieldId)!;
  const canvasWidth = Number.isFinite(maxX)
    ? Math.max(rootFieldInitial.bounds.width + shiftX, maxX + shiftX + rootPad)
    : rootFieldInitial.bounds.width;
  const canvasHeight = Number.isFinite(maxY)
    ? Math.max(rootFieldInitial.bounds.height + shiftY, maxY + shiftY + rootPad)
    : rootFieldInitial.bounds.height;

  const canvasBounds = roundBox({
    x: 0,
    y: 0,
    width: canvasWidth,
    height: canvasHeight,
  });

  // Assemble rounded deterministic output registries
  const fields: Record<EntityID, SolvedField> = {};
  for (const fieldId of Object.keys(sceneGraph.entities.fields).sort()) {
    const entity = sceneGraph.entities.fields[fieldId]!;
    const fl = pass2.fields.get(fieldId)!;
    const isRoot = fieldId === sceneGraph.rootFieldId;

    const roundedTracks: Record<string, SolvedTrackBand> = {};
    for (const trackId of Object.keys(fl.tracks).sort()) {
      const tb = fl.tracks[trackId]!;
      const delta = tb.axis === "x" ? shiftX : tb.axis === "y" ? shiftY : 0;
      roundedTracks[trackId] = {
        id: tb.id,
        index: tb.index,
        axis: tb.axis,
        start: roundCoord(tb.start + delta),
        size: roundCoord(tb.size),
        end: roundCoord(tb.end + delta),
      };
    }

    fields[fieldId] = {
      id: fieldId,
      entity,
      bounds: isRoot
        ? { ...canvasBounds }
        : roundBox({
            x: fl.bounds.x + shiftX,
            y: fl.bounds.y + shiftY,
            width: fl.bounds.width,
            height: fl.bounds.height,
          }),
      style: pass1.fieldStyles.get(fieldId)!,
      tracks: roundedTracks,
      ...(fl.polarOrigin
        ? {
            polarOrigin: roundPoint({
              x: fl.polarOrigin.x + shiftX,
              y: fl.polarOrigin.y + shiftY,
            }),
          }
        : {}),
      ...(fl.polarOuterRadius !== undefined
        ? { polarOuterRadius: roundCoord(fl.polarOuterRadius) }
        : {}),
      ...(fl.polarInnerRadius !== undefined
        ? { polarInnerRadius: roundCoord(fl.polarInnerRadius) }
        : {}),
    };
  }

  const booleanOutputIds = new Set<EntityID>(
    sceneGraph.operators.booleans.map((op) => op.outputRegionId)
  );
  const parentByContainedChild = new Map<EntityID, EntityID>();
  const pathAnchoredGlyphIds = new Set<EntityID>();

  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type === "contain") {
      for (const childId of cst.childIds) {
        parentByContainedChild.set(childId, cst.parentRegionId);
      }
    } else if (
      cst.type === "anchor" &&
      Boolean(sceneGraph.entities.paths[cst.targetId])
    ) {
      pathAnchoredGlyphIds.add(cst.entityId);
    }
  }

  const resolveClipRegionIds = (
    entityId: EntityID,
    fieldId: EntityID
  ): EntityID[] => {
    const chain: EntityID[] = [];
    const visited = new Set<EntityID>([entityId]);

    let cursorRegionId: EntityID | null =
      parentByContainedChild.get(entityId) ??
      sceneGraph.entities.fields[fieldId]?.parentRegionId ??
      null;

    while (cursorRegionId && !visited.has(cursorRegionId)) {
      visited.add(cursorRegionId);
      const reg = sceneGraph.entities.regions[cursorRegionId];
      if (!reg) break;
      if (reg.clipChildren) {
        chain.push(reg.id);
      }
      cursorRegionId =
        parentByContainedChild.get(reg.id) ??
        sceneGraph.entities.fields[reg.fieldId]?.parentRegionId ??
        null;
    }

    return chain.reverse();
  };

  const regions: Record<EntityID, SolvedRegion> = {};
  for (const regionId of Object.keys(sceneGraph.entities.regions).sort()) {
    const entity = sceneGraph.entities.regions[regionId]!;
    const rg = pass3.regions.get(regionId)!;
    const mr = pass1.regions.get(regionId)!;
    const clipRegionIds = resolveClipRegionIds(regionId, entity.fieldId);

    const shiftedPolygons = translateMultiPolygon(rg.polygons, shiftX, shiftY);
    regions[regionId] = {
      id: regionId,
      entity,
      bounds: roundBox({
        x: rg.bounds.x + shiftX,
        y: rg.bounds.y + shiftY,
        width: rg.bounds.width,
        height: rg.bounds.height,
      }),
      polygons: roundMultiPolygon(shiftedPolygons),
      centroid: roundPoint({
        x: rg.centroid.x + shiftX,
        y: rg.centroid.y + shiftY,
      }),
      style: mr.style,
      ...(booleanOutputIds.has(regionId) ? { derivedFromBoolean: true } : {}),
      ...(clipRegionIds.length > 0 ? { clipRegionIds } : {}),
    };
  }

  const paths: Record<EntityID, SolvedPath> = {};
  for (const pathId of Object.keys(sceneGraph.entities.paths).sort()) {
    const entity = sceneGraph.entities.paths[pathId]!;
    const rp = pass4.paths.get(pathId)!;
    const clipRegionIds = resolveClipRegionIds(pathId, entity.fieldId);

    const shiftedPoints = rp.points.map((pt) =>
      roundPoint({ x: pt.x + shiftX, y: pt.y + shiftY })
    );
    const shiftedCurve = shiftCurveGeometry(rp.curveGeometry, shiftX, shiftY);
    const svgPathData = formatCurveSvgPath(shiftedPoints, shiftedCurve);
    const pathBounds = roundBox(computePointsBounds(shiftedPoints));

    paths[pathId] = {
      id: pathId,
      entity,
      resolvedStartTargetId: rp.resolvedStartTargetId,
      resolvedEndTargetId: rp.resolvedEndTargetId,
      startPort: rp.startPort,
      endPort: rp.endPort,
      bendCount:
        rp.curveGeometry.kind === "polyline" ? countPolylineBends(rp.points) : 0,
      points: shiftedPoints,
      curveGeometry: shiftedCurve,
      svgPathData,
      totalLength: roundCoord(rp.totalLength),
      bounds: pathBounds,
      style: pass1.pathStyles.get(pathId)!,
      ...(clipRegionIds.length > 0 ? { clipRegionIds } : {}),
    };
  }

  const glyphs: Record<EntityID, SolvedGlyph> = {};
  for (const glyphId of Object.keys(sceneGraph.entities.glyphs).sort()) {
    const entity = sceneGraph.entities.glyphs[glyphId]!;
    const mg = pass1.glyphs.get(glyphId)!;
    const gb = pass4.glyphBounds.get(glyphId)!;
    const clipRegionIds = resolveClipRegionIds(glyphId, entity.fieldId);
    const isPathAnchored = !mg.isContained && pathAnchoredGlyphIds.has(glyphId);
    const rawRotation = entity.rotation ?? 0;
    const isRotated =
      Number.isFinite(rawRotation) && Math.abs(rawRotation % 360) > 1e-6;

    glyphs[glyphId] = {
      id: glyphId,
      entity,
      bounds: roundBox({
        x: gb.x + shiftX,
        y: gb.y + shiftY,
        width: gb.width,
        height: gb.height,
      }),
      unrotatedWidth: roundCoord(isRotated ? mg.unrotatedWidth : gb.width),
      unrotatedHeight: roundCoord(isRotated ? mg.unrotatedHeight : gb.height),
      lines: [...mg.lines],
      style: mg.style,
      ...(isPathAnchored ? { isPathAnchored: true } : {}),
      ...(clipRegionIds.length > 0 ? { clipRegionIds } : {}),
    };
  }

  return {
    version: sceneGraph.version,
    themeId: sceneGraph.themeId,
    rootFieldId: sceneGraph.rootFieldId,
    canvasBounds,
    fields,
    regions,
    paths,
    glyphs,
    warnings,
  };
}
