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

/** UML combined-fragment keyword (`alt`, `opt`, `loop`, `par`, `critical`, `break`, `ref`, ...). */
export type SequenceFragmentKind =
  | "alt"
  | "opt"
  | "loop"
  | "par"
  | "critical"
  | "break"
  | "ref"
  | "seq"
  | "strict"
  | "ignore"
  | "assert";

/** A single guarded operand of a multi-operand fragment (`alt` / `par` / `critical`). */
export interface SequenceFragmentOperand {
  /** Guard text (e.g. `[valid]`); rendered as the tab suffix for operand 0 and as a divider guard otherwise. */
  condition?: string;
  fromMessageId: string;
  toMessageId: string;
}

export interface SequenceFragment {
  id: string;
  kind: SequenceFragmentKind;
  /** Participant IDs the fragment spans (normalized to the declared index range). */
  over: string[];
  /** Inclusive first message of a container fragment frame (`alt` / `opt` / ...). */
  fromMessageId?: string;
  /** Inclusive last message of a container fragment frame (`alt` / `opt` / ...). */
  toMessageId?: string;
  /**
   * `kind: "ref"` only: the message after which the opaque placeholder block is
   * placed. A `ref` is a black-box placeholder — it never contains enclosing
   * interaction messages.
   */
  afterMessageId?: string;
  /** Guard/condition for single-operand kinds (`opt`, `loop`, `break`, ...) or the operand-0 fallback. */
  condition?: string;
  /** Operands for multi-operand kinds (`alt`, `par`, `critical`). */
  operands?: SequenceFragmentOperand[];
  /** Referenced interaction name (`kind: "ref"` only). */
  ref?: string;
  meta?: Record<string, unknown>;
}

export interface SequenceMacroInput {
  macro: "sequence";
  id?: string;
  themeId?: string;
  participants: SequenceParticipant[];
  messages: SequenceMessage[];
  /** Optional explicit activation spans (in addition to inline `activate`/`deactivate`) */
  activations?: SequenceActivation[];
  /** Optional UML combined fragments (`alt` / `opt` / `loop` / `par` / `ref`, ...) */
  fragments?: SequenceFragment[];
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

interface ResolvedFragmentOperand {
  condition?: string;
  fromIdx: number;
  toIdx: number;
}

interface ResolvedFragment {
  id: string;
  kind: SequenceFragmentKind;
  firstIdx: number;
  lastIdx: number;
  /** Container fragments: inclusive message range. `ref`: `0`/`-1` sentinels. */
  fromIdx: number;
  toIdx: number;
  /** `ref` only: message index the placeholder follows (`-1` = before all). */
  afterIdx: number;
  isRef: boolean;
  operands: ResolvedFragmentOperand[];
  ref?: string;
  depth: number;
  meta?: Record<string, unknown>;
}

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const BASE_ACTIVATION_Z_INDEX = 6;
const DEFAULT_SELF_CALL_DX = 8;

const FRAGMENT_KINDS: ReadonlySet<string> = new Set([
  "alt",
  "opt",
  "loop",
  "par",
  "critical",
  "break",
  "ref",
  "seq",
  "strict",
  "ignore",
  "assert",
]);

/** Multi-operand fragment kinds whose `operands[]` carry dividers + guards. */
const MULTI_OPERAND_FRAGMENT_KINDS: ReadonlySet<string> = new Set([
  "alt",
  "par",
  "critical",
]);

/**
 * Normalizes a fragment guard/condition for display: strips decorative guillemets
 * (`‹ ›`), trims, then wraps in `[...]` unless the caller already did. Returns
 * `undefined` for an empty/absent condition.
 */
function normalizeGuard(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  let text = String(raw).trim();
  text = text.replace(/^[‹]+/, "").replace(/[›]+$/, "").trim();
  if (text.length === 0) return undefined;
  if (!(text.startsWith("[") && text.endsWith("]"))) {
    text = `[${text}]`;
  }
  return text;
}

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
 * strictly following `docs/architecture-note.md` §5 (Temporal Lifelines):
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
  input.messages.forEach((msg, msgIdx) => {
    const pathId = `path_msg_${msg.id}`;
    const labelGlyphId = `glyph_msg_${msg.id}`;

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

  // 6. Compile UML combined fragments (`alt` / `opt` / `loop` / `par` / `critical` / `break` / `ref` / ...)
  const participantIndexById = new Map<string, number>();
  orderedParticipants.forEach((pid, idx) => participantIndexById.set(pid, idx));

  const resolvedFragments: ResolvedFragment[] = [];
  const fragmentIds = new Set<string>();
  const fragmentClearance: SpatialConstraint[] = [];

  if (input.fragments !== undefined) {
    if (!Array.isArray(input.fragments)) {
      throw new Error(
        '[UDSG SequenceMacro] "fragments" must be an array when provided.'
      );
    }
    if (input.fragments.length > 0 && input.messages.length === 0) {
      throw new Error(
        '[UDSG SequenceMacro] "fragments" require at least one message.'
      );
    }

    for (const frag of input.fragments) {
      const fid = assertValidMacroId(frag.id, "fragment");
      if (fragmentIds.has(fid)) {
        throw new Error(`[UDSG SequenceMacro] Duplicate fragment id "${fid}".`);
      }
      fragmentIds.add(fid);

      if (!FRAGMENT_KINDS.has(frag.kind)) {
        throw new Error(
          `[UDSG SequenceMacro] Fragment "${fid}" has invalid kind "${String(
            frag.kind
          )}".`
        );
      }

      if (!Array.isArray(frag.over) || frag.over.length === 0) {
        throw new Error(
          `[UDSG SequenceMacro] Fragment "${fid}" requires a non-empty "over" participant list.`
        );
      }
      let firstIdx = Number.POSITIVE_INFINITY;
      let lastIdx = Number.NEGATIVE_INFINITY;
      for (const pid of frag.over) {
        const idx = participantIndexById.get(pid);
        if (idx === undefined) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" references unknown participant "${String(
              pid
            )}".`
          );
        }
        if (idx < firstIdx) firstIdx = idx;
        if (idx > lastIdx) lastIdx = idx;
      }

      const isRef = frag.kind === "ref";
      let fromIdx = -1;
      let toIdx = -1;
      let afterIdx = -1;
      let operands: ResolvedFragmentOperand[] = [];

      if (isRef) {
        if (frag.operands !== undefined) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" (kind "ref") must not declare "operands".`
          );
        }
        if (
          frag.fromMessageId !== undefined ||
          frag.toMessageId !== undefined
        ) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" (kind "ref") must use "afterMessageId" (a placeholder never spans enclosing messages).`
          );
        }
        if (typeof frag.ref !== "string" || frag.ref.trim().length === 0) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" (kind "ref") requires a non-empty "ref".`
          );
        }
        if (frag.afterMessageId === undefined) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" (kind "ref") requires "afterMessageId".`
          );
        }
        const ai = messageIndexById.get(frag.afterMessageId);
        if (ai === undefined) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" afterMessageId "${frag.afterMessageId}" does not exist.`
          );
        }
        afterIdx = ai;
      } else {
        if (frag.afterMessageId !== undefined) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" (kind "${frag.kind}") must not declare "afterMessageId" (only "ref" placeholders do).`
          );
        }
        if (
          frag.fromMessageId === undefined ||
          frag.toMessageId === undefined
        ) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" requires "fromMessageId" and "toMessageId".`
          );
        }
        const fi = messageIndexById.get(frag.fromMessageId);
        if (fi === undefined) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" fromMessageId "${frag.fromMessageId}" does not exist.`
          );
        }
        const ti = messageIndexById.get(frag.toMessageId);
        if (ti === undefined) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" toMessageId "${frag.toMessageId}" does not exist.`
          );
        }
        if (ti < fi) {
          throw new Error(
            `[UDSG SequenceMacro] Fragment "${fid}" toMessageId "${frag.toMessageId}" precedes fromMessageId "${frag.fromMessageId}".`
          );
        }
        fromIdx = fi;
        toIdx = ti;

        if (frag.operands !== undefined) {
          if (!MULTI_OPERAND_FRAGMENT_KINDS.has(frag.kind)) {
            throw new Error(
              `[UDSG SequenceMacro] Fragment "${fid}" (kind "${frag.kind}") must not declare "operands".`
            );
          }
          if (frag.operands.length < 2) {
            throw new Error(
              `[UDSG SequenceMacro] Fragment "${fid}" requires at least 2 operands when "operands" is provided.`
            );
          }
          for (let n = 0; n < frag.operands.length; n++) {
            const op = frag.operands[n]!;
            const ofi = messageIndexById.get(op.fromMessageId);
            if (ofi === undefined) {
              throw new Error(
                `[UDSG SequenceMacro] Fragment "${fid}" operand ${n} fromMessageId "${op.fromMessageId}" does not exist.`
              );
            }
            const oti = messageIndexById.get(op.toMessageId);
            if (oti === undefined) {
              throw new Error(
                `[UDSG SequenceMacro] Fragment "${fid}" operand ${n} toMessageId "${op.toMessageId}" does not exist.`
              );
            }
            if (oti < ofi) {
              throw new Error(
                `[UDSG SequenceMacro] Fragment "${fid}" operand ${n} toMessageId precedes fromMessageId.`
              );
            }
            if (n === 0) {
              if (ofi !== fromIdx) {
                throw new Error(
                  `[UDSG SequenceMacro] Fragment "${fid}" operand 0 must start at the fragment's fromMessageId.`
                );
              }
            } else if (ofi !== operands[n - 1]!.toIdx + 1) {
              throw new Error(
                `[UDSG SequenceMacro] Fragment "${fid}" operands must be contiguous (operand ${n} starts at ${ofi}).`
              );
            }
            if (n === frag.operands.length - 1 && oti !== toIdx) {
              throw new Error(
                `[UDSG SequenceMacro] Fragment "${fid}" last operand must end at the fragment's toMessageId.`
              );
            }
            operands.push({
              ...(op.condition !== undefined ? { condition: op.condition } : {}),
              fromIdx: ofi,
              toIdx: oti,
            });
          }
        } else {
          operands = [
            {
              ...(frag.condition !== undefined
                ? { condition: frag.condition }
                : {}),
              fromIdx,
              toIdx,
            },
          ];
        }
      }

      resolvedFragments.push({
        id: fid,
        kind: frag.kind,
        firstIdx,
        lastIdx,
        fromIdx,
        toIdx,
        afterIdx,
        isRef,
        operands,
        ...(isRef ? { ref: frag.ref } : {}),
        depth: 0,
        ...(frag.meta !== undefined ? { meta: frag.meta } : {}),
      });
    }

    // Nesting validation: fragments compose by containment; reject improperly
    // crossing fragments (overlapping message + participant ranges where neither
    // contains the other).
    for (let i = 0; i < resolvedFragments.length; i++) {
      for (let j = i + 1; j < resolvedFragments.length; j++) {
        const a = resolvedFragments[i]!;
        const b = resolvedFragments[j]!;
        if (a.isRef || b.isRef) continue;
        const msgOverlap = a.fromIdx <= b.toIdx && b.fromIdx <= a.toIdx;
        const participantOverlap =
          a.firstIdx <= b.lastIdx && b.firstIdx <= a.lastIdx;
        if (!msgOverlap || !participantOverlap) continue;
        const aContainsB =
          a.fromIdx <= b.fromIdx &&
          a.toIdx >= b.toIdx &&
          a.firstIdx <= b.firstIdx &&
          a.lastIdx >= b.lastIdx;
        const bContainsA =
          b.fromIdx <= a.fromIdx &&
          b.toIdx >= a.toIdx &&
          b.firstIdx <= a.firstIdx &&
          b.lastIdx >= a.lastIdx;
        if (!aContainsB && !bContainsA) {
          throw new Error(
            `[UDSG SequenceMacro] Fragments "${a.id}" and "${b.id}" cross improperly (neither contains the other).`
          );
        }
        if (aContainsB && !bContainsA) b.depth++;
        if (bContainsA && !aContainsB) a.depth++;
      }
    }

    const emitFragmentTab = (
      fid: string,
      frameRegionId: EntityID,
      tabText: string
    ): void => {
      const tabRegionId = `reg_frag_tab_${fid}`;
      const tabGlyphId = `glyph_frag_tab_${fid}`;
      regions[tabRegionId] = {
        id: tabRegionId,
        kind: "region",
        zIndex: 9,
        semanticRole: "entity.secondary",
        fieldId: rootFieldId,
        definition: {
          mode: "parametric",
          shape: "cut_corner",
          cutRatio: 0.4,
          cutCorner: "bottom-right",
        },
        clipChildren: false,
        meta: {
          sourceMacro: "sequence",
          role: "fragment_tab",
          fragmentId: fid,
        },
      };
      glyphs[tabGlyphId] = {
        id: tabGlyphId,
        kind: "glyph",
        zIndex: 9,
        semanticRole: "glyph.label.edge",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text: tabText,
          align: "center",
        },
      };
      constraints.push(
        {
          id: `cst_contain_frag_tab_${fid}`,
          type: "contain",
          parentRegionId: tabRegionId,
          childIds: [tabGlyphId],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.xs",
        },
        {
          id: `cst_offset_frag_tab_${fid}`,
          type: "offset",
          entityId: tabRegionId,
          referenceEntityId: frameRegionId,
          delta: { dx: 0, dy: 0 },
        },
        {
          id: `cst_enclose_frag_tab_${fid}`,
          type: "enclose",
          entityId: tabRegionId,
          targetId: frameRegionId,
          axis: "x",
        }
      );
    };

    // Emit each fragment's frame, tab, dividers, guards, and `ref` placeholder.
    for (const frag of resolvedFragments) {
      const fid = frag.id;
      const firstPid = orderedParticipants[frag.firstIdx]!;
      const lastPid = orderedParticipants[frag.lastIdx]!;
      const firstHeaderId = `reg_part_${firstPid}`;
      const lastHeaderId = `reg_part_${lastPid}`;
      const frameRegionId = `reg_frag_${fid}`;
      const isOuter = frag.depth === 0;

      if (frag.isRef) {
        // ---- `ref` placeholder: an opaque black box. It never contains the
        // enclosing interaction's messages; height is content-driven.
        const refGlyphId = `glyph_frag_ref_${fid}`;
        regions[frameRegionId] = {
          id: frameRegionId,
          kind: "region",
          zIndex: 3,
          semanticRole: "zone.frame",
          fieldId: rootFieldId,
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
          tokenOverrides: {
            fill: "{primitives.color.neutral.0}",
            fillOpacity: 1,
          },
          meta: {
            ...(frag.meta ?? {}),
            sourceMacro: "sequence",
            role: "fragment",
            fragmentId: fid,
            kind: "ref",
          },
        };
        glyphs[refGlyphId] = {
          id: refGlyphId,
          kind: "glyph",
          zIndex: 5,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: {
            contentType: "text",
            text: frag.ref!,
            align: "center",
          },
        };
        constraints.push(
          {
            id: `cst_contain_frag_${fid}`,
            type: "contain",
            parentRegionId: frameRegionId,
            childIds: [refGlyphId],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
          },
          {
            id: `cst_frag_x_${fid}`,
            type: "interval",
            targetRegionId: frameRegionId,
            axis: "x",
            startRefId: firstHeaderId,
            endRefId: lastHeaderId,
            thickness: "space.none",
            paddingToken: "space.xxl",
          }
        );
        emitFragmentTab(fid, frameRegionId, "ref");
        continue;
      }

      const fromPathId = `path_msg_${input.messages[frag.fromIdx]!.id}`;
      const toPathId = `path_msg_${input.messages[frag.toIdx]!.id}`;

      // A self-call on the rightmost `over` participant extends beyond the frame's
      // right edge, so force the wider padding when present.
      const rightmostHasSelfCall = input.messages
        .slice(frag.fromIdx, frag.toIdx + 1)
        .some((m) => m.from === lastPid && m.to === lastPid);
      const xPadToken =
        isOuter || rightmostHasSelfCall ? "space.xxl" : "space.xl";
      // Top padding clears the cut-corner tab above the first message label;
      // the bottom only needs a small margin below the last message stroke so
      // adjacent fragment frames never overlap.
      const yPadStartToken = isOuter ? "space.xxl" : "space.xl";

      regions[frameRegionId] = {
        id: frameRegionId,
        kind: "region",
        zIndex: 3,
        semanticRole: "zone.frame",
        fieldId: rootFieldId,
        definition: {
          mode: "derived",
          sourceOperatorId: `cst_frag_x_${fid}`,
        },
        clipChildren: false,
        meta: {
          ...(frag.meta ?? {}),
          sourceMacro: "sequence",
          role: "fragment",
          fragmentId: fid,
          kind: frag.kind,
        },
      };
      constraints.push(
        {
          id: `cst_frag_x_${fid}`,
          type: "interval",
          targetRegionId: frameRegionId,
          axis: "x",
          startRefId: firstHeaderId,
          endRefId: lastHeaderId,
          thickness: "space.none",
          paddingToken: xPadToken,
        },
        {
          id: `cst_frag_y_${fid}`,
          type: "interval",
          targetRegionId: frameRegionId,
          axis: "y",
          startRefId: fromPathId,
          endRefId: toPathId,
          thickness: "space.none",
          paddingStartToken: yPadStartToken,
          paddingEndToken: "space.sm",
        }
      );

      // Tab (`cut_corner` pentagon) at the frame's top-left corner.
      const tabGuard = normalizeGuard(frag.operands[0]?.condition);
      const tabText = tabGuard ? `${frag.kind} ${tabGuard}` : frag.kind;
      emitFragmentTab(fid, frameRegionId, tabText);

      // Operand dividers + guards (`n = 1 .. operands.length - 1`).
      for (let n = 1; n < frag.operands.length; n++) {
        const prevOp = frag.operands[n - 1]!;
        const nextOp = frag.operands[n]!;
        const prevToPath = `path_msg_${input.messages[prevOp.toIdx]!.id}`;
        const nextFromPath = `path_msg_${input.messages[nextOp.fromIdx]!.id}`;
        const divRegionId = `reg_frag_div_${fid}_${n}`;

        regions[divRegionId] = {
          id: divRegionId,
          kind: "region",
          zIndex: 3,
          semanticRole: "zone.frame",
          fieldId: rootFieldId,
          definition: {
            mode: "derived",
            sourceOperatorId: `cst_frag_div_x_${fid}_${n}`,
          },
          clipChildren: false,
          tokenOverrides: {
            fill: "none",
            strokeDash: "{primitives.border.dash.dashed}",
            strokeWidth: "{primitives.border.width.hairline}",
          },
          meta: {
            sourceMacro: "sequence",
            role: "fragment_divider",
            fragmentId: fid,
            operandIndex: n,
          },
        };
        constraints.push(
          {
            id: `cst_frag_div_x_${fid}_${n}`,
            type: "interval",
            targetRegionId: divRegionId,
            axis: "x",
            startRefId: firstHeaderId,
            endRefId: lastHeaderId,
            thickness: "space.none",
            paddingToken: xPadToken,
          },
          {
            id: `cst_frag_div_y_${fid}_${n}`,
            type: "interval",
            targetRegionId: divRegionId,
            axis: "y",
            startRefId: prevToPath,
            endRefId: nextFromPath,
            thickness: 1,
            spanMode: "center",
          }
        );

        const guard = normalizeGuard(nextOp.condition);
        if (guard) {
          const guardGlyphId = `glyph_frag_guard_${fid}_${n}`;
          glyphs[guardGlyphId] = {
            id: guardGlyphId,
            kind: "glyph",
            zIndex: 12,
            semanticRole: "glyph.label.edge",
            fieldId: rootFieldId,
            content: {
              contentType: "text",
              text: guard,
              align: "center",
            },
          };
          constraints.push({
            id: `cst_anchor_frag_guard_${fid}_${n}`,
            type: "anchor",
            entityId: guardGlyphId,
            targetId: divRegionId,
            position: "top-left",
            offset: { dx: 0, dy: 5 },
          });
        }
      }

      // Timeline clearance so the frame + tab never collide with adjacent messages.
      const prevTimelineEntity =
        frag.fromIdx === 0
          ? `reg_part_${firstPid}`
          : `path_msg_${input.messages[frag.fromIdx - 1]!.id}`;
      fragmentClearance.push({
        id: `cst_frag_gap_pre_${fid}`,
        type: "distribute",
        entityIds: [prevTimelineEntity, fromPathId],
        axis: "y",
        monotonic: true,
        gapToken: "space.xxl",
      });
      for (let n = 1; n < frag.operands.length; n++) {
        const prevOp = frag.operands[n - 1]!;
        const nextOp = frag.operands[n]!;
        fragmentClearance.push({
          id: `cst_frag_gap_div_${fid}_${n}`,
          type: "distribute",
          entityIds: [
            `path_msg_${input.messages[prevOp.toIdx]!.id}`,
            `path_msg_${input.messages[nextOp.fromIdx]!.id}`,
          ],
          axis: "y",
          monotonic: true,
          gapToken: "space.xxl",
        });
      }
      if (frag.toIdx === input.messages.length - 1) {
        fragmentClearance.push({
          id: `cst_frag_gap_post_${fid}`,
          type: "distribute",
          entityIds: [toPathId, `reg_lifeline_end_${firstPid}`],
          axis: "y",
          monotonic: true,
          gapToken: "space.xxl",
        });
      }
    }
  }

  // 7. Monotonic Y-axis timeline ordering across headers -> messages -> footers.
  // `ref` placeholders occupy their own timeline slot (after `afterMessageId`)
  // and never span enclosing messages.
  const firstPid = orderedParticipants[0]!;
  const refsByAfterIdx = new Map<number, EntityID[]>();
  for (const frag of resolvedFragments) {
    if (!frag.isRef) continue;
    const list = refsByAfterIdx.get(frag.afterIdx) ?? [];
    list.push(`reg_frag_${frag.id}`);
    refsByAfterIdx.set(frag.afterIdx, list);
  }
  const timelineEntityIds: EntityID[] = [`reg_part_${firstPid}`];
  for (const refId of refsByAfterIdx.get(-1) ?? []) timelineEntityIds.push(refId);
  input.messages.forEach((msg, idx) => {
    timelineEntityIds.push(`path_msg_${msg.id}`);
    for (const refId of refsByAfterIdx.get(idx) ?? []) {
      timelineEntityIds.push(refId);
    }
  });
  timelineEntityIds.push(`reg_lifeline_end_${firstPid}`);

  constraints.push(
    {
      id: "cst_distribute_timeline",
      type: "distribute",
      entityIds: timelineEntityIds,
      axis: "y",
      monotonic: true,
      gapToken: "space.lg",
    },
    ...fragmentClearance
  );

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
