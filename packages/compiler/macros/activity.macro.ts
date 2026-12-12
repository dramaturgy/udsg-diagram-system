import type {
  EntityID,
  Field,
  Glyph,
  MarkerType,
  Path,
  PathCurveType,
  PathEndpoint,
  Region,
  SpatialConstraint,
  TrackDefinition,
  UniversalDiagramSceneGraph,
} from "@udsg/schema";

// ============================================================================
// 1. ACTIVITY MACRO INPUT TYPES
// ============================================================================

export type ActivityDirection = "TB" | "LR" | "BT" | "RL";

export type ActivityNodeKind =
  | "initial"
  | "action"
  | "decision"
  | "merge"
  | "fork"
  | "join"
  | "final"
  | "finalFlow"
  | "ref";

/** A swimlane partition (UML activity partition); rendered as a `zone.lane` band. */
export interface ActivityPartition {
  id: string;
  label: string;
  size?: number | "auto";
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
}

export interface ActivityNode {
  id: string;
  kind: ActivityNodeKind;
  /** Node label; optional for pseudostates (bars / unlabeled decisions / initial / final). */
  label?: string;
  /** Referenced diagram name — required for `kind: "ref"`, forbidden on every other kind. */
  ref?: string;
  /** Owning partition id (required on every node when `partitions` are declared). */
  partitionId?: string;
  /**
   * Optional swimlane column index (all-or-none across nodes, requires `partitions`).
   * Nodes sharing a `column` are grouped under an `AlignConstraint` (flow axis,
   * `mode: "center"`) and ordered columns are spaced by one monotonic
   * `DistributeConstraint` instead of per-flow chaining.
   */
  column?: number;
  semanticRole?: string;
  maxLabelWidth?: number;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface ActivityFlow {
  /** Optional id; defaults to `<from>_to_<to>` (+ `_<idx>` on collision). */
  id?: string;
  from: string;
  to: string;
  label?: string;
  kind?: "sync" | "async";
  fromPort?: PathEndpoint["port"];
  toPort?: PathEndpoint["port"];
  curveType?: PathCurveType;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface ActivityMacroInput {
  macro: "activity";
  id?: string;
  themeId?: string;
  /**
   * Flow direction. Defaults to `"LR"` when `partitions` are present (partitioned
   * activities read left-to-right), else `"TB"` — mirroring `flowchart.macro.ts`.
   */
  direction?: ActivityDirection;
  partitions?: ActivityPartition[];
  nodes: ActivityNode[];
  flows?: ActivityFlow[];
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. PRESETS & HELPERS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const NEUTRAL_900 = "{primitives.color.neutral.900}";
const NEUTRAL_0 = "{primitives.color.neutral.0}";
const RADIUS_LG = "{primitives.radius.lg}";

const DIRECTIONS: ReadonlySet<string> = new Set(["TB", "LR", "BT", "RL"]);

const NODE_KINDS: ReadonlySet<string> = new Set([
  "initial",
  "action",
  "decision",
  "merge",
  "fork",
  "join",
  "final",
  "finalFlow",
  "ref",
]);

/** Ink fill + stroke for the solid UML pseudostates / bars (theme-safe on dark themes). */
const INK_OVERRIDES: Record<string, string> = {
  fill: NEUTRAL_900,
  stroke: NEUTRAL_900,
};

/** Intrinsic diameter of the `initial` filled pseudostate (px). */
const INITIAL_DIAMETER = 20;
/** 1:1 diamond side for an unlabeled `decision` / `merge` (px). */
const UNLABELED_DIAMOND_SIZE = 40;
/** Intrinsic diameter of the `final` stop ring (px). */
const FINAL_DIAMETER = 22;
/** Size of the `final` centered ink dot icon (px). */
const FINAL_DOT_SIZE = 12;
/** Intrinsic diameter of the `finalFlow` (abort) ring (px). */
const FINAL_FLOW_DIAMETER = 22;
/** Size of the `finalFlow` centered `cross` icon (px). */
const FINAL_FLOW_ICON_SIZE = 18;
/** Cross-axis thickness token for a `fork` / `join` synchronization bar. */
const BAR_THICKNESS_TOKEN = "space.sm";

function assertValidMacroId(rawId: unknown, context: string): EntityID {
  if (
    typeof rawId !== "string" ||
    rawId.length === 0 ||
    !ENTITY_ID_REGEX.test(rawId)
  ) {
    throw new Error(
      `[UDSG ActivityMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertStringLabel(rawLabel: unknown, context: string): string {
  if (typeof rawLabel !== "string") {
    throw new Error(
      `[UDSG ActivityMacro] Invalid ${context} label (expected string, got ${typeof rawLabel}).`
    );
  }
  return rawLabel;
}

/**
 * Computes a cycle-safe forward flow filter using deterministic DFS so swimlane
 * monotonic `DistributeConstraint`s never contradict on feedback/retry loops.
 */
function selectAcyclicForwardFlows(
  nodeIds: readonly string[],
  flows: readonly ActivityFlow[]
): ActivityFlow[] {
  const adjacency = new Map<string, ActivityFlow[]>();
  for (const id of nodeIds) {
    adjacency.set(id, []);
  }
  for (const flow of flows) {
    if (flow.from !== flow.to) {
      adjacency.get(flow.from)?.push(flow);
    }
  }

  const state = new Map<string, "visiting" | "visited">();
  const forwardFlows = new Set<ActivityFlow>();

  const dfs = (nodeId: string): void => {
    state.set(nodeId, "visiting");
    for (const flow of adjacency.get(nodeId) ?? []) {
      const targetState = state.get(flow.to);
      if (targetState === "visiting") {
        continue;
      }
      forwardFlows.add(flow);
      if (!targetState) {
        dfs(flow.to);
      }
    }
    state.set(nodeId, "visited");
  };

  for (const nodeId of nodeIds) {
    if (!state.has(nodeId)) {
      dfs(nodeId);
    }
  }

  return flows.filter((flow) => forwardFlows.has(flow));
}

/**
 * Deterministic relative label-extent proxy used to elect each swimlane column's
 * representative node (`entityIds[0]`) so heterogeneous labels keep clearance
 * inside the single ordered column `DistributeConstraint`.
 */
function estimateNodeLabelExtent(node: ActivityNode): number {
  const text = node.label ?? node.ref ?? "";
  const maxLineLength = text
    .split("\n")
    .reduce((max, line) => Math.max(max, line.length), 0);
  const estimated = maxLineLength * 8;
  return node.maxLabelWidth !== undefined
    ? Math.min(estimated, node.maxLabelWidth)
    : estimated;
}

// ============================================================================
// 3. ACTIVITY MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `ActivityMacroInput` (UML activity / interaction-overview
 * diagrams) into atomic UDSG primitives:
 *
 * - Root `topological` `field_root` (or `track` when `partitions` are declared,
 *   mirroring `flowchart` swimlanes with `zone.lane` bands).
 * - `initial` / `finalFlow` → ink / `cross`-adorned `circle` pseudostates;
 *   `final` → a compact stop ring with a centered ink `dot` Glyph.
 * - `action` → rounded rectangle (`cornerRadius: radius.lg`); `decision` / `merge`
 *   → `diamond` (1:1 `{ 40, 40 }` when unlabeled); `fork` / `join` → thin `derived`
 *   bars spanning their branch Regions (`spanMode: "span"`, vertical in `LR`/`RL`).
 * - `ref` → an opaque `zone.frame` container with a top-left `cut_corner` `ref` tab
 *   (`OffsetConstraint` + `EncloseConstraint`, the Interaction Overview node).
 * - `flows` → `connector.sync` orthogonal `Path`s (`arrow_filled`) with anchored
 *   guard labels.
 */
export function compileActivityMacro(
  input: ActivityMacroInput
): UniversalDiagramSceneGraph {
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new Error("[UDSG ActivityMacro] Activity requires at least one node.");
  }
  if (input.flows !== undefined && !Array.isArray(input.flows)) {
    throw new Error('[UDSG ActivityMacro] "flows" must be an array when provided.');
  }
  if (input.partitions !== undefined && !Array.isArray(input.partitions)) {
    throw new Error(
      '[UDSG ActivityMacro] "partitions" must be an array when provided.'
    );
  }

  const flows = input.flows ?? [];
  const hasPartitions = Boolean(input.partitions && input.partitions.length > 0);
  const direction = input.direction ?? (hasPartitions ? "LR" : "TB");
  if (!DIRECTIONS.has(direction)) {
    throw new Error(
      `[UDSG ActivityMacro] Invalid direction "${String(input.direction)}" (expected "TB", "LR", "BT", or "RL").`
    );
  }
  const isHorizontalFlow = direction === "LR" || direction === "RL";
  const laneAxis: "x" | "y" = isHorizontalFlow ? "y" : "x";
  const flowAxis: "x" | "y" = isHorizontalFlow ? "x" : "y";
  /** The bar's span axis is the cross axis (perpendicular to the flow). */
  const barSpanAxis: "x" | "y" = isHorizontalFlow ? "y" : "x";

  const fields: Record<EntityID, Field> = {};
  const regions: Record<EntityID, Region> = {};
  const paths: Record<EntityID, Path> = {};
  const glyphs: Record<EntityID, Glyph> = {};
  const constraints: SpatialConstraint[] = [];

  const rootFieldId = "field_root";

  // --------------------------------------------------------------------------
  // 3a. Partitions → `zone.lane` bands + tracks (mirror flowchart swimlanes)
  // --------------------------------------------------------------------------
  const partitionTrackMap = new Map<string, string>();
  const tracks: TrackDefinition[] = [];

  if (hasPartitions && input.partitions) {
    const seenPartitionIds = new Set<string>();
    input.partitions.forEach((partition, index) => {
      const partitionId = assertValidMacroId(partition.id, "partition");
      if (seenPartitionIds.has(partitionId)) {
        throw new Error(
          `[UDSG ActivityMacro] Duplicate partition id "${partitionId}".`
        );
      }
      seenPartitionIds.add(partitionId);

      const trackId = `track_lane_${partitionId}`;
      partitionTrackMap.set(partitionId, trackId);
      tracks.push({
        id: trackId,
        index,
        axis: laneAxis,
        size: partition.size ?? "auto",
      });

      const laneRegionId = `reg_lane_${partitionId}`;
      const laneGlyphId = `glyph_lane_${partitionId}`;

      regions[laneRegionId] = {
        id: laneRegionId,
        kind: "region",
        zIndex: 1,
        semanticRole: partition.semanticRole ?? "zone.lane",
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        ...(partition.tokenOverrides
          ? { tokenOverrides: { ...partition.tokenOverrides } }
          : {}),
        meta: { sourceMacro: "activity", role: "partition", partitionId },
      };

      glyphs[laneGlyphId] = {
        id: laneGlyphId,
        kind: "glyph",
        zIndex: 2,
        semanticRole: "glyph.label.node",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text: assertStringLabel(partition.label, `partition "${partitionId}"`),
          align: "left",
        },
      };

      constraints.push(
        {
          id: `cst_track_lane_${partitionId}`,
          type: "track",
          entityId: laneRegionId,
          fieldId: rootFieldId,
          trackId,
          alignInTrack: "stretch",
        },
        {
          id: `cst_anchor_lane_${partitionId}`,
          type: "anchor",
          entityId: laneGlyphId,
          targetId: laneRegionId,
          position: laneAxis === "y" ? "left" : "top",
        }
      );
    });
  }

  fields[rootFieldId] = {
    id: rootFieldId,
    kind: "field",
    zIndex: 0,
    semanticRole: "canvas.root",
    parentRegionId: null,
    mode: hasPartitions ? "track" : "topological",
    direction,
    ...(hasPartitions ? { tracks } : {}),
    collisionPolicy: "permeable",
    ...(input.meta
      ? { meta: { ...input.meta, sourceMacro: "activity" } }
      : { meta: { sourceMacro: "activity" } }),
  };

  // --------------------------------------------------------------------------
  // 3b. Node registration & validation
  // --------------------------------------------------------------------------
  const nodeById = new Map<string, ActivityNode>();
  const regionIdByNode = new Map<string, string>();

  for (const node of input.nodes) {
    const nodeId = assertValidMacroId(node.id, "node");
    if (nodeById.has(nodeId)) {
      throw new Error(`[UDSG ActivityMacro] Duplicate node id "${nodeId}".`);
    }
    if (typeof node.kind !== "string" || !NODE_KINDS.has(node.kind)) {
      throw new Error(
        `[UDSG ActivityMacro] Node "${nodeId}" has invalid kind "${String(node.kind)}" (expected one of: ${[...NODE_KINDS].join(", ")}).`
      );
    }

    if (node.kind === "ref") {
      if (typeof node.ref !== "string" || node.ref.length === 0) {
        throw new Error(
          `[UDSG ActivityMacro] Node "${nodeId}" of kind "ref" requires a non-empty "ref" (referenced diagram name).`
        );
      }
    } else if (node.ref !== undefined) {
      throw new Error(
        `[UDSG ActivityMacro] Node "${nodeId}" has "ref" but its kind "${node.kind}" is not "ref" (only "ref" nodes carry a referenced diagram).`
      );
    }

    if (node.label !== undefined) {
      assertStringLabel(node.label, `node "${nodeId}"`);
    }

    nodeById.set(nodeId, node);
    regionIdByNode.set(nodeId, `reg_${node.kind}_${nodeId}`);
  }

  // Partition membership + column all-or-none.
  const usesColumns = input.nodes.some((node) => node.column !== undefined);
  if (usesColumns) {
    if (!hasPartitions) {
      throw new Error(
        '[UDSG ActivityMacro] "column" grouping requires activity "partitions".'
      );
    }
    for (const node of input.nodes) {
      if (node.column === undefined) {
        throw new Error(
          `[UDSG ActivityMacro] Node "${String(node.id)}" must specify "column" when any node uses column grouping.`
        );
      }
      if (!Number.isInteger(node.column) || node.column < 0) {
        throw new Error(
          `[UDSG ActivityMacro] Node "${String(node.id)}" has invalid "column" ${String(node.column)} (expected a non-negative integer).`
        );
      }
    }
  }

  if (hasPartitions) {
    for (const node of input.nodes) {
      if (node.partitionId === undefined) {
        throw new Error(
          `[UDSG ActivityMacro] Node "${node.id}" must specify a "partitionId" when partitions are declared.`
        );
      }
      if (!partitionTrackMap.has(node.partitionId)) {
        throw new Error(
          `[UDSG ActivityMacro] Node "${node.id}" references unknown partitionId "${node.partitionId}".`
        );
      }
    }
  } else {
    for (const node of input.nodes) {
      if (node.partitionId !== undefined) {
        throw new Error(
          `[UDSG ActivityMacro] Node "${node.id}" specifies "partitionId" but no "partitions" are declared.`
        );
      }
    }
  }

  // --------------------------------------------------------------------------
  // 3c. Flow registration & validation (needed for bar branch refs)
  // --------------------------------------------------------------------------
  const usedFlowIds = new Set<string>();
  interface ResolvedFlow {
    flow: ActivityFlow;
    flowId: string;
    fromId: string;
    toId: string;
  }
  const resolvedFlows: ResolvedFlow[] = [];

  flows.forEach((flow, idx) => {
    if (flow.kind !== undefined && flow.kind !== "sync" && flow.kind !== "async") {
      throw new Error(
        `[UDSG ActivityMacro] Flow #${idx} has invalid kind "${String(flow.kind)}" (expected "sync" or "async").`
      );
    }
    if (typeof flow.from !== "string" || !nodeById.has(flow.from)) {
      throw new Error(
        `[UDSG ActivityMacro] Flow #${idx} references unknown source "${String(flow.from)}".`
      );
    }
    if (typeof flow.to !== "string" || !nodeById.has(flow.to)) {
      throw new Error(
        `[UDSG ActivityMacro] Flow #${idx} references unknown target "${String(flow.to)}".`
      );
    }

    let flowId: string;
    if (flow.id !== undefined) {
      flowId = assertValidMacroId(flow.id, "flow");
      if (usedFlowIds.has(flowId)) {
        throw new Error(`[UDSG ActivityMacro] Duplicate flow id "${flowId}".`);
      }
    } else {
      const candidate = `${flow.from}_to_${flow.to}`;
      flowId = usedFlowIds.has(candidate) ? `${candidate}_${idx}` : candidate;
    }
    usedFlowIds.add(flowId);

    resolvedFlows.push({ flow, flowId, fromId: flow.from, toId: flow.to });
  });

  // Bar integrity: a `fork` / `join` bar must have >= 1 incoming AND >= 1 outgoing flow.
  for (const node of input.nodes) {
    if (node.kind !== "fork" && node.kind !== "join") continue;
    const incoming = resolvedFlows.filter(
      (rf) => rf.toId === node.id && rf.fromId !== node.id
    );
    const outgoing = resolvedFlows.filter(
      (rf) => rf.fromId === node.id && rf.toId !== node.id
    );
    if (incoming.length === 0 || outgoing.length === 0) {
      throw new Error(
        `[UDSG ActivityMacro] ${node.kind} bar "${node.id}" requires at least one incoming and one outgoing flow.`
      );
    }
  }

  // --------------------------------------------------------------------------
  // 3d. Nodes → Regions / Glyphs / Constraints
  // --------------------------------------------------------------------------
  for (const node of input.nodes) {
    const nodeId = node.id;
    const regionId = regionIdByNode.get(nodeId)!;
    const labelText = node.label ?? node.ref ?? "";

    const baseMeta = {
      ...(node.meta ?? {}),
      sourceMacro: "activity",
      nodeId,
      kind: node.kind,
    };

    const pushLabelGlyph = (glyphId: string, text: string): void => {
      glyphs[glyphId] = {
        id: glyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.node",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text,
          align: "center",
          ...(node.maxLabelWidth !== undefined
            ? { maxWidth: node.maxLabelWidth }
            : {}),
        },
      };
    };

    const pushContain = (
      id: string,
      childIds: EntityID[],
      paddingToken: string
    ): void => {
      constraints.push({
        id,
        type: "contain",
        parentRegionId: regionId,
        childIds,
        layout: "stack_v",
        align: "center",
        paddingToken,
        gapToken: "space.xs",
      });
    };

    switch (node.kind) {
      case "initial": {
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId: rootFieldId,
          definition: {
            mode: "parametric",
            shape: "circle",
            width: INITIAL_DIAMETER,
            height: INITIAL_DIAMETER,
          },
          clipChildren: false,
          tokenOverrides: { ...INK_OVERRIDES, ...(node.tokenOverrides ?? {}) },
          meta: baseMeta,
        };
        break;
      }

      case "final": {
        const dotGlyphId = `glyph_${nodeId}`;
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId: rootFieldId,
          definition: {
            mode: "parametric",
            shape: "circle",
            width: FINAL_DIAMETER,
            height: FINAL_DIAMETER,
          },
          clipChildren: false,
          ...(node.tokenOverrides ? { tokenOverrides: { ...node.tokenOverrides } } : {}),
          meta: baseMeta,
        };
        // The inner dot is a centered icon Glyph (never a routing obstacle), so the
        // ring can stay compact with a natural gap — unlike a contained child
        // Region, which the solver inflates by 10px and would force a wide ring.
        glyphs[dotGlyphId] = {
          id: dotGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.icon.default",
          fieldId: rootFieldId,
          content: { contentType: "vector_icon", iconKey: "dot", aspectRatio: 1 },
          tokenOverrides: {
            size: FINAL_DOT_SIZE,
            fill: NEUTRAL_900,
            stroke: NEUTRAL_900,
          },
          meta: { sourceMacro: "activity", role: "final_dot", nodeId },
        };
        constraints.push({
          id: `cst_anchor_${nodeId}`,
          type: "anchor",
          entityId: dotGlyphId,
          targetId: regionId,
          position: "center",
        });
        break;
      }

      case "finalFlow": {
        const iconGlyphId = `glyph_${nodeId}`;
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId: rootFieldId,
          definition: {
            mode: "parametric",
            shape: "circle",
            width: FINAL_FLOW_DIAMETER,
            height: FINAL_FLOW_DIAMETER,
          },
          clipChildren: false,
          ...(node.tokenOverrides ? { tokenOverrides: { ...node.tokenOverrides } } : {}),
          meta: baseMeta,
        };
        // Matches `final`'s compact ring: an explicit circle with a centered
        // `cross` icon Glyph (a contain would inflate the ring by `×√2`).
        glyphs[iconGlyphId] = {
          id: iconGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.icon.default",
          fieldId: rootFieldId,
          content: { contentType: "vector_icon", iconKey: "cross", aspectRatio: 1 },
          tokenOverrides: { size: FINAL_FLOW_ICON_SIZE },
          meta: { sourceMacro: "activity", role: "final_flow_icon", nodeId },
        };
        constraints.push({
          id: `cst_anchor_${nodeId}`,
          type: "anchor",
          entityId: iconGlyphId,
          targetId: regionId,
          position: "center",
        });
        break;
      }

      case "action": {
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId: rootFieldId,
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
          tokenOverrides: {
            cornerRadius: RADIUS_LG,
            ...(node.tokenOverrides ?? {}),
          },
          meta: baseMeta,
        };
        if (labelText.length > 0) {
          const labelGlyphId = `glyph_${nodeId}`;
          pushLabelGlyph(labelGlyphId, labelText);
          pushContain(`cst_contain_${nodeId}`, [labelGlyphId], "space.md");
        }
        break;
      }

      case "decision":
      case "merge": {
        if (labelText.length > 0) {
          regions[regionId] = {
            id: regionId,
            kind: "region",
            zIndex: 10,
            semanticRole: node.semanticRole ?? "entity.primary",
            fieldId: rootFieldId,
            definition: { mode: "parametric", shape: "diamond" },
            clipChildren: false,
            ...(node.tokenOverrides
              ? { tokenOverrides: { ...node.tokenOverrides } }
              : {}),
            meta: baseMeta,
          };
          const labelGlyphId = `glyph_${nodeId}`;
          pushLabelGlyph(labelGlyphId, labelText);
          pushContain(`cst_contain_${nodeId}`, [labelGlyphId], "space.sm");
        } else {
          regions[regionId] = {
            id: regionId,
            kind: "region",
            zIndex: 10,
            semanticRole: node.semanticRole ?? "entity.primary",
            fieldId: rootFieldId,
            definition: {
              mode: "parametric",
              shape: "diamond",
              width: UNLABELED_DIAMOND_SIZE,
              height: UNLABELED_DIAMOND_SIZE,
            },
            clipChildren: false,
            ...(node.tokenOverrides
              ? { tokenOverrides: { ...node.tokenOverrides } }
              : {}),
            meta: baseMeta,
          };
        }
        break;
      }

      case "fork":
      case "join": {
        // Branch refs: a `fork` spans its outgoing branches; a `join` spans its
        // incoming branches (Finding 1). First/last in declaration order.
        const branchIds =
          node.kind === "fork"
            ? resolvedFlows
                .filter((rf) => rf.fromId === nodeId && rf.toId !== nodeId)
                .map((rf) => rf.toId)
            : resolvedFlows
                .filter((rf) => rf.toId === nodeId && rf.fromId !== nodeId)
                .map((rf) => rf.fromId);
        const startBranch = branchIds[0]!;
        const endBranch = branchIds[branchIds.length - 1]!;
        const intervalId = `cst_interval_${nodeId}`;

        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId: rootFieldId,
          definition: { mode: "derived", sourceOperatorId: intervalId },
          clipChildren: false,
          tokenOverrides: { ...INK_OVERRIDES, ...(node.tokenOverrides ?? {}) },
          meta: baseMeta,
        };

        constraints.push({
          id: intervalId,
          type: "interval",
          targetRegionId: regionId,
          axis: barSpanAxis,
          startRefId: regionIdByNode.get(startBranch)!,
          endRefId: regionIdByNode.get(endBranch)!,
          thickness: BAR_THICKNESS_TOKEN,
          spanMode: "span",
        });
        break;
      }

      case "ref": {
        const bodyGlyphId = `glyph_${nodeId}`;
        const tabRegionId = `reg_ref_tab_${nodeId}`;
        const tabGlyphId = `glyph_ref_tab_${nodeId}`;

        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 3,
          semanticRole: node.semanticRole ?? "zone.frame",
          fieldId: rootFieldId,
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
          tokenOverrides: {
            fill: NEUTRAL_0,
            fillOpacity: 1,
            ...(node.tokenOverrides ?? {}),
          },
          meta: { ...baseMeta, role: "ref_frame" },
        };

        pushLabelGlyph(bodyGlyphId, labelText);
        // The wider `space.xl` padding clears the ~21px top-left `ref` tab.
        pushContain(`cst_contain_${nodeId}`, [bodyGlyphId], "space.xl");

        regions[tabRegionId] = {
          id: tabRegionId,
          kind: "region",
          zIndex: 4,
          semanticRole: "entity.secondary",
          fieldId: rootFieldId,
          definition: {
            mode: "parametric",
            shape: "cut_corner",
            cutRatio: 0.4,
            cutCorner: "bottom-right",
          },
          clipChildren: false,
          meta: { sourceMacro: "activity", role: "ref_tab", nodeId },
        };
        glyphs[tabGlyphId] = {
          id: tabGlyphId,
          kind: "glyph",
          zIndex: 4,
          semanticRole: "glyph.label.edge",
          fieldId: rootFieldId,
          content: { contentType: "text", text: "ref", align: "center" },
          meta: { sourceMacro: "activity", role: "ref_tab_label", nodeId },
        };
        constraints.push(
          {
            id: `cst_contain_ref_tab_${nodeId}`,
            type: "contain",
            parentRegionId: tabRegionId,
            childIds: [tabGlyphId],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.xs",
          },
          {
            id: `cst_offset_ref_tab_${nodeId}`,
            type: "offset",
            entityId: tabRegionId,
            referenceEntityId: regionId,
            delta: { dx: 0, dy: 0 },
          },
          {
            id: `cst_enclose_ref_tab_${nodeId}`,
            type: "enclose",
            entityId: tabRegionId,
            targetId: regionId,
            axis: "x",
          }
        );
        break;
      }
    }

    if (node.partitionId !== undefined) {
      constraints.push({
        id: `cst_track_node_${nodeId}`,
        type: "track",
        entityId: regionId,
        fieldId: rootFieldId,
        trackId: partitionTrackMap.get(node.partitionId)!,
        alignInTrack: "center",
      });
    }
  }

  // --------------------------------------------------------------------------
  // 3e. Flows → `connector.sync` `Path`s (+ anchored guard labels)
  // --------------------------------------------------------------------------
  for (const { flow, flowId, fromId, toId } of resolvedFlows) {
    const isAsync = flow.kind === "async";
    const pathId = `path_${flowId}`;
    const startMarker: MarkerType = "none";
    const endMarker: MarkerType = isAsync ? "arrow_open" : "arrow_filled";

    paths[pathId] = {
      id: pathId,
      kind: "path",
      zIndex: 5,
      semanticRole: flow.semanticRole ?? (isAsync ? "connector.async" : "connector.sync"),
      fieldId: rootFieldId,
      curveType: flow.curveType ?? "orthogonal",
      start: {
        targetIds: [regionIdByNode.get(fromId)!],
        ...(flow.fromPort !== undefined ? { port: flow.fromPort } : {}),
      },
      end: {
        targetIds: [regionIdByNode.get(toId)!],
        ...(flow.toPort !== undefined ? { port: flow.toPort } : {}),
      },
      startMarker,
      endMarker,
      ...(flow.tokenOverrides ? { tokenOverrides: { ...flow.tokenOverrides } } : {}),
      meta: {
        ...(flow.meta ?? {}),
        sourceMacro: "activity",
        flowId,
        from: fromId,
        to: toId,
      },
    };

    if (flow.label) {
      const edgeGlyphId = `glyph_edge_${flowId}`;
      glyphs[edgeGlyphId] = {
        id: edgeGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.edge",
        fieldId: rootFieldId,
        content: { contentType: "text", text: flow.label, align: "center" },
      };
      constraints.push({
        id: `cst_anchor_edge_${flowId}`,
        type: "anchor",
        entityId: edgeGlyphId,
        targetId: pathId,
        position: 0.5,
      });
    }
  }

  // --------------------------------------------------------------------------
  // 3f. Partitioned primary-axis ordering (columns or per-flow monotonic spread)
  // --------------------------------------------------------------------------
  if (hasPartitions) {
    if (usesColumns) {
      const columnNodes = new Map<number, ActivityNode[]>();
      for (const node of input.nodes) {
        const column = node.column!;
        const list = columnNodes.get(column) ?? [];
        list.push(node);
        columnNodes.set(column, list);
      }

      const orderedColumns = [...columnNodes.keys()].sort((a, b) => a - b);
      const columnRepByIndex = new Map<number, EntityID>();

      for (const column of orderedColumns) {
        const members = columnNodes.get(column)!;
        const orderedMembers = [...members].sort(
          (a, b) =>
            estimateNodeLabelExtent(b) - estimateNodeLabelExtent(a) ||
            a.id.localeCompare(b.id)
        );
        const memberRegionIds = orderedMembers.map(
          (m) => regionIdByNode.get(m.id)!
        );
        columnRepByIndex.set(column, memberRegionIds[0]!);

        if (memberRegionIds.length >= 2) {
          constraints.push({
            id: `cst_align_column_${column}`,
            type: "align",
            entityIds: memberRegionIds,
            axis: flowAxis,
            mode: "center",
          });
        }
      }

      const columnReps = orderedColumns.map((column) =>
        columnRepByIndex.get(column)!
      );
      const flowOrderedReps =
        direction === "BT" || direction === "RL"
          ? [...columnReps].reverse()
          : columnReps;

      constraints.push({
        id: "cst_distribute_columns",
        type: "distribute",
        entityIds: flowOrderedReps,
        axis: flowAxis,
        monotonic: true,
        gapToken: "space.xxl",
      });
    } else {
      const orderedNodeIds = input.nodes.map((n) => n.id);
      const forwardFlows = selectAcyclicForwardFlows(orderedNodeIds, flows);
      forwardFlows.forEach((flow, idx) => {
        const orderedPair: [EntityID, EntityID] =
          direction === "BT" || direction === "RL"
            ? [regionIdByNode.get(flow.to)!, regionIdByNode.get(flow.from)!]
            : [regionIdByNode.get(flow.from)!, regionIdByNode.get(flow.to)!];

        constraints.push({
          id: `cst_distribute_flow_${idx}`,
          type: "distribute",
          entityIds: orderedPair,
          axis: flowAxis,
          monotonic: true,
          gapToken: "space.xxl",
        });
      });
    }
  }

  return {
    version: "1.0.0",
    rootFieldId,
    themeId: input.themeId ?? "blueprint-light",
    entities: { fields, regions, paths, glyphs },
    operators: { booleans: [], constraints },
  };
}
