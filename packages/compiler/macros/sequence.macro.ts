import type {
  EntityID,
  Field,
  Glyph,
  Path,
  Region,
  SpatialConstraint,
  TrackDefinition,
  UniversalDiagramSceneGraph,
} from "@udsg/schema";

// ============================================================================
// 1. UML SEQUENCE MACRO INPUT TYPES
// ============================================================================

export interface SequenceParticipant {
  id: string;
  label: string;
  shape?: "rectangle" | "circle" | "ellipse" | "cylinder" | "hexagon";
  icon?: string;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface SequenceMessage {
  id: string;
  from: string;
  to: string;
  label: string;
  kind?: "sync" | "async" | "return";
  /** Opens a new activation bar on `to` starting at this message */
  activate?: boolean;
  /** Closes the innermost active activation bar on `from` at this message */
  deactivate?: boolean;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface SequenceActivation {
  id?: string;
  participant: string;
  startMessageId: string;
  endMessageId: string;
  /** Optional explicit parent activation ID for self-calls / nested activations */
  parentActivationId?: string;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
}

export interface SequenceMacroInput {
  macro: "sequence";
  id?: string;
  themeId?: string;
  participants: SequenceParticipant[];
  messages: SequenceMessage[];
  /** Optional explicit activation spans (in addition to inline `activate`/`deactivate`) */
  activations?: SequenceActivation[];
  /** Horizontal pixel shift for nested self-call activation bars (default: 8) */
  selfCallOffsetX?: number;
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. INTERNAL ACTIVATION RESOLUTION MODEL
// ============================================================================

interface ResolvedActivation {
  id: string;
  regionId: EntityID;
  intervalConstraintId: EntityID;
  participantId: string;
  startMsgIndex: number;
  /** Message index where closed, or `messages.length` if open until lifeline end */
  endMsgIndex: number;
  startRefId: EntityID;
  endRefId: EntityID;
  parentActivationId: string | null;
  nestingDepth: number;
  isSelfCall: boolean;
  zIndex: number;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
}

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const BASE_ACTIVATION_Z_INDEX = 6;
const DEFAULT_SELF_CALL_DX = 8;

function assertValidMacroId(rawId: unknown, context: string): EntityID {
  if (typeof rawId !== "string" || rawId.length === 0 || !ENTITY_ID_REGEX.test(rawId)) {
    throw new Error(
      `[UDSG SequenceMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertStringLabel(rawLabel: unknown, context: string): string {
  if (typeof rawLabel !== "string") {
    throw new Error(
      `[UDSG SequenceMacro] Invalid ${context} label (expected string, got ${typeof rawLabel}).`
    );
  }
  return rawLabel;
}

// ============================================================================
// 3. SEQUENCE MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `SequenceMacroInput` into a hybrid UDSG scene graph
 * strictly following `docs/architecture-note.md` §3:
 *
 * - Hybrid `Field`: `track` X-axis (participants) + monotonic `Y`-axis (time).
 * - Header: `Region` + `Glyph` pinned to `Y = 0` (`track_header`) on `Track X`.
 * - Lifeline Stem: Dashed vertical `Path` (`connector.lifeline`) anchored to header bottom.
 * - Activation Bar: Narrow `derived` `Region` centered on stem via `TrackConstraint` and
 *   Y-bounded by an `IntervalConstraint` between call and return message `Path`s.
 * - Messages: Horizontal `Path`s using ordered fallback `targetIds: [activationRegionId, lifelinePathId]`.
 * - Self-Calls: Child activation `Region` with an `OffsetConstraint` (`+Δx`) and `+1` `zIndex`.
 */
export function compileSequenceMacro(
  input: SequenceMacroInput
): UniversalDiagramSceneGraph {
  if (!Array.isArray(input.participants) || input.participants.length === 0) {
    throw new Error(
      "[UDSG SequenceMacro] Sequence diagram requires at least one participant."
    );
  }
  if (!Array.isArray(input.messages)) {
    throw new Error(
      "[UDSG SequenceMacro] Sequence diagram requires a \"messages\" array."
    );
  }
  if (input.activations !== undefined && !Array.isArray(input.activations)) {
    throw new Error(
      "[UDSG SequenceMacro] \"activations\" must be an array when provided."
    );
  }

  const selfCallDx = input.selfCallOffsetX ?? DEFAULT_SELF_CALL_DX;
  const rootFieldId = "field_root";
  const headerTrackId = "track_y_header";
  const footerTrackId = "track_y_footer";

  const fields: Record<EntityID, Field> = {};
  const regions: Record<EntityID, Region> = {};
  const paths: Record<EntityID, Path> = {};
  const glyphs: Record<EntityID, Glyph> = {};
  const constraints: SpatialConstraint[] = [];

  // 1. Validate participants & create X tracks + Y=0 header track + footer track
  const participantIds = new Set<string>();
  const orderedParticipants: string[] = [];
  const tracks: TrackDefinition[] = [];

  input.participants.forEach((participant, idx) => {
    const pid = assertValidMacroId(participant.id, "participant");
    if (participantIds.has(pid)) {
      throw new Error(
        `[UDSG SequenceMacro] Duplicate participant id "${pid}".`
      );
    }
    participantIds.add(pid);
    orderedParticipants.push(pid);

    const xTrackId = `track_p_${pid}`;
    tracks.push({
      id: xTrackId,
      index: idx,
      axis: "x",
      size: "auto",
    });

    const headerRegionId = `reg_part_${pid}`;
    const headerGlyphId = `glyph_part_${pid}`;
    const footerRegionId = `reg_lifeline_end_${pid}`;
    const lifelinePathId = `path_lifeline_${pid}`;
    const headerChildren: EntityID[] = [];

    regions[headerRegionId] = {
      id: headerRegionId,
      kind: "region",
      zIndex: 10,
      semanticRole: participant.semanticRole ?? "entity.primary",
      fieldId: rootFieldId,
      definition: {
        mode: "parametric",
        shape: participant.shape ?? "rectangle",
      },
      clipChildren: false,
      ...(participant.tokenOverrides
        ? { tokenOverrides: { ...participant.tokenOverrides } }
        : {}),
      meta: {
        ...(participant.meta ?? {}),
        sourceMacro: "sequence",
        role: "participant_header",
        participantId: pid,
      },
    };

    if (participant.icon) {
      const iconId = `glyph_icon_part_${pid}`;
      glyphs[iconId] = {
        id: iconId,
        kind: "glyph",
        zIndex: 11,
        semanticRole: "glyph.icon.default",
        fieldId: rootFieldId,
        content: {
          contentType: "vector_icon",
          iconKey: participant.icon,
          aspectRatio: 1,
        },
      };
      headerChildren.push(iconId);
    }

    glyphs[headerGlyphId] = {
      id: headerGlyphId,
      kind: "glyph",
      zIndex: 11,
      semanticRole: "glyph.label.node",
      fieldId: rootFieldId,
      content: {
        contentType: "text",
        text: assertStringLabel(participant.label, `participant "${pid}"`),
        align: "center",
      },
    };
    headerChildren.push(headerGlyphId);

    // Lifeline termination anchor at the bottom of the participant's X track
    regions[footerRegionId] = {
      id: footerRegionId,
      kind: "region",
      zIndex: 1,
      semanticRole: "connector.lifeline",
      fieldId: rootFieldId,
      definition: {
        mode: "parametric",
        shape: "rectangle",
        width: 0,
        height: 0,
      },
      clipChildren: false,
      tokenOverrides: {
        fillOpacity: 0,
        strokeWidth: 0,
      },
      meta: {
        sourceMacro: "sequence",
        role: "lifeline_end",
        participantId: pid,
      },
    };

    // Dashed vertical lifeline stem anchored to header bottom
    paths[lifelinePathId] = {
      id: lifelinePathId,
      kind: "path",
      zIndex: 2,
      semanticRole: "connector.lifeline",
      fieldId: rootFieldId,
      curveType: "linear",
      start: {
        targetIds: [headerRegionId],
        port: "bottom",
      },
      end: {
        targetIds: [footerRegionId],
        port: "top",
      },
      startMarker: "none",
      endMarker: "none",
      meta: {
        sourceMacro: "sequence",
        role: "lifeline",
        participantId: pid,
      },
    };

    constraints.push(
      {
        id: `cst_contain_part_${pid}`,
        type: "contain",
        parentRegionId: headerRegionId,
        childIds: headerChildren,
        layout: participant.icon ? "stack_h" : "stack_v",
        align: "center",
        paddingToken: "space.md",
        gapToken: "space.xs",
      },
      {
        id: `cst_track_x_part_${pid}`,
        type: "track",
        entityId: headerRegionId,
        fieldId: rootFieldId,
        trackId: xTrackId,
        alignInTrack: "center",
      },
      {
        id: `cst_track_y_part_${pid}`,
        type: "track",
        entityId: headerRegionId,
        fieldId: rootFieldId,
        trackId: headerTrackId,
        alignInTrack: "center",
      },
      {
        id: `cst_track_x_end_${pid}`,
        type: "track",
        entityId: footerRegionId,
        fieldId: rootFieldId,
        trackId: xTrackId,
        alignInTrack: "center",
      },
      {
        id: `cst_track_y_end_${pid}`,
        type: "track",
        entityId: footerRegionId,
        fieldId: rootFieldId,
        trackId: footerTrackId,
        alignInTrack: "center",
      }
    );
  });

  // Add Y = 0 header track and bottom footer track to hybrid Field
  tracks.push(
    { id: headerTrackId, index: 0, axis: "y", size: "auto" },
    { id: footerTrackId, index: 1, axis: "y", size: "auto" }
  );

  fields[rootFieldId] = {
    id: rootFieldId,
    kind: "field",
    zIndex: 0,
    semanticRole: "canvas.root",
    parentRegionId: null,
    mode: "track",
    direction: "TB",
    tracks,
    collisionPolicy: "permeable",
    ...(input.meta
      ? { meta: { ...input.meta, sourceMacro: "sequence" } }
      : { meta: { sourceMacro: "sequence" } }),
  };

  // 2. Validate messages & index message positions
  const messageIndexById = new Map<string, number>();
  input.messages.forEach((msg, idx) => {
    const mid = assertValidMacroId(msg.id, "message");
    if (messageIndexById.has(mid)) {
      throw new Error(`[UDSG SequenceMacro] Duplicate message id "${mid}".`);
    }
    if (!participantIds.has(msg.from)) {
      throw new Error(
        `[UDSG SequenceMacro] Message "${mid}" references unknown sender "${msg.from}".`
      );
    }
    if (!participantIds.has(msg.to)) {
      throw new Error(
        `[UDSG SequenceMacro] Message "${mid}" references unknown receiver "${msg.to}".`
      );
    }
    assertStringLabel(msg.label, `message "${mid}"`);
    if (
      msg.kind !== undefined &&
      msg.kind !== "sync" &&
      msg.kind !== "async" &&
      msg.kind !== "return"
    ) {
      throw new Error(
        `[UDSG SequenceMacro] Message "${mid}" has invalid kind "${String(msg.kind)}" (expected "sync", "async", or "return").`
      );
    }
    messageIndexById.set(mid, idx);
  });

  // 3. Resolve inline (`activate`/`deactivate`) and explicit (`activations[]`) activation bars
  const resolvedActivations: ResolvedActivation[] = [];
  const resolvedById = new Map<string, ResolvedActivation>();
  const usedActivationIds = new Set<string>();

  const allocateActivationId = (preferredId: string): string => {
    const clean = assertValidMacroId(preferredId, "activation");
    if (!usedActivationIds.has(clean)) {
      usedActivationIds.add(clean);
      return clean;
    }
    let suffix = 2;
    while (usedActivationIds.has(`${clean}_${suffix}`)) {
      suffix++;
    }
    const allocated = `${clean}_${suffix}`;
    usedActivationIds.add(allocated);
    return allocated;
  };

  // 3a. Inline message-driven activations (stack per participant)
  const openStacks = new Map<string, ResolvedActivation[]>();
  for (const pid of orderedParticipants) {
    openStacks.set(pid, []);
  }

  input.messages.forEach((msg, idx) => {
    // Notice: if a message has `deactivate: true`, it closes the active bar on `msg.from` AT step `idx`
    if (msg.deactivate) {
      const senderStack = openStacks.get(msg.from)!;
      const closing = senderStack.pop();
      if (closing) {
        closing.endMsgIndex = idx;
        closing.endRefId = `path_msg_${msg.id}`;
      }
    }

    if (msg.activate) {
      const receiverStack = openStacks.get(msg.to)!;
      const parentAct =
        receiverStack.length > 0 ? receiverStack[receiverStack.length - 1]! : null;
      const isSelfCall = msg.from === msg.to;
      const nestingDepth = parentAct
        ? parentAct.nestingDepth + 1
        : isSelfCall
          ? 1
          : 0;

      const actId = allocateActivationId(`${msg.to}_${msg.id}`);
      const regionId = `reg_act_${actId}`;
      const intervalConstraintId = `cst_interval_act_${actId}`;

      const act: ResolvedActivation = {
        id: actId,
        regionId,
        intervalConstraintId,
        participantId: msg.to,
        startMsgIndex: idx,
        endMsgIndex: input.messages.length,
        startRefId: `path_msg_${msg.id}`,
        endRefId: `reg_lifeline_end_${msg.to}`,
        parentActivationId: parentAct ? parentAct.id : null,
        nestingDepth,
        isSelfCall,
        zIndex: BASE_ACTIVATION_Z_INDEX + nestingDepth,
      };

      receiverStack.push(act);
      resolvedActivations.push(act);
      resolvedById.set(act.id, act);
    }
  });

  // 3b. Explicit `input.activations`
  if (input.activations) {
    // Sort by start index ascending, span descending so outer activations register before nested children
    const indexedExplicit = input.activations.map((act, rawIdx) => {
      if (!participantIds.has(act.participant)) {
        throw new Error(
          `[UDSG SequenceMacro] Activation references unknown participant "${act.participant}".`
        );
      }
      const startIdx = messageIndexById.get(act.startMessageId);
      if (startIdx === undefined) {
        throw new Error(
          `[UDSG SequenceMacro] Activation startMessageId "${act.startMessageId}" does not exist.`
        );
      }
      const endIdx = messageIndexById.get(act.endMessageId);
      if (endIdx === undefined) {
        throw new Error(
          `[UDSG SequenceMacro] Activation endMessageId "${act.endMessageId}" does not exist.`
        );
      }
      if (endIdx < startIdx) {
        throw new Error(
          `[UDSG SequenceMacro] Activation endMessageId "${act.endMessageId}" precedes startMessageId "${act.startMessageId}".`
        );
      }
      return { act, rawIdx, startIdx, endIdx };
    });

    indexedExplicit.sort(
      (a, b) => a.startIdx - b.startIdx || b.endIdx - a.endIdx || a.rawIdx - b.rawIdx
    );

    for (const { act, startIdx, endIdx } of indexedExplicit) {
      const actId = allocateActivationId(
        act.id ?? `${act.participant}_${act.startMessageId}`
      );
      const startMsg = input.messages[startIdx]!;
      const isSelfCall = startMsg.from === startMsg.to;

      let parentAct: ResolvedActivation | null = null;
      if (act.parentActivationId) {
        const explicitParent = resolvedById.get(act.parentActivationId);
        if (!explicitParent) {
          throw new Error(
            `[UDSG SequenceMacro] Activation "${actId}" references unknown parentActivationId "${act.parentActivationId}".`
          );
        }
        parentAct = explicitParent;
      } else {
        // Infer innermost enclosing activation on the same participant
        for (const candidate of resolvedActivations) {
          if (
            candidate.participantId === act.participant &&
            candidate.startMsgIndex <= startIdx &&
            candidate.endMsgIndex >= endIdx &&
            (candidate.startMsgIndex < startIdx || candidate.endMsgIndex > endIdx)
          ) {
            if (!parentAct || candidate.nestingDepth >= parentAct.nestingDepth) {
              parentAct = candidate;
            }
          }
        }
      }

      const nestingDepth = parentAct
        ? parentAct.nestingDepth + 1
        : isSelfCall
          ? 1
          : 0;

      const resolved: ResolvedActivation = {
        id: actId,
        regionId: `reg_act_${actId}`,
        intervalConstraintId: `cst_interval_act_${actId}`,
        participantId: act.participant,
        startMsgIndex: startIdx,
        endMsgIndex: endIdx,
        startRefId: `path_msg_${act.startMessageId}`,
        endRefId:
          endIdx === startIdx
            ? `reg_lifeline_end_${act.participant}`
            : `path_msg_${act.endMessageId}`,
        parentActivationId: parentAct ? parentAct.id : null,
        nestingDepth,
        isSelfCall,
        zIndex: BASE_ACTIVATION_Z_INDEX + nestingDepth,
        ...(act.semanticRole ? { semanticRole: act.semanticRole } : {}),
        ...(act.tokenOverrides ? { tokenOverrides: { ...act.tokenOverrides } } : {}),
      };

      resolvedActivations.push(resolved);
      resolvedById.set(resolved.id, resolved);
    }
  }

  // 4. Emit Activation Bar Regions + IntervalConstraints + Track/OffsetConstraints
  for (const act of resolvedActivations) {
    regions[act.regionId] = {
      id: act.regionId,
      kind: "region",
      zIndex: act.zIndex,
      semanticRole:
        act.semanticRole ??
        (act.nestingDepth > 0 ? "entity.accent" : "entity.secondary"),
      fieldId: rootFieldId,
      definition: {
        mode: "derived",
        sourceOperatorId: act.intervalConstraintId,
      },
      clipChildren: false,
      ...(act.tokenOverrides ? { tokenOverrides: { ...act.tokenOverrides } } : {}),
      meta: {
        sourceMacro: "sequence",
        role: "activation",
        participantId: act.participantId,
        nestingDepth: act.nestingDepth,
        isSelfCall: act.isSelfCall,
      },
    };

    constraints.push({
      id: act.intervalConstraintId,
      type: "interval",
      targetRegionId: act.regionId,
      axis: "y",
      startRefId: act.startRefId,
      endRefId: act.endRefId,
      thickness: "{primitives.space.sm}",
    });

    if (act.nestingDepth > 0 || act.isSelfCall) {
      // Self-call / nested activation: +Δx OffsetConstraint relative to parent activation (or stem)
      const parentRegionId = act.parentActivationId
        ? resolvedById.get(act.parentActivationId)!.regionId
        : `path_lifeline_${act.participantId}`;

      constraints.push({
        id: `cst_offset_act_${act.id}`,
        type: "offset",
        entityId: act.regionId,
        referenceEntityId: parentRegionId,
        delta: { dx: selfCallDx, dy: 0 },
      });
    } else {
      // Top-level activation: centered directly on the participant's X track stem
      constraints.push({
        id: `cst_track_act_${act.id}`,
        type: "track",
        entityId: act.regionId,
        fieldId: rootFieldId,
        trackId: `track_p_${act.participantId}`,
        alignInTrack: "center",
      });
    }
  }

  // Helper to find active activations on a participant at step `msgIdx`
  const getActiveStackAtStep = (
    participantId: string,
    msgIdx: number
  ): ResolvedActivation[] =>
    resolvedActivations
      .filter(
        (act) =>
          act.participantId === participantId &&
          act.startMsgIndex <= msgIdx &&
          msgIdx <= act.endMsgIndex
      )
      .sort((a, b) => a.nestingDepth - b.nestingDepth);

  // 5. Emit Messages -> Horizontal (or self-loop orthogonal) Paths with fallback targetIds
  const messagePathIds: EntityID[] = [];

  input.messages.forEach((msg, msgIdx) => {
    const pathId = `path_msg_${msg.id}`;
    const labelGlyphId = `glyph_msg_${msg.id}`;
    messagePathIds.push(pathId);

    const fromLifelineId = `path_lifeline_${msg.from}`;
    const toLifelineId = `path_lifeline_${msg.to}`;
    const isSelfCallMsg = msg.from === msg.to;
    const isAsyncOrReturn = msg.kind === "async" || msg.kind === "return";

    let startTargetIds: EntityID[];
    let endTargetIds: EntityID[];

    if (isSelfCallMsg) {
      const stack = getActiveStackAtStep(msg.from, msgIdx);
      const startedHere = stack.find((a) => a.startMsgIndex === msgIdx);
      const endedHere = stack.find((a) => a.endMsgIndex === msgIdx);

      if (startedHere) {
        // Call enters the newly opened child activation from its parent (or lifeline)
        const parentRegionId = startedHere.parentActivationId
          ? resolvedById.get(startedHere.parentActivationId)?.regionId
          : undefined;
        startTargetIds = parentRegionId
          ? [parentRegionId, fromLifelineId]
          : [fromLifelineId];
        endTargetIds = [startedHere.regionId, toLifelineId];
      } else if (endedHere && msg.kind === "return") {
        // Return leaves the closing child activation back to its parent (or lifeline)
        const parentRegionId = endedHere.parentActivationId
          ? resolvedById.get(endedHere.parentActivationId)?.regionId
          : undefined;
        startTargetIds = [endedHere.regionId, fromLifelineId];
        endTargetIds = parentRegionId
          ? [parentRegionId, toLifelineId]
          : [toLifelineId];
      } else {
        const innermost = stack[stack.length - 1];
        startTargetIds = innermost
          ? [innermost.regionId, fromLifelineId]
          : [fromLifelineId];
        endTargetIds = innermost
          ? [innermost.regionId, toLifelineId]
          : [toLifelineId];
      }
    } else {
      const fromStack = getActiveStackAtStep(msg.from, msgIdx);
      const toStack = getActiveStackAtStep(msg.to, msgIdx);
      const fromInnermost = fromStack[fromStack.length - 1];
      const toInnermost = toStack[toStack.length - 1];

      startTargetIds = fromInnermost
        ? [fromInnermost.regionId, fromLifelineId]
        : [fromLifelineId];
      endTargetIds = toInnermost
        ? [toInnermost.regionId, toLifelineId]
        : [toLifelineId];
    }

    paths[pathId] = {
      id: pathId,
      kind: "path",
      zIndex: 8,
      semanticRole:
        msg.semanticRole ??
        (isAsyncOrReturn ? "connector.async" : "connector.sync"),
      fieldId: rootFieldId,
      curveType: isSelfCallMsg ? "orthogonal" : "linear",
      start: {
        targetIds: startTargetIds,
        ...(isSelfCallMsg ? { port: "right" } : {}),
      },
      end: {
        targetIds: endTargetIds,
        ...(isSelfCallMsg ? { port: "right" } : {}),
      },
      startMarker: "none",
      endMarker: isAsyncOrReturn ? "arrow_open" : "arrow_filled",
      ...(msg.tokenOverrides ? { tokenOverrides: { ...msg.tokenOverrides } } : {}),
      meta: {
        ...(msg.meta ?? {}),
        sourceMacro: "sequence",
        messageId: msg.id,
        stepIndex: msgIdx,
        kind: msg.kind ?? "sync",
      },
    };

    glyphs[labelGlyphId] = {
      id: labelGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.edge",
      fieldId: rootFieldId,
      content: {
        contentType: "text",
        text: msg.label,
        align: "center",
      },
    };

    constraints.push({
      id: `cst_anchor_msg_${msg.id}`,
      type: "anchor",
      entityId: labelGlyphId,
      targetId: pathId,
      position: 0.5,
    });
  });

  // 6. Monotonic Y-axis timeline ordering across headers -> messages -> lifeline footers
  const firstPid = orderedParticipants[0]!;
  constraints.push({
    id: "cst_distribute_timeline",
    type: "distribute",
    entityIds: [
      `reg_part_${firstPid}`,
      ...messagePathIds,
      `reg_lifeline_end_${firstPid}`,
    ],
    axis: "y",
    monotonic: true,
    gapToken: "space.lg",
  });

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
