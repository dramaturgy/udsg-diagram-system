import { Graph, layout as dagreLayout } from "@dagrejs/dagre";
import type {
  AlignConstraint,
  AnchorConstraint,
  ContainConstraint,
  DistributeConstraint,
  EncloseConstraint,
  EntityID,
  Field,
  HierarchyConstraint,
  IntervalConstraint,
  MountConstraint,
  OffsetConstraint,
  Path,
  Region,
  TrackConstraint,
  TrackDefinition,
  UniversalDiagramSceneGraph,
} from "@udsg/schema";
import type { DesignTokenResolver } from "@udsg/tokens";
import { clamp, roundCoord, type BoundingBox, type Point2D } from "./geometry.js";
import {
  computeInscribedInnerBox,
  MOUNT_AT_EPS,
  type Pass1MeasurementState,
} from "./pass1-measure.js";

// ============================================================================
// PASS 2 STATE & CONTRACTS
// ============================================================================

export interface SolvedTrackBand {
  id: string;
  index: number;
  axis: "x" | "y" | "angular" | "radial";
  start: number;
  size: number;
  end: number;
}

export interface Pass2FieldLayout {
  id: EntityID;
  bounds: BoundingBox;
  tracks: Record<string, SolvedTrackBand>;
  polarOrigin?: Point2D;
  polarOuterRadius?: number;
  polarInnerRadius?: number;
}

export interface Pass2State {
  fields: Map<EntityID, Pass2FieldLayout>;
  regionBounds: Map<EntityID, BoundingBox>;
  glyphBounds: Map<EntityID, BoundingBox>;
  /** Axial coordinates solved for Paths (e.g. horizontal sequence messages on Y) */
  pathAxialCoords: Map<EntityID, { x?: number; y?: number }>;
  /** Tracks which axes on a Region were solved by an IntervalConstraint */
  intervalLockedAxes: Map<EntityID, Set<"x" | "y">>;
}

interface AxisTrackAssignments {
  x?: TrackConstraint;
  y?: TrackConstraint;
  angular?: TrackConstraint;
  radial?: TrackConstraint;
}

// ============================================================================
// SHARED CONSTRAINT HELPERS
// ============================================================================

function collectBooleanOutputIds(
  sceneGraph: UniversalDiagramSceneGraph
): Set<EntityID> {
  const ids = new Set<EntityID>();
  for (const op of sceneGraph.operators.booleans) {
    ids.add(op.outputRegionId);
  }
  return ids;
}

function collectNonFreeContainedRegionIds(
  sceneGraph: UniversalDiagramSceneGraph
): Set<EntityID> {
  const ids = new Set<EntityID>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type === "contain" && cst.layout !== "free") {
      for (const cid of cst.childIds) {
        if (sceneGraph.entities.regions[cid]) {
          ids.add(cid);
        }
      }
    }
  }
  return ids;
}

function sortOffsetConstraintsTopologically(
  offsets: readonly OffsetConstraint[]
): OffsetConstraint[] {
  const byEntity = new Map<EntityID, OffsetConstraint>();
  for (const c of offsets) {
    byEntity.set(c.entityId, c);
  }

  const visited = new Set<EntityID>();
  const visiting = new Set<EntityID>();
  const ordered: OffsetConstraint[] = [];

  const visit = (c: OffsetConstraint): void => {
    if (visited.has(c.entityId)) return;
    if (visiting.has(c.entityId)) return;
    visiting.add(c.entityId);
    const dep = byEntity.get(c.referenceEntityId);
    if (dep) {
      visit(dep);
    }
    visiting.delete(c.entityId);
    visited.add(c.entityId);
    ordered.push(c);
  };

  for (const c of offsets) {
    visit(c);
  }
  return ordered;
}

/**
 * Orders `MountConstraint`s so a mount whose `parentRegionId` is itself mounted
 * is evaluated after its host (mount-on-mount chains). Cycles are guarded
 * deterministically (back edges are ignored).
 */
function sortMountConstraintsTopologically(
  mounts: readonly MountConstraint[]
): MountConstraint[] {
  const byEntity = new Map<EntityID, MountConstraint>();
  for (const m of mounts) {
    byEntity.set(m.entityId, m);
  }

  const visited = new Set<EntityID>();
  const visiting = new Set<EntityID>();
  const ordered: MountConstraint[] = [];

  const visit = (m: MountConstraint): void => {
    if (visited.has(m.entityId)) return;
    if (visiting.has(m.entityId)) return;
    visiting.add(m.entityId);
    const hostMount = byEntity.get(m.parentRegionId);
    if (hostMount) {
      visit(hostMount);
    }
    visiting.delete(m.entityId);
    visited.add(m.entityId);
    ordered.push(m);
  };

  for (const m of mounts) {
    visit(m);
  }
  return ordered;
}

/**
 * Deterministically resolves coincident/nearly-equal `at` fractions for `>= 2`
 * `MountConstraint`s sharing a host face (`parentRegionId`, `position`)
 * (Milestone-22 §3). Distinct `at` fractions keep their declared value (Pass 1
 * reserved enough edge length for them); each cluster of coincident `at`s is
 * spread symmetrically about its mean so sibling ports on the same border stay
 * `REGION_OVERLAP`-free. Returns only the overrides (entity id -> resolved `at`).
 */
function resolveSameEdgeMountAts(
  mounts: readonly MountConstraint[],
  regionBounds: ReadonlyMap<EntityID, BoundingBox>,
  clearance: number,
  spaceXs: number
): Map<EntityID, number> {
  const resolved = new Map<EntityID, number>();
  const groups = new Map<string, MountConstraint[]>();
  for (const m of mounts) {
    if (!regionBounds.has(m.parentRegionId) || !regionBounds.has(m.entityId)) continue;
    const key = `${m.parentRegionId}\u0000${m.position}`;
    const list = groups.get(key);
    if (list) list.push(m);
    else groups.set(key, [m]);
  }

  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const hostBox = regionBounds.get(list[0]!.parentRegionId);
    if (!hostBox) continue;
    const axisIsY = list[0]!.position === "left" || list[0]!.position === "right";
    const faceLen = axisIsY ? hostBox.height : hostBox.width;
    if (faceLen <= 0) continue;

    const entries = list
      .map((m) => {
        const b = regionBounds.get(m.entityId)!;
        return {
          m,
          at: clamp(m.at ?? 0.5, 0, 1),
          off: axisIsY ? (m.offset?.dy ?? 0) : (m.offset?.dx ?? 0),
          span: axisIsY ? b.height : b.width,
        };
      })
      .sort((a, b) => a.at - b.at || a.m.entityId.localeCompare(b.m.entityId));

    let i = 0;
    while (i < entries.length) {
      let j = i;
      while (
        j + 1 < entries.length &&
        entries[j + 1]!.at - entries[j]!.at <= MOUNT_AT_EPS
      ) {
        j++;
      }
      if (j > i) {
        const cluster = entries.slice(i, j + 1);
        const meanAt = cluster.reduce((s, e) => s + e.at, 0) / cluster.length;
        const meanOff = cluster.reduce((s, e) => s + e.off, 0) / cluster.length;
        const totalSpan =
          cluster.reduce((s, e) => s + e.span, 0) + (cluster.length - 1) * clearance;
        let cursor = meanAt * faceLen + meanOff - totalSpan / 2;
        if (cursor < spaceXs) cursor = spaceXs;
        if (cursor + totalSpan > faceLen - spaceXs) {
          cursor = Math.max(spaceXs, faceLen - spaceXs - totalSpan);
        }
        for (const e of cluster) {
          const center = cursor + e.span / 2;
          resolved.set(e.m.entityId, clamp((center - e.off) / faceLen, 0, 1));
          cursor += e.span + clearance;
        }
      }
      i = j + 1;
    }
  }

  return resolved;
}

/**
 * Pins each mounted `Region` (`MountConstraint.entityId`) to the named edge of
 * its host `Region` (`parentRegionId`), straddling the border. The mounted
 * Region's center is placed on the edge (`at`, default `0.5`) plus the additive
 * `offset`, honoring axes already bound by an `IntervalConstraint`
 * (Guardrail #2). Coincident/nearly-equal `at`s on one face are deterministically
 * spread (§3). No-op when either Region is missing or skipped.
 */
function evaluateFieldMounts(
  mounts: readonly MountConstraint[],
  regionBounds: Map<EntityID, BoundingBox>,
  intervalLockedAxes: ReadonlyMap<EntityID, Set<"x" | "y">>,
  resolver: DesignTokenResolver,
  skipRegionIds: ReadonlySet<EntityID> = new Set()
): void {
  const sorted = sortMountConstraintsTopologically(mounts);
  const spaceXs = resolver.resolveNumericToken("space.xs", 4);
  const resolvedAt = resolveSameEdgeMountAts(mounts, regionBounds, spaceXs, spaceXs);

  for (const cst of sorted) {
    const box = regionBounds.get(cst.entityId);
    const parentBox = regionBounds.get(cst.parentRegionId);
    if (!box || !parentBox) continue;
    if (skipRegionIds.has(cst.entityId) || skipRegionIds.has(cst.parentRegionId)) {
      continue;
    }

    const t = resolvedAt.get(cst.entityId) ?? clamp(cst.at ?? 0.5, 0, 1);
    const dx = cst.offset?.dx ?? 0;
    const dy = cst.offset?.dy ?? 0;

    let cx: number;
    let cy: number;
    if (cst.position === "top") {
      cx = parentBox.x + parentBox.width * t;
      cy = parentBox.y;
    } else if (cst.position === "bottom") {
      cx = parentBox.x + parentBox.width * t;
      cy = parentBox.y + parentBox.height;
    } else if (cst.position === "left") {
      cx = parentBox.x;
      cy = parentBox.y + parentBox.height * t;
    } else {
      cx = parentBox.x + parentBox.width;
      cy = parentBox.y + parentBox.height * t;
    }

    const locked = intervalLockedAxes.get(cst.entityId);
    if (!locked?.has("x")) {
      box.x = cx - box.width / 2 + dx;
    }
    if (!locked?.has("y")) {
      box.y = cy - box.height / 2 + dy;
    }
  }
}

function getEntityAxisCoordForInterval(
  refId: EntityID,
  axis: "x" | "y",
  regionBounds: ReadonlyMap<EntityID, BoundingBox>,
  pathAxialCoords: ReadonlyMap<EntityID, { x?: number; y?: number }>
): number | undefined {
  const pathCoord = pathAxialCoords.get(refId);
  if (pathCoord) {
    const val = axis === "x" ? pathCoord.x : pathCoord.y;
    if (val !== undefined) return val;
  }

  const rBox = regionBounds.get(refId);
  if (rBox) {
    return axis === "x" ? rBox.x + rBox.width / 2 : rBox.y + rBox.height / 2;
  }

  return undefined;
}

function evaluateFieldIntervals(
  intervals: readonly IntervalConstraint[],
  resolver: DesignTokenResolver,
  regionBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: ReadonlyMap<EntityID, { x?: number; y?: number }>,
  intervalLockedAxes: Map<EntityID, Set<"x" | "y">>,
  trackByEntityAxis: ReadonlyMap<EntityID, AxisTrackAssignments>,
  solvedTracks: Readonly<Record<string, SolvedTrackBand>>
): void {
  for (const cst of intervals) {
    const box = regionBounds.get(cst.targetRegionId);
    if (!box) continue;

    const cStart = getEntityAxisCoordForInterval(
      cst.startRefId,
      cst.axis,
      regionBounds,
      pathAxialCoords
    );
    const cEnd = getEntityAxisCoordForInterval(
      cst.endRefId,
      cst.axis,
      regionBounds,
      pathAxialCoords
    );

    if (cStart === undefined || cEnd === undefined) continue;

    const minCoord = Math.min(cStart, cEnd);
    const maxCoord = Math.max(cStart, cEnd);
    const minSpan = resolver.resolveNumericToken("space.md", 16);
    const padDefault = cst.paddingToken
      ? resolver.resolveNumericToken(cst.paddingToken, 0)
      : 0;
    const padStart = cst.paddingStartToken
      ? resolver.resolveNumericToken(cst.paddingStartToken, padDefault)
      : padDefault;
    const padEnd = cst.paddingEndToken
      ? resolver.resolveNumericToken(cst.paddingEndToken, padDefault)
      : padDefault;
    const hasPadding =
      cst.paddingToken !== undefined ||
      cst.paddingStartToken !== undefined ||
      cst.paddingEndToken !== undefined;
    const thickness = resolver.resolveNumericToken(cst.thickness, 8);
    const spanMode = cst.spanMode ?? "span";

    // Along-axis placement/size (`pos`/`dim`). `"span"` (default) keeps the legacy
    // byte-identical behavior; the positional modes emit a thin `thickness` band.
    let pos: number;
    let dim: number;
    if (spanMode === "at-start") {
      pos = minCoord - padStart;
      dim = thickness;
    } else if (spanMode === "at-end") {
      pos = maxCoord + padEnd - thickness;
      dim = thickness;
    } else if (spanMode === "center") {
      pos = (minCoord + maxCoord - thickness) / 2;
      dim = thickness;
    } else if (cst.startRefId === cst.endRefId) {
      if (hasPadding) {
        // A single reference (`startRefId === endRefId`) with an explicit padding
        // token expands around the shared coordinate (`[c - padStart, c + padEnd]`)
        // instead of collapsing to the `minSpan` fallback. Omitting padding tokens
        // preserves the legacy activation-bar behavior byte-for-byte.
        pos = minCoord - padStart;
        dim = padStart + padEnd;
      } else {
        pos = minCoord;
        dim = minSpan;
      }
    } else {
      pos = minCoord - padStart;
      dim = Math.max(0, maxCoord - minCoord) + padStart + padEnd;
    }

    let locked = intervalLockedAxes.get(cst.targetRegionId);
    if (!locked) {
      locked = new Set<"x" | "y">();
      intervalLockedAxes.set(cst.targetRegionId, locked);
    }
    locked.add(cst.axis);

    if (cst.axis === "y") {
      box.y = pos;
      box.height = dim;
      // A zero cross-axis `thickness` means the orthogonal axis is owned by
      // another interval / an intrinsic (Pass-1) extent, so never clobber it.
      if (thickness > 0 && !locked.has("x")) {
        box.width = thickness;
        const xTrackCst = trackByEntityAxis.get(cst.targetRegionId)?.x;
        if (xTrackCst) {
          const band = solvedTracks[xTrackCst.trackId];
          if (band) {
            box.x = alignInBand(
              band.start,
              band.size,
              box.width,
              xTrackCst.alignInTrack ?? "center"
            );
          }
        }
      }
    } else {
      box.x = pos;
      box.width = dim;
      if (thickness > 0 && !locked.has("y")) {
        box.height = thickness;
        const yTrackCst = trackByEntityAxis.get(cst.targetRegionId)?.y;
        if (yTrackCst) {
          const band = solvedTracks[yTrackCst.trackId];
          if (band) {
            box.y = alignInBand(
              band.start,
              band.size,
              box.height,
              yTrackCst.alignInTrack ?? "center"
            );
          }
        }
      }
    }
  }
}

/**
 * Evaluates `OffsetConstraint`s in topological reference order while strictly
 * preserving axes already bound by an `IntervalConstraint` (Guardrail #2).
 */
function evaluateFieldOffsets(
  offsets: readonly OffsetConstraint[],
  sceneGraph: UniversalDiagramSceneGraph,
  regionBounds: Map<EntityID, BoundingBox>,
  glyphBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: ReadonlyMap<EntityID, { x?: number; y?: number }>,
  intervalLockedAxes: ReadonlyMap<EntityID, Set<"x" | "y">>
): void {
  const sorted = sortOffsetConstraintsTopologically(offsets);

  const resolveRefPosition = (
    refId: EntityID,
    entityWidth: number,
    entityHeight: number
  ): Point2D | null => {
    const rBox = regionBounds.get(refId);
    if (rBox) {
      return { x: rBox.x, y: rBox.y };
    }
    const gBox = glyphBounds.get(refId);
    if (gBox) {
      return { x: gBox.x, y: gBox.y };
    }
    const pathEntity = sceneGraph.entities.paths[refId];
    if (pathEntity) {
      const pCoord = pathAxialCoords.get(refId);
      const startRegId = pathEntity.start.targetIds[0];
      const startBox = startRegId ? regionBounds.get(startRegId) : undefined;
      const stemX =
        pCoord?.x ??
        (startBox ? startBox.x + startBox.width / 2 : 0);
      const stemY =
        pCoord?.y ??
        (startBox ? startBox.y + startBox.height : 0);
      return {
        x: stemX - entityWidth / 2,
        y: stemY - entityHeight / 2,
      };
    }
    return null;
  };

  for (const cst of sorted) {
    const targetRegion = regionBounds.get(cst.entityId);
    if (targetRegion) {
      const refPos = resolveRefPosition(
        cst.referenceEntityId,
        targetRegion.width,
        targetRegion.height
      );
      if (!refPos) continue;

      const locked = intervalLockedAxes.get(cst.entityId);
      if (!locked?.has("x")) {
        targetRegion.x = refPos.x + cst.delta.dx;
      }
      if (!locked?.has("y")) {
        targetRegion.y = refPos.y + cst.delta.dy;
      }
      continue;
    }

    const targetGlyph = glyphBounds.get(cst.entityId);
    if (targetGlyph) {
      const refPos = resolveRefPosition(
        cst.referenceEntityId,
        targetGlyph.width,
        targetGlyph.height
      );
      if (!refPos) continue;
      targetGlyph.x = refPos.x + cst.delta.dx;
      targetGlyph.y = refPos.y + cst.delta.dy;
    }
  }
}

/**
 * Collects the `EncloseConstraint`s whose `targetId` lives in `fieldId`.
 */
function enclosesForField(
  sceneGraph: UniversalDiagramSceneGraph,
  fieldId: EntityID
): EncloseConstraint[] {
  return sceneGraph.operators.constraints.filter(
    (c): c is EncloseConstraint =>
      c.type === "enclose" &&
      sceneGraph.entities.regions[c.targetId]?.fieldId === fieldId
  );
}

/**
 * Grows each `EncloseConstraint.targetId` along `axis` so it fully encloses
 * `entityId`, after `OffsetConstraint` placement. Never shrinks the target, so
 * it is a safe post-pass over interval-derived frames / containers that must fit
 * an annotation (e.g. a fragment frame growing to fit its corner tab).
 */
function evaluateFieldEncloses(
  encloses: readonly EncloseConstraint[],
  regionBounds: Map<EntityID, BoundingBox>
): void {
  for (const cst of encloses) {
    const target = regionBounds.get(cst.targetId);
    const entity = regionBounds.get(cst.entityId);
    if (!target || !entity) continue;

    const dimension = cst.axis === "x" ? "width" : "height";
    const targetStart = target[cst.axis];
    const targetEnd = targetStart + target[dimension];
    const entityStart = entity[cst.axis];
    const entityEnd = entityStart + entity[dimension];

    if (entityStart < targetStart) {
      target[cst.axis] = entityStart;
    }
    if (entityEnd > targetEnd) {
      target[dimension] = entityEnd - target[cst.axis];
    }
  }
}

/**
 * Evaluates `AlignConstraint`s by snapping each group's movable Regions to the
 * `entityIds[0]` reference anchor along `axis` (`"start"`, `"center"`, or
 * `"end"`), preserving axes already bound by an `IntervalConstraint`
 * (Guardrail #2) and skipping every `entityId` in `skipRegionIds`. Invoked after
 * `track` / `distribute` / `interval` / `offset` placement in `solveTrackField`
 * and `solveCartesianField`, and twice in `solveTopologicalField`: Pass A (leaf
 * targets, before `wrapFreeGroupContainers`) and Pass B (§3, `free`-wrapper
 * targets, after wrapping — the caller then recursively translates the moved
 * wrapper's contained `Region` / `Glyph` descendants by the wrapper's `(dx, dy)`).
 *
 * When the anchor entity is not resolvable (or is otherwise unsolvable here),
 * the movable group's union bounding span becomes the fallback reference.
 */
function evaluateFieldAlignments(
  aligns: readonly AlignConstraint[],
  regionBounds: ReadonlyMap<EntityID, BoundingBox>,
  intervalLockedAxes: ReadonlyMap<EntityID, Set<"x" | "y">>,
  skipRegionIds: ReadonlySet<EntityID> = new Set()
): void {
  for (const cst of aligns) {
    const axis = cst.axis;
    const dimension = axis === "x" ? "width" : "height";

    const firstId = cst.entityIds[0];
    const anchorBox =
      firstId !== undefined && !skipRegionIds.has(firstId)
        ? regionBounds.get(firstId)
        : undefined;

    const movable: BoundingBox[] = [];
    for (const entityId of cst.entityIds) {
      if (skipRegionIds.has(entityId)) continue;
      const box = regionBounds.get(entityId);
      if (!box) continue;
      if (intervalLockedAxes.get(entityId)?.has(axis)) continue;
      movable.push(box);
    }
    if (movable.length === 0) continue;
    if (!anchorBox && movable.length < 2) continue;

    let anchorCoord: number;
    if (anchorBox) {
      anchorCoord =
        cst.mode === "start"
          ? anchorBox[axis]
          : cst.mode === "end"
            ? anchorBox[axis] + anchorBox[dimension]
            : anchorBox[axis] + anchorBox[dimension] / 2;
    } else {
      let minStart = Number.POSITIVE_INFINITY;
      let maxEnd = Number.NEGATIVE_INFINITY;
      for (const box of movable) {
        if (box[axis] < minStart) minStart = box[axis];
        const end = box[axis] + box[dimension];
        if (end > maxEnd) maxEnd = end;
      }
      anchorCoord =
        cst.mode === "start"
          ? minStart
          : cst.mode === "end"
            ? maxEnd
            : (minStart + maxEnd) / 2;
    }

    for (const box of movable) {
      if (cst.mode === "start") {
        box[axis] = anchorCoord;
      } else if (cst.mode === "end") {
        box[axis] = anchorCoord - box[dimension];
      } else {
        box[axis] = anchorCoord - box[dimension] / 2;
      }
    }
  }
}

/**
 * Evaluates `HierarchyConstraint`s bottom-up. Each parent is centered over its
 * children block and sibling subtrees are packed along `axis` with `gapToken`
 * spacing:
 * - **Even fan-out (`k % 2 === 0`):** the parent centers over the children block
 *   midpoint (`(firstChildSubtreeStart + lastChildSubtreeEnd) / 2`).
 * - **Odd fan-out (`k % 2 === 1`):** the parent centers directly over its middle
 *   child (`children[floor(k / 2)]`), so the center connector is a straight run.
 *
 * The subtree envelope is tracked asymmetrically (`leftSpan` / `rightSpan` from
 * the parent center) so an asymmetric wide parent can never collide with an
 * adjacent sibling subtree. Pure arithmetic over solved boxes + resolved tokens;
 * deterministic and byte-identical across runs. Back edges of a cycle are ignored
 * so cyclic nodes keep their `track`/`distribute` position.
 */
function evaluateFieldHierarchies(
  hierarchies: readonly HierarchyConstraint[],
  resolver: DesignTokenResolver,
  regionBounds: ReadonlyMap<EntityID, BoundingBox>,
  intervalLockedAxes: ReadonlyMap<EntityID, Set<"x" | "y">>,
  skipRegionIds: ReadonlySet<EntityID>,
  fieldRegionIds: ReadonlySet<EntityID>,
  startOriginX: number,
  startOriginY: number
): void {
  const childrenOf = new Map<EntityID, EntityID[]>();
  const parentOf = new Map<EntityID, EntityID>();
  const axisOf = new Map<EntityID, "x" | "y">();
  const gapTokenOf = new Map<EntityID, string>();

  for (const cst of hierarchies) {
    const axis = cst.axis;
    const parentBox = regionBounds.get(cst.parentId);
    if (
      !parentBox ||
      skipRegionIds.has(cst.parentId) ||
      !fieldRegionIds.has(cst.parentId) ||
      intervalLockedAxes.get(cst.parentId)?.has(axis)
    ) {
      continue;
    }

    // Every direct child must be a same-field, non-skipped, non-interval-locked Region.
    const validChildren: EntityID[] = [];
    let valid = true;
    for (const childId of cst.childIds) {
      if (
        !regionBounds.has(childId) ||
        skipRegionIds.has(childId) ||
        !fieldRegionIds.has(childId) ||
        intervalLockedAxes.get(childId)?.has(axis)
      ) {
        valid = false;
        break;
      }
      validChildren.push(childId);
    }
    if (!valid || validChildren.length === 0) continue;

    // First parent wins on duplicate child claims.
    const list = childrenOf.get(cst.parentId) ?? [];
    for (const childId of validChildren) {
      if (parentOf.has(childId)) continue;
      parentOf.set(childId, cst.parentId);
      list.push(childId);
    }
    childrenOf.set(cst.parentId, list);
    axisOf.set(cst.parentId, axis);
    if (!gapTokenOf.has(cst.parentId)) {
      gapTokenOf.set(cst.parentId, cst.gapToken);
    }
  }

  if (childrenOf.size === 0) return;

  const spanOf = (id: EntityID, axis: "x" | "y"): number => {
    const b = regionBounds.get(id)!;
    return axis === "x" ? b.width : b.height;
  };
  const setCenter = (id: EntityID, axis: "x" | "y", center: number): void => {
    const b = regionBounds.get(id)!;
    if (axis === "x") b.x = center - b.width / 2;
    else b.y = center - b.height / 2;
  };
  const gapOf = (id: EntityID): number =>
    resolver.resolveNumericToken(gapTokenOf.get(id) ?? "space.xxl", 24);

  interface HierarchySubtree {
    nodeId: EntityID;
    /** Total axis span occupied by this subtree. */
    extent: number;
    /** The node's own center relative to the subtree's left edge. */
    centerOffset: number;
    /** Each child's subtree left relative to this subtree's left edge. */
    childLefts: number[];
    children: HierarchySubtree[];
    /** A cycle back edge: keep the node's solved position (never re-place). */
    skipPlace?: boolean;
  }

  /**
   * Bottom-up subtree layout along `axis` (pure; never mutates positions).
   * Returns the subtree extent + the parent center offset + the children layout.
   */
  const layoutSubtree = (
    nodeId: EntityID,
    axis: "x" | "y",
    inStack: ReadonlySet<EntityID>
  ): HierarchySubtree => {
    const nodeSpan = spanOf(nodeId, axis);
    if (inStack.has(nodeId)) {
      return {
        nodeId,
        extent: nodeSpan,
        centerOffset: nodeSpan / 2,
        childLefts: [],
        children: [],
        skipPlace: true,
      };
    }

    const children = childrenOf.get(nodeId) ?? [];
    if (children.length === 0) {
      return {
        nodeId,
        extent: nodeSpan,
        centerOffset: nodeSpan / 2,
        childLefts: [],
        children: [],
      };
    }

    const nextStack = new Set(inStack);
    nextStack.add(nodeId);
    const gap = gapOf(nodeId);
    const childSubtrees = children.map((childId) =>
      layoutSubtree(childId, axis, nextStack)
    );

    const childLefts: number[] = [];
    let cursor = 0;
    for (const subtree of childSubtrees) {
      childLefts.push(cursor);
      cursor += subtree.extent + gap;
    }
    const childrenTotal = cursor - gap;

    const k = childSubtrees.length;
    // Odd fan-out -> center over the middle child; even -> over the block midpoint
    // (`(firstChildSubtreeStart + lastChildSubtreeEnd) / 2`, i.e. `childrenTotal / 2`).
    let parentCenterInBlock: number;
    if (k % 2 === 1) {
      const mid = Math.floor(k / 2);
      parentCenterInBlock = childLefts[mid]! + childSubtrees[mid]!.centerOffset;
    } else {
      parentCenterInBlock = childrenTotal / 2;
    }

    // Asymmetric envelope: never overlap an adjacent sibling subtree even when the
    // parent is much wider than the children block or the middle child is off-center.
    const half = nodeSpan / 2;
    const leftSpan = Math.max(half, parentCenterInBlock);
    const rightSpan = Math.max(half, childrenTotal - parentCenterInBlock);
    // Re-anchor the children into the envelope frame: when the parent (centered over
    // the middle child) extends left of the block start, the subtree's left edge moves
    // out so the parent and the middle child still share one center.
    const shift = leftSpan - parentCenterInBlock;

    return {
      nodeId,
      extent: leftSpan + rightSpan,
      centerOffset: leftSpan,
      childLefts: childLefts.map((childLeft) => childLeft + shift),
      children: childSubtrees,
    };
  };

  /** Top-down placement using the precomputed subtree layout. */
  const placeSubtree = (
    subtree: HierarchySubtree,
    left: number,
    axis: "x" | "y"
  ): void => {
    if (subtree.skipPlace) return; // cycle back edge: keep the solved position
    setCenter(subtree.nodeId, axis, left + subtree.centerOffset);
    for (let i = 0; i < subtree.children.length; i++) {
      placeSubtree(subtree.children[i]!, left + subtree.childLefts[i]!, axis);
    }
  };

  const roots = [...childrenOf.keys()]
    .filter((id) => !parentOf.has(id))
    .sort((a, b) => a.localeCompare(b));

  const leftByAxis: Record<"x" | "y", number> = {
    x: startOriginX,
    y: startOriginY,
  };
  const emptyStack: ReadonlySet<EntityID> = new Set();
  for (const root of roots) {
    const axis = axisOf.get(root)!;
    const subtree = layoutSubtree(root, axis, emptyStack);
    placeSubtree(subtree, leftByAxis[axis], axis);
    leftByAxis[axis] += subtree.extent + gapOf(root);
  }
}

function alignInBand(
  bandStart: number,
  bandSize: number,
  entitySize: number,
  align: "start" | "center" | "end" | "stretch"
): number {
  switch (align) {
    case "start":
    case "stretch":
      return bandStart;
    case "end":
      return bandStart + Math.max(0, bandSize - entitySize);
    case "center":
      return bandStart + (bandSize - entitySize) / 2;
  }
}

function solveLongestPathDAG(
  nodeIds: readonly string[],
  nodeSizes: ReadonlyMap<string, number>,
  edges: ReadonlyArray<{ from: string; to: string; minGap: number }>,
  initialStart: number
): Map<string, number> {
  const positions = new Map<string, number>();
  for (const id of nodeIds) {
    positions.set(id, initialStart);
  }

  // Deterministic relaxation (converges in <= |V| passes even if soft cycles exist)
  const maxPasses = Math.max(1, nodeIds.length);
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    for (const edge of edges) {
      const uPos = positions.get(edge.from);
      const vPos = positions.get(edge.to);
      if (uPos === undefined || vPos === undefined) continue;
      const uSize = nodeSizes.get(edge.from) ?? 0;
      const required = uPos + uSize + edge.minGap;
      if (required > vPos + 1e-6) {
        positions.set(edge.to, required);
        changed = true;
      }
    }
    if (!changed) break;
  }

  return positions;
}

/**
 * Max outward mount overhang per face for a host `Region` (Milestone-22 §2, §4;
 * reused by Milestone-23 §4). A mounted `Region` (`MountConstraint.entityId`)
 * straddles its host edge and extends `mountSize/2 ± offset` outward — the mirror
 * of Pass-1's reserved inward intrusion. Three Pass-2 consumers use it:
 * `wrapFreeGroupContainers` (§2) expands each child's box by these overhangs so
 * child ports are enclosed inside the container instead of spilling past its
 * border or over a sibling; `solveTopologicalField` (M22 §4) adds them to a Dagre
 * node's declared extent so `ranksep`/`nodesep` keeps a `>= 48px` lane around a
 * straddling port; and `straightenTopologicalChains` (M23 §4) expands each
 * same-rank peer by its own overhang when requiring `>= 48px` cross-axis clearance
 * for a disjoint-face `1 ↔ 1` straightening shift.
 */
function outwardMountOverhang(
  regionId: EntityID,
  mountsByParent: ReadonlyMap<EntityID, readonly MountConstraint[]>,
  pass1: Pass1MeasurementState
): { left: number; right: number; top: number; bottom: number } {
  const overhang = { left: 0, right: 0, top: 0, bottom: 0 };
  const mounts = mountsByParent.get(regionId);
  if (!mounts) return overhang;
  for (const m of mounts) {
    const dims = pass1.regions.get(m.entityId);
    if (!dims) continue;
    const dx = m.offset?.dx ?? 0;
    const dy = m.offset?.dy ?? 0;
    if (m.position === "left") {
      overhang.left = Math.max(overhang.left, Math.max(0, dims.width / 2 - dx));
    } else if (m.position === "right") {
      overhang.right = Math.max(overhang.right, Math.max(0, dims.width / 2 + dx));
    } else if (m.position === "top") {
      overhang.top = Math.max(overhang.top, Math.max(0, dims.height / 2 - dy));
    } else {
      overhang.bottom = Math.max(overhang.bottom, Math.max(0, dims.height / 2 + dy));
    }
  }
  return overhang;
}

function wrapFreeGroupContainers(
  freeContainers: readonly ContainConstraint[],
  pass1: Pass1MeasurementState,
  resolver: DesignTokenResolver,
  regionBounds: Map<EntityID, BoundingBox>,
  sceneGraph: UniversalDiagramSceneGraph
): void {
  // §0: wrap deepest nested `free` groups first so an outer container always measures
  // its inner container's *initialized* box regardless of declaration order.
  const groupIds = new Set(freeContainers.map((c) => c.parentRegionId));
  const groupParent = new Map<EntityID, EntityID>();
  for (const c of freeContainers) {
    for (const cid of c.childIds) {
      if (groupIds.has(cid) && !groupParent.has(cid)) {
        groupParent.set(cid, c.parentRegionId);
      }
    }
  }
  const groupDepth = (groupId: EntityID): number => {
    let depth = 0;
    const seen = new Set<EntityID>([groupId]);
    let cursor = groupParent.get(groupId);
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      depth++;
      cursor = groupParent.get(cursor);
    }
    return depth;
  };
  const orderedContainers = [...freeContainers].sort(
    (a, b) =>
      groupDepth(b.parentRegionId) - groupDepth(a.parentRegionId) ||
      a.parentRegionId.localeCompare(b.parentRegionId)
  );

  // §2: index `MountConstraint`s by host so each child's outward port overhang
  // can be folded into the wrapper bounds below.
  const mountsByParent = new Map<EntityID, MountConstraint[]>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "mount") continue;
    const list = mountsByParent.get(cst.parentRegionId);
    if (list) list.push(cst);
    else mountsByParent.set(cst.parentRegionId, [cst]);
  }

  for (const contain of orderedContainers) {
    const parentBox = regionBounds.get(contain.parentRegionId);
    const parentMeasured = pass1.regions.get(contain.parentRegionId);
    if (!parentBox || !parentMeasured) continue;

    const pad = resolver.resolveNumericToken(
      contain.paddingToken,
      parentMeasured.style.padding
    );
    const gap = contain.gapToken
      ? resolver.resolveNumericToken(
          contain.gapToken,
          parentMeasured.style.gap
        )
      : parentMeasured.style.gap;

    let headerHeight = 0;
    let headerWidth = 0;
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let hasMemberRegion = false;

    for (const childId of contain.childIds) {
      const childGlyph = pass1.glyphs.get(childId);
      if (childGlyph) {
        headerHeight +=
          (headerHeight > 0 ? gap : 0) + childGlyph.height;
        if (childGlyph.width > headerWidth) headerWidth = childGlyph.width;
        continue;
      }
      const childRegion = regionBounds.get(childId);
      if (childRegion) {
        hasMemberRegion = true;
        // §2: expand the child by its own outward port overhangs so its mounted
        // ports stay enclosed inside the wrapper (child boxes keep their true
        // geometry — only the wrapper bounds grow).
        const over = outwardMountOverhang(childId, mountsByParent, pass1);
        const childMinX = childRegion.x - over.left;
        const childMinY = childRegion.y - over.top;
        const childMaxX = childRegion.x + childRegion.width + over.right;
        const childMaxY = childRegion.y + childRegion.height + over.bottom;
        if (childMinX < minX) minX = childMinX;
        if (childMinY < minY) minY = childMinY;
        if (childMaxX > maxX) maxX = childMaxX;
        if (childMaxY > maxY) maxY = childMaxY;
      }
    }

    if (!hasMemberRegion) continue;

    const anchoredHeaderBand = parentMeasured.headerBandHeight ?? 0;
    const anchoredHeaderMinW = parentMeasured.headerMinWidth ?? 0;
    const topExtra =
      (headerHeight > 0 ? headerHeight + gap : 0) + anchoredHeaderBand;
    const memberSpanW = maxX - minX;
    const contentW = Math.max(memberSpanW, headerWidth, anchoredHeaderMinW);
    const centerX = (minX + maxX) / 2;

    // §2: expand the container's four edges individually by
    // `max(pad, parentMountInwardOnFace + space.xs)` so a border port's inward
    // intrusion clears the interior content (and its child ports). Pass-1 folds
    // exactly `max(0, inward + space.xs - declaredPad)` into `mountInsets`, so
    // `pad + mountInsets` is the per-face expansion. Faces with no host ports
    // (or where `inward + space.xs <= pad`) keep the uniform `pad`.
    const mountInsets = parentMeasured.mountInsets;
    const padLeft = pad + (mountInsets?.left ?? 0);
    const padRight = pad + (mountInsets?.right ?? 0);
    const padTop = pad + (mountInsets?.top ?? 0);
    const padBottom = pad + (mountInsets?.bottom ?? 0);

    parentBox.x = centerX - contentW / 2 - padLeft;
    parentBox.y = minY - padTop - topExtra;
    parentBox.width = contentW + padLeft + padRight;
    parentBox.height = maxY - minY + padTop + padBottom + topExtra;

    // §3: honor the same-edge multi-mount face floor (Pass-1 `minMountWidth` /
    // `minMountHeight`) after recomputing the wrapper from its members, growing
    // symmetrically so a `free` container's border ports never overlap.
    const minMountWidth = parentMeasured.minMountWidth ?? 0;
    const minMountHeight = parentMeasured.minMountHeight ?? 0;
    if (minMountWidth > parentBox.width) {
      parentBox.x -= (minMountWidth - parentBox.width) / 2;
      parentBox.width = minMountWidth;
    }
    if (minMountHeight > parentBox.height) {
      parentBox.y -= (minMountHeight - parentBox.height) / 2;
      parentBox.height = minMountHeight;
    }
  }
}

interface MountOverhangBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * Milestone-23 §4 — guarded disjoint-face `1 ↔ 1` cross-rank straightening.
 *
 * Even though Dagre's Brandes–Köpf pass aligns most simple `1 ↔ 1` pairs, M22's
 * asymmetric `(outLeft - outRight) / 2` body compensation, `free` container
 * expansions, or multi-branch skews can still leave a `1 ↔ 1` cross-rank pair with
 * disjoint cross-axis intervals (`crossOverlap <= 0`), forcing Pass 4 into `1–2`
 * bend Z-routes (Finding B). This helper snaps the *target* `v` of an eligible
 * cross-rank `1 ↔ 1` edge onto its *source* `u` along the field's `crossAxis`,
 * bounded by `K = 4` deterministic ID-sorted passes so multi-hop `u -> v -> w`
 * chains propagate cleanly, and only when the shift keeps `>= baseNodeSep`
 * clearance from same-rank peers (each expanded by its M22 outward port overhang).
 *
 * Eligibility (Decision #2 — *disjoint-face auto* only):
 * - `outDeg(u) === 1 && inDeg(v) === 1`, counting `fieldPaths` excluding self-loops.
 * - Excludes paths with an explicit non-`auto` `start.port` / `end.port` lock
 *   (Decision #3 — preserve manually-pinned / perpendicular L-routes), an explicit
 *   `start.t` / `end.t`, or `waypoints?.length > 0`; and any edge whose raw
 *   endpoint targets a mounted sub-`Region` (so `pu@0.9 -> pv@0.1` never drags host
 *   cards).
 * - `u` and `v` must live in `field.id`, be top-level Dagre nodes (not
 *   `freeGroupIds` / `nonFreeContainedRegionIds` / `mountedEntityIds` /
 *   `bridgeNodeIds`), not be `intervalLockedAxes`-locked on `crossAxis`, share the
 *   same `free` container parent (or both be top-level), and have `v` unbound by an
 *   explicit `AlignConstraint` on `crossAxis`.
 * - `u` / `v` rank intervals must be strictly separated (`<= 0`) and their
 *   cross-axis intervals disjoint (`<= 0`) — already-overlapping faces stay
 *   untouched.
 *
 * Pure, synchronous, byte-deterministic, zero input mutation (only solved
 * `regionBounds` is adjusted, exactly like the surrounding Pass-2 passes).
 */
function straightenTopologicalChains(
  field: Field,
  fieldRegions: readonly Region[],
  fieldPaths: readonly Path[],
  regionBounds: Map<EntityID, BoundingBox>,
  intervalLockedAxes: ReadonlyMap<EntityID, Set<"x" | "y">>,
  mountedEntityIds: ReadonlySet<EntityID>,
  freeGroupIds: ReadonlySet<EntityID>,
  nonFreeContainedRegionIds: ReadonlySet<EntityID>,
  bridgeNodeIds: ReadonlySet<EntityID>,
  mountParentOf: ReadonlyMap<EntityID, EntityID>,
  freeParentOf: ReadonlyMap<EntityID, EntityID>,
  outwardOverhangOf: (id: EntityID) => MountOverhangBox,
  alignLockedCross: ReadonlySet<EntityID>,
  baseNodeSep: number,
  spaceXs: number
): void {
  const direction = field.direction ?? "TB";
  const rankAxis: "x" | "y" =
    direction === "LR" || direction === "RL" ? "x" : "y";
  const crossAxis: "x" | "y" = rankAxis === "x" ? "y" : "x";

  const centerOf = (box: BoundingBox, axis: "x" | "y"): number =>
    axis === "x" ? box.x + box.width / 2 : box.y + box.height / 2;
  const endOf = (box: BoundingBox, axis: "x" | "y"): number =>
    axis === "x" ? box.x + box.width : box.y + box.height;
  // Signed interval overlap along `axis` (`> 0` overlap, `<= 0` gap of `-overlap`).
  const axisOverlap = (
    a: BoundingBox,
    b: BoundingBox,
    axis: "x" | "y"
  ): number => Math.min(endOf(a, axis), endOf(b, axis)) - Math.max(a[axis], b[axis]);

  const resolveTarget = (id: EntityID): EntityID => {
    let cursor = id;
    const seen = new Set<EntityID>();
    while (mountParentOf.has(cursor) && !seen.has(cursor)) {
      seen.add(cursor);
      cursor = mountParentOf.get(cursor)!;
    }
    return cursor;
  };

  // Eligible candidate edge set: `1 ↔ 1` chain edges only. Explicit port/t locks
  // (Decision #3), waypoints, self-loops, and mounted-port-targeted edges are
  // excluded so they never influence degree counts nor get straightened.
  interface ChainEdge {
    pathId: EntityID;
    u: EntityID;
    v: EntityID;
  }
  const edges: ChainEdge[] = [];
  for (const path of fieldPaths) {
    const startPort = path.start.port;
    const endPort = path.end.port;
    if (
      (startPort !== undefined && startPort !== "auto") ||
      (endPort !== undefined && endPort !== "auto")
    ) {
      continue;
    }
    if (path.start.t !== undefined || path.end.t !== undefined) continue;
    if (path.waypoints && path.waypoints.length > 0) continue;
    const rawStart = path.start.targetIds[0];
    const rawEnd = path.end.targetIds[0];
    if (rawStart === undefined || rawEnd === undefined) continue;
    if (mountedEntityIds.has(rawStart) || mountedEntityIds.has(rawEnd)) continue;
    const u = resolveTarget(rawStart);
    const v = resolveTarget(rawEnd);
    if (u === v) continue; // self-loop never inflates degree counts
    edges.push({ pathId: path.id, u, v });
  }
  if (edges.length === 0) return;

  const outDeg = new Map<EntityID, number>();
  const inDeg = new Map<EntityID, number>();
  for (const e of edges) {
    outDeg.set(e.u, (outDeg.get(e.u) ?? 0) + 1);
    inDeg.set(e.v, (inDeg.get(e.v) ?? 0) + 1);
  }

  // Memoized outward port overhang (M22) per region.
  const overhangCache = new Map<EntityID, MountOverhangBox>();
  const overhangOf = (id: EntityID): MountOverhangBox => {
    let over = overhangCache.get(id);
    if (!over) {
      over = outwardOverhangOf(id);
      overhangCache.set(id, over);
    }
    return over;
  };
  const expandedBox = (id: EntityID): BoundingBox | undefined => {
    const box = regionBounds.get(id);
    if (!box) return undefined;
    const over = overhangOf(id);
    return {
      x: box.x - over.left,
      y: box.y - over.top,
      width: box.width + over.left + over.right,
      height: box.height + over.top + over.bottom,
    };
  };

  const isEligible = (edge: ChainEdge): boolean => {
    const { u, v } = edge;
    if ((outDeg.get(u) ?? 0) !== 1 || (inDeg.get(v) ?? 0) !== 1) return false;
    if (freeGroupIds.has(u) || freeGroupIds.has(v)) return false;
    if (nonFreeContainedRegionIds.has(u) || nonFreeContainedRegionIds.has(v))
      return false;
    if (mountedEntityIds.has(u) || mountedEntityIds.has(v)) return false;
    if (bridgeNodeIds.has(u) || bridgeNodeIds.has(v)) return false;
    if (
      intervalLockedAxes.get(u)?.has(crossAxis) ||
      intervalLockedAxes.get(v)?.has(crossAxis)
    ) {
      return false;
    }
    if (alignLockedCross.has(v)) return false;
    if (freeParentOf.get(u) !== freeParentOf.get(v)) return false;
    const bu = regionBounds.get(u);
    const bv = regionBounds.get(v);
    if (!bu || !bv) return false;
    if (axisOverlap(bu, bv, rankAxis) > 0) return false;
    if (axisOverlap(bu, bv, crossAxis) > 0) return false;
    return true;
  };

  // M22-inclusive clearance: reject a shift that would bring `v`'s overhang-expanded
  // footprint within `< baseNodeSep` of a same-rank peer's expanded footprint.
  const isShiftClear = (vId: EntityID, shift: number): boolean => {
    const base = regionBounds.get(vId);
    if (!base) return false;
    const over = overhangOf(vId);
    const shifted: BoundingBox = {
      x: base.x - over.left,
      y: base.y - over.top,
      width: base.width + over.left + over.right,
      height: base.height + over.top + over.bottom,
    };
    shifted[crossAxis] += shift;
    for (const peer of fieldRegions) {
      const p = peer.id;
      if (p === vId) continue;
      if (
        nonFreeContainedRegionIds.has(p) ||
        mountedEntityIds.has(p) ||
        freeGroupIds.has(p)
      ) {
        continue;
      }
      const pBox = expandedBox(p);
      if (!pBox) continue;
      // Only same-rank neighbours (within `space.xs` along the rank axis) interact.
      if (axisOverlap(pBox, shifted, rankAxis) <= -spaceXs) continue;
      if (axisOverlap(pBox, shifted, crossAxis) > -baseNodeSep) return false;
    }
    return true;
  };

  const K = 4;
  const sortedEdges = [...edges].sort((a, b) =>
    a.pathId.localeCompare(b.pathId)
  );
  for (let pass = 0; pass < K; pass++) {
    let changed = false;
    for (const edge of sortedEdges) {
      if (!isEligible(edge)) continue;
      const bu = regionBounds.get(edge.u)!;
      const bv = regionBounds.get(edge.v)!;
      const shift = centerOf(bu, crossAxis) - centerOf(bv, crossAxis);
      if (shift === 0) continue;
      if (!isShiftClear(edge.v, shift)) continue;
      bv[crossAxis] += shift;
      changed = true;
    }
    if (!changed) break;
  }
}

// ============================================================================
// MODE 1: TOPOLOGICAL FIELD SOLVER (@dagrejs/dagre)
// ============================================================================

function solveTopologicalField(
  field: Field,
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  resolver: DesignTokenResolver,
  booleanOutputIds: ReadonlySet<EntityID>,
  regionBounds: Map<EntityID, BoundingBox>,
  glyphBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: Map<EntityID, { x?: number; y?: number }>,
  intervalLockedAxes: Map<EntityID, Set<"x" | "y">>
): Pass2FieldLayout {
  const fieldStyle = pass1.fieldStyles.get(field.id)!;
  const fieldPad = resolver.resolveNumericToken(fieldStyle.padding, 24);
  const baseNodeSep = resolver.resolveNumericToken("space.xxl", 48);
  const baseRankSep = resolver.resolveNumericToken("space.xxl", 48);
  const edgeSep = resolver.resolveNumericToken("space.md", 16);

  const fieldRegions = Object.values(sceneGraph.entities.regions)
    .filter((r) => r.fieldId === field.id && !booleanOutputIds.has(r.id))
    .sort((a, b) => a.id.localeCompare(b.id));

  const fieldPaths = Object.values(sceneGraph.entities.paths)
    .filter((p) => p.fieldId === field.id)
    .sort((a, b) => a.id.localeCompare(b.id));

  const intervals = sceneGraph.operators.constraints.filter(
    (c): c is IntervalConstraint =>
      c.type === "interval" &&
      sceneGraph.entities.regions[c.targetRegionId]?.fieldId === field.id
  );
  const intervalTargetIds = new Set(intervals.map((c) => c.targetRegionId));

  // §0 (M19): a `derived` Region targeted by a single `IntervalConstraint` is a
  // "bridge node" (UML fork/join bar, Gantt span). Keep it in the Dagre graph as a
  // thin node — `thickness` along its non-interval (thickness) axis, `0` along the
  // interval (span) axis — so `upstream -> bar -> branches` ranks cleanly. Its
  // interval axis is overwritten by `evaluateFieldIntervals` after `dagreLayout`;
  // its non-interval axis is initialized from Dagre's solved center.
  const intervalByRegion = new Map<
    EntityID,
    Array<{ axis: "x" | "y"; thickness: number }>
  >();
  for (const iv of intervals) {
    const list = intervalByRegion.get(iv.targetRegionId) ?? [];
    list.push({
      axis: iv.axis,
      thickness: resolver.resolveNumericToken(iv.thickness, 8),
    });
    intervalByRegion.set(iv.targetRegionId, list);
  }
  const bridgeNodeInfo = new Map<
    EntityID,
    { intervalAxis: "x" | "y"; thickness: number; width: number; height: number }
  >();
  for (const region of fieldRegions) {
    if (region.definition.mode !== "derived") continue;
    const list = intervalByRegion.get(region.id);
    if (!list || list.length !== 1) continue;
    const { axis, thickness } = list[0]!;
    bridgeNodeInfo.set(region.id, {
      intervalAxis: axis,
      thickness,
      width: axis === "x" ? 0 : thickness,
      height: axis === "y" ? 0 : thickness,
    });
  }

  const offsets = sceneGraph.operators.constraints.filter(
    (c): c is OffsetConstraint =>
      c.type === "offset" &&
      (sceneGraph.entities.regions[c.entityId]?.fieldId === field.id ||
        sceneGraph.entities.glyphs[c.entityId]?.fieldId === field.id)
  );

  // Identify compound subgraph containers (`ContainConstraint` with `layout: "free"`)
  const freeContainers = sceneGraph.operators.constraints.filter(
    (c): c is ContainConstraint =>
      c.type === "contain" &&
      c.layout === "free" &&
      sceneGraph.entities.regions[c.parentRegionId]?.fieldId === field.id &&
      c.childIds.some((cid) => sceneGraph.entities.regions[cid]?.fieldId === field.id)
  );
  const freeGroupIds = new Set(freeContainers.map((c) => c.parentRegionId));

  // §2: mounted sub-Regions (ports/pins/tabs) are positioned relative to their
  // host's solved border by `evaluateFieldMounts` and excluded from the free
  // layout packs so they never occupy an independent slot.
  const fieldMounts = sceneGraph.operators.constraints.filter(
    (c): c is MountConstraint =>
      c.type === "mount" &&
      sceneGraph.entities.regions[c.entityId]?.fieldId === field.id
  );
  const mountedEntityIds = new Set(fieldMounts.map((m) => m.entityId));

  const mountParentOf = new Map<EntityID, EntityID>();
  for (const m of fieldMounts) {
    if (!mountParentOf.has(m.entityId)) {
      mountParentOf.set(m.entityId, m.parentRegionId);
    }
  }

  // §4: index `MountConstraint`s by host so each Dagre node's per-side *outward*
  // port overhang can be reserved inside its `ranksep`/`nodesep` footprint — the
  // mirror of Pass-1's reserved *inward* intrusion and §2's free-wrapper fold.
  // Without it a wide labeled port (`TemplateEngine.store_out`, `24.8px` tall)
  // or a bare `12×12` port (`ApiGateway.out`) eats the rank gap and its connector
  // routes below the `48px` minimum (`SHORT_SEGMENT`).
  const mountsByParent = new Map<EntityID, MountConstraint[]>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "mount") continue;
    const list = mountsByParent.get(cst.parentRegionId);
    if (list) list.push(cst);
    else mountsByParent.set(cst.parentRegionId, [cst]);
  }
  const outwardOverhangOf = (id: EntityID) =>
    outwardMountOverhang(id, mountsByParent, pass1);
  const overhangByRegion = new Map<
    EntityID,
    { left: number; right: number; top: number; bottom: number }
  >();

  let extraGroupPad = 0;
  let extraGroupHeader = 0;
  const minWidthForGroupChild = new Map<EntityID, number>();

  for (const fc of freeContainers) {
    const pStyle = pass1.regions.get(fc.parentRegionId)?.style;
    const pad = resolver.resolveNumericToken(
      fc.paddingToken,
      pStyle?.padding ?? 24
    );
    if (pad > extraGroupPad) extraGroupPad = pad;
    let hdr = 0;
    let hdrWidth = 0;
    const regionChildren: EntityID[] = [];
    for (const cid of fc.childIds) {
      const g = pass1.glyphs.get(cid);
      if (g) {
        hdr += g.height + 16;
        if (g.width > hdrWidth) hdrWidth = g.width;
      } else if (sceneGraph.entities.regions[cid]?.fieldId === field.id) {
        regionChildren.push(cid);
      }
    }
    // Reserve the anchored title header band for container zones
    hdr += pass1.regions.get(fc.parentRegionId)?.headerBandHeight ?? 0;
    const anchoredMinW = pass1.regions.get(fc.parentRegionId)?.headerMinWidth ?? 0;
    if (anchoredMinW > hdrWidth) hdrWidth = anchoredMinW;
    if (hdr > extraGroupHeader) extraGroupHeader = hdr;
    if (hdrWidth > 0 && regionChildren.length > 0) {
      const perChildMin = hdrWidth / regionChildren.length;
      for (const rcid of regionChildren) {
        const prev = minWidthForGroupChild.get(rcid) ?? 0;
        if (perChildMin > prev) minWidthForGroupChild.set(rcid, perChildMin);
      }
    }
  }

  const g = new Graph({ multigraph: true, compound: true });
  g.setGraph({
    rankdir: field.direction ?? "TB",
    nodesep: baseNodeSep + (freeContainers.length > 0 ? 2 * extraGroupPad : 0),
    ranksep:
      baseRankSep +
      (freeContainers.length > 0 ? 2 * extraGroupPad + extraGroupHeader : 0),
    edgesep: edgeSep,
    marginx: fieldPad,
    marginy: fieldPad,
  });

  const nonFreeContainedRegionIds = collectNonFreeContainedRegionIds(sceneGraph);
  for (const region of fieldRegions) {
    if (
      nonFreeContainedRegionIds.has(region.id) ||
      mountedEntityIds.has(region.id)
    ) {
      continue;
    }
    // §0 (M19): interval bridge nodes stay in the Dagre graph with a thin size so
    // their upstream/downstream rank relationship is respected.
    const bridge = bridgeNodeInfo.get(region.id);
    if (bridge) {
      g.setNode(region.id, {
        label: region.id,
        width: bridge.width,
        height: bridge.height,
      });
      continue;
    }
    if (intervalTargetIds.has(region.id)) {
      continue;
    }
    const measured = pass1.regions.get(region.id)!;
    // §4: reserve the host's per-side outward port overhang in its Dagre
    // footprint so `ranksep`/`nodesep` keeps `>= 48px` between opposing ports.
    // A `free` container is a compound cluster: Dagre derives its footprint from
    // its child nodes, so the declared cluster size is not used for layout (its
    // border ports clear adjacent ranks via the §2 wrapper expansion plus the
    // `extraGroupPad` group spacing). The overhang is still carried so the
    // reservation stays uniform across node kinds.
    const overhang = outwardOverhangOf(region.id);
    overhangByRegion.set(region.id, overhang);
    if (freeGroupIds.has(region.id)) {
      g.setNode(region.id, {
        label: region.id,
        width: overhang.left + overhang.right,
        height: overhang.top + overhang.bottom,
      });
    } else {
      const dagreW = Math.max(
        measured.width,
        minWidthForGroupChild.get(region.id) ?? 0
      );
      g.setNode(region.id, {
        label: region.id,
        width: dagreW + overhang.left + overhang.right,
        height: measured.height + overhang.top + overhang.bottom,
      });
    }
  }

  for (const fc of freeContainers) {
    for (const cid of fc.childIds) {
      if (
        sceneGraph.entities.regions[cid]?.fieldId === field.id &&
        g.hasNode(cid)
      ) {
        g.setParent(cid, fc.parentRegionId);
      }
    }
  }

  // Index edge labels so Dagre allocates sufficient rank separation. §0: when
  // multiple `AnchorConstraint`s target the same Path (e.g. `fromMultiplicity` +
  // `label` + `toMultiplicity`), accumulate their extents (sum along the rank axis
  // with a `space.xs` gap, max across the cross axis) instead of overwriting, so
  // Dagre's `ranksep` / `nodesep` clears every stacked label.
  const rankAxisIsX = field.direction === "LR" || field.direction === "RL";
  const labelGap = resolver.resolveNumericToken("space.xs", 4);
  const edgeLabelByPath = new Map<EntityID, { width: number; height: number }>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "anchor") continue;
    const mg = pass1.glyphs.get(cst.entityId);
    if (!mg || sceneGraph.entities.paths[cst.targetId]?.fieldId !== field.id) {
      continue;
    }
    const w = mg.width + 8;
    const h = mg.height + 8;
    const prev = edgeLabelByPath.get(cst.targetId);
    if (!prev) {
      edgeLabelByPath.set(cst.targetId, { width: w, height: h });
    } else if (rankAxisIsX) {
      edgeLabelByPath.set(cst.targetId, {
        width: prev.width + labelGap + w,
        height: Math.max(prev.height, h),
      });
    } else {
      edgeLabelByPath.set(cst.targetId, {
        width: Math.max(prev.width, w),
        height: prev.height + labelGap + h,
      });
    }
  }

  // §2: mounted Regions are not Dagre nodes; resolve a mounted endpoint to its
  // (transitively) non-mounted host Region so components wired through mounted
  // ports still rank correctly. Self-edges are skipped.
  const resolveDagreTarget = (id: EntityID): EntityID => {
    let cursor = id;
    const seen = new Set<EntityID>();
    while (mountParentOf.has(cursor) && !seen.has(cursor)) {
      seen.add(cursor);
      cursor = mountParentOf.get(cursor)!;
    }
    return cursor;
  };

  // §0: `free` group wrappers are compound Dagre clusters whose own node has zero
  // size; an edge endpoint that resolves to a cluster ranks against a deterministic
  // leaf descendant instead of being dropped (so `package -> package` edges rank).
  const groupChildRegionIds = new Map<EntityID, EntityID[]>();
  for (const fc of freeContainers) {
    const list = groupChildRegionIds.get(fc.parentRegionId) ?? [];
    for (const cid of fc.childIds) {
      if (
        cid !== fc.parentRegionId &&
        sceneGraph.entities.regions[cid]?.fieldId === field.id
      ) {
        list.push(cid);
      }
    }
    groupChildRegionIds.set(fc.parentRegionId, list);
  }
  const resolveGroupLeaf = (groupId: EntityID): EntityID | undefined => {
    const leaves = new Set<EntityID>();
    const queue: EntityID[] = [...(groupChildRegionIds.get(groupId) ?? [])];
    const seen = new Set<EntityID>();
    while (queue.length > 0) {
      const cursor = queue.shift()!;
      if (seen.has(cursor)) continue;
      seen.add(cursor);
      if (freeGroupIds.has(cursor)) {
        queue.push(...(groupChildRegionIds.get(cursor) ?? []));
      } else if (g.hasNode(cursor)) {
        leaves.add(cursor);
      }
    }
    if (leaves.size === 0) return undefined;
    return [...leaves].sort((a, b) => a.localeCompare(b))[0];
  };

  // §0 (M19): map a Region living in a nested `Field` to the nearest ancestor
  // Region that lives in the current field, walking `Field.parentRegionId` upward
  // (cycle-guarded). Used by `resolveDagreEndpoint` to rank cross-boundary edges.
  const resolveFieldAncestorRegionId = (
    startId: EntityID
  ): EntityID | undefined => {
    let cursor: EntityID | undefined = startId;
    const seen = new Set<EntityID>();
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      const region: Region | undefined = sceneGraph.entities.regions[cursor];
      if (!region) return undefined;
      if (region.fieldId === field.id) return cursor;
      const parentField: Field | undefined =
        sceneGraph.entities.fields[region.fieldId];
      cursor = parentField?.parentRegionId ?? undefined;
    }
    return undefined;
  };

  const resolveDagreEndpoint = (
    targetIds: readonly EntityID[]
  ): EntityID | undefined => {
    for (const targetId of targetIds) {
      const base = resolveDagreTarget(targetId);
      // §0 (M19): a target Region living in a nested `Field` has no Dagre node in
      // this field's graph; walk `field.parentRegionId` up (cycle-guarded) to the
      // nearest ancestor Region present in the current field and rank against it.
      // Pass 4 still routes to the exact nested target across the `permeable` border.
      let anchor: EntityID | undefined = base;
      const baseRegion = sceneGraph.entities.regions[base];
      if (baseRegion && baseRegion.fieldId !== field.id) {
        anchor = resolveFieldAncestorRegionId(base);
        if (!anchor) continue;
      }
      if (freeGroupIds.has(anchor)) {
        const leaf = resolveGroupLeaf(anchor);
        if (leaf) return leaf;
      } else if (g.hasNode(anchor)) {
        return anchor;
      }
    }
    return undefined;
  };

  for (const path of fieldPaths) {
    const u = resolveDagreEndpoint(path.start.targetIds);
    const v = resolveDagreEndpoint(path.end.targetIds);
    if (u && v && u !== v) {
      const lbl = edgeLabelByPath.get(path.id);
      g.setEdge(
        u,
        v,
        {
          weight: 1,
          minlen: 1,
          ...(lbl
            ? { width: lbl.width, height: lbl.height, labelpos: "c" as const }
            : {}),
        },
        path.id
      );
    }
  }

  if (g.nodeCount() > 0) {
    dagreLayout(g);
  }

  for (const region of fieldRegions) {
    const measured = pass1.regions.get(region.id)!;
    if (freeGroupIds.has(region.id)) {
      regionBounds.set(region.id, {
        x: fieldPad,
        y: fieldPad,
        width: measured.width,
        height: measured.height,
      });
      continue;
    }

    // §0 (M19): initialize an interval bridge node's non-interval axis from Dagre's
    // solved center; `evaluateFieldIntervals` overwrites the interval-owned axis.
    const bridge = bridgeNodeInfo.get(region.id);
    if (bridge) {
      const dagreNode = g.node(region.id);
      if (
        dagreNode &&
        Number.isFinite(dagreNode.x) &&
        Number.isFinite(dagreNode.y)
      ) {
        regionBounds.set(region.id, {
          x:
            bridge.intervalAxis === "x"
              ? fieldPad
              : dagreNode.x - bridge.thickness / 2,
          y:
            bridge.intervalAxis === "y"
              ? fieldPad
              : dagreNode.y - bridge.thickness / 2,
          width: bridge.intervalAxis === "x" ? 0 : bridge.thickness,
          height: bridge.intervalAxis === "y" ? 0 : bridge.thickness,
        });
      } else {
        regionBounds.set(region.id, {
          x: fieldPad,
          y: fieldPad,
          width: measured.width,
          height: measured.height,
        });
      }
      continue;
    }

    if (intervalTargetIds.has(region.id)) {
      regionBounds.set(region.id, {
        x: fieldPad,
        y: fieldPad,
        width: measured.width,
        height: measured.height,
      });
      continue;
    }

    const dagreNode = g.node(region.id);
    if (dagreNode && Number.isFinite(dagreNode.x) && Number.isFinite(dagreNode.y)) {
      // §4: Dagre solved the *inflated* node center, so shift the measured body
      // back by the asymmetric overhang half-difference to keep the host border
      // exactly where its mounted ports straddle.
      const out = overhangByRegion.get(region.id);
      const shiftX = out ? (out.left - out.right) / 2 : 0;
      const shiftY = out ? (out.top - out.bottom) / 2 : 0;
      regionBounds.set(region.id, {
        x: dagreNode.x - measured.width / 2 + shiftX,
        y: dagreNode.y - measured.height / 2 + shiftY,
        width: measured.width,
        height: measured.height,
      });
    } else {
      regionBounds.set(region.id, {
        x: fieldPad,
        y: fieldPad,
        width: measured.width,
        height: measured.height,
      });
    }
  }

  evaluateFieldIntervals(
    intervals,
    resolver,
    regionBounds,
    pathAxialCoords,
    intervalLockedAxes,
    new Map(),
    {}
  );

  evaluateFieldOffsets(
    offsets,
    sceneGraph,
    regionBounds,
    glyphBounds,
    pathAxialCoords,
    intervalLockedAxes
  );

  // §2 (M23): authoritative `AlignConstraint` evaluation for `topological` fields.
  // `solveTrackField` / `solveCartesianField` already run `evaluateFieldAlignments`;
  // mirror their semantics here so an explicit align snaps leaf nodes, bridge bars
  // (when not interval-locked), and children inside `free` containers to
  // `entityIds[0]` before `wrapFreeGroupContainers` / `evaluateFieldMounts` /
  // `evaluateFieldEncloses` adapt wrappers, ports, and tabs. Aligns touching a
  // `freeGroupId` wrapper are deferred to Pass B (§3) until true wrapper bounds
  // exist. Same-`fieldId` integrity is enforced by `assertReferentialIntegrity`.
  const fieldRegionIdSet = new Set(fieldRegions.map((r) => r.id));
  const fieldAligns = sceneGraph.operators.constraints.filter(
    (c): c is AlignConstraint =>
      c.type === "align" && c.entityIds.some((id) => fieldRegionIdSet.has(id))
  );
  // Regions referenced by a field align but living outside this field (e.g. a
  // `derived` boolean output excluded from `fieldRegions`) are never movable or
  // usable as an anchor here.
  const outOfFieldIds = new Set<EntityID>();
  for (const c of fieldAligns) {
    for (const id of c.entityIds) {
      if (!fieldRegionIdSet.has(id)) outOfFieldIds.add(id);
    }
  }
  // Pass A handles only aligns whose entities contain no `freeGroupId` wrapper;
  // wrapper translation is Pass B (§3) once `wrapFreeGroupContainers` runs.
  const passAAligns = fieldAligns.filter(
    (c) => !c.entityIds.some((id) => freeGroupIds.has(id))
  );
  if (passAAligns.length > 0) {
    evaluateFieldAlignments(
      passAAligns,
      regionBounds,
      intervalLockedAxes,
      new Set<EntityID>([
        ...nonFreeContainedRegionIds,
        ...mountedEntityIds,
        ...freeGroupIds,
        ...outOfFieldIds,
      ])
    );
  }

  // §4 (M23): guarded disjoint-face `1 ↔ 1` cross-rank straightening. Runs after
  // the authoritative Pass-A `AlignConstraint` snap (so it never fights an explicit
  // align) and before `wrapFreeGroupContainers` (so wrappers/mounts/encloses adapt
  // to the straightened geometry). Eligible `1 ↔ 1` cross-rank pairs whose faces
  // are disjoint snap their target center onto their source center along the field
  // `crossAxis`, bounded by M22 outward-port-overhang peer clearance.
  {
    const spaceXs = resolver.resolveNumericToken("space.xs", 4);
    const bridgeNodeIds = new Set<EntityID>(bridgeNodeInfo.keys());
    // Parent `free` container of each contained `Region` (direct children only);
    // used to forbid straightening an edge that straddles a container boundary.
    const freeParentOf = new Map<EntityID, EntityID>();
    for (const fc of freeContainers) {
      for (const cid of fc.childIds) {
        if (
          sceneGraph.entities.regions[cid]?.fieldId === field.id &&
          !freeParentOf.has(cid)
        ) {
          freeParentOf.set(cid, fc.parentRegionId);
        }
      }
    }
    // Targets already bound on `crossAxis` by an explicit `AlignConstraint` are
    // authoritative and must never be re-shifted here.
    const rankAxisIsX =
      field.direction === "LR" || field.direction === "RL";
    const crossAxis: "x" | "y" = rankAxisIsX ? "y" : "x";
    const alignLockedCross = new Set<EntityID>();
    for (const c of fieldAligns) {
      if (c.axis !== crossAxis) continue;
      for (const id of c.entityIds) alignLockedCross.add(id);
    }
    straightenTopologicalChains(
      field,
      fieldRegions,
      fieldPaths,
      regionBounds,
      intervalLockedAxes,
      mountedEntityIds,
      freeGroupIds,
      nonFreeContainedRegionIds,
      bridgeNodeIds,
      mountParentOf,
      freeParentOf,
      outwardOverhangOf,
      alignLockedCross,
      baseNodeSep,
      spaceXs
    );
  }

  // §0: wrap free group containers bottom-up, pin mounted sub-Regions to their
  // host's solved border, then grow host Regions to enclose their offset/mounted
  // annotations (e.g. package tabs) — matching `solveTrackField` /
  // `solveCartesianField` post-wrap annotation semantics.
  wrapFreeGroupContainers(freeContainers, pass1, resolver, regionBounds, sceneGraph);

  // §3 (M23): Pass B — evaluate the remaining field `AlignConstraint`s that touch a
  // `freeGroupId` wrapper, now that `wrapFreeGroupContainers` has materialized true
  // wrapper bounds. `evaluateFieldAlignments` snaps the wrapper (and any mixed leaf
  // entities) to `entityIds[0]`; the wrapper's contained descendants do not move
  // with it automatically, so we snapshot each wrapper's pre-align origin and
  // rigidly translate its contained `Region` / `Glyph` subtree by the resulting
  // `(dx, dy)` (cycle-guarded). `evaluateFieldMounts` / `evaluateFieldEncloses`
  // below then re-pin ports and grow package tabs around the shifted geometry, and
  // `positionContainedChildren` / `placeNestedFieldsTopDown` follow afterward.
  const passBAligns = fieldAligns.filter((c) =>
    c.entityIds.some((id) => freeGroupIds.has(id))
  );
  if (passBAligns.length > 0) {
    const preAlignOrigin = new Map<EntityID, { x: number; y: number }>();
    for (const groupId of freeGroupIds) {
      const box = regionBounds.get(groupId);
      if (box) preAlignOrigin.set(groupId, { x: box.x, y: box.y });
    }

    evaluateFieldAlignments(
      passBAligns,
      regionBounds,
      intervalLockedAxes,
      new Set<EntityID>([
        ...nonFreeContainedRegionIds,
        ...mountedEntityIds,
        ...outOfFieldIds,
      ])
    );

    const wrapperDelta = new Map<EntityID, { dx: number; dy: number }>();
    for (const [groupId, before] of preAlignOrigin) {
      const after = regionBounds.get(groupId);
      if (!after) continue;
      const dx = after.x - before.x;
      const dy = after.y - before.y;
      if (dx !== 0 || dy !== 0) wrapperDelta.set(groupId, { dx, dy });
    }

    if (wrapperDelta.size > 0) {
      // Parent → contained children index (regions + glyphs) over every
      // `ContainConstraint` whose parent lives in this field, so nested `free`
      // wrappers and any other contained `Region`s are reached by the walk.
      const containedChildIds = new Map<EntityID, EntityID[]>();
      for (const cst of sceneGraph.operators.constraints) {
        if (cst.type !== "contain") continue;
        if (
          sceneGraph.entities.regions[cst.parentRegionId]?.fieldId !== field.id
        ) {
          continue;
        }
        const list = containedChildIds.get(cst.parentRegionId);
        if (list) {
          for (const cid of cst.childIds) {
            if (!list.includes(cid)) list.push(cid);
          }
        } else {
          containedChildIds.set(cst.parentRegionId, [...cst.childIds]);
        }
      }

      const translateDescendants = (
        rootId: EntityID,
        dx: number,
        dy: number
      ): void => {
        const visited = new Set<EntityID>([rootId]);
        const stack = [...(containedChildIds.get(rootId) ?? [])];
        while (stack.length > 0) {
          const cursor = stack.pop()!;
          if (visited.has(cursor)) continue;
          visited.add(cursor);
          // A nested `free` wrapper that moved by its own align owns its subtree's
          // translation; skip it here so its descendants are not shifted twice.
          if (wrapperDelta.has(cursor)) continue;
          const childRegion = sceneGraph.entities.regions[cursor];
          if (childRegion) {
            if (childRegion.fieldId === field.id) {
              const regionBox = regionBounds.get(cursor);
              if (regionBox) {
                regionBox.x += dx;
                regionBox.y += dy;
              }
            }
          } else if (
            sceneGraph.entities.glyphs[cursor]?.fieldId === field.id
          ) {
            const glyphBox = glyphBounds.get(cursor);
            if (glyphBox) {
              glyphBox.x += dx;
              glyphBox.y += dy;
            }
          }
          const children = containedChildIds.get(cursor);
          if (children) stack.push(...children);
        }
      };

      for (const [groupId, delta] of [...wrapperDelta.entries()].sort((a, b) =>
        a[0].localeCompare(b[0])
      )) {
        translateDescendants(groupId, delta.dx, delta.dy);
      }
    }
  }

  evaluateFieldMounts(
    fieldMounts,
    regionBounds,
    intervalLockedAxes,
    resolver,
    nonFreeContainedRegionIds
  );

  evaluateFieldEncloses(enclosesForField(sceneGraph, field.id), regionBounds);

  return finalizeLocalFieldBounds(
    field.id,
    fieldPad,
    fieldRegions
      .filter((r) => !nonFreeContainedRegionIds.has(r.id))
      .map((r) => r.id),
    regionBounds,
    pathAxialCoords,
    fieldPaths.map((p) => p.id),
    {}
  );
}

// ============================================================================
// MODE 2: TRACK FIELD SOLVER (Swimlanes, Columns, & Hybrid Sequence Timelines)
// ============================================================================

function solveTrackField(
  field: Field,
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  resolver: DesignTokenResolver,
  booleanOutputIds: ReadonlySet<EntityID>,
  regionBounds: Map<EntityID, BoundingBox>,
  glyphBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: Map<EntityID, { x?: number; y?: number }>,
  intervalLockedAxes: Map<EntityID, Set<"x" | "y">>
): Pass2FieldLayout {
  const fieldStyle = pass1.fieldStyles.get(field.id)!;
  const fieldPad = resolver.resolveNumericToken(fieldStyle.padding, 24);
  const trackDefs = [...(field.tracks ?? [])];

  const fieldRegions = Object.values(sceneGraph.entities.regions)
    .filter((r) => r.fieldId === field.id && !booleanOutputIds.has(r.id))
    .sort((a, b) => a.id.localeCompare(b.id));

  const fieldPaths = Object.values(sceneGraph.entities.paths)
    .filter((p) => p.fieldId === field.id)
    .sort((a, b) => a.id.localeCompare(b.id));

  const fieldEntityIds = new Set<EntityID>([
    ...fieldRegions.map((r) => r.id),
    ...fieldPaths.map((p) => p.id),
  ]);

  // Index TrackDefinition by id
  const trackDefById = new Map<string, TrackDefinition>();
  for (const td of trackDefs) {
    trackDefById.set(td.id, td);
  }

  // Index TrackConstraints per (entityId, axis)
  const trackByEntityAxis = new Map<EntityID, AxisTrackAssignments>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "track" || cst.fieldId !== field.id) continue;
    const td = trackDefById.get(cst.trackId);
    if (!td) continue;
    let entry = trackByEntityAxis.get(cst.entityId);
    if (!entry) {
      entry = {};
      trackByEntityAxis.set(cst.entityId, entry);
    }
    entry[td.axis] = cst;
  }

  const intervals = sceneGraph.operators.constraints.filter(
    (c): c is IntervalConstraint =>
      c.type === "interval" &&
      sceneGraph.entities.regions[c.targetRegionId]?.fieldId === field.id
  );
  const intervalTargetAxes = new Map<EntityID, Set<"x" | "y">>();
  for (const iv of intervals) {
    let set = intervalTargetAxes.get(iv.targetRegionId);
    if (!set) {
      set = new Set<"x" | "y">();
      intervalTargetAxes.set(iv.targetRegionId, set);
    }
    set.add(iv.axis);
  }

  // §0 (M19): interval bridge nodes measure `0px` in Pass 1 (a `derived` Region
  // with no `ContainConstraint`), so a `DistributeConstraint` / track band
  // referencing a bar would otherwise resolve to a `0` node size. Fall back to the
  // interval `thickness` (its only non-zero intrinsic extent) instead.
  const intervalThicknessByRegion = new Map<EntityID, number>();
  for (const iv of intervals) {
    const t = resolver.resolveNumericToken(iv.thickness, 8);
    const prev = intervalThicknessByRegion.get(iv.targetRegionId);
    intervalThicknessByRegion.set(
      iv.targetRegionId,
      prev === undefined ? t : Math.max(prev, t)
    );
  }

  const offsets = sceneGraph.operators.constraints.filter(
    (c): c is OffsetConstraint =>
      c.type === "offset" &&
      (sceneGraph.entities.regions[c.entityId]?.fieldId === field.id ||
        sceneGraph.entities.glyphs[c.entityId]?.fieldId === field.id)
  );

  const distributes = sceneGraph.operators.constraints.filter(
    (c): c is DistributeConstraint =>
      c.type === "distribute" &&
      (c.axis === "x" || c.axis === "y") &&
      c.entityIds.some((id) => fieldEntityIds.has(id))
  );

  const aligns = sceneGraph.operators.constraints.filter(
    (c): c is AlignConstraint =>
      c.type === "align" &&
      c.entityIds.some((id) => fieldEntityIds.has(id))
  );

  const nonFreeContainedRegionIds = collectNonFreeContainedRegionIds(sceneGraph);

  // Hierarchy-managed Regions are spread along their hierarchy axis by
  // `evaluateFieldHierarchies` (which runs after the track solve), so their
  // pre-hierarchy orthogonal spans all coincide at the start origin. Exclude
  // them from parallel sub-row stacking so same-tier nodes stay on one row.
  const hierarchyMemberRegionIds = new Set<EntityID>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "hierarchy") continue;
    hierarchyMemberRegionIds.add(cst.parentId);
    for (const childId of cst.childIds) hierarchyMemberRegionIds.add(childId);
  }

  // Hierarchy tier lanes stack flush (shared borders); their internal padding must
  // therefore carry the inter-tier node clearance on its own so the shared-trunk
  // bus stays eligible (`>= 48px`). Use `space.lg` (24px) instead of the default
  // `space.md` (16px) for hierarchy fields only.
  const fieldHasHierarchy = sceneGraph.operators.constraints.some(
    (c) =>
      c.type === "hierarchy" &&
      sceneGraph.entities.regions[c.parentId]?.fieldId === field.id
  );

  const freeContainers = sceneGraph.operators.constraints.filter(
    (c): c is ContainConstraint =>
      c.type === "contain" &&
      c.layout === "free" &&
      sceneGraph.entities.regions[c.parentRegionId]?.fieldId === field.id &&
      c.childIds.some((cid) => sceneGraph.entities.regions[cid]?.fieldId === field.id)
  );
  const freeGroupIds = new Set(freeContainers.map((c) => c.parentRegionId));

  // §2: mounted sub-Regions (ports/pins/tabs) are positioned relative to their
  // host's solved border by `evaluateFieldMounts` (after the track solve).
  const fieldMounts = sceneGraph.operators.constraints.filter(
    (c): c is MountConstraint =>
      c.type === "mount" &&
      sceneGraph.entities.regions[c.entityId]?.fieldId === field.id
  );

  // Initialize region boxes with Pass 1 intrinsic dimensions
  for (const region of fieldRegions) {
    const m = pass1.regions.get(region.id)!;
    regionBounds.set(region.id, {
      x: fieldPad,
      y: fieldPad,
      width: m.width,
      height: m.height,
    });
  }

  // Index AnchorConstraints targeting stretch regions (swimlane header gutters) & paths (message labels)
  const anchors = sceneGraph.operators.constraints.filter(
    (c): c is AnchorConstraint => c.type === "anchor"
  );
  const pathLabelSize = new Map<EntityID, { width: number; height: number }>();
  const minStretchAnchorSizeByTrack = new Map<string, number>();
  const anchorInset = resolver.resolveNumericToken("space.sm", 8);
  let xStartGutter = 0;
  let yStartGutter = 0;

  for (const anc of anchors) {
    const mg = pass1.glyphs.get(anc.entityId);
    if (!mg) continue;

    if (sceneGraph.entities.paths[anc.targetId]?.fieldId === field.id) {
      pathLabelSize.set(anc.targetId, { width: mg.width, height: mg.height });
    }

    const targetTracks = trackByEntityAxis.get(anc.targetId);
    if (targetTracks) {
      if (targetTracks.y?.alignInTrack === "stretch") {
        if (anc.position === "left") {
          xStartGutter = Math.max(xStartGutter, mg.width + 32);
        }
        const yKey = `y::${targetTracks.y.trackId}`;
        minStretchAnchorSizeByTrack.set(
          yKey,
          Math.max(
            minStretchAnchorSizeByTrack.get(yKey) ?? 0,
            mg.height + 2 * anchorInset
          )
        );
      }
      if (targetTracks.x?.alignInTrack === "stretch") {
        if (anc.position === "top") {
          yStartGutter = Math.max(yStartGutter, mg.height + 28);
        }
        const xKey = `x::${targetTracks.x.trackId}`;
        minStretchAnchorSizeByTrack.set(
          xKey,
          Math.max(
            minStretchAnchorSizeByTrack.get(xKey) ?? 0,
            mg.width + 2 * anchorInset
          )
        );
      }
    }
  }

  const xTracks = trackDefs
    .filter((t) => t.axis === "x")
    .sort((a, b) => a.index - b.index || a.id.localeCompare(b.id));
  const yTracks = trackDefs
    .filter((t) => t.axis === "y")
    .sort((a, b) => a.index - b.index || a.id.localeCompare(b.id));

  const xDistributes = distributes.filter((d) => d.axis === "x");
  const yDistributes = distributes.filter((d) => d.axis === "y");

  const solvedTracks: Record<string, SolvedTrackBand> = {};

  const solveSingleAxis = (
    axis: "x" | "y",
    axisTracks: readonly TrackDefinition[],
    axisDistributes: readonly DistributeConstraint[],
    startGutter: number,
    orthAxisSolved: boolean
  ): void => {
    const startOrigin = fieldPad + startGutter;

    // Subcase A: Pure Distribute axis without tracks (e.g., flow axis of swimlanes)
    if (axisTracks.length === 0) {
      const nodeIds = new Set<string>();
      const nodeSizes = new Map<string, number>();
      const dagEdges: Array<{ from: string; to: string; minGap: number }> = [];

      for (const r of fieldRegions) {
        if (freeGroupIds.has(r.id)) continue;
        const stretchOther =
          axis === "x"
            ? trackByEntityAxis.get(r.id)?.y?.alignInTrack === "stretch"
            : trackByEntityAxis.get(r.id)?.x?.alignInTrack === "stretch";
        if (stretchOther) continue;
        if (intervalTargetAxes.get(r.id)?.has(axis)) continue;

        nodeIds.add(r.id);
        const box = regionBounds.get(r.id)!;
        nodeSizes.set(r.id, axis === "x" ? box.width : box.height);
      }

      for (const dist of axisDistributes) {
        const gap = resolver.resolveNumericToken(dist.gapToken, 24);
        for (const eid of dist.entityIds) {
          if (!fieldEntityIds.has(eid)) continue;
          nodeIds.add(eid);
          if (!nodeSizes.has(eid)) {
            const rBox = regionBounds.get(eid);
            const measuredSize = rBox
              ? axis === "x"
                ? rBox.width
                : rBox.height
              : 0;
            nodeSizes.set(
              eid,
              measuredSize > 0
                ? measuredSize
                : (intervalThicknessByRegion.get(eid) ?? 0)
            );
          }
        }
        for (let i = 0; i + 1 < dist.entityIds.length; i++) {
          const u = dist.entityIds[i]!;
          const v = dist.entityIds[i + 1]!;
          if (!fieldEntityIds.has(u) || !fieldEntityIds.has(v)) continue;

          // Reserve extra gap if an edge connecting u -> v carries a label along the flow axis
          let edgeLabelExtra = 0;
          if (axis === "x") {
            for (const p of fieldPaths) {
              const connectsPair =
                (p.start.targetIds.includes(u) && p.end.targetIds.includes(v)) ||
                (p.start.targetIds.includes(v) && p.end.targetIds.includes(u));
              if (connectsPair) {
                const lbl = pathLabelSize.get(p.id);
                if (lbl) edgeLabelExtra = Math.max(edgeLabelExtra, lbl.width + 16);
              }
            }
          }

          dagEdges.push({
            from: u,
            to: v,
            minGap: Math.max(gap, edgeLabelExtra),
          });
        }
      }

      const solved = solveLongestPathDAG(
        [...nodeIds].sort(),
        nodeSizes,
        dagEdges,
        startOrigin
      );

      for (const [eid, coord] of solved.entries()) {
        const rBox = regionBounds.get(eid);
        if (rBox) {
          if (axis === "x") rBox.x = coord;
          else rBox.y = coord;
        } else if (sceneGraph.entities.paths[eid]) {
          const entry = pathAxialCoords.get(eid) ?? {};
          entry[axis] = coord;
          pathAxialCoords.set(eid, entry);
        }
      }
      return;
    }

    // Subcase B: Track-partitioned axis (optionally coupled with monotonic DistributeConstraints)
    const stretchRegionsOnAxis = fieldRegions.filter(
      (r) => trackByEntityAxis.get(r.id)?.[axis]?.alignInTrack === "stretch"
    );
    const hasStretchRegions = stretchRegionsOnAxis.length > 0;
    const hasFlushStretchLanes = stretchRegionsOnAxis.some((r) => {
      if (r.semanticRole === "zone.lane") return true;
      const style = pass1.regions.get(r.id)?.style;
      return style !== undefined && style.cornerRadius === 0;
    });
    const effectiveStartOrigin = hasFlushStretchLanes
      ? roundCoord(startOrigin)
      : startOrigin;
    const laneInnerPad = hasStretchRegions
      ? resolver.resolveNumericToken(fieldHasHierarchy ? "space.lg" : "space.md", 16)
      : 0;
    const subStackGap = resolver.resolveNumericToken("space.md", 16);

    // Track member sub-row assignments when parallel nodes share the same orthogonal rank in a swimlane
    const subRowOffsetByEntity = new Map<EntityID, number>();
    const trackComputedSizes = new Map<string, number>();
    const trackIndexById = new Map<string, number>();

    axisTracks.forEach((td, idx) => {
      trackIndexById.set(td.id, idx);
    });

    for (const td of axisTracks) {
      const members = fieldRegions.filter((r) => {
        const tc = trackByEntityAxis.get(r.id)?.[axis];
        if (!tc || tc.trackId !== td.id) return false;
        if (tc.alignInTrack === "stretch") return false;
        if (freeGroupIds.has(r.id)) return false;
        if (intervalTargetAxes.get(r.id)?.has(axis)) return false;
        return true;
      });

      let contentSize = 0;

      // Sub-stack parallel parametric Regions in the same track if their orthogonal spans overlap
      const stackableMembers = orthAxisSolved
        ? members.filter((r) => {
            const box = regionBounds.get(r.id)!;
            return (
              r.definition.mode === "parametric" &&
              box.width > 0 &&
              box.height > 0 &&
              !hierarchyMemberRegionIds.has(r.id)
            );
          })
        : [];

      if (stackableMembers.length > 1) {
        const sortedMembers = [...stackableMembers].sort((a, b) => {
          const ba = regionBounds.get(a.id)!;
          const bb = regionBounds.get(b.id)!;
          const aOrth = axis === "y" ? ba.x : ba.y;
          const bOrth = axis === "y" ? bb.x : bb.y;
          return aOrth - bOrth || a.id.localeCompare(b.id);
        });

        const rowOrthEnds: number[] = [];
        const rowMaxSizes: number[] = [];
        const memberRow = new Map<EntityID, number>();

        for (const m of sortedMembers) {
          const box = regionBounds.get(m.id)!;
          const orthStart = axis === "y" ? box.x : box.y;
          const orthEnd = orthStart + (axis === "y" ? box.width : box.height);
          const mSize = axis === "x" ? box.width : box.height;

          let placedRow = -1;
          for (let rIdx = 0; rIdx < rowOrthEnds.length; rIdx++) {
            if (rowOrthEnds[rIdx]! + 4 <= orthStart) {
              placedRow = rIdx;
              rowOrthEnds[rIdx] = orthEnd;
              if (mSize > rowMaxSizes[rIdx]!) rowMaxSizes[rIdx] = mSize;
              break;
            }
          }
          if (placedRow === -1) {
            placedRow = rowOrthEnds.length;
            rowOrthEnds.push(orthEnd);
            rowMaxSizes.push(mSize);
          }
          memberRow.set(m.id, placedRow);
        }

        if (rowMaxSizes.length > 1) {
          const totalStack =
            rowMaxSizes.reduce((s, v) => s + v, 0) +
            (rowMaxSizes.length - 1) * subStackGap;
          contentSize = totalStack + 2 * laneInnerPad;

          let accOffset = laneInnerPad;
          const rowStartOffsets = rowMaxSizes.map((sz) => {
            const start = accOffset;
            accOffset += sz + subStackGap;
            return { start, size: sz };
          });

          for (const m of sortedMembers) {
            const rIdx = memberRow.get(m.id)!;
            const rowInfo = rowStartOffsets[rIdx]!;
            const box = regionBounds.get(m.id)!;
            const mSize = axis === "x" ? box.width : box.height;
            subRowOffsetByEntity.set(
              m.id,
              rowInfo.start + (rowInfo.size - mSize) / 2
            );
          }
        }
      }

      if (contentSize === 0) {
        let maxMember = 0;
        for (const m of members) {
          const box = regionBounds.get(m.id)!;
          const sz = axis === "x" ? box.width : box.height;
          if (sz > maxMember) maxMember = sz;
        }
        contentSize =
          maxMember > 0
            ? maxMember + 2 * laneInnerPad
            : hasStretchRegions
              ? 64
              : 0;
      }

      const anchorMinSize =
        minStretchAnchorSizeByTrack.get(`${axis}::${td.id}`) ?? 0;
      contentSize = Math.max(contentSize, anchorMinSize);

      const rawResolvedSize =
        typeof td.size === "number"
          ? Math.max(td.size, contentSize)
          : contentSize;
      const resolvedSize = hasFlushStretchLanes
        ? roundCoord(rawResolvedSize)
        : rawResolvedSize;
      trackComputedSizes.set(td.id, resolvedSize);
    }

    // Expand "auto" X/Y tracks for cross-track & self-loop Path labels (e.g. Sequence message labels)
    const resolveEndpointTrackIndex = (targetIds: readonly EntityID[]): number | undefined => {
      for (const tid of targetIds) {
        const directTrack = trackByEntityAxis.get(tid)?.[axis];
        if (directTrack) {
          return trackIndexById.get(directTrack.trackId);
        }
        // Follow OffsetConstraint reference chain (e.g. self-call activation -> parent activation)
        const off = offsets.find((o) => o.entityId === tid);
        if (off) {
          const refIdx = resolveEndpointTrackIndex([off.referenceEntityId]);
          if (refIdx !== undefined) return refIdx;
        }
        // Follow Path endpoint (e.g. path_lifeline_client -> reg_part_client)
        const refPath = sceneGraph.entities.paths[tid];
        if (refPath) {
          const pIdx = resolveEndpointTrackIndex(refPath.start.targetIds);
          if (pIdx !== undefined) return pIdx;
        }
      }
      return undefined;
    };

    const defaultTrackGap = hasFlushStretchLanes
      ? 0
      : hasStretchRegions
        ? resolver.resolveNumericToken("space.md", 16)
        : resolver.resolveNumericToken("space.xl", 32);

    if (axis === "x") {
      for (const p of fieldPaths) {
        const lbl = pathLabelSize.get(p.id);
        const sIdx = resolveEndpointTrackIndex(p.start.targetIds);
        const eIdx = resolveEndpointTrackIndex(p.end.targetIds);
        if (sIdx === undefined || eIdx === undefined) continue;

        if (sIdx === eIdx) {
          // Self-call loop + right-side label clearance on track sIdx
          const td = axisTracks[sIdx]!;
          if (td.size === "auto") {
            const neededHalf = 40 + (lbl ? lbl.width + 16 : 0);
            const cur = trackComputedSizes.get(td.id) ?? 0;
            if (neededHalf * 2 > cur) {
              const nextSz = neededHalf * 2;
              trackComputedSizes.set(
                td.id,
                hasFlushStretchLanes ? roundCoord(nextSz) : nextSz
              );
            }
          }
        } else if (lbl) {
          const lo = Math.min(sIdx, eIdx);
          const hi = Math.max(sIdx, eIdx);
          let currentCenterSpan = (hi - lo) * defaultTrackGap;
          currentCenterSpan += (trackComputedSizes.get(axisTracks[lo]!.id) ?? 0) / 2;
          currentCenterSpan += (trackComputedSizes.get(axisTracks[hi]!.id) ?? 0) / 2;
          for (let k = lo + 1; k < hi; k++) {
            currentCenterSpan += trackComputedSizes.get(axisTracks[k]!.id) ?? 0;
          }

          const requiredSpan = lbl.width + 48;
          if (requiredSpan > currentCenterSpan) {
            const deficit = requiredSpan - currentCenterSpan;
            const autoTracksInSpan = axisTracks
              .slice(lo, hi + 1)
              .filter((t) => t.size === "auto");
            if (autoTracksInSpan.length > 0) {
              // Weight endpoints by 0.5 and interior tracks by 1.0 so center-to-center grows by exact deficit
              let weightSum = 0;
              for (const t of autoTracksInSpan) {
                const idx = trackIndexById.get(t.id)!;
                weightSum += idx === lo || idx === hi ? 0.5 : 1.0;
              }
              if (weightSum > 0) {
                for (const t of autoTracksInSpan) {
                  const cur = trackComputedSizes.get(t.id) ?? 0;
                  const nextSz = cur + deficit / weightSum;
                  trackComputedSizes.set(
                    t.id,
                    hasFlushStretchLanes ? roundCoord(nextSz) : nextSz
                  );
                }
              }
            }
          }
        }
      }
    }

    // Unified DAG over Track nodes (`__track__<id>`) + free Distribute entities (e.g. timeline Paths)
    const trackNodeKey = (trackId: string): string => `__track__${trackId}`;
    const dagNodes = new Set<string>();
    const dagSizes = new Map<string, number>();
    const dagEdges: Array<{ from: string; to: string; minGap: number }> = [];

    for (let i = 0; i < axisTracks.length; i++) {
      const td = axisTracks[i]!;
      const key = trackNodeKey(td.id);
      dagNodes.add(key);
      dagSizes.set(key, trackComputedSizes.get(td.id) ?? 0);
      if (i > 0) {
        const prevKey = trackNodeKey(axisTracks[i - 1]!.id);
        dagEdges.push({ from: prevKey, to: key, minGap: defaultTrackGap });
      }
    }

    const mapEntityToDagKey = (eid: EntityID): string => {
      const tc = trackByEntityAxis.get(eid)?.[axis];
      if (tc && trackDefById.has(tc.trackId)) {
        return trackNodeKey(tc.trackId);
      }
      return eid;
    };

    for (const dist of axisDistributes) {
      const baseGap = resolver.resolveNumericToken(dist.gapToken, 24);
      for (const eid of dist.entityIds) {
        if (!fieldEntityIds.has(eid)) continue;
        const key = mapEntityToDagKey(eid);
        dagNodes.add(key);
        if (!dagSizes.has(key)) {
          const rBox = regionBounds.get(eid);
          const measuredSize = rBox
            ? axis === "x"
              ? rBox.width
              : rBox.height
            : 0;
          dagSizes.set(
            key,
            measuredSize > 0
              ? measuredSize
              : (intervalThicknessByRegion.get(eid) ?? 0)
          );
        }
      }

      for (let i = 0; i + 1 < dist.entityIds.length; i++) {
        const rawU = dist.entityIds[i]!;
        const rawV = dist.entityIds[i + 1]!;
        if (!fieldEntityIds.has(rawU) || !fieldEntityIds.has(rawV)) continue;

        const uKey = mapEntityToDagKey(rawU);
        const vKey = mapEntityToDagKey(rawV);
        if (uKey === vKey) continue;

        let extraBeforeV = 0;
        let extraAfterU = 0;
        if (axis === "y") {
          const vLabel = pathLabelSize.get(rawV);
          if (vLabel) {
            extraBeforeV = vLabel.height + 8;
          }
          const uPath = sceneGraph.entities.paths[rawU];
          if (uPath && uPath.curveType === "orthogonal") {
            extraAfterU = 16;
          }
        }

        dagEdges.push({
          from: uKey,
          to: vKey,
          minGap: baseGap + extraBeforeV + extraAfterU,
        });
      }
    }

    const solvedDag = solveLongestPathDAG(
      [...dagNodes].sort(),
      dagSizes,
      dagEdges,
      effectiveStartOrigin
    );

    for (const td of axisTracks) {
      const start =
        solvedDag.get(trackNodeKey(td.id)) ?? effectiveStartOrigin;
      const size = trackComputedSizes.get(td.id) ?? 0;
      solvedTracks[td.id] = {
        id: td.id,
        index: td.index,
        axis: td.axis,
        start,
        size,
        end: start + size,
      };
    }

    // Position entities assigned to tracks on `axis`
    for (const r of fieldRegions) {
      if (freeGroupIds.has(r.id)) continue;
      if (intervalTargetAxes.get(r.id)?.has(axis)) continue;

      const tc = trackByEntityAxis.get(r.id)?.[axis];
      const box = regionBounds.get(r.id)!;

      if (tc) {
        const band = solvedTracks[tc.trackId];
        if (!band) continue;
        const subOffset = subRowOffsetByEntity.get(r.id);
        if (subOffset !== undefined) {
          if (axis === "x") box.x = band.start + subOffset;
          else box.y = band.start + subOffset;
        } else {
          const align = tc.alignInTrack ?? "center";
          if (align === "stretch") {
            if (axis === "x") {
              box.x = band.start;
              box.width = band.size;
            } else {
              box.y = band.start;
              box.height = band.size;
            }
          } else {
            const entitySz = axis === "x" ? box.width : box.height;
            const pos = alignInBand(band.start, band.size, entitySz, align);
            if (axis === "x") box.x = pos;
            else box.y = pos;
          }
        }
      } else if (solvedDag.has(r.id)) {
        const pos = solvedDag.get(r.id)!;
        if (axis === "x") box.x = pos;
        else box.y = pos;
      }
    }

    // Record solved Path axial coordinates
    for (const p of fieldPaths) {
      const tc = trackByEntityAxis.get(p.id)?.[axis];
      if (tc && solvedTracks[tc.trackId]) {
        const band = solvedTracks[tc.trackId]!;
        const entry = pathAxialCoords.get(p.id) ?? {};
        entry[axis] = band.start + band.size / 2;
        pathAxialCoords.set(p.id, entry);
      } else if (solvedDag.has(p.id)) {
        const entry = pathAxialCoords.get(p.id) ?? {};
        entry[axis] = solvedDag.get(p.id)!;
        pathAxialCoords.set(p.id, entry);
      }
    }
  };

  // Solve pure-distribute flow axis BEFORE track axis so track sub-stacking sees orthogonal spans
  if (xTracks.length === 0 && yTracks.length > 0) {
    solveSingleAxis("x", xTracks, xDistributes, xStartGutter, false);
    solveSingleAxis("y", yTracks, yDistributes, yStartGutter, true);
  } else {
    solveSingleAxis("y", yTracks, yDistributes, yStartGutter, false);
    solveSingleAxis("x", xTracks, xDistributes, xStartGutter, true);
  }

  // Evaluate IntervalConstraints (recording intervalLockedAxes)
  evaluateFieldIntervals(
    intervals,
    resolver,
    regionBounds,
    pathAxialCoords,
    intervalLockedAxes,
    trackByEntityAxis,
    solvedTracks
  );

  // Evaluate OffsetConstraints in topological order without clobbering IntervalConstraint axes (Guardrail #2)
  evaluateFieldOffsets(
    offsets,
    sceneGraph,
    regionBounds,
    glyphBounds,
    pathAxialCoords,
    intervalLockedAxes
  );

  // Grow host Regions to enclose their offset annotations (e.g. fragment tabs).
  evaluateFieldEncloses(enclosesForField(sceneGraph, field.id), regionBounds);

  // Evaluate HierarchyConstraints bottom-up (parent-over-children centering + sibling packing)
  const fieldRegionIdSet = new Set(fieldRegions.map((r) => r.id));
  const hierarchies = sceneGraph.operators.constraints.filter(
    (c): c is HierarchyConstraint => c.type === "hierarchy"
  );
  evaluateFieldHierarchies(
    hierarchies,
    resolver,
    regionBounds,
    intervalLockedAxes,
    nonFreeContainedRegionIds,
    fieldRegionIdSet,
    fieldPad + xStartGutter,
    fieldPad + yStartGutter
  );

  // Evaluate AlignConstraints after Track/Distribute placement (`entityIds[0]` anchors each group)
  evaluateFieldAlignments(
    aligns,
    regionBounds,
    intervalLockedAxes,
    nonFreeContainedRegionIds
  );

  // Wrap `ContainConstraint(layout: "free")` group zones before stretching background swimlane bands
  wrapFreeGroupContainers(freeContainers, pass1, resolver, regionBounds, sceneGraph);

  // Stretch `"stretch"` track regions across the full orthogonal span of the Field
  let maxContentRight = fieldPad + xStartGutter + 120;
  let maxContentBottom = fieldPad + yStartGutter + 80;

  for (const r of fieldRegions) {
    const tAssign = trackByEntityAxis.get(r.id);
    const box = regionBounds.get(r.id)!;
    if (tAssign?.y?.alignInTrack !== "stretch") {
      if (box.x + box.width > maxContentRight) {
        maxContentRight = box.x + box.width;
      }
    }
    if (tAssign?.x?.alignInTrack !== "stretch") {
      if (box.y + box.height > maxContentBottom) {
        maxContentBottom = box.y + box.height;
      }
    }
  }
  for (const tb of Object.values(solvedTracks)) {
    if (tb.axis === "x" && tb.end > maxContentRight) maxContentRight = tb.end;
    if (tb.axis === "y" && tb.end > maxContentBottom) maxContentBottom = tb.end;
  }

  const stretchRightEdge = maxContentRight + fieldPad;
  const stretchBottomEdge = maxContentBottom + fieldPad;

  for (const r of fieldRegions) {
    const tAssign = trackByEntityAxis.get(r.id);
    const box = regionBounds.get(r.id)!;
    if (tAssign?.y?.alignInTrack === "stretch" && !tAssign.x) {
      box.x = fieldPad;
      box.width = Math.max(box.width, stretchRightEdge - fieldPad);
    }
    if (tAssign?.x?.alignInTrack === "stretch" && !tAssign.y) {
      box.y = fieldPad;
      box.height = Math.max(box.height, stretchBottomEdge - fieldPad);
    }
  }

  // §2: pin mounted sub-Regions to their host's solved border (after free-group
  // wrapping and `zone.lane` stretch expansion).
  evaluateFieldMounts(
    fieldMounts,
    regionBounds,
    intervalLockedAxes,
    resolver,
    nonFreeContainedRegionIds
  );

  return finalizeLocalFieldBounds(
    field.id,
    fieldPad,
    fieldRegions.map((r) => r.id),
    regionBounds,
    pathAxialCoords,
    fieldPaths.map((p) => p.id),
    solvedTracks
  );
}

// ============================================================================
// MODE 3: CARTESIAN FIELD SOLVER (Venn Sets, Wireframes, & Freeform Spaces)
// ============================================================================

function solveCartesianField(
  field: Field,
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  resolver: DesignTokenResolver,
  booleanOutputIds: ReadonlySet<EntityID>,
  regionBounds: Map<EntityID, BoundingBox>,
  glyphBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: Map<EntityID, { x?: number; y?: number }>,
  intervalLockedAxes: Map<EntityID, Set<"x" | "y">>
): Pass2FieldLayout {
  const fieldStyle = pass1.fieldStyles.get(field.id)!;
  const fieldPad = resolver.resolveNumericToken(fieldStyle.padding, 24);
  const gridGap = resolver.resolveNumericToken("space.xl", 32);

  const fieldRegions = Object.values(sceneGraph.entities.regions)
    .filter((r) => r.fieldId === field.id && !booleanOutputIds.has(r.id))
    .sort((a, b) => a.id.localeCompare(b.id));

  const fieldPaths = Object.values(sceneGraph.entities.paths)
    .filter((p) => p.fieldId === field.id)
    .sort((a, b) => a.id.localeCompare(b.id));

  const fieldEntityIds = new Set<EntityID>([
    ...fieldRegions.map((r) => r.id),
    ...fieldPaths.map((p) => p.id),
  ]);

  const freeContainers = sceneGraph.operators.constraints.filter(
    (c): c is ContainConstraint =>
      c.type === "contain" &&
      c.layout === "free" &&
      sceneGraph.entities.regions[c.parentRegionId]?.fieldId === field.id &&
      c.childIds.some((cid) => sceneGraph.entities.regions[cid]?.fieldId === field.id)
  );
  const freeGroupIds = new Set(freeContainers.map((c) => c.parentRegionId));

  // §2: mounted sub-Regions (ports/pins/tabs) are positioned relative to their
  // host's solved border by `evaluateFieldMounts` and excluded from the free
  // layout packs so they never occupy an independent slot.
  const fieldMounts = sceneGraph.operators.constraints.filter(
    (c): c is MountConstraint =>
      c.type === "mount" &&
      sceneGraph.entities.regions[c.entityId]?.fieldId === field.id
  );
  const mountedEntityIds = new Set(fieldMounts.map((m) => m.entityId));

  for (const r of fieldRegions) {
    const m = pass1.regions.get(r.id)!;
    regionBounds.set(r.id, {
      x: fieldPad,
      y: fieldPad,
      width: m.width,
      height: m.height,
    });
  }

  const distributes = sceneGraph.operators.constraints.filter(
    (c): c is DistributeConstraint =>
      c.type === "distribute" &&
      (c.axis === "x" || c.axis === "y") &&
      c.entityIds.some((id) => fieldEntityIds.has(id))
  );

  const aligns = sceneGraph.operators.constraints.filter(
    (c): c is AlignConstraint =>
      c.type === "align" &&
      c.entityIds.some((id) => fieldEntityIds.has(id))
  );

  const nonFreeContainedRegionIds = collectNonFreeContainedRegionIds(sceneGraph);

  const intervals = sceneGraph.operators.constraints.filter(
    (c): c is IntervalConstraint =>
      c.type === "interval" &&
      sceneGraph.entities.regions[c.targetRegionId]?.fieldId === field.id
  );

  const offsets = sceneGraph.operators.constraints.filter(
    (c): c is OffsetConstraint =>
      c.type === "offset" &&
      (sceneGraph.entities.regions[c.entityId]?.fieldId === field.id ||
        sceneGraph.entities.glyphs[c.entityId]?.fieldId === field.id)
  );

  const constrainedIds = new Set<EntityID>();

  for (const axis of ["x", "y"] as const) {
    const axisDists = distributes.filter((d) => d.axis === axis);
    if (axisDists.length === 0) continue;

    const nodes = new Set<string>();
    const sizes = new Map<string, number>();
    const edges: Array<{ from: string; to: string; minGap: number }> = [];

    for (const dist of axisDists) {
      const gap = resolver.resolveNumericToken(dist.gapToken, 24);
      for (const eid of dist.entityIds) {
        if (!fieldEntityIds.has(eid)) continue;
        nodes.add(eid);
        constrainedIds.add(eid);
        const rBox = regionBounds.get(eid);
        sizes.set(eid, rBox ? (axis === "x" ? rBox.width : rBox.height) : 0);
      }
      for (let i = 0; i + 1 < dist.entityIds.length; i++) {
        const u = dist.entityIds[i]!;
        const v = dist.entityIds[i + 1]!;
        if (fieldEntityIds.has(u) && fieldEntityIds.has(v)) {
          edges.push({ from: u, to: v, minGap: gap });
        }
      }
    }

    const solved = solveLongestPathDAG([...nodes].sort(), sizes, edges, fieldPad);
    for (const [eid, pos] of solved.entries()) {
      const rBox = regionBounds.get(eid);
      if (rBox) {
        if (axis === "x") rBox.x = pos;
        else rBox.y = pos;
      } else if (sceneGraph.entities.paths[eid]) {
        const entry = pathAxialCoords.get(eid) ?? {};
        entry[axis] = pos;
        pathAxialCoords.set(eid, entry);
      }
    }
  }

  for (const iv of intervals) {
    constrainedIds.add(iv.targetRegionId);
    constrainedIds.add(iv.startRefId);
    constrainedIds.add(iv.endRefId);
  }
  for (const off of offsets) {
    constrainedIds.add(off.entityId);
    constrainedIds.add(off.referenceEntityId);
  }

  evaluateFieldIntervals(
    intervals,
    resolver,
    regionBounds,
    pathAxialCoords,
    intervalLockedAxes,
    new Map(),
    {}
  );

  evaluateFieldOffsets(
    offsets,
    sceneGraph,
    regionBounds,
    glyphBounds,
    pathAxialCoords,
    intervalLockedAxes
  );

  // Grow host Regions to enclose their offset annotations (e.g. fragment tabs).
  evaluateFieldEncloses(enclosesForField(sceneGraph, field.id), regionBounds);

  // AlignConstraint members are pass-2-positioned: keep them out of the free grid-pack
  for (const align of aligns) {
    for (const entityId of align.entityIds) {
      if (regionBounds.has(entityId)) {
        constrainedIds.add(entityId);
      }
    }
  }
  evaluateFieldAlignments(
    aligns,
    regionBounds,
    intervalLockedAxes,
    nonFreeContainedRegionIds
  );

  // Evaluate HierarchyConstraints bottom-up (cartesian has no gutter machinery -> fieldPad origin).
  // Hierarchy members are pass-2-positioned: keep them out of the free grid-pack.
  const cartesianRegionIdSet = new Set(fieldRegions.map((r) => r.id));
  const cartesianHierarchies = sceneGraph.operators.constraints.filter(
    (c): c is HierarchyConstraint => c.type === "hierarchy"
  );
  for (const cst of cartesianHierarchies) {
    if (regionBounds.has(cst.parentId)) constrainedIds.add(cst.parentId);
    for (const childId of cst.childIds) {
      if (regionBounds.has(childId)) constrainedIds.add(childId);
    }
  }
  evaluateFieldHierarchies(
    cartesianHierarchies,
    resolver,
    regionBounds,
    intervalLockedAxes,
    nonFreeContainedRegionIds,
    cartesianRegionIdSet,
    fieldPad,
    fieldPad
  );

  // Deterministically grid-pack any independent unconstrained Regions (excluding children inside non-free ContainConstraints)
  const freeUnconstrained = fieldRegions.filter(
    (r) =>
      !constrainedIds.has(r.id) &&
      !freeGroupIds.has(r.id) &&
      !nonFreeContainedRegionIds.has(r.id) &&
      !mountedEntityIds.has(r.id)
  );

  if (freeUnconstrained.length > 0) {
    let startY = fieldPad;
    if (constrainedIds.size > 0) {
      let maxConstrainedBottom = fieldPad;
      for (const cid of constrainedIds) {
        const b = regionBounds.get(cid);
        if (b && b.y + b.height > maxConstrainedBottom) {
          maxConstrainedBottom = b.y + b.height;
        }
      }
      startY = maxConstrainedBottom + gridGap;
    }

    const cols = Math.max(1, Math.ceil(Math.sqrt(freeUnconstrained.length)));
    const rows = Math.ceil(freeUnconstrained.length / cols);
    const colWidths = new Array<number>(cols).fill(0);
    const rowHeights = new Array<number>(rows).fill(0);

    freeUnconstrained.forEach((r, idx) => {
      const b = regionBounds.get(r.id)!;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      if (b.width > colWidths[col]!) colWidths[col] = b.width;
      if (b.height > rowHeights[row]!) rowHeights[row] = b.height;
    });

    let curY = startY;
    for (let row = 0; row < rows; row++) {
      let curX = fieldPad;
      for (let col = 0; col < cols; col++) {
        const idx = row * cols + col;
        if (idx >= freeUnconstrained.length) break;
        const r = freeUnconstrained[idx]!;
        const b = regionBounds.get(r.id)!;
        b.x = curX + (colWidths[col]! - b.width) / 2;
        b.y = curY + (rowHeights[row]! - b.height) / 2;
        curX += colWidths[col]! + gridGap;
      }
      curY += rowHeights[row]! + gridGap;
    }
  }

  wrapFreeGroupContainers(freeContainers, pass1, resolver, regionBounds, sceneGraph);

  // §2: pin mounted sub-Regions to their host's solved border (after free groups).
  evaluateFieldMounts(
    fieldMounts,
    regionBounds,
    intervalLockedAxes,
    resolver,
    nonFreeContainedRegionIds
  );

  return finalizeLocalFieldBounds(
    field.id,
    fieldPad,
    fieldRegions
      .filter((r) => !nonFreeContainedRegionIds.has(r.id))
      .map((r) => r.id),
    regionBounds,
    pathAxialCoords,
    fieldPaths.map((p) => p.id),
    {}
  );
}

// ============================================================================
// MODE 4: POLAR FIELD SOLVER (Radar Grids & Radial Track Spaces)
// ============================================================================

/**
 * Angular footprint (radians) subtended at radius `R` by a chord of length
 * `chordPx` — the AABB tangential support of a member card. Pure approximation,
 * used only as the degenerate fallback of {@link ringArcCoverage}.
 */
function angularFootprintRad(chordPx: number, R: number): number {
  if (R <= 0) return 0;
  return 2 * Math.asin(clamp(chordPx / (2 * R), 0, 1));
}

/**
 * Exact angular coverage of the polar circle `(0, 0, R)` by an axis-aligned card
 * of size `w × h` centred at radius `R` on angle `thetaRad` — i.e. the slice of
 * the ring the card actually occludes. Returns the entry ("near") and exit
 * ("far") half-extents relative to the card centre, measured forward along the
 * sweep direction `sign` (`+1` cw / `-1` ccw). This is the footprint the routed
 * co-circular arc is clipped against, so equal-gap distribution based on it
 * yields visibly even arc lengths (the AABB tangential-support proxy can differ
 * by >2× when the circle clips only a corner of a card).
 */
function ringArcCoverage(
  w: number,
  h: number,
  R: number,
  thetaRad: number,
  sign: 1 | -1
): { near: number; far: number } {
  if (R <= 0 || w <= 0 || h <= 0) return { near: 0, far: 0 };
  const fallback =
    angularFootprintRad(
      w * Math.abs(Math.sin(thetaRad)) + h * Math.abs(Math.cos(thetaRad)),
      R
    ) / 2;

  const TWO_PI = Math.PI * 2;
  const cx = R * Math.cos(thetaRad);
  const cy = R * Math.sin(thetaRad);
  const hw = w / 2;
  const hh = h / 2;
  const eps = 1e-6;

  const pts: Array<{ x: number; y: number }> = [];
  const inRect = (x: number, y: number): boolean =>
    x >= cx - hw - eps &&
    x <= cx + hw + eps &&
    y >= cy - hh - eps &&
    y <= cy + hh + eps;
  // Circle/rectangle-boundary crossings (the circle passes through the centre).
  for (const ey of [cy - hh, cy + hh]) {
    if (ey >= -R && ey <= R) {
      const dx = Math.sqrt(Math.max(0, R * R - ey * ey));
      if (inRect(dx, ey)) pts.push({ x: dx, y: ey });
      if (inRect(-dx, ey)) pts.push({ x: -dx, y: ey });
    }
  }
  for (const ex of [cx - hw, cx + hw]) {
    if (ex >= -R && ex <= R) {
      const dy = Math.sqrt(Math.max(0, R * R - ex * ex));
      if (inRect(ex, dy)) pts.push({ x: ex, y: dy });
      if (inRect(ex, -dy)) pts.push({ x: ex, y: -dy });
    }
  }

  const uniq: Array<{ x: number; y: number }> = [];
  for (const p of pts) {
    if (!uniq.some((q) => Math.abs(q.x - p.x) < 1e-4 && Math.abs(q.y - p.y) < 1e-4)) {
      uniq.push(p);
    }
  }
  if (uniq.length < 2) return { near: fallback, far: fallback };

  // The card centre is on the circle and inside the card, so the occluded slice
  // is the arc *containing* the centre: bounded by the nearest crossing ahead
  // (smallest forward distance → far half) and the nearest crossing behind
  // (largest forward distance → near half). Extra crossings (a circle can cross
  // up to 4 card edges) lie on the complement arc and are ignored — using
  // min/max forward distance keeps the correct slice without an exact interval
  // intersection.
  const norm = (a: number): number => ((a % TWO_PI) + TWO_PI) % TWO_PI;
  const dists = uniq
    .map((p) => norm(sign * (Math.atan2(p.y, p.x) - thetaRad)))
    .sort((a, b) => a - b);
  const dMin = dists[0]!;
  const dMax = dists[dists.length - 1]!;
  // Sanity: the leading crossing must be ahead of the centre (< π) so the slice
  // is the occluded arc, not its complement.
  if (dMin >= Math.PI) return { near: fallback, far: fallback };
  const far = dMin;
  const near = TWO_PI - dMax;
  if (near < 0 || far < 0 || near + far >= TWO_PI) {
    return { near: fallback, far: fallback };
  }
  return { near, far };
}

function solvePolarField(
  field: Field,
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  resolver: DesignTokenResolver,
  booleanOutputIds: ReadonlySet<EntityID>,
  regionBounds: Map<EntityID, BoundingBox>,
  glyphBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: Map<EntityID, { x?: number; y?: number }>,
  intervalLockedAxes: Map<EntityID, Set<"x" | "y">>
): Pass2FieldLayout {
  const fieldStyle = pass1.fieldStyles.get(field.id)!;
  const fieldPad = resolver.resolveNumericToken(fieldStyle.padding, 24);
  const chordGap = resolver.resolveNumericToken("space.lg", 24);
  const minBoxGap = resolver.resolveNumericToken("space.sm", 8);

  const startAngleDeg = field.polarConfig?.startAngleDeg ?? 0;
  const endAngleDeg = field.polarConfig?.endAngleDeg ?? 360;
  const innerRadiusRatio = clamp(field.polarConfig?.innerRadiusRatio ?? 0, 0, 0.9);
  const sweepDeg =
    Math.abs(endAngleDeg - startAngleDeg) > 1e-3
      ? endAngleDeg - startAngleDeg
      : 360;
  const isFullCircle = Math.abs(Math.abs(sweepDeg) - 360) < 1e-3;
  const sweepRad = (Math.abs(sweepDeg) * Math.PI) / 180;

  const fieldRegions = Object.values(sceneGraph.entities.regions)
    .filter((r) => r.fieldId === field.id && !booleanOutputIds.has(r.id))
    .sort((a, b) => a.id.localeCompare(b.id));

  const freeContainers = sceneGraph.operators.constraints.filter(
    (c): c is ContainConstraint =>
      c.type === "contain" &&
      c.layout === "free" &&
      sceneGraph.entities.regions[c.parentRegionId]?.fieldId === field.id &&
      c.childIds.some((cid) => sceneGraph.entities.regions[cid]?.fieldId === field.id)
  );
  const freeGroupIds = new Set(freeContainers.map((c) => c.parentRegionId));

  // §2: mounted sub-Regions (ports/pins/tabs) are positioned relative to their
  // host's solved border by `evaluateFieldMounts` and excluded from the free
  // layout packs so they never occupy an independent slot.
  const fieldMounts = sceneGraph.operators.constraints.filter(
    (c): c is MountConstraint =>
      c.type === "mount" &&
      sceneGraph.entities.regions[c.entityId]?.fieldId === field.id
  );
  const mountedEntityIds = new Set(fieldMounts.map((m) => m.entityId));

  const nonFreeContainedRegionIds = new Set<EntityID>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type === "contain" && cst.layout !== "free") {
      for (const cid of cst.childIds) {
        if (sceneGraph.entities.regions[cid]) {
          nonFreeContainedRegionIds.add(cid);
        }
      }
    }
  }

  const trackDefs = [...(field.tracks ?? [])];
  const angularTracks = trackDefs
    .filter((t) => t.axis === "angular")
    .sort((a, b) => a.index - b.index || a.id.localeCompare(b.id));
  const radialTracks = trackDefs
    .filter((t) => t.axis === "radial")
    .sort((a, b) => a.index - b.index || a.id.localeCompare(b.id));

  const trackDefById = new Map<string, TrackDefinition>();
  for (const td of trackDefs) trackDefById.set(td.id, td);

  const trackByEntityAxis = new Map<EntityID, AxisTrackAssignments>();
  for (const cst of sceneGraph.operators.constraints) {
    if (cst.type !== "track" || cst.fieldId !== field.id) continue;
    const td = trackDefById.get(cst.trackId);
    if (!td) continue;
    let entry = trackByEntityAxis.get(cst.entityId);
    if (!entry) {
      entry = {};
      trackByEntityAxis.set(cst.entityId, entry);
    }
    entry[td.axis] = cst;
  }

  const solvedTracks: Record<string, SolvedTrackBand> = {};

  if (angularTracks.length > 0) {
    const stepDeg = sweepDeg / angularTracks.length;
    angularTracks.forEach((td, i) => {
      const start = startAngleDeg + i * stepDeg;
      const size = typeof td.size === "number" ? td.size : stepDeg;
      solvedTracks[td.id] = {
        id: td.id,
        index: td.index,
        axis: "angular",
        start,
        size,
        end: start + size,
      };
    });
  }

  // Resolve angular DistributeConstraints first so exact chord widths can be measured per angle
  const angularByEntity = new Map<EntityID, number>();
  const angularDists = sceneGraph.operators.constraints.filter(
    (c): c is DistributeConstraint =>
      c.type === "distribute" &&
      c.axis === "angular" &&
      c.entityIds.some((id) => sceneGraph.entities.regions[id]?.fieldId === field.id)
  );

  // §3: the angular ring's declared `gapToken` (fallback `space.lg`) governs ring spacing so
  // `DistributeConstraint` gap tokens are honored across circumference + pairwise clearance.
  const ringGapToken = angularDists[0]?.gapToken ?? "space.lg";
  const ringGap = resolver.resolveNumericToken(ringGapToken, 24);

  for (const dist of angularDists) {
    const ids = dist.entityIds.filter(
      (id) =>
        sceneGraph.entities.regions[id]?.fieldId === field.id &&
        !nonFreeContainedRegionIds.has(id)
    );
    if (ids.length === 0) continue;
    const denom = isFullCircle ? ids.length : Math.max(1, ids.length - 1);
    ids.forEach((eid, idx) => {
      angularByEntity.set(eid, startAngleDeg + (sweepDeg * idx) / denom);
    });
  }

  // Top-level polar layout regions (excluding child badges inside non-free ContainConstraints & boundary_driven polygons)
  const layoutRegions = fieldRegions.filter(
    (r) =>
      !freeGroupIds.has(r.id) &&
      !nonFreeContainedRegionIds.has(r.id) &&
      !mountedEntityIds.has(r.id) &&
      r.definition.mode !== "boundary_driven"
  );

  const angleDegByRegion = new Map<EntityID, number>();
  layoutRegions.forEach((r, idx) => {
    const tAssign = trackByEntityAxis.get(r.id);
    if (tAssign?.angular && solvedTracks[tAssign.angular.trackId]) {
      const band = solvedTracks[tAssign.angular.trackId]!;
      const align = tAssign.angular.alignInTrack ?? "center";
      angleDegByRegion.set(
        r.id,
        align === "start"
          ? band.start
          : align === "end"
            ? band.end
            : band.start + band.size / 2
      );
    } else if (angularByEntity.has(r.id)) {
      angleDegByRegion.set(r.id, angularByEntity.get(r.id)!);
    } else {
      const denom = isFullCircle
        ? Math.max(1, layoutRegions.length)
        : Math.max(1, layoutRegions.length - 1);
      angleDegByRegion.set(r.id, startAngleDeg + (sweepDeg * idx) / denom);
    }
  });

  let maxHalfW = 0;
  let maxHalfH = 0;
  let maxRadialExtent = 0;
  for (const r of layoutRegions) {
    const m = pass1.regions.get(r.id)!;
    if (m.width / 2 > maxHalfW) maxHalfW = m.width / 2;
    if (m.height / 2 > maxHalfH) maxHalfH = m.height / 2;
    const theta = ((angleDegByRegion.get(r.id) ?? 0) * Math.PI) / 180;
    const radExtent =
      m.width * Math.abs(Math.cos(theta)) + m.height * Math.abs(Math.sin(theta));
    if (radExtent > maxRadialExtent) maxRadialExtent = radExtent;
  }

  const isPinnedCenterHub = (regionId: EntityID): boolean => {
    const radTrackCst = trackByEntityAxis.get(regionId)?.radial;
    if (!radTrackCst) return false;
    const td = trackDefById.get(radTrackCst.trackId);
    const align = radTrackCst.alignInTrack ?? "center";
    return (
      td !== undefined &&
      td.index === 0 &&
      td.size === 0 &&
      (align === "start" || align === "center")
    );
  };

  const ringSizingMembers = layoutRegions.filter((r) => {
    const m = pass1.regions.get(r.id)!;
    return (m.width > 0 || m.height > 0) && !isPinnedCenterHub(r.id);
  });

  const chordById = new Map<EntityID, number>();
  let totalChordCircumference = 0;
  for (const r of ringSizingMembers) {
    const m = pass1.regions.get(r.id)!;
    const theta = ((angleDegByRegion.get(r.id) ?? 0) * Math.PI) / 180;
    const chord =
      m.width * Math.abs(Math.sin(theta)) + m.height * Math.abs(Math.cos(theta));
    chordById.set(r.id, chord);
    totalChordCircumference += chord + ringGap;
  }

  const circumferenceRadius =
    ringSizingMembers.length > 1
      ? totalChordCircumference / Math.max(0.5, sweepRad)
      : 0;

  // Pairwise chord & AABB non-overlap lower bound across members sharing a ring
  let pairwiseMinRadius = 0;
  const membersByBand = new Map<string, Region[]>();
  for (const r of ringSizingMembers) {
    const bandKey = trackByEntityAxis.get(r.id)?.radial?.trackId ?? "__single_ring__";
    const list = membersByBand.get(bandKey) ?? [];
    list.push(r);
    membersByBand.set(bandKey, list);
  }

  for (const group of membersByBand.values()) {
    if (group.length < 2) continue;

    // 1. Adjacent angular chord clearance
    const sortedByAngle = [...group]
      .map((r) => {
        const rawDeg = angleDegByRegion.get(r.id) ?? 0;
        const normDeg = ((rawDeg % 360) + 360) % 360;
        return { region: r, normDeg, rad: (rawDeg * Math.PI) / 180 };
      })
      .sort((a, b) => a.normDeg - b.normDeg || a.region.id.localeCompare(b.region.id));

    const pairCount =
      isFullCircle && sortedByAngle.length >= 3
        ? sortedByAngle.length
        : sortedByAngle.length - 1;
    for (let i = 0; i < pairCount; i++) {
      const a = sortedByAngle[i]!;
      const b = sortedByAngle[(i + 1) % sortedByAngle.length]!;
      let deltaDeg = b.normDeg - a.normDeg;
      if (deltaDeg <= 0) deltaDeg += 360;
      const clampedDeltaRad = Math.min(Math.PI, (deltaDeg * Math.PI) / 180);
      if (clampedDeltaRad > 1e-3) {
        const chordA = chordById.get(a.region.id) ?? 0;
        const chordB = chordById.get(b.region.id) ?? 0;
        const needed =
          ((chordA + chordB) / 2 + ringGap) /
          (2 * Math.sin(clampedDeltaRad / 2));
        if (needed > pairwiseMinRadius) {
          pairwiseMinRadius = needed;
        }
      }
    }

    // 2. Pairwise AABB clearance so non-square boxes never graze across horizontal/vertical chords
    for (let i = 0; i < group.length; i++) {
      const mI = pass1.regions.get(group[i]!.id)!;
      const tI = ((angleDegByRegion.get(group[i]!.id) ?? 0) * Math.PI) / 180;
      for (let j = i + 1; j < group.length; j++) {
        const mJ = pass1.regions.get(group[j]!.id)!;
        const tJ = ((angleDegByRegion.get(group[j]!.id) ?? 0) * Math.PI) / 180;
        const dCos = Math.abs(Math.cos(tJ) - Math.cos(tI));
        const dSin = Math.abs(Math.sin(tJ) - Math.sin(tI));
        if (dCos <= 1e-4 && dSin <= 1e-4) continue;
        const rxNeed =
          dCos > 1e-4
            ? (mI.width / 2 + mJ.width / 2 + minBoxGap) / dCos
            : Number.POSITIVE_INFINITY;
        const ryNeed =
          dSin > 1e-4
            ? (mI.height / 2 + mJ.height / 2 + minBoxGap) / dSin
            : Number.POSITIVE_INFINITY;
        const boxNeed = Math.min(rxNeed, ryNeed);
        if (Number.isFinite(boxNeed) && boxNeed > pairwiseMinRadius) {
          pairwiseMinRadius = boxNeed;
        }
      }
    }
  }

  const baseRingRadius =
    ringSizingMembers.length > 1
      ? Math.max(24, circumferenceRadius, pairwiseMinRadius)
      : innerRadiusRatio > 0
        ? 48
        : 0;


  let innerRadius: number;
  let finalOuterRadius: number;
  let singleRingRadius: number;

  if (radialTracks.length > 0) {
    let radialTrackSpan = 0;
    for (const rt of radialTracks) {
      radialTrackSpan +=
        typeof rt.size === "number"
          ? rt.size
          : Math.max(32, maxRadialExtent) + chordGap;
    }

    const outerRadius = Math.max(
      48,
      baseRingRadius,
      radialTrackSpan / Math.max(0.1, 1 - innerRadiusRatio)
    );
    innerRadius = outerRadius * innerRadiusRatio;

    const availableRadial = Math.max(40, outerRadius - innerRadius);
    let fixedSum = 0;
    let autoCount = 0;
    for (const rt of radialTracks) {
      if (typeof rt.size === "number") fixedSum += rt.size;
      else autoCount++;
    }
    const autoSize =
      autoCount > 0 ? Math.max(32, (availableRadial - fixedSum) / autoCount) : 0;

    let cursorR = innerRadius;
    for (const rt of radialTracks) {
      const sz =
        typeof rt.size === "number"
          ? rt.size
          : rt === radialTracks[0] && ringSizingMembers.length > 0
            ? // §3: the inner-most auto radial band must be thick enough that a
              // `center`-aligned ring node's band midpoint (`start + size / 2`) lands
              // at `>= baseRingRadius` (bands stack from `innerRadius`).
              Math.max(autoSize, 2 * (baseRingRadius - innerRadius))
            : autoSize;
      solvedTracks[rt.id] = {
        id: rt.id,
        index: rt.index,
        axis: "radial",
        start: cursorR,
        size: sz,
        end: cursorR + sz,
      };
      cursorR += sz;
    }

    finalOuterRadius = Math.max(
      outerRadius,
      ...Object.values(solvedTracks)
        .filter((t) => t.axis === "radial")
        .map((t) => t.end)
    );
    singleRingRadius = (innerRadius + finalOuterRadius) / 2;
  } else {
    singleRingRadius =
      innerRadiusRatio > 0
        ? baseRingRadius / Math.max(0.2, 1 - innerRadiusRatio)
        : baseRingRadius;
    finalOuterRadius = singleRingRadius;
    innerRadius = singleRingRadius * innerRadiusRatio;
  }

  // The radius a member is actually placed on (radial-band centre, or the
  // single-ring radius). Equal-gap must measure its circle-occlusion footprint
  // here, not at the auto `baseRingRadius`: an explicit `ringRadius`/radial band
  // places cards on a different circle than the auto tight-sizing radius.
  const memberRadius = (eid: EntityID): number => {
    const tAssign = trackByEntityAxis.get(eid);
    if (tAssign?.radial && solvedTracks[tAssign.radial.trackId]) {
      const band = solvedTracks[tAssign.radial.trackId]!;
      const align = tAssign.radial.alignInTrack ?? "center";
      return align === "start"
        ? band.start
        : align === "end"
          ? band.end
          : band.start + band.size / 2;
    }
    return singleRingRadius;
  };

  // ---------------------------------------------------------------------------
  // §2 (Iteration-2): equal-gap angular placement.
  //
  // `baseRingRadius` was sized from the initial *uniform* angles (tight-radius
  // sizing unchanged). Here we only re-solve the member *angles* so the residual
  // arc gaps between consecutive cards are equal, using each member's actual
  // placement radius. `spacingMode: "equal-angle"` (default) is left byte-identical.
  // ---------------------------------------------------------------------------
  for (const dist of angularDists) {
    if (dist.spacingMode !== "equal-gap") continue;
    const ids = dist.entityIds.filter(
      (id) =>
        sceneGraph.entities.regions[id]?.fieldId === field.id &&
        !nonFreeContainedRegionIds.has(id)
    );
    if (ids.length < 2) continue;

    const denom = isFullCircle ? ids.length : Math.max(1, ids.length - 1);
    const refRadius = memberRadius(ids[0]!);
    if (refRadius <= 0) continue;
    const minGapRad = resolver.resolveNumericToken("space.xs", 4) / refRadius;
    const sweepSign: 1 | -1 = sweepDeg >= 0 ? 1 : -1;

    // Exact circle-occlusion coverage (entry/exit half-extents) at a candidate angle.
    const coverageAt = (
      eid: EntityID,
      angleDeg: number
    ): { near: number; far: number } => {
      const m = pass1.regions.get(eid);
      if (!m) return { near: 0, far: 0 };
      return ringArcCoverage(
        m.width,
        m.height,
        memberRadius(eid),
        (angleDeg * Math.PI) / 180,
        sweepSign
      );
    };

    const uniformAngles = ids.map(
      (_eid, idx) => startAngleDeg + (sweepDeg * idx) / denom
    );
    let angles = uniformAngles;
    let coverages = ids.map((eid, idx) => coverageAt(eid, angles[idx]!));

    let failed = false;
    // The exact circle-occlusion footprint is angle-dependent and the fixed
    // point oscillates with a ~0.5 contraction factor, so iterate to
    // convergence (a handful of extra passes beyond the naive model).
    const K = 48;
    for (let k = 0; k < K; k++) {
      const sumSpan = coverages.reduce((acc, c) => acc + c.near + c.far, 0);
      const rawGap = (sweepRad - sumSpan) / denom;
      // Never clamp the gap upward: clamping would make Σspan + n·gap > sweep and
      // push the last node past 2π onto node 0. Abandon equal-gap for the
      // whole ring and fall back to the uniform slices instead.
      if (rawGap < minGapRad) {
        failed = true;
        break;
      }
      const target = [startAngleDeg];
      for (let i = 1; i < ids.length; i++) {
        const stepRad = coverages[i - 1]!.far + rawGap + coverages[i]!.near;
        const stepDeg = ((stepRad * 180) / Math.PI) * sweepSign;
        target.push(target[i - 1]! + stepDeg);
      }
      // Damped (relaxation) update: the raw fixed-point map oscillates
      // (period-2) when the footprint is highly sensitive to the angle (tight
      // rings), so relax halfway toward the target each pass to converge.
      const RELAX = 0.5;
      const nextAngles = angles.map((a, i) => a + RELAX * (target[i]! - a));
      let maxDelta = 0;
      for (let i = 0; i < nextAngles.length; i++) {
        maxDelta = Math.max(maxDelta, Math.abs(nextAngles[i]! - angles[i]!));
      }
      angles = nextAngles;
      coverages = ids.map((eid, idx) => coverageAt(eid, angles[idx]!));
      if (maxDelta < 1e-3) break;
    }

    if (!failed) {
      ids.forEach((eid, idx) => {
        angularByEntity.set(eid, angles[idx]!);
        angleDegByRegion.set(eid, angles[idx]!);
      });
    }
  }

  const originX = fieldPad + finalOuterRadius + maxHalfW;
  const originY = fieldPad + finalOuterRadius + maxHalfH;
  const polarOrigin: Point2D = { x: originX, y: originY };

  // Place Regions in polar space
  for (const r of fieldRegions) {
    const m = pass1.regions.get(r.id)!;
    if (
      freeGroupIds.has(r.id) ||
      nonFreeContainedRegionIds.has(r.id) ||
      r.definition.mode === "boundary_driven"
    ) {
      regionBounds.set(r.id, {
        x: originX - m.width / 2,
        y: originY - m.height / 2,
        width: m.width,
        height: m.height,
      });
      continue;
    }

    const tAssign = trackByEntityAxis.get(r.id);
    const angleDeg = angleDegByRegion.get(r.id) ?? startAngleDeg;

    let radius: number;
    if (tAssign?.radial && solvedTracks[tAssign.radial.trackId]) {
      const band = solvedTracks[tAssign.radial.trackId]!;
      const align = tAssign.radial.alignInTrack ?? "center";
      radius =
        align === "start"
          ? band.start
          : align === "end"
            ? band.end
            : band.start + band.size / 2;
    } else {
      radius = singleRingRadius;
    }

    const rad = (angleDeg * Math.PI) / 180;
    const cx = originX + radius * Math.cos(rad);
    const cy = originY + radius * Math.sin(rad);

    regionBounds.set(r.id, {
      x: cx - m.width / 2,
      y: cy - m.height / 2,
      width: m.width,
      height: m.height,
    });
  }

  const offsets = sceneGraph.operators.constraints.filter(
    (c): c is OffsetConstraint =>
      c.type === "offset" &&
      (sceneGraph.entities.regions[c.entityId]?.fieldId === field.id ||
        sceneGraph.entities.glyphs[c.entityId]?.fieldId === field.id)
  );
  evaluateFieldOffsets(
    offsets,
    sceneGraph,
    regionBounds,
    glyphBounds,
    pathAxialCoords,
    intervalLockedAxes
  );

  // Grow host Regions to enclose their offset annotations (e.g. fragment tabs).
  evaluateFieldEncloses(enclosesForField(sceneGraph, field.id), regionBounds);

  wrapFreeGroupContainers(freeContainers, pass1, resolver, regionBounds, sceneGraph);

  // §2: pin mounted sub-Regions to their host's solved border (after free groups).
  evaluateFieldMounts(
    fieldMounts,
    regionBounds,
    intervalLockedAxes,
    resolver,
    nonFreeContainedRegionIds
  );

  // §2a: normalize local coordinates tightly around placed member Regions + fieldPad,
  // eliminating excess top/bottom/side whitespace on odd-count rings and partial sweeps.
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  let hasMember = false;
  for (const r of fieldRegions) {
    if (nonFreeContainedRegionIds.has(r.id)) continue;
    if (r.definition.mode === "boundary_driven") continue;
    const b = regionBounds.get(r.id);
    if (!b) continue;
    hasMember = true;
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }

  if (!hasMember) {
    return {
      id: field.id,
      bounds: { x: 0, y: 0, width: 2 * fieldPad + 64, height: 2 * fieldPad + 48 },
      tracks: solvedTracks,
      polarOrigin,
      polarOuterRadius: finalOuterRadius,
      polarInnerRadius: innerRadius,
    };
  }

  const shiftX = fieldPad - minX;
  const shiftY = fieldPad - minY;

  for (const r of fieldRegions) {
    const b = regionBounds.get(r.id);
    if (b) {
      b.x += shiftX;
      b.y += shiftY;
    }
  }
  for (const p of Object.values(sceneGraph.entities.paths)) {
    if (p.fieldId !== field.id) continue;
    const pc = pathAxialCoords.get(p.id);
    if (pc) {
      if (pc.x !== undefined) pc.x += shiftX;
      if (pc.y !== undefined) pc.y += shiftY;
    }
  }
  for (const g of Object.values(sceneGraph.entities.glyphs)) {
    if (g.fieldId !== field.id) continue;
    const gb = glyphBounds.get(g.id);
    if (gb) {
      gb.x += shiftX;
      gb.y += shiftY;
    }
  }
  polarOrigin.x += shiftX;
  polarOrigin.y += shiftY;

  return {
    id: field.id,
    bounds: {
      x: 0,
      y: 0,
      width: maxX - minX + 2 * fieldPad,
      height: maxY - minY + 2 * fieldPad,
    },
    tracks: solvedTracks,
    polarOrigin,
    polarOuterRadius: finalOuterRadius,
    polarInnerRadius: innerRadius,
  };
}

// ============================================================================
// LOCAL NORMALIZATION, FIELD NESTING, & CONTAINED CHILD PLACEMENT
// ============================================================================

function finalizeLocalFieldBounds(
  fieldId: EntityID,
  fieldPad: number,
  regionIds: readonly EntityID[],
  regionBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: Map<EntityID, { x?: number; y?: number }>,
  pathIds: readonly EntityID[],
  tracks: Record<string, SolvedTrackBand>
): Pass2FieldLayout {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const rid of regionIds) {
    const b = regionBounds.get(rid);
    if (!b) continue;
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.width > maxX) maxX = b.x + b.width;
    if (b.y + b.height > maxY) maxY = b.y + b.height;
  }

  for (const tb of Object.values(tracks)) {
    if (tb.axis === "x") {
      if (tb.start < minX) minX = tb.start;
      if (tb.end > maxX) maxX = tb.end;
    } else if (tb.axis === "y") {
      if (tb.start < minY) minY = tb.start;
      if (tb.end > maxY) maxY = tb.end;
    }
  }

  if (!Number.isFinite(minX)) {
    return {
      id: fieldId,
      bounds: { x: 0, y: 0, width: 2 * fieldPad + 64, height: 2 * fieldPad + 48 },
      tracks,
    };
  }

  // Shift local coordinates if any negative offset/group padding pushed below fieldPad
  const shiftX = minX < fieldPad ? fieldPad - minX : 0;
  const shiftY = minY < fieldPad ? fieldPad - minY : 0;

  if (shiftX !== 0 || shiftY !== 0) {
    for (const rid of regionIds) {
      const b = regionBounds.get(rid);
      if (b) {
        b.x += shiftX;
        b.y += shiftY;
      }
    }
    for (const pid of pathIds) {
      const pc = pathAxialCoords.get(pid);
      if (pc) {
        if (pc.x !== undefined) pc.x += shiftX;
        if (pc.y !== undefined) pc.y += shiftY;
      }
    }
    for (const tb of Object.values(tracks)) {
      if (tb.axis === "x" && shiftX !== 0) {
        tb.start += shiftX;
        tb.end += shiftX;
      } else if (tb.axis === "y" && shiftY !== 0) {
        tb.start += shiftY;
        tb.end += shiftY;
      }
    }
    maxX += shiftX;
    maxY += shiftY;
  }

  return {
    id: fieldId,
    bounds: {
      x: 0,
      y: 0,
      width: Math.max(2 * fieldPad, maxX + fieldPad),
      height: Math.max(2 * fieldPad, maxY + fieldPad),
    },
    tracks,
  };
}

function translateFieldSubtree(
  fieldId: EntityID,
  dx: number,
  dy: number,
  sceneGraph: UniversalDiagramSceneGraph,
  childFieldsByRegion: ReadonlyMap<EntityID, Field[]>,
  fields: Map<EntityID, Pass2FieldLayout>,
  regionBounds: Map<EntityID, BoundingBox>,
  glyphBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: Map<EntityID, { x?: number; y?: number }>
): void {
  if (dx === 0 && dy === 0) return;

  const layout = fields.get(fieldId);
  if (layout) {
    layout.bounds.x += dx;
    layout.bounds.y += dy;
    if (layout.polarOrigin) {
      layout.polarOrigin.x += dx;
      layout.polarOrigin.y += dy;
    }
    for (const tb of Object.values(layout.tracks)) {
      if (tb.axis === "x") {
        tb.start += dx;
        tb.end += dx;
      } else if (tb.axis === "y") {
        tb.start += dy;
        tb.end += dy;
      }
    }
  }

  for (const r of Object.values(sceneGraph.entities.regions)) {
    if (r.fieldId !== fieldId) continue;
    const b = regionBounds.get(r.id);
    if (b) {
      b.x += dx;
      b.y += dy;
    }
    for (const childField of childFieldsByRegion.get(r.id) ?? []) {
      translateFieldSubtree(
        childField.id,
        dx,
        dy,
        sceneGraph,
        childFieldsByRegion,
        fields,
        regionBounds,
        glyphBounds,
        pathAxialCoords
      );
    }
  }

  for (const p of Object.values(sceneGraph.entities.paths)) {
    if (p.fieldId !== fieldId) continue;
    const pc = pathAxialCoords.get(p.id);
    if (pc) {
      if (pc.x !== undefined) pc.x += dx;
      if (pc.y !== undefined) pc.y += dy;
    }
  }

  for (const g of Object.values(sceneGraph.entities.glyphs)) {
    if (g.fieldId !== fieldId) continue;
    const gb = glyphBounds.get(g.id);
    if (gb) {
      gb.x += dx;
      gb.y += dy;
    }
  }
}

function positionContainedChildren(
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  resolver: DesignTokenResolver,
  childFieldsByRegion: ReadonlyMap<EntityID, Field[]>,
  regionBounds: Map<EntityID, BoundingBox>,
  glyphBounds: Map<EntityID, BoundingBox>
): void {
  const placedRegions = new Set<EntityID>();

  const placeForParent = (parentId: EntityID): void => {
    if (placedRegions.has(parentId)) return;
    placedRegions.add(parentId);

    const contain = pass1.containByParent.get(parentId);
    const parentRegion = sceneGraph.entities.regions[parentId];
    const parentBox = regionBounds.get(parentId);
    const parentMeasured = pass1.regions.get(parentId);
    if (!contain || !parentRegion || !parentBox || !parentMeasured) return;

    const pad = resolver.resolveNumericToken(
      contain.paddingToken,
      parentMeasured.style.padding
    );
    const gap = contain.gapToken
      ? resolver.resolveNumericToken(contain.gapToken, parentMeasured.style.gap)
      : parentMeasured.style.gap;

    // `layout: "free"` containers (subgraph zones): place header Glyphs in top-left band
    if (contain.layout === "free") {
      let cursorY = parentBox.y + pad;
      for (const cid of contain.childIds) {
        const mg = pass1.glyphs.get(cid);
        if (mg) {
          glyphBounds.set(cid, {
            x: parentBox.x + pad,
            y: cursorY,
            width: mg.width,
            height: mg.height,
          });
          cursorY += mg.height + gap;
        } else if (sceneGraph.entities.regions[cid]) {
          placeForParent(cid);
        }
      }
      return;
    }

    const hasEmbeddedField = (childFieldsByRegion.get(parentId)?.length ?? 0) > 0;
    const inscribedInner = computeInscribedInnerBox(parentRegion, parentBox, pad);
    // §1: shift the inner box per-side by the host's reserved mount insets so wide
    // border-mounted ports clear the host's own header/name content. The host grew
    // outward by exactly these amounts in Pass 1, so the content box lands back at
    // its un-intruded position (content stays put, host expands to clear the port).
    const insets = parentMeasured.mountInsets;
    const rawInner = insets
      ? {
          x: inscribedInner.x + insets.left,
          y: inscribedInner.y + insets.top,
          width: Math.max(0, inscribedInner.width - insets.left - insets.right),
          height: Math.max(0, inscribedInner.height - insets.top - insets.bottom),
        }
      : inscribedInner;
    // Reserve the container top header band (anchored titles) before placing children
    const headerBand = pass1.regions.get(parentId)?.headerBandHeight ?? 0;
    const inner =
      headerBand > 0
        ? {
            x: rawInner.x,
            y: rawInner.y + headerBand,
            width: rawInner.width,
            height: Math.max(0, rawInner.height - headerBand),
          }
        : rawInner;

    const getItemSize = (cid: EntityID): { width: number; height: number } => {
      const mg = pass1.glyphs.get(cid);
      if (mg) return { width: mg.width, height: mg.height };
      const rb = regionBounds.get(cid);
      if (rb) return { width: rb.width, height: rb.height };
      return { width: 0, height: 0 };
    };

    const setItemBox = (cid: EntityID, box: BoundingBox): void => {
      if (pass1.glyphs.has(cid)) {
        glyphBounds.set(cid, box);
      } else if (regionBounds.has(cid)) {
        regionBounds.set(cid, box);
        placeForParent(cid);
      }
    };

    const items = contain.childIds.map((cid) => ({
      id: cid,
      ...getItemSize(cid),
    }));
    if (items.length === 0) return;

    if (contain.layout === "stack_v") {
      const totalH =
        items.reduce((s, it) => s + it.height, 0) +
        Math.max(0, items.length - 1) * gap;
      let cursorY = hasEmbeddedField
        ? inner.y
        : inner.y + Math.max(0, (inner.height - totalH) / 2);

      for (const it of items) {
        const w = contain.align === "stretch" ? inner.width : it.width;
        const x = alignInBand(inner.x, inner.width, w, contain.align);
        setItemBox(it.id, { x, y: cursorY, width: w, height: it.height });
        cursorY += it.height + gap;
      }
      return;
    }

    if (contain.layout === "stack_h") {
      const totalW =
        items.reduce((s, it) => s + it.width, 0) +
        Math.max(0, items.length - 1) * gap;
      let cursorX = inner.x + Math.max(0, (inner.width - totalW) / 2);

      for (const it of items) {
        const h = contain.align === "stretch" ? inner.height : it.height;
        const y = hasEmbeddedField
          ? inner.y
          : alignInBand(inner.y, inner.height, h, contain.align);
        setItemBox(it.id, { x: cursorX, y, width: it.width, height: h });
        cursorX += it.width + gap;
      }
      return;
    }

    // `layout: "grid"`
    const cols = Math.max(1, Math.ceil(Math.sqrt(items.length)));
    const rows = Math.ceil(items.length / cols);
    const colWidths = new Array<number>(cols).fill(0);
    const rowHeights = new Array<number>(rows).fill(0);

    items.forEach((it, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      if (it.width > colWidths[c]!) colWidths[c] = it.width;
      if (it.height > rowHeights[r]!) rowHeights[r] = it.height;
    });

    const gridW =
      colWidths.reduce((s, v) => s + v, 0) + Math.max(0, cols - 1) * gap;
    const gridH =
      rowHeights.reduce((s, v) => s + v, 0) + Math.max(0, rows - 1) * gap;
    let cursorY = inner.y + Math.max(0, (inner.height - gridH) / 2);

    for (let r = 0; r < rows; r++) {
      let cursorX = inner.x + Math.max(0, (inner.width - gridW) / 2);
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        if (idx >= items.length) break;
        const it = items[idx]!;
        const x = alignInBand(cursorX, colWidths[c]!, it.width, contain.align);
        const y = cursorY + (rowHeights[r]! - it.height) / 2;
        setItemBox(it.id, { x, y, width: it.width, height: it.height });
        cursorX += colWidths[c]! + gap;
      }
      cursorY += rowHeights[r]! + gap;
    }
  };

  const nonFreeContainedRegionIds = collectNonFreeContainedRegionIds(sceneGraph);
  const sortedRegionIds = Object.keys(sceneGraph.entities.regions).sort();
  for (const regionId of sortedRegionIds) {
    if (!nonFreeContainedRegionIds.has(regionId)) {
      placeForParent(regionId);
    }
  }
  for (const regionId of sortedRegionIds) {
    placeForParent(regionId);
  }
}

/**
 * §2: after `positionContainedChildren` finalizes `stack_v` / `stack_h` / `grid`
 * children, re-evaluates mounts whose `parentRegionId` is a non-free contained
 * child (those were skipped by the per-field `evaluateFieldMounts`) and
 * translates any contained descendants of the mounted Region by the same
 * `(dx, dy)` so ports mounted on contained children track their final positions.
 * Coincident/nearly-equal `at` clusters on one face are spread here exactly as in
 * `evaluateFieldMounts` (§3).
 */
function repositionContainedParentMounts(
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  resolver: DesignTokenResolver,
  childFieldsByRegion: ReadonlyMap<EntityID, Field[]>,
  fields: Map<EntityID, Pass2FieldLayout>,
  regionBounds: Map<EntityID, BoundingBox>,
  glyphBounds: Map<EntityID, BoundingBox>,
  pathAxialCoords: Map<EntityID, { x?: number; y?: number }>,
  intervalLockedAxes: ReadonlyMap<EntityID, Set<"x" | "y">>
): void {
  const nonFreeContainedRegionIds = collectNonFreeContainedRegionIds(sceneGraph);
  const mounts = sceneGraph.operators.constraints.filter(
    (c): c is MountConstraint =>
      c.type === "mount" && nonFreeContainedRegionIds.has(c.parentRegionId)
  );
  if (mounts.length === 0) return;

  const spaceXs = resolver.resolveNumericToken("space.xs", 4);
  const resolvedAt = resolveSameEdgeMountAts(mounts, regionBounds, spaceXs, spaceXs);

  const translateContainedDescendants = (
    parentId: EntityID,
    dx: number,
    dy: number
  ): void => {
    const contain = pass1.containByParent.get(parentId);
    if (contain) {
      for (const cid of contain.childIds) {
        const rb = regionBounds.get(cid);
        if (rb) {
          rb.x += dx;
          rb.y += dy;
          translateContainedDescendants(cid, dx, dy);
          continue;
        }
        const gb = glyphBounds.get(cid);
        if (gb) {
          gb.x += dx;
          gb.y += dy;
        }
      }
    }
    for (const cf of childFieldsByRegion.get(parentId) ?? []) {
      translateFieldSubtree(
        cf.id,
        dx,
        dy,
        sceneGraph,
        childFieldsByRegion,
        fields,
        regionBounds,
        glyphBounds,
        pathAxialCoords
      );
    }
  };

  const sorted = sortMountConstraintsTopologically(mounts);
  for (const cst of sorted) {
    const box = regionBounds.get(cst.entityId);
    const parentBox = regionBounds.get(cst.parentRegionId);
    if (!box || !parentBox) continue;

    const t = resolvedAt.get(cst.entityId) ?? clamp(cst.at ?? 0.5, 0, 1);
    const offX = cst.offset?.dx ?? 0;
    const offY = cst.offset?.dy ?? 0;

    let cx: number;
    let cy: number;
    if (cst.position === "top") {
      cx = parentBox.x + parentBox.width * t;
      cy = parentBox.y;
    } else if (cst.position === "bottom") {
      cx = parentBox.x + parentBox.width * t;
      cy = parentBox.y + parentBox.height;
    } else if (cst.position === "left") {
      cx = parentBox.x;
      cy = parentBox.y + parentBox.height * t;
    } else {
      cx = parentBox.x + parentBox.width;
      cy = parentBox.y + parentBox.height * t;
    }

    const locked = intervalLockedAxes.get(cst.entityId);
    const newX = locked?.has("x") ? box.x : cx - box.width / 2 + offX;
    const newY = locked?.has("y") ? box.y : cy - box.height / 2 + offY;
    const dx = newX - box.x;
    const dy = newY - box.y;
    if (dx === 0 && dy === 0) continue;
    box.x = newX;
    box.y = newY;
    translateContainedDescendants(cst.entityId, dx, dy);
  }
}

// ============================================================================
// PASS 2 ENTRY POINT
// ============================================================================
/**
 * Pass 2 — Field & Spatial Constraint Solve:
 * Solves `topological`, `track`, `cartesian`, and `polar` Fields, evaluates
 * `TrackConstraint`, `DistributeConstraint`, `IntervalConstraint`, `OffsetConstraint`,
 * `HierarchyConstraint`, `AlignConstraint`, `MountConstraint`, and `EncloseConstraint`
 * (preserving interval-locked axes), and places `ContainConstraint` children.
 *
 * In `topological` fields it additionally evaluates `AlignConstraint` (Pass A before
 * / Pass B after `wrapFreeGroupContainers`) and straightens eligible disjoint-face
 * `1 ↔ 1` cross-rank chains (`straightenTopologicalChains`, M23 §4).
 *
 * All `AnchorConstraint`s are strictly deferred to Pass 4 (after Pass 3 materializes
 * `derived` `BooleanGeometry` Regions).
 */
export function runPass2Fields(
  sceneGraph: UniversalDiagramSceneGraph,
  pass1: Pass1MeasurementState,
  resolver: DesignTokenResolver
): Pass2State {
  const fields = new Map<EntityID, Pass2FieldLayout>();
  const regionBounds = new Map<EntityID, BoundingBox>();
  const glyphBounds = new Map<EntityID, BoundingBox>();
  const pathAxialCoords = new Map<EntityID, { x?: number; y?: number }>();
  const intervalLockedAxes = new Map<EntityID, Set<"x" | "y">>();

  // Initialize unpositioned Glyphs to (0, 0) with Pass 1 intrinsic dimensions
  for (const [gid, mg] of pass1.glyphs.entries()) {
    glyphBounds.set(gid, { x: 0, y: 0, width: mg.width, height: mg.height });
  }

  const booleanOutputIds = collectBooleanOutputIds(sceneGraph);
  const childFieldsByRegion = new Map<EntityID, Field[]>();

  for (const f of Object.values(sceneGraph.entities.fields)) {
    if (f.parentRegionId) {
      const list = childFieldsByRegion.get(f.parentRegionId) ?? [];
      list.push(f);
      list.sort((a, b) => a.id.localeCompare(b.id));
      childFieldsByRegion.set(f.parentRegionId, list);
    }
  }

  const solveSingleFieldMode = (field: Field): Pass2FieldLayout => {
    switch (field.mode) {
      case "topological":
        return solveTopologicalField(
          field,
          sceneGraph,
          pass1,
          resolver,
          booleanOutputIds,
          regionBounds,
          glyphBounds,
          pathAxialCoords,
          intervalLockedAxes
        );
      case "track":
        return solveTrackField(
          field,
          sceneGraph,
          pass1,
          resolver,
          booleanOutputIds,
          regionBounds,
          glyphBounds,
          pathAxialCoords,
          intervalLockedAxes
        );
      case "polar":
        return solvePolarField(
          field,
          sceneGraph,
          pass1,
          resolver,
          booleanOutputIds,
          regionBounds,
          glyphBounds,
          pathAxialCoords,
          intervalLockedAxes
        );
      case "cartesian":
        return solveCartesianField(
          field,
          sceneGraph,
          pass1,
          resolver,
          booleanOutputIds,
          regionBounds,
          glyphBounds,
          pathAxialCoords,
          intervalLockedAxes
        );
    }
  };

  const computeParentHeaderAllowance = (parentRegionId: EntityID): {
    pad: number;
    headerOffset: number;
  } => {
    const pm = pass1.regions.get(parentRegionId);
    const contain = pass1.containByParent.get(parentRegionId);
    const pad = contain
      ? resolver.resolveNumericToken(
          contain.paddingToken,
          pm?.style.padding ?? 16
        )
      : pm?.style.padding ?? 16;
    const gap = contain?.gapToken
      ? resolver.resolveNumericToken(contain.gapToken, pm?.style.gap ?? 8)
      : pm?.style.gap ?? 8;

    let headerOffset = 0;
    if (contain) {
      for (const cid of contain.childIds) {
        const mg = pass1.glyphs.get(cid);
        if (mg) headerOffset += mg.height + gap;
      }
    }
    // Add the reserved anchored-title header band (if any)
    headerOffset += pm?.headerBandHeight ?? 0;
    return { pad, headerOffset };
  };

  // 1. Solve Fields locally in post-order so composite Regions size around embedded child Fields
  const solvedVisited = new Set<EntityID>();

  const solveFieldPostOrder = (field: Field): void => {
    if (solvedVisited.has(field.id)) return;
    solvedVisited.add(field.id);

    // Solve any nested child Fields inside Regions of this Field first
    const memberRegions = Object.values(sceneGraph.entities.regions)
      .filter((r) => r.fieldId === field.id)
      .sort((a, b) => a.id.localeCompare(b.id));

    for (const r of memberRegions) {
      const childFields = childFieldsByRegion.get(r.id) ?? [];
      if (childFields.length === 0) continue;

      const { pad, headerOffset } = computeParentHeaderAllowance(r.id);
      let accWidth = 0;
      let accHeight = 0;

      for (const cf of childFields) {
        solveFieldPostOrder(cf);
        const cfLayout = fields.get(cf.id)!;
        if (cfLayout.bounds.width > accWidth) accWidth = cfLayout.bounds.width;
        accHeight += cfLayout.bounds.height;
      }

      const mr = pass1.regions.get(r.id);
      if (mr) {
        mr.width = Math.max(mr.width, accWidth + 2 * pad);
        mr.height = Math.max(mr.height, accHeight + 2 * pad + headerOffset);
      }
    }

    const layout = solveSingleFieldMode(field);
    fields.set(field.id, layout);
  };

  const rootField = sceneGraph.entities.fields[sceneGraph.rootFieldId];
  if (!rootField) {
    throw new Error(
      `[UDSG Solver] Root field "${sceneGraph.rootFieldId}" does not exist.`
    );
  }
  solveFieldPostOrder(rootField);

  for (const fid of Object.keys(sceneGraph.entities.fields).sort()) {
    solveFieldPostOrder(sceneGraph.entities.fields[fid]!);
  }

  // 2. Top-down global coordinate placement of embedded child Fields inside solved parent Regions
  const placeNestedFieldsTopDown = (field: Field): void => {
    const memberRegions = Object.values(sceneGraph.entities.regions)
      .filter((r) => r.fieldId === field.id)
      .sort((a, b) => a.id.localeCompare(b.id));

    for (const r of memberRegions) {
      const childFields = childFieldsByRegion.get(r.id) ?? [];
      if (childFields.length === 0) continue;

      const parentBox = regionBounds.get(r.id);
      if (!parentBox) continue;

      const { pad, headerOffset } = computeParentHeaderAllowance(r.id);
      let cursorY = parentBox.y + pad + headerOffset;
      const innerX = parentBox.x + pad;
      const availableW = Math.max(0, parentBox.width - 2 * pad);
      const availableH = Math.max(0, parentBox.height - 2 * pad - headerOffset);

      for (const cf of childFields) {
        const cfLayout = fields.get(cf.id)!;
        const dx = innerX - cfLayout.bounds.x;
        const dy = cursorY - cfLayout.bounds.y;

        translateFieldSubtree(
          cf.id,
          dx,
          dy,
          sceneGraph,
          childFieldsByRegion,
          fields,
          regionBounds,
          glyphBounds,
          pathAxialCoords
        );

        if (childFields.length === 1) {
          cfLayout.bounds.width = Math.max(cfLayout.bounds.width, availableW);
          cfLayout.bounds.height = Math.max(cfLayout.bounds.height, availableH);
        }
        cursorY += cfLayout.bounds.height;
        placeNestedFieldsTopDown(cf);
      }
    }
  };

  placeNestedFieldsTopDown(rootField);

  // 3. Position `ContainConstraint` child entities inside solved parent Regions
  positionContainedChildren(
    sceneGraph,
    pass1,
    resolver,
    childFieldsByRegion,
    regionBounds,
    glyphBounds
  );

  // 4. §2: re-evaluate mounts whose host is a non-free contained child so ports
  // mounted on `stack_v` / `stack_h` / `grid` children track their final positions.
  repositionContainedParentMounts(
    sceneGraph,
    pass1,
    resolver,
    childFieldsByRegion,
    fields,
    regionBounds,
    glyphBounds,
    pathAxialCoords,
    intervalLockedAxes
  );

  return {
    fields,
    regionBounds,
    glyphBounds,
    pathAxialCoords,
    intervalLockedAxes,
  };
}
