import type {
  EntityID,
  Field,
  Glyph,
  PathCurveType,
  PathEndpoint,
  Region,
  SpatialConstraint,
  TrackDefinition,
  UniversalDiagramSceneGraph,
} from "@udsg/schema";

/** Cardinal / auto port value accepted on satellite connector overrides. */
type SatellitePort = NonNullable<PathEndpoint["port"]>;
/** Per-attachment overrides for a satellite connector. */
interface RingAttachmentOverrides {
  curveType?: PathCurveType;
  startPort?: SatellitePort;
  endPort?: SatellitePort;
}

// ============================================================================
// 1. RING MACRO INPUT TYPES
// ============================================================================

/** A numbered stage card sitting on the shared polar ring. */
export interface RingNode {
  id: string;
  label: string;
  /** Optional circular step/milestone badge (e.g. "1"). */
  badge?: string;
  semanticRole?: string;
  icon?: string;
  maxLabelWidth?: number;
  /** Optional label for this node's outgoing ring connector to the next stage. */
  edgeLabel?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

/**
 * A satellite attaches to one or more ring nodes via bare IDs or an object form
 * `{ node, label?, curveType?, startPort?, endPort? }`.
 */
export type RingSatelliteAttachment =
  | string
  | {
      node: string;
      label?: string;
      curveType?: PathCurveType;
      startPort?: SatellitePort;
      endPort?: SatellitePort;
    };

/** An outer satellite zone (e.g. a cross-cutting guardrail) attached to ring nodes. */
export interface RingSatellite {
  id: string;
  label: string;
  semanticRole?: string;
  attachedTo: RingSatelliteAttachment[];
  /** Absolute angular position in degrees (defaults to the even satellite spread). */
  angleDeg?: number;
  /** Absolute radius from the polar origin (used to size the satellite radial band). */
  ringRadius?: number;
  maxLabelWidth?: number;
  icon?: string;
  /** Per-satellite connector overrides (fall back to the macro-level defaults). */
  curveType?: PathCurveType;
  startPort?: SatellitePort;
  endPort?: SatellitePort;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface RingMacroInput {
  macro: "ring";
  id?: string;
  themeId?: string;
  /** Cyclic stage order: "cw" (default) advances angles positively, "ccw" negatively. */
  direction?: "cw" | "ccw";
  /** Angle of the first stage card (default `-90`, i.e. top). */
  startAngleDeg?: number;
  /** Optional explicit ring radius; omit for an auto tight non-overlapping ring. */
  ringRadius?: number;
  /** Angular spacing token for the ring `DistributeConstraint` (default `space.lg`). */
  gapToken?: string;
  /**
   * Angular member placement strategy for the primary ring (default `"equal-gap"`).
   * `"equal-gap"` solves card angles so the residual arc gaps between
   * consecutive cards are equal; `"equal-angle"` uses uniform `360° / n` slices.
   */
  spacingMode?: "equal-angle" | "equal-gap";
  /**
   * Satellite connector curve geometry (default `"orthogonal"`). Satellite
   * connectors are annotation callouts and are rendered as conventional H/V
   * callouts; pass `"arc"` to restore polar-bowed arrows.
   */
  satelliteCurveType?: PathCurveType;
  /** Macro-level satellite start/end port (default `"auto"` → solver picks the facing cardinal). */
  satelliteStartPort?: SatellitePort;
  satelliteEndPort?: SatellitePort;
  nodes: RingNode[];
  satellites?: RingSatellite[];
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. HELPERS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function assertValidMacroId(rawId: unknown, context: string): string {
  if (
    typeof rawId !== "string" ||
    rawId.length === 0 ||
    !ENTITY_ID_REGEX.test(rawId)
  ) {
    throw new Error(
      `[UDSG RingMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertStringLabel(rawLabel: unknown, context: string): string {
  if (typeof rawLabel !== "string") {
    throw new Error(
      `[UDSG RingMacro] Invalid ${context} label (expected string, got ${typeof rawLabel}).`
    );
  }
  return rawLabel;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function degToUnit(deg: number): { x: number; y: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: Math.cos(rad), y: Math.sin(rad) };
}

/** Cardinal port whose outward normal best matches `(dx, dy)`. */
function cardinalPortForDirection(
  dx: number,
  dy: number
): NonNullable<PathEndpoint["port"]> {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? "right" : "left";
  }
  return dy >= 0 ? "bottom" : "top";
}

function normalizeAttachments(
  attachedTo: RingSatelliteAttachment[]
): Array<{ node: string; label?: string } & RingAttachmentOverrides> {
  return attachedTo.map((entry) => {
    if (typeof entry === "string") {
      return { node: entry };
    }
    if (entry && typeof entry.node === "string") {
      return {
        node: entry.node,
        ...(entry.label !== undefined ? { label: entry.label } : {}),
        ...(entry.curveType !== undefined ? { curveType: entry.curveType } : {}),
        ...(entry.startPort !== undefined ? { startPort: entry.startPort } : {}),
        ...(entry.endPort !== undefined ? { endPort: entry.endPort } : {}),
      };
    }
    throw new Error(
      `[UDSG RingMacro] Invalid satellite attachment ${JSON.stringify(entry)}.`
    );
  });
}

// ============================================================================
// 3. RING MACRO COMPILER
// ============================================================================

/**
 * Compiles a `RingMacroInput` into a `polar` Field hosting evenly spaced stage
 * cards with co-circular ring connectors plus optional outer satellite zones.
 */
export function compileRingMacro(
  input: RingMacroInput
): UniversalDiagramSceneGraph {
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new Error("[UDSG RingMacro] Ring requires at least one node.");
  }
  if (input.satellites !== undefined && !Array.isArray(input.satellites)) {
    throw new Error('[UDSG RingMacro] "satellites" must be an array when provided.');
  }

  const direction = input.direction ?? "cw";
  if (direction !== "cw" && direction !== "ccw") {
    throw new Error(
      `[UDSG RingMacro] Invalid direction "${String(input.direction)}" (expected "cw" or "ccw").`
    );
  }
  const dirSign = direction === "ccw" ? -1 : 1;
  const startAngleDeg = input.startAngleDeg ?? -90;
  const endAngleDeg = startAngleDeg + 360 * dirSign;
  const gapToken = input.gapToken ?? "space.lg";

  const fieldId = "field_ring";
  const fields: Record<EntityID, Field> = {};
  const regions: Record<EntityID, Region> = {};
  const paths: UniversalDiagramSceneGraph["entities"]["paths"] = {};
  const glyphs: Record<EntityID, Glyph> = {};
  const constraints: SpatialConstraint[] = [];
  const tracks: TrackDefinition[] = [];

  const satellites = input.satellites ?? [];

  // --- Radial tracks (ring band + optional satellite band) ---
  tracks.push({
    id: "rad_ring",
    index: 0,
    axis: "radial",
    size: input.ringRadius !== undefined ? 2 * input.ringRadius : "auto",
  });

  if (satellites.length > 0) {
    let satSize: number | "auto" = "auto";
    if (input.ringRadius !== undefined) {
      const satRadii = satellites
        .map((s) => s.ringRadius)
        .filter((r): r is number => typeof r === "number");
      if (satRadii.length > 0) {
        const span = 2 * (Math.max(...satRadii) - input.ringRadius);
        satSize = span > 0 ? span : "auto";
      }
    }
    tracks.push({
      id: "rad_satellite",
      index: 1,
      axis: "radial",
      size: satSize,
    });
  }

  // --- Fields ---
  fields[fieldId] = {
    id: fieldId,
    kind: "field",
    zIndex: 0,
    semanticRole: "canvas.root",
    parentRegionId: null,
    mode: "polar",
    polarConfig: { startAngleDeg, endAngleDeg, innerRadiusRatio: 0 },
    tracks,
    collisionPolicy: "permeable",
    ...(input.meta
      ? { meta: { ...input.meta, sourceMacro: "ring" } }
      : { meta: { sourceMacro: "ring" } }),
  };

  // --- Ring nodes (stage cards with optional badge / icon) ---
  const seenNodeIds = new Set<string>();
  const nodeAngleById = new Map<string, number>();
  const nodeStepDeg = 360 / input.nodes.length;

  input.nodes.forEach((node, index) => {
    const nodeId = assertValidMacroId(node.id, "node");
    if (seenNodeIds.has(nodeId)) {
      throw new Error(`[UDSG RingMacro] Duplicate node id "${nodeId}".`);
    }
    seenNodeIds.add(nodeId);
    nodeAngleById.set(nodeId, startAngleDeg + index * nodeStepDeg * dirSign);

    const regionId = `reg_node_${nodeId}`;
    const badgeId = `reg_badge_${nodeId}`;
    const labelGlyphId = `glyph_node_${nodeId}`;
    const badgeGlyphId = `glyph_badge_${nodeId}`;
    const iconGlyphId = `glyph_icon_${nodeId}`;
    const childIds: EntityID[] = [];

    regions[regionId] = {
      id: regionId,
      kind: "region",
      zIndex: 10,
      semanticRole: node.semanticRole ?? "entity.primary",
      fieldId,
      definition: { mode: "parametric", shape: "rectangle" },
      clipChildren: false,
      ...(node.tokenOverrides
        ? { tokenOverrides: { ...node.tokenOverrides } }
        : {}),
      meta: { ...(node.meta ?? {}), sourceMacro: "ring", nodeId },
    };

    if (node.icon) {
      glyphs[iconGlyphId] = {
        id: iconGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.icon.default",
        fieldId,
        content: { contentType: "vector_icon", iconKey: node.icon, aspectRatio: 1 },
      };
      childIds.push(iconGlyphId);
    }

    if (node.badge !== undefined) {
      regions[badgeId] = {
        id: badgeId,
        kind: "region",
        zIndex: 11,
        semanticRole: "entity.accent",
        fieldId,
        definition: { mode: "parametric", shape: "circle" },
        clipChildren: false,
        meta: { sourceMacro: "ring", role: "badge", nodeId },
      };
      glyphs[badgeGlyphId] = {
        id: badgeGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.node",
        fieldId,
        content: {
          contentType: "text",
          text: assertStringLabel(node.badge, `node "${nodeId}" badge`),
          align: "center",
        },
      };
      constraints.push({
        id: `cst_contain_badge_${nodeId}`,
        type: "contain",
        parentRegionId: badgeId,
        childIds: [badgeGlyphId],
        layout: "stack_v",
        align: "center",
        paddingToken: "space.xs",
      });
      childIds.push(badgeId);
    }

    glyphs[labelGlyphId] = {
      id: labelGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId,
      content: {
        contentType: "text",
        text: assertStringLabel(node.label, `node "${nodeId}"`),
        align: "center",
        ...(node.maxLabelWidth !== undefined
          ? { maxWidth: node.maxLabelWidth }
          : {}),
      },
    };
    childIds.push(labelGlyphId);

    constraints.push({
      id: `cst_contain_node_${nodeId}`,
      type: "contain",
      parentRegionId: regionId,
      childIds,
      layout: childIds.length > 1 ? "stack_h" : "stack_v",
      align: "center",
      paddingToken: "space.md",
      gapToken: "space.xs",
    });

    constraints.push({
      id: `cst_track_node_${nodeId}`,
      type: "track",
      entityId: regionId,
      fieldId,
      trackId: "rad_ring",
      alignInTrack: "center",
    });
  });

  // --- Ring connectors (co-circular `arc`s in cyclic stage order) ---
  input.nodes.forEach((node, index) => {
    const to = input.nodes[(index + 1) % input.nodes.length]!;
    const fromId = node.id;
    const toId = to.id;
    const pathId = `path_${fromId}_to_${toId}`;

    paths[pathId] = {
      id: pathId,
      kind: "path",
      zIndex: 5,
      semanticRole: "connector.sync",
      fieldId,
      curveType: "arc",
      start: { targetIds: [`reg_node_${fromId}`] },
      end: { targetIds: [`reg_node_${toId}`] },
      startMarker: "none",
      endMarker: "arrow_filled",
      meta: { sourceMacro: "ring", from: fromId, to: toId },
    };

    if (node.edgeLabel) {
      const edgeGlyphId = `glyph_edge_${fromId}_${toId}`;
      glyphs[edgeGlyphId] = {
        id: edgeGlyphId,
        kind: "glyph",
        zIndex: 13,
        semanticRole: "glyph.label.edge",
        fieldId,
        content: { contentType: "text", text: node.edgeLabel, align: "center" },
      };
      constraints.push({
        id: `cst_anchor_edge_${fromId}_${toId}`,
        type: "anchor",
        entityId: edgeGlyphId,
        targetId: pathId,
        position: 0.5,
      });
    }
  });

  // Angular ring ordering: evenly spaced stage cards starting at `startAngleDeg`.
  constraints.push({
    id: "cst_distribute_ring",
    type: "distribute",
    entityIds: input.nodes.map((n) => `reg_node_${n.id}`),
    axis: "angular",
    monotonic: true,
    gapToken,
    spacingMode: input.spacingMode ?? "equal-gap",
  });

  // --- Satellites (outer zones with angle-driven arcs into attached nodes) ---
  const seenSatelliteIds = new Set<string>();
  const satStepDeg = (360 * dirSign) / Math.max(1, satellites.length);

  satellites.forEach((sat, index) => {
    const satId = assertValidMacroId(sat.id, "satellite");
    if (seenSatelliteIds.has(satId) || seenNodeIds.has(satId)) {
      throw new Error(`[UDSG RingMacro] Duplicate id "${satId}".`);
    }
    seenSatelliteIds.add(satId);

    const satRegionId = `reg_sat_${satId}`;
    const satGlyphId = `glyph_sat_${satId}`;
    const angularTrackId = `ang_sat_${satId}`;
    const bandStart = startAngleDeg + index * satStepDeg;
    const angleDeg = sat.angleDeg ?? bandStart;

    // Size the dedicated angular band so its `center` lands exactly on `angleDeg`.
    const angularSize = 2 * normalizeDeg(angleDeg - bandStart);
    tracks.push({
      id: angularTrackId,
      index,
      axis: "angular",
      size: angularSize,
    });

    regions[satRegionId] = {
      id: satRegionId,
      kind: "region",
      zIndex: 10,
      semanticRole: sat.semanticRole ?? "entity.secondary",
      fieldId,
      definition: { mode: "parametric", shape: "rectangle" },
      clipChildren: false,
      ...(sat.tokenOverrides ? { tokenOverrides: { ...sat.tokenOverrides } } : {}),
      meta: { ...(sat.meta ?? {}), sourceMacro: "ring", role: "satellite", satelliteId: satId },
    };

    glyphs[satGlyphId] = {
      id: satGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId,
      content: {
        contentType: "text",
        text: assertStringLabel(sat.label, `satellite "${satId}"`),
        align: "center",
        ...(sat.maxLabelWidth !== undefined ? { maxWidth: sat.maxLabelWidth } : {}),
      },
    };

    constraints.push({
      id: `cst_contain_sat_${satId}`,
      type: "contain",
      parentRegionId: satRegionId,
      childIds: [satGlyphId],
      layout: "stack_v",
      align: "center",
      paddingToken: "space.md",
    });
    constraints.push({
      id: `cst_track_sat_r_${satId}`,
      type: "track",
      entityId: satRegionId,
      fieldId,
      trackId: "rad_satellite",
      alignInTrack: "center",
    });
    constraints.push({
      id: `cst_track_sat_a_${satId}`,
      type: "track",
      entityId: satRegionId,
      fieldId,
      trackId: angularTrackId,
      alignInTrack: "center",
    });

    const satUnit = degToUnit(angleDeg);
    // The satellite's inner face points back toward the polar origin. Used only
    // as the `"arc"` default port (arcs bow outward from the polar origin).
    const arcStartPort = cardinalPortForDirection(-satUnit.x, -satUnit.y);

    for (const attachment of normalizeAttachments(sat.attachedTo)) {
      if (!seenNodeIds.has(attachment.node)) {
        throw new Error(
          `[UDSG RingMacro] Satellite "${satId}" attaches to unknown node "${attachment.node}".`
        );
      }
      const nodeId = attachment.node;
      const nodeAngle = nodeAngleById.get(nodeId) ?? startAngleDeg;
      const nodeUnit = degToUnit(nodeAngle);
      // The node's outer face points away from the polar origin, toward the satellite.
      const arcEndPort = cardinalPortForDirection(nodeUnit.x, nodeUnit.y);

      // Precedence: attachment > satellite > macro default.
      const curveType: PathCurveType =
        attachment.curveType ??
        sat.curveType ??
        input.satelliteCurveType ??
        "orthogonal";
      // Orthogonal (and other polyline) callouts default to `"auto"` so the
      // solver auto-picks the target face looking toward the source; `"arc"`
      // retains the legacy polar outward port unless explicitly overridden.
      //
      // Counter-clockwise rings are the exception: the target's own outgoing
      // ring arc sweeps across the toward-source face, so an auto (facing) port
      // crosses it. Entering the target's outer (radial) face keeps the callout
      // outside the ring and warning-free. Clockwise layout is unchanged.
      const outwardEndPort = cardinalPortForDirection(nodeUnit.x, nodeUnit.y);
      const defaultStartPort: SatellitePort =
        curveType === "arc" ? arcStartPort : "auto";
      const defaultEndPort: SatellitePort =
        curveType === "arc"
          ? arcEndPort
          : direction === "ccw"
            ? outwardEndPort
            : "auto";
      const resolvedStartPort: SatellitePort =
        attachment.startPort ??
        sat.startPort ??
        input.satelliteStartPort ??
        defaultStartPort;
      const resolvedEndPort: SatellitePort =
        attachment.endPort ??
        sat.endPort ??
        input.satelliteEndPort ??
        defaultEndPort;

      const pathId = `path_${satId}_to_${nodeId}`;
      paths[pathId] = {
        id: pathId,
        kind: "path",
        zIndex: 6,
        semanticRole: "connector.async",
        fieldId,
        curveType,
        start: {
          targetIds: [satRegionId],
          ...(resolvedStartPort !== "auto" ? { port: resolvedStartPort } : {}),
        },
        end: {
          targetIds: [`reg_node_${nodeId}`],
          ...(resolvedEndPort !== "auto" ? { port: resolvedEndPort } : {}),
        },
        startMarker: "none",
        endMarker: "arrow_open",
        meta: { sourceMacro: "ring", from: satId, to: nodeId, role: "satellite" },
      };

      if (attachment.label) {
        const edgeGlyphId = `glyph_edge_${satId}_to_${nodeId}`;
        glyphs[edgeGlyphId] = {
          id: edgeGlyphId,
          kind: "glyph",
          zIndex: 13,
          semanticRole: "glyph.label.edge",
          fieldId,
          content: {
            contentType: "text",
            text: attachment.label,
            align: "center",
          },
        };
        constraints.push({
          id: `cst_anchor_edge_${satId}_to_${nodeId}`,
          type: "anchor",
          entityId: edgeGlyphId,
          targetId: pathId,
          position: 0.5,
        });
      }
    }
  });

  return {
    version: "1.0.0",
    rootFieldId: fieldId,
    themeId: input.themeId ?? "blueprint-light",
    entities: { fields, regions, paths, glyphs },
    operators: { booleans: [], constraints },
  };
}
