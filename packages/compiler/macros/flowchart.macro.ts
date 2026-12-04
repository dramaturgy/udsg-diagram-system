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
// 1. FLOWCHART MACRO INPUT TYPES
// ============================================================================

export type FlowchartNodeShape =
  | "rectangle"
  | "circle"
  | "ellipse"
  | "diamond"
  | "hexagon"
  | "cylinder"
  | "trapezoid";

export interface FlowchartLane {
  id: string;
  label: string;
  size?: number | "auto";
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
}

export interface FlowchartGroup {
  id: string;
  label?: string;
  nodeIds: string[];
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
}

export interface FlowchartNode {
  id: string;
  label: string;
  shape?: FlowchartNodeShape;
  /** Trapezoid top-edge width ratio (default 0.6); `> 1` renders an inverted funnel. */
  topWidthRatio?: number;
  icon?: string;
  laneId?: string;
  semanticRole?: string;
  maxLabelWidth?: number;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface FlowchartEdge {
  id?: string;
  from: string;
  to: string;
  label?: string;
  kind?: "sync" | "async";
  curveType?: PathCurveType;
  fromPort?: PathEndpoint["port"];
  toPort?: PathEndpoint["port"];
  startMarker?: MarkerType;
  endMarker?: MarkerType;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface FlowchartMacroInput {
  macro: "flowchart";
  id?: string;
  themeId?: string;
  direction?: "TB" | "LR" | "BT" | "RL";
  lanes?: FlowchartLane[];
  groups?: FlowchartGroup[];
  nodes: FlowchartNode[];
  edges?: FlowchartEdge[];
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. HELPERS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function assertValidMacroId(rawId: unknown, context: string): EntityID {
  if (typeof rawId !== "string" || rawId.length === 0 || !ENTITY_ID_REGEX.test(rawId)) {
    throw new Error(
      `[UDSG FlowchartMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertStringLabel(rawLabel: unknown, context: string): string {
  if (typeof rawLabel !== "string") {
    throw new Error(
      `[UDSG FlowchartMacro] Invalid ${context} label (expected string, got ${typeof rawLabel}).`
    );
  }
  return rawLabel;
}

/**
 * Computes a cycle-safe forward edge filter using deterministic DFS so swimlane
 * monotonic `DistributeConstraint`s never contradict on feedback/retry loops.
 */
function selectAcyclicForwardEdges(
  nodeIds: readonly string[],
  edges: readonly FlowchartEdge[]
): FlowchartEdge[] {
  const adjacency = new Map<string, FlowchartEdge[]>();
  for (const id of nodeIds) {
    adjacency.set(id, []);
  }
  for (const edge of edges) {
    if (edge.from !== edge.to) {
      adjacency.get(edge.from)?.push(edge);
    }
  }

  const state = new Map<string, "visiting" | "visited">();
  const forwardEdges = new Set<FlowchartEdge>();

  const dfs = (nodeId: string): void => {
    state.set(nodeId, "visiting");
    for (const edge of adjacency.get(nodeId) ?? []) {
      const targetState = state.get(edge.to);
      if (targetState === "visiting") {
        // Back-edge closing a cycle -> omit from monotonic DistributeConstraint
        continue;
      }
      forwardEdges.add(edge);
      if (!targetState) {
        dfs(edge.to);
      }
    }
    state.set(nodeId, "visited");
  };

  for (const nodeId of nodeIds) {
    if (!state.has(nodeId)) {
      dfs(nodeId);
    }
  }

  return edges.filter((edge) => forwardEdges.has(edge));
}

// ============================================================================
// 3. FLOWCHART MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `FlowchartMacroInput` (topological graph or track-based
 * swimlanes) into atomic UDSG primitives and spatial constraints.
 */
export function compileFlowchartMacro(
  input: FlowchartMacroInput
): UniversalDiagramSceneGraph {
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new Error("[UDSG FlowchartMacro] Flowchart requires at least one node.");
  }
  if (input.edges !== undefined && !Array.isArray(input.edges)) {
    throw new Error("[UDSG FlowchartMacro] \"edges\" must be an array when provided.");
  }
  if (input.lanes !== undefined && !Array.isArray(input.lanes)) {
    throw new Error("[UDSG FlowchartMacro] \"lanes\" must be an array when provided.");
  }
  if (input.groups !== undefined && !Array.isArray(input.groups)) {
    throw new Error("[UDSG FlowchartMacro] \"groups\" must be an array when provided.");
  }

  const edges = input.edges ?? [];
  const hasLanes = Boolean(input.lanes && input.lanes.length > 0);
  const direction = input.direction ?? (hasLanes ? "LR" : "TB");
  const isHorizontalFlow = direction === "LR" || direction === "RL";
  const laneAxis: "x" | "y" = isHorizontalFlow ? "y" : "x";
  const flowAxis: "x" | "y" = isHorizontalFlow ? "x" : "y";

  const fields: Record<EntityID, Field> = {};
  const regions: Record<EntityID, Region> = {};
  const paths: Record<EntityID, Path> = {};
  const glyphs: Record<EntityID, Glyph> = {};
  const constraints: SpatialConstraint[] = [];

  const rootFieldId = "field_root";

  // 1. Validate lanes & build root Field
  const laneTrackMap = new Map<string, string>();
  const tracks: TrackDefinition[] = [];

  if (hasLanes && input.lanes) {
    const seenLaneIds = new Set<string>();
    input.lanes.forEach((lane, index) => {
      const laneId = assertValidMacroId(lane.id, "lane");
      if (seenLaneIds.has(laneId)) {
        throw new Error(`[UDSG FlowchartMacro] Duplicate lane id "${laneId}".`);
      }
      seenLaneIds.add(laneId);

      const trackId = `track_lane_${laneId}`;
      laneTrackMap.set(laneId, trackId);
      tracks.push({
        id: trackId,
        index,
        axis: laneAxis,
        size: lane.size ?? "auto",
      });

      const laneRegionId = `reg_lane_${laneId}`;
      const laneGlyphId = `glyph_lane_${laneId}`;

      regions[laneRegionId] = {
        id: laneRegionId,
        kind: "region",
        zIndex: 1,
        semanticRole: lane.semanticRole ?? "zone.lane",
        fieldId: rootFieldId,
        definition: {
          mode: "parametric",
          shape: "rectangle",
        },
        clipChildren: false,
        ...(lane.tokenOverrides ? { tokenOverrides: { ...lane.tokenOverrides } } : {}),
        meta: { sourceMacro: "flowchart", role: "swimlane", laneId },
      };

      glyphs[laneGlyphId] = {
        id: laneGlyphId,
        kind: "glyph",
        zIndex: 2,
        semanticRole: "glyph.label.node",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text: assertStringLabel(lane.label, `lane "${laneId}"`),
          align: "left",
        },
      };

      constraints.push(
        {
          id: `cst_track_lane_${laneId}`,
          type: "track",
          entityId: laneRegionId,
          fieldId: rootFieldId,
          trackId,
          alignInTrack: "stretch",
        },
        {
          id: `cst_anchor_lane_${laneId}`,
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
    mode: hasLanes ? "track" : "topological",
    direction,
    ...(hasLanes ? { tracks } : {}),
    collisionPolicy: "permeable",
    ...(input.meta ? { meta: { ...input.meta, sourceMacro: "flowchart" } } : { meta: { sourceMacro: "flowchart" } }),
  };

  // 2. Compile Nodes -> Region + Glyph (+ Icon) + ContainConstraint (+ TrackConstraint)
  const seenNodeIds = new Set<string>();
  const orderedNodeIds: string[] = [];

  for (const node of input.nodes) {
    const nodeId = assertValidMacroId(node.id, "node");
    if (seenNodeIds.has(nodeId)) {
      throw new Error(`[UDSG FlowchartMacro] Duplicate node id "${nodeId}".`);
    }
    seenNodeIds.add(nodeId);
    orderedNodeIds.push(nodeId);

    const regionId = `reg_${nodeId}`;
    const labelGlyphId = `glyph_${nodeId}`;
    const childIds: EntityID[] = [];

    regions[regionId] = {
      id: regionId,
      kind: "region",
      zIndex: 10,
      semanticRole: node.semanticRole ?? "entity.primary",
      fieldId: rootFieldId,
      definition: {
        mode: "parametric",
        shape: node.shape ?? "rectangle",
        ...(node.topWidthRatio !== undefined
          ? { topWidthRatio: node.topWidthRatio }
          : {}),
      },
      clipChildren: false,
      ...(node.tokenOverrides ? { tokenOverrides: { ...node.tokenOverrides } } : {}),
      meta: {
        ...(node.meta ?? {}),
        sourceMacro: "flowchart",
        nodeId,
      },
    };

    if (node.icon) {
      const iconGlyphId = `glyph_icon_${nodeId}`;
      glyphs[iconGlyphId] = {
        id: iconGlyphId,
        kind: "glyph",
        zIndex: 11,
        semanticRole: "glyph.icon.default",
        fieldId: rootFieldId,
        content: {
          contentType: "vector_icon",
          iconKey: node.icon,
          aspectRatio: 1,
        },
      };
      childIds.push(iconGlyphId);
    }

    glyphs[labelGlyphId] = {
      id: labelGlyphId,
      kind: "glyph",
      zIndex: 11,
      semanticRole: "glyph.label.node",
      fieldId: rootFieldId,
      content: {
        contentType: "text",
        text: assertStringLabel(node.label, `node "${nodeId}"`),
        align: "center",
        ...(node.maxLabelWidth !== undefined ? { maxWidth: node.maxLabelWidth } : {}),
      },
    };
    childIds.push(labelGlyphId);

    constraints.push({
      id: `cst_contain_${nodeId}`,
      type: "contain",
      parentRegionId: regionId,
      childIds,
      layout: node.icon ? "stack_h" : "stack_v",
      align: "center",
      paddingToken: "space.md",
      gapToken: "space.xs",
    });

    if (node.laneId !== undefined) {
      const trackId = laneTrackMap.get(node.laneId);
      if (!trackId) {
        throw new Error(
          `[UDSG FlowchartMacro] Node "${nodeId}" references unknown laneId "${node.laneId}".`
        );
      }
      constraints.push({
        id: `cst_track_node_${nodeId}`,
        type: "track",
        entityId: regionId,
        fieldId: rootFieldId,
        trackId,
        alignInTrack: "center",
      });
    } else if (hasLanes) {
      throw new Error(
        `[UDSG FlowchartMacro] Node "${nodeId}" must specify a laneId when swimlane lanes are defined.`
      );
    }
  }

  // 3. Compile optional Subgraph Groups -> Zone Region + Header Glyph + ContainConstraint
  if (input.groups) {
    const seenGroupIds = new Set<string>();
    for (const group of input.groups) {
      const groupId = assertValidMacroId(group.id, "group");
      if (seenGroupIds.has(groupId)) {
        throw new Error(`[UDSG FlowchartMacro] Duplicate group id "${groupId}".`);
      }
      seenGroupIds.add(groupId);

      if (!Array.isArray(group.nodeIds) || group.nodeIds.length === 0) {
        throw new Error(
          `[UDSG FlowchartMacro] Group "${groupId}" must include at least one nodeId.`
        );
      }

      const groupRegionId = `reg_group_${groupId}`;
      const groupChildren: EntityID[] = [];

      if (group.label) {
        const groupGlyphId = `glyph_group_${groupId}`;
        glyphs[groupGlyphId] = {
          id: groupGlyphId,
          kind: "glyph",
          zIndex: 3,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: {
            contentType: "text",
            text: group.label,
            align: "left",
          },
        };
        groupChildren.push(groupGlyphId);
      }

      for (const memberNodeId of group.nodeIds) {
        if (!seenNodeIds.has(memberNodeId)) {
          throw new Error(
            `[UDSG FlowchartMacro] Group "${groupId}" references unknown nodeId "${memberNodeId}".`
          );
        }
        groupChildren.push(`reg_${memberNodeId}`);
      }

      regions[groupRegionId] = {
        id: groupRegionId,
        kind: "region",
        zIndex: 2,
        semanticRole: group.semanticRole ?? "zone.boundary",
        fieldId: rootFieldId,
        definition: {
          mode: "parametric",
          shape: "rectangle",
        },
        clipChildren: false,
        ...(group.tokenOverrides ? { tokenOverrides: { ...group.tokenOverrides } } : {}),
        meta: { sourceMacro: "flowchart", role: "group", groupId },
      };

      constraints.push({
        id: `cst_contain_group_${groupId}`,
        type: "contain",
        parentRegionId: groupRegionId,
        childIds: groupChildren,
        layout: "free",
        align: "start",
        paddingToken: "space.lg",
        gapToken: "space.md",
      });
    }
  }

  // 4. Compile Edges -> Path (+ Edge Label Glyph + AnchorConstraint)
  const usedEdgeIds = new Set<string>();
  edges.forEach((edge, idx) => {
    const fromId = assertValidMacroId(edge.from, "edge.from");
    const toId = assertValidMacroId(edge.to, "edge.to");
    if (edge.kind !== undefined && edge.kind !== "sync" && edge.kind !== "async") {
      throw new Error(
        `[UDSG FlowchartMacro] Edge #${idx} has invalid kind "${String(edge.kind)}" (expected "sync" or "async").`
      );
    }

    if (!seenNodeIds.has(fromId)) {
      throw new Error(
        `[UDSG FlowchartMacro] Edge #${idx} references unknown source node "${fromId}".`
      );
    }
    if (!seenNodeIds.has(toId)) {
      throw new Error(
        `[UDSG FlowchartMacro] Edge #${idx} references unknown target node "${toId}".`
      );
    }

    let edgeId: string;
    if (edge.id) {
      edgeId = assertValidMacroId(edge.id, "edge");
      if (usedEdgeIds.has(edgeId)) {
        throw new Error(`[UDSG FlowchartMacro] Duplicate edge id "${edgeId}".`);
      }
    } else {
      const candidate = `${fromId}_to_${toId}`;
      edgeId = usedEdgeIds.has(candidate) ? `${candidate}_${idx}` : candidate;
    }
    usedEdgeIds.add(edgeId);

    const pathId = `path_${edgeId}`;
    const isAsync = edge.kind === "async";

    paths[pathId] = {
      id: pathId,
      kind: "path",
      zIndex: 5,
      semanticRole:
        edge.semanticRole ?? (isAsync ? "connector.async" : "connector.sync"),
      fieldId: rootFieldId,
      curveType: edge.curveType ?? "orthogonal",
      start: {
        targetIds: [`reg_${fromId}`],
        ...(edge.fromPort ? { port: edge.fromPort } : {}),
      },
      end: {
        targetIds: [`reg_${toId}`],
        ...(edge.toPort ? { port: edge.toPort } : {}),
      },
      startMarker: edge.startMarker ?? "none",
      endMarker: edge.endMarker ?? (isAsync ? "arrow_open" : "arrow_filled"),
      ...(edge.tokenOverrides ? { tokenOverrides: { ...edge.tokenOverrides } } : {}),
      meta: {
        ...(edge.meta ?? {}),
        sourceMacro: "flowchart",
        from: fromId,
        to: toId,
      },
    };

    if (edge.label) {
      const edgeGlyphId = `glyph_edge_${edgeId}`;
      glyphs[edgeGlyphId] = {
        id: edgeGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.edge",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text: edge.label,
          align: "center",
        },
      };

      constraints.push({
        id: `cst_anchor_edge_${edgeId}`,
        type: "anchor",
        entityId: edgeGlyphId,
        targetId: pathId,
        position: 0.5,
      });
    }
  });

  // 5. Swimlane primary-axis monotonic ordering via DistributeConstraints
  if (hasLanes) {
    const forwardEdges = selectAcyclicForwardEdges(orderedNodeIds, edges);
    forwardEdges.forEach((edge, idx) => {
      const orderedPair: [EntityID, EntityID] =
        direction === "BT" || direction === "RL"
          ? [`reg_${edge.to}`, `reg_${edge.from}`]
          : [`reg_${edge.from}`, `reg_${edge.to}`];

      constraints.push({
        id: `cst_distribute_flow_${idx}`,
        type: "distribute",
        entityIds: orderedPair,
        axis: flowAxis,
        monotonic: true,
        gapToken: "space.xl",
      });
    });
  }

  return {
    version: "1.0.0",
    rootFieldId,
    themeId: input.themeId ?? "blueprint-light",
    entities: {
      fields,
      regions,
      paths,
      glyphs,
    },
    operators: {
      booleans: [],
      constraints,
    },
  };
}
