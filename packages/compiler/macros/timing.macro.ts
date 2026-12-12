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
// 1. TIMING MACRO INPUT TYPES
// ============================================================================

export interface TimingStep {
  id: string;
  label: string;
}

export interface TimingState {
  /** Start tick id (must precede `to` in `timeSteps[]`). */
  from: string;
  /** End tick id (`toIdx > fromIdx`). */
  to: string;
  /** Must match an entry in owning lifeline's `levels[]`. */
  level: string;
  /** Optional state label rendered centered inside the pulse bar. */
  label?: string;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface TimingLifeline {
  id: string;
  label: string;
  /** Ordered top-to-bottom state levels (at least 1 level). */
  levels: string[];
  /** Non-overlapping ordered time intervals (`prev.toIdx <= next.fromIdx`). */
  states: TimingState[];
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface TimingMessage {
  id?: string;
  fromLifeline: string;
  toLifeline: string;
  /** Tick id where the message departs `fromLifeline`. */
  atTime: string;
  /** Optional arrival tick id (defaults to `atTime`). */
  toTime?: string;
  label?: string;
  kind?: "sync" | "async";
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface TimingMacroInput {
  macro: "timing";
  id?: string;
  themeId?: string;
  /** Ordered time ticks (`length >= 2`). */
  timeSteps: TimingStep[];
  /** Ordered top-to-bottom lifelines (`length >= 1`). */
  lifelines: TimingLifeline[];
  /** Optional inter-lifeline stimuli. */
  messages?: TimingMessage[];
  /** Pulse bar thickness token or px (default `"space.lg"` = 24px). */
  pulseThickness?: string | number;
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. HELPERS & DETERMINISTIC METRICS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const NO_RADIUS = "{primitives.radius.none}";
const SM_RADIUS = "{primitives.radius.sm}";
const HAIRLINE_WIDTH = "{primitives.border.width.hairline}";
const DOTTED_DASH = "{primitives.border.dash.dotted}";
const DASHED_DASH = "{primitives.border.dash.dashed}";
const TRANSPARENT = "none";

const MIN_TICK_STEP_WIDTH = 64;
const MIN_LEVEL_LANE_HEIGHT = 48;
const TICK_HAIRLINE_THICKNESS = 1.5;

const MESSAGE_KINDS: ReadonlySet<string> = new Set(["sync", "async"]);

function assertValidMacroId(rawId: unknown, context: string): EntityID {
  if (
    typeof rawId !== "string" ||
    rawId.length === 0 ||
    !ENTITY_ID_REGEX.test(rawId)
  ) {
    throw new Error(
      `[UDSG TimingMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertNonEmptyString(raw: unknown, context: string): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error(
      `[UDSG TimingMacro] ${context} must be a non-empty string.`
    );
  }
  return raw;
}

/**
 * Estimates `glyph.label.node` width matching `packages/solver/pass1-measure.ts`
 * character factors (`fontSize = 14`, `weightScale = 1.06`) so `track_t_*` sizes
 * cover centered pulse labels without `LABEL_OVERLAP`.
 */
function estimateNodeTextWidth(text: string): number {
  const fontSize = 14;
  const weightScale = 1.06;
  const narrow = new Set(["i", "l", "I", "1", "!", "|", ".", ",", ":", ";", "'", "`"]);
  const punct = new Set(["(", ")", "[", "]", "{", "}", "-", "/", "\\", '"', "*", "?"]);
  const wideLower = new Set(["m", "w"]);
  const extraWide = new Set(["@", "%"]);
  const wideSym = new Set(["&", "+", "=", "<", ">", "~", "^", "$", "#"]);

  let maxLineWidth = 0;
  for (const line of text.split(/\r?\n/)) {
    let w = 0;
    for (const ch of line) {
      const code = ch.codePointAt(0) ?? 0;
      if (code > 0x2e7f) {
        w += fontSize;
      } else if (ch === " ") {
        w += fontSize * 0.3;
      } else if (narrow.has(ch)) {
        w += fontSize * 0.34 * weightScale;
      } else if (punct.has(ch)) {
        w += fontSize * 0.4 * weightScale;
      } else if (extraWide.has(ch)) {
        w += fontSize * 0.98 * weightScale;
      } else if (wideSym.has(ch)) {
        w += fontSize * 0.74 * weightScale;
      } else if (wideLower.has(ch)) {
        w += fontSize * 0.84 * weightScale;
      } else if (ch === "W") {
        w += fontSize * 1.02 * weightScale;
      } else if (ch === "M") {
        w += fontSize * 0.92 * weightScale;
      } else if (ch >= "0" && ch <= "9") {
        w += fontSize * 0.65 * weightScale;
      } else if (ch >= "A" && ch <= "Z") {
        w += fontSize * 0.72 * weightScale;
      } else {
        w += fontSize * 0.56 * weightScale;
      }
    }
    if (w > maxLineWidth) maxLineWidth = w;
  }
  return maxLineWidth;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function round4(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

function resolveEstimatedPulseThicknessPx(
  pulseThickness: string | number
): number {
  if (typeof pulseThickness === "number") {
    return pulseThickness;
  }
  const tokenMap: Record<string, number> = {
    "space.xs": 4,
    "space.sm": 8,
    "space.md": 16,
    "space.lg": 24,
    "space.xl": 32,
    "space.xxl": 48,
  };
  return tokenMap[pulseThickness] ?? 24;
}

interface ResolvedState {
  index: number;
  from: string;
  to: string;
  fromIdx: number;
  toIdx: number;
  level: string;
  levelIdx: number;
  label?: string;
  regionId: EntityID;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

interface ResolvedLifeline {
  index: number;
  id: string;
  label: string;
  levels: string[];
  levelIndexByName: Map<string, number>;
  states: ResolvedState[];
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

function findActiveStateForTick(
  ll: ResolvedLifeline,
  tickIdx: number
): ResolvedState | undefined {
  const halfOpen = ll.states.find(
    (s) => s.fromIdx <= tickIdx && tickIdx < s.toIdx
  );
  if (halfOpen) return halfOpen;
  return ll.states.find((s) => s.fromIdx <= tickIdx && tickIdx <= s.toIdx);
}

// ============================================================================
// 3. TIMING MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `TimingMacroInput` (UML timing diagrams, bar-based
 * waveform representation) into atomic UDSG primitives:
 *
 * - Root `track` `field_timing`:
 *   - `x` tracks: `track_x_ll` (`auto`), `track_x_levels` (`auto`), followed by
 *     uniform `track_t_<tId>` columns sized for pulse & tick labels (`>= 64px`).
 *   - `y` tracks: `track_ll_<llId>_<lvlIdx>` (`>= 48px`) with flush `zone.lane`
 *     bands within each lifeline and `DistributeConstraint(space.md)` between
 *     lifelines.
 * - Lifeline headers (`reg_ll_hdr_<llId>`) + level labels (`reg_lvl_<llId>_<lvlIdx>`).
 * - Tick spacers (`reg_tick_<tId>`) + `1.5px` vertical dotted tick hairlines
 *   (`reg_tickline_<tId>` rendered as SVG `<line>` without `SEGMENT_ON_BORDER`).
 * - Interval-driven bar pulses (`reg_pulse_<llId>_<n>`) + vertical `linear`
 *   state transitions (`path_trans_<llId>_<n>`) only when level changes
 *   (`prev.to === next.from && prev.level !== next.level`), plus optional
 *   inter-lifeline `messages[]`.
 */
export function compileTimingMacro(
  input: TimingMacroInput
): UniversalDiagramSceneGraph {
  if (input.id !== undefined) {
    assertValidMacroId(input.id, "macro");
  }

  if (input.pulseThickness !== undefined) {
    if (typeof input.pulseThickness === "string") {
      assertNonEmptyString(input.pulseThickness, "pulseThickness");
    } else if (
      typeof input.pulseThickness !== "number" ||
      !Number.isFinite(input.pulseThickness) ||
      input.pulseThickness <= 0
    ) {
      throw new Error(
        `[UDSG TimingMacro] pulseThickness must be a non-empty token string or positive number.`
      );
    }
  }

  if (!Array.isArray(input.timeSteps) || input.timeSteps.length < 2) {
    throw new Error(
      "[UDSG TimingMacro] Timing diagram requires at least 2 timeSteps."
    );
  }
  if (!Array.isArray(input.lifelines) || input.lifelines.length === 0) {
    throw new Error(
      "[UDSG TimingMacro] Timing diagram requires at least one lifeline."
    );
  }
  if (input.messages !== undefined && !Array.isArray(input.messages)) {
    throw new Error(
      '[UDSG TimingMacro] "messages" must be an array when provided.'
    );
  }

  // --------------------------------------------------------------------------
  // 3a. Validate timeSteps & lifelines
  // --------------------------------------------------------------------------
  const tickIndexById = new Map<string, number>();
  const timeSteps: TimingStep[] = [];
  let maxTickLabelWidth = 0;

  input.timeSteps.forEach((step, idx) => {
    if (!step || typeof step !== "object") {
      throw new Error(
        `[UDSG TimingMacro] timeSteps[${idx}] must be an object.`
      );
    }
    const id = assertValidMacroId(step.id, `timeSteps[${idx}]`);
    if (tickIndexById.has(id)) {
      throw new Error(
        `[UDSG TimingMacro] Duplicate timeStep id "${id}".`
      );
    }
    assertNonEmptyString(step.label, `timeSteps["${id}"].label`);
    tickIndexById.set(id, idx);
    timeSteps.push({ id, label: step.label });
    maxTickLabelWidth = Math.max(
      maxTickLabelWidth,
      estimateNodeTextWidth(step.label) + 16
    );
  });

  const lifelineById = new Map<string, ResolvedLifeline>();
  const resolvedLifelines: ResolvedLifeline[] = [];
  let maxRequiredTickSpan = 0;

  input.lifelines.forEach((ll, llIdx) => {
    if (!ll || typeof ll !== "object") {
      throw new Error(
        `[UDSG TimingMacro] lifelines[${llIdx}] must be an object.`
      );
    }
    const llId = assertValidMacroId(ll.id, `lifelines[${llIdx}]`);
    if (lifelineById.has(llId)) {
      throw new Error(
        `[UDSG TimingMacro] Duplicate lifeline id "${llId}".`
      );
    }
    assertNonEmptyString(ll.label, `Lifeline "${llId}" label`);

    if (!Array.isArray(ll.levels) || ll.levels.length === 0) {
      throw new Error(
        `[UDSG TimingMacro] Lifeline "${llId}" requires at least one level.`
      );
    }
    const levelIndexByName = new Map<string, number>();
    const levels: string[] = [];
    ll.levels.forEach((lvl, lvlIdx) => {
      assertNonEmptyString(lvl, `Lifeline "${llId}" levels[${lvlIdx}]`);
      if (levelIndexByName.has(lvl)) {
        throw new Error(
          `[UDSG TimingMacro] Lifeline "${llId}" has duplicate level "${lvl}".`
        );
      }
      levelIndexByName.set(lvl, lvlIdx);
      levels.push(lvl);
    });

    if (!Array.isArray(ll.states)) {
      throw new Error(
        `[UDSG TimingMacro] Lifeline "${llId}" requires a "states" array.`
      );
    }

    const states: ResolvedState[] = [];
    let prevToIdx = -1;

    ll.states.forEach((st, stIdx) => {
      if (!st || typeof st !== "object") {
        throw new Error(
          `[UDSG TimingMacro] Lifeline "${llId}" states[${stIdx}] must be an object.`
        );
      }
      const fromIdx =
        typeof st.from === "string" ? tickIndexById.get(st.from) : undefined;
      if (fromIdx === undefined) {
        throw new Error(
          `[UDSG TimingMacro] Lifeline "${llId}" state #${stIdx} references unknown "from" timeStep "${String(st.from)}".`
        );
      }
      const toIdx =
        typeof st.to === "string" ? tickIndexById.get(st.to) : undefined;
      if (toIdx === undefined) {
        throw new Error(
          `[UDSG TimingMacro] Lifeline "${llId}" state #${stIdx} references unknown "to" timeStep "${String(st.to)}".`
        );
      }
      if (fromIdx >= toIdx) {
        throw new Error(
          `[UDSG TimingMacro] Lifeline "${llId}" state #${stIdx} has invalid span "${st.from}" -> "${st.to}" (from must precede to).`
        );
      }
      if (fromIdx < prevToIdx) {
        throw new Error(
          `[UDSG TimingMacro] Lifeline "${llId}" state #${stIdx} overlaps or precedes prior state (states must be ordered and non-overlapping: prev.to <= next.from).`
        );
      }
      prevToIdx = toIdx;

      const levelIdx =
        typeof st.level === "string"
          ? levelIndexByName.get(st.level)
          : undefined;
      if (levelIdx === undefined) {
        throw new Error(
          `[UDSG TimingMacro] Lifeline "${llId}" state #${stIdx} references unknown level "${String(st.level)}".`
        );
      }

      if (st.label !== undefined && typeof st.label !== "string") {
        throw new Error(
          `[UDSG TimingMacro] Lifeline "${llId}" state #${stIdx} label must be a string when provided.`
        );
      }

      const trimmedLabel =
        st.label !== undefined && st.label.trim().length > 0
          ? st.label
          : undefined;
      if (trimmedLabel !== undefined) {
        const spanTicks = toIdx - fromIdx;
        const estWidth = estimateNodeTextWidth(trimmedLabel) + 24;
        maxRequiredTickSpan = Math.max(
          maxRequiredTickSpan,
          Math.ceil(estWidth / spanTicks)
        );
      }

      states.push({
        index: stIdx,
        from: st.from,
        to: st.to,
        fromIdx,
        toIdx,
        level: st.level,
        levelIdx,
        ...(trimmedLabel !== undefined ? { label: trimmedLabel } : {}),
        regionId: `reg_pulse_${llId}_${stIdx}`,
        ...(st.semanticRole !== undefined
          ? { semanticRole: st.semanticRole }
          : {}),
        ...(st.tokenOverrides !== undefined
          ? { tokenOverrides: st.tokenOverrides }
          : {}),
        ...(st.meta !== undefined ? { meta: st.meta } : {}),
      });
    });

    const resolvedLl: ResolvedLifeline = {
      index: llIdx,
      id: llId,
      label: ll.label,
      levels,
      levelIndexByName,
      states,
      ...(ll.semanticRole !== undefined
        ? { semanticRole: ll.semanticRole }
        : {}),
      ...(ll.tokenOverrides !== undefined
        ? { tokenOverrides: ll.tokenOverrides }
        : {}),
      ...(ll.meta !== undefined ? { meta: ll.meta } : {}),
    };
    lifelineById.set(llId, resolvedLl);
    resolvedLifelines.push(resolvedLl);
  });

  // --------------------------------------------------------------------------
  // 3b. Validate messages[]
  // --------------------------------------------------------------------------
  interface ResolvedMessage {
    msgId: string;
    fromLifeline: ResolvedLifeline;
    toLifeline: ResolvedLifeline;
    fromState: ResolvedState;
    toState: ResolvedState;
    atIdx: number;
    toIdx: number;
    kind: "sync" | "async";
    label?: string;
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  const rawMessages = input.messages ?? [];
  const seenMsgIds = new Set<string>();
  const explicitMsgIds = new Set<string>();
  rawMessages.forEach((m) => {
    if (m && typeof m === "object" && typeof m.id === "string") {
      explicitMsgIds.add(m.id);
    }
  });

  const resolvedMessages: ResolvedMessage[] = [];
  rawMessages.forEach((msg, idx) => {
    if (!msg || typeof msg !== "object") {
      throw new Error(
        `[UDSG TimingMacro] Message #${idx} must be an object.`
      );
    }

    let msgId: string;
    if (msg.id !== undefined) {
      msgId = assertValidMacroId(msg.id, "message");
      if (seenMsgIds.has(msgId)) {
        throw new Error(
          `[UDSG TimingMacro] Duplicate message id "${msgId}".`
        );
      }
      seenMsgIds.add(msgId);
    } else {
      let n = idx + 1;
      let candidate = `m${n}`;
      while (seenMsgIds.has(candidate) || explicitMsgIds.has(candidate)) {
        n++;
        candidate = `m${n}`;
      }
      msgId = candidate;
      seenMsgIds.add(msgId);
    }

    const fromLl =
      typeof msg.fromLifeline === "string"
        ? lifelineById.get(msg.fromLifeline)
        : undefined;
    if (!fromLl) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" references unknown fromLifeline "${String(msg.fromLifeline)}".`
      );
    }
    const toLl =
      typeof msg.toLifeline === "string"
        ? lifelineById.get(msg.toLifeline)
        : undefined;
    if (!toLl) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" references unknown toLifeline "${String(msg.toLifeline)}".`
      );
    }
    if (fromLl.id === toLl.id) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" must target a distinct lifeline (fromLifeline !== toLifeline).`
      );
    }

    const atIdx =
      typeof msg.atTime === "string"
        ? tickIndexById.get(msg.atTime)
        : undefined;
    if (atIdx === undefined) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" references unknown atTime "${String(msg.atTime)}".`
      );
    }

    const toTimeStr = msg.toTime ?? msg.atTime;
    const toIdx =
      typeof toTimeStr === "string"
        ? tickIndexById.get(toTimeStr)
        : undefined;
    if (toIdx === undefined) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" references unknown toTime "${String(msg.toTime)}".`
      );
    }
    if (toIdx < atIdx) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" has toTime "${toTimeStr}" preceding atTime "${msg.atTime}".`
      );
    }

    const kind: "sync" | "async" = msg.kind ?? "sync";
    if (!MESSAGE_KINDS.has(kind)) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" has invalid kind "${String(msg.kind)}" (expected "sync" or "async").`
      );
    }

    if (msg.label !== undefined && typeof msg.label !== "string") {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" label must be a string when provided.`
      );
    }

    const fromState = findActiveStateForTick(fromLl, atIdx);
    if (!fromState) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" has no active state covering "${msg.atTime}" on lifeline "${fromLl.id}".`
      );
    }
    const toState = findActiveStateForTick(toLl, toIdx);
    if (!toState) {
      throw new Error(
        `[UDSG TimingMacro] Message "${msgId}" has no active state covering "${toTimeStr}" on lifeline "${toLl.id}".`
      );
    }

    const trimmedLabel =
      msg.label !== undefined && msg.label.trim().length > 0
        ? msg.label
        : undefined;

    resolvedMessages.push({
      msgId,
      fromLifeline: fromLl,
      toLifeline: toLl,
      fromState,
      toState,
      atIdx,
      toIdx,
      kind,
      ...(trimmedLabel !== undefined ? { label: trimmedLabel } : {}),
      ...(msg.semanticRole !== undefined
        ? { semanticRole: msg.semanticRole }
        : {}),
      ...(msg.tokenOverrides !== undefined
        ? { tokenOverrides: msg.tokenOverrides }
        : {}),
      ...(msg.meta !== undefined ? { meta: msg.meta } : {}),
    });
  });

  // --------------------------------------------------------------------------
  // 3c. Assemble Track Field, Lanes, Headers, Ticks, Pulses & Messages
  // --------------------------------------------------------------------------
  const rootFieldId = "field_timing";
  const tickStepWidth = Math.max(
    MIN_TICK_STEP_WIDTH,
    Math.ceil(maxTickLabelWidth),
    maxRequiredTickSpan
  );
  const pulseThickness = input.pulseThickness ?? "space.lg";
  const estPulsePx = resolveEstimatedPulseThicknessPx(pulseThickness);
  // Keep vertical clearance between adjacent lifelines' edge pulses >= 48px
  // (`(H - P)/2 + 16 + (H - P)/2 >= 50` => `H >= P + 34`) to prevent `SHORT_SEGMENT`.
  const levelLaneHeight = Math.max(
    MIN_LEVEL_LANE_HEIGHT,
    Math.ceil(estPulsePx + 34)
  );

  const tracks: TrackDefinition[] = [
    { id: "track_x_ll", index: 0, axis: "x", size: "auto" },
    { id: "track_x_levels", index: 1, axis: "x", size: "auto" },
  ];
  timeSteps.forEach((step, idx) => {
    tracks.push({
      id: `track_t_${step.id}`,
      index: 2 + idx,
      axis: "x",
      size: tickStepWidth,
    });
  });

  let yTrackIndex = 0;
  for (const ll of resolvedLifelines) {
    ll.levels.forEach((_lvl, lvlIdx) => {
      tracks.push({
        id: `track_ll_${ll.id}_${lvlIdx}`,
        index: yTrackIndex++,
        axis: "y",
        size: levelLaneHeight,
      });
    });
  }

  const fields: Record<EntityID, Field> = {
    [rootFieldId]: {
      id: rootFieldId,
      kind: "field",
      zIndex: 0,
      semanticRole: "canvas.root",
      parentRegionId: null,
      mode: "track",
      tracks,
      collisionPolicy: "permeable",
      meta: {
        ...(input.meta ?? {}),
        sourceMacro: "timing",
        ...(input.id !== undefined ? { macroId: input.id } : {}),
      },
    },
  };

  const regions: Record<EntityID, Region> = {};
  const paths: Record<EntityID, Path> = {};
  const glyphs: Record<EntityID, Glyph> = {};
  const constraints: SpatialConstraint[] = [];

  // 1. Level lanes (`zone.lane`), lifeline headers, and level labels
  for (let llIdx = 0; llIdx < resolvedLifelines.length; llIdx++) {
    const ll = resolvedLifelines[llIdx]!;
    const firstLaneId = `reg_ll_${ll.id}_0`;
    const lastLaneId = `reg_ll_${ll.id}_${ll.levels.length - 1}`;

    ll.levels.forEach((lvlName, lvlIdx) => {
      const laneId = `reg_ll_${ll.id}_${lvlIdx}`;
      const laneTrackId = `track_ll_${ll.id}_${lvlIdx}`;

      regions[laneId] = {
        id: laneId,
        kind: "region",
        zIndex: 1,
        semanticRole: "zone.lane",
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        meta: {
          sourceMacro: "timing",
          role: "level_lane",
          lifelineId: ll.id,
          level: lvlName,
          levelIndex: lvlIdx,
        },
      };

      constraints.push({
        id: `cst_tr_y_ll_${ll.id}_${lvlIdx}`,
        type: "track",
        fieldId: rootFieldId,
        entityId: laneId,
        trackId: laneTrackId,
        alignInTrack: "stretch",
      });

      const lvlRegionId = `reg_lvl_${ll.id}_${lvlIdx}`;
      const lvlGlyphId = `glyph_lvl_${ll.id}_${lvlIdx}`;

      regions[lvlRegionId] = {
        id: lvlRegionId,
        kind: "region",
        zIndex: 5,
        semanticRole: "entity.secondary",
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: {
          fill: TRANSPARENT,
          stroke: TRANSPARENT,
        },
        meta: {
          sourceMacro: "timing",
          role: "level_label",
          lifelineId: ll.id,
          level: lvlName,
        },
      };

      glyphs[lvlGlyphId] = {
        id: lvlGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.node",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text: lvlName,
          align: "right",
        },
      };

      constraints.push(
        {
          id: `cst_contain_lvl_${ll.id}_${lvlIdx}`,
          type: "contain",
          parentRegionId: lvlRegionId,
          childIds: [lvlGlyphId],
          layout: "stack_v",
          align: "end",
          paddingToken: "space.xs",
        },
        {
          id: `cst_tr_x_lvl_${ll.id}_${lvlIdx}`,
          type: "track",
          fieldId: rootFieldId,
          entityId: lvlRegionId,
          trackId: "track_x_levels",
          alignInTrack: "end",
        },
        {
          id: `cst_tr_y_lvl_${ll.id}_${lvlIdx}`,
          type: "track",
          fieldId: rootFieldId,
          entityId: lvlRegionId,
          trackId: laneTrackId,
          alignInTrack: "center",
        }
      );
    });

    // Lifeline gap between consecutive lifelines
    if (llIdx > 0) {
      const prevLl = resolvedLifelines[llIdx - 1]!;
      const prevLastLaneId = `reg_ll_${prevLl.id}_${prevLl.levels.length - 1}`;
      constraints.push({
        id: `cst_dist_ll_gap_${llIdx - 1}`,
        type: "distribute",
        entityIds: [prevLastLaneId, firstLaneId],
        axis: "y",
        monotonic: true,
        gapToken: "space.md",
      });
    }

    // Lifeline header (`derived` on `y`, Pass-1 measured on `x`)
    const hdrRegionId = `reg_ll_hdr_${ll.id}`;
    const hdrGlyphId = `glyph_ll_${ll.id}`;
    const hdrIntervalId = `cst_iv_hdr_${ll.id}`;

    regions[hdrRegionId] = {
      id: hdrRegionId,
      kind: "region",
      zIndex: 5,
      semanticRole: ll.semanticRole ?? "entity.secondary",
      fieldId: rootFieldId,
      definition: { mode: "derived", sourceOperatorId: hdrIntervalId },
      clipChildren: false,
      tokenOverrides: {
        cornerRadius: NO_RADIUS,
        ...(ll.tokenOverrides ?? {}),
      },
      meta: {
        ...(ll.meta ?? {}),
        sourceMacro: "timing",
        role: "lifeline_header",
        lifelineId: ll.id,
      },
    };

    glyphs[hdrGlyphId] = {
      id: hdrGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId: rootFieldId,
      content: {
        contentType: "text",
        text: ll.label,
        align: "center",
      },
    };

    constraints.push(
      {
        id: `cst_contain_hdr_${ll.id}`,
        type: "contain",
        parentRegionId: hdrRegionId,
        childIds: [hdrGlyphId],
        layout: "stack_v",
        align: "center",
        paddingToken: "space.sm",
      },
      {
        id: `cst_tr_x_hdr_${ll.id}`,
        type: "track",
        fieldId: rootFieldId,
        entityId: hdrRegionId,
        trackId: "track_x_ll",
        alignInTrack: "center",
      },
      {
        id: hdrIntervalId,
        type: "interval",
        targetRegionId: hdrRegionId,
        axis: "y",
        startRefId: firstLaneId,
        endRefId: lastLaneId,
        thickness: "space.none",
        paddingToken: "space.lg",
      }
    );
  }

  // 2. Time ticks & 1.5px vertical dotted tick hairlines
  const firstOverallLaneId = `reg_ll_${resolvedLifelines[0]!.id}_0`;
  const lastLl = resolvedLifelines[resolvedLifelines.length - 1]!;
  const lastOverallLaneId = `reg_ll_${lastLl.id}_${lastLl.levels.length - 1}`;

  for (const step of timeSteps) {
    const tickRegionId = `reg_tick_${step.id}`;
    const tickGlyphId = `glyph_tick_${step.id}`;
    const ticklineRegionId = `reg_tickline_${step.id}`;
    const ticklineXId = `cst_iv_tickline_x_${step.id}`;

    // Invisible non-zero-radius spacer so `isLaneLikeRegion` stays `false`
    regions[tickRegionId] = {
      id: tickRegionId,
      kind: "region",
      zIndex: 1,
      semanticRole: "entity.secondary",
      fieldId: rootFieldId,
      definition: { mode: "parametric", shape: "rectangle" },
      clipChildren: false,
      tokenOverrides: {
        fill: TRANSPARENT,
        stroke: TRANSPARENT,
      },
      meta: {
        sourceMacro: "timing",
        role: "tick_spacer",
        tickId: step.id,
      },
    };

    glyphs[tickGlyphId] = {
      id: tickGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId: rootFieldId,
      content: {
        contentType: "text",
        text: step.label,
        align: "center",
      },
    };

    regions[ticklineRegionId] = {
      id: ticklineRegionId,
      kind: "region",
      zIndex: 2,
      semanticRole: "zone.frame",
      fieldId: rootFieldId,
      definition: { mode: "derived", sourceOperatorId: ticklineXId },
      clipChildren: false,
      tokenOverrides: {
        fill: TRANSPARENT,
        strokeDash: DOTTED_DASH,
        strokeWidth: HAIRLINE_WIDTH,
      },
      meta: {
        sourceMacro: "timing",
        role: "tick_hairline",
        tickId: step.id,
      },
    };

    constraints.push(
      {
        id: `cst_tr_x_tick_${step.id}`,
        type: "track",
        fieldId: rootFieldId,
        entityId: tickRegionId,
        trackId: `track_t_${step.id}`,
        alignInTrack: "stretch",
      },
      {
        id: `cst_anchor_tick_${step.id}`,
        type: "anchor",
        entityId: tickGlyphId,
        targetId: tickRegionId,
        position: "top",
      },
      {
        id: ticklineXId,
        type: "interval",
        targetRegionId: ticklineRegionId,
        axis: "x",
        startRefId: tickRegionId,
        endRefId: tickRegionId,
        spanMode: "center",
        thickness: TICK_HAIRLINE_THICKNESS,
      },
      {
        id: `cst_iv_tickline_y_${step.id}`,
        type: "interval",
        targetRegionId: ticklineRegionId,
        axis: "y",
        startRefId: firstOverallLaneId,
        endRefId: lastOverallLaneId,
        thickness: "space.none",
        paddingToken: "space.lg",
      }
    );
  }

  // 3. State pulses & vertical transitions (only when level changes across contiguous states)
  for (const ll of resolvedLifelines) {
    ll.states.forEach((st, stIdx) => {
      const pulseIntervalId = `cst_iv_pulse_${ll.id}_${stIdx}`;
      regions[st.regionId] = {
        id: st.regionId,
        kind: "region",
        zIndex: 6,
        semanticRole: st.semanticRole ?? "entity.primary",
        fieldId: rootFieldId,
        definition: { mode: "derived", sourceOperatorId: pulseIntervalId },
        clipChildren: false,
        tokenOverrides: {
          cornerRadius: SM_RADIUS,
          ...(st.tokenOverrides ?? {}),
        },
        meta: {
          ...(st.meta ?? {}),
          sourceMacro: "timing",
          role: "pulse",
          lifelineId: ll.id,
          stateIndex: stIdx,
          from: st.from,
          to: st.to,
          level: st.level,
        },
      };

      constraints.push(
        {
          id: pulseIntervalId,
          type: "interval",
          targetRegionId: st.regionId,
          axis: "x",
          startRefId: `reg_tick_${st.from}`,
          endRefId: `reg_tick_${st.to}`,
          thickness: pulseThickness,
        },
        {
          id: `cst_tr_y_pulse_${ll.id}_${stIdx}`,
          type: "track",
          fieldId: rootFieldId,
          entityId: st.regionId,
          trackId: `track_ll_${ll.id}_${st.levelIdx}`,
          alignInTrack: "center",
        }
      );

      if (st.label !== undefined) {
        const pulseGlyphId = `glyph_pulse_${ll.id}_${stIdx}`;
        glyphs[pulseGlyphId] = {
          id: pulseGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: {
            contentType: "text",
            text: st.label,
            align: "center",
          },
        };
        constraints.push({
          id: `cst_anchor_pulse_${ll.id}_${stIdx}`,
          type: "anchor",
          entityId: pulseGlyphId,
          targetId: st.regionId,
          position: "center",
        });
      }

      if (stIdx + 1 < ll.states.length) {
        const nextSt = ll.states[stIdx + 1]!;
        if (st.to === nextSt.from && st.level !== nextSt.level) {
          const transPathId = `path_trans_${ll.id}_${stIdx}`;
          paths[transPathId] = {
            id: transPathId,
            kind: "path",
            zIndex: 5,
            semanticRole: "connector.sync",
            fieldId: rootFieldId,
            curveType: "linear",
            start: { targetIds: [st.regionId], port: "right" },
            end: { targetIds: [nextSt.regionId], port: "left" },
            startMarker: "none",
            endMarker: "none",
            meta: {
              sourceMacro: "timing",
              role: "transition",
              lifelineId: ll.id,
              atTime: st.to,
              fromLevel: st.level,
              toLevel: nextSt.level,
            },
          };
        }
      }
    });
  }

  // 4. Optional inter-lifeline stimuli (`messages[]`)
  for (const msg of resolvedMessages) {
    const fromSpan = msg.fromState.toIdx - msg.fromState.fromIdx;
    const toSpan = msg.toState.toIdx - msg.toState.fromIdx;
    const tStart = clamp((msg.atIdx - msg.fromState.fromIdx) / fromSpan, 0.05, 0.95);
    const tEnd = clamp((msg.toIdx - msg.toState.fromIdx) / toSpan, 0.05, 0.95);
    const downward = msg.fromLifeline.index < msg.toLifeline.index;

    const pathId = `path_msg_${msg.msgId}`;
    const pathOverrides: Record<string, string | number> = {
      ...(msg.kind === "async" ? { strokeDash: DASHED_DASH } : {}),
      ...(msg.tokenOverrides ?? {}),
    };

    paths[pathId] = {
      id: pathId,
      kind: "path",
      zIndex: 7,
      semanticRole: msg.semanticRole ?? "connector.sync",
      fieldId: rootFieldId,
      curveType: "linear",
      start: {
        targetIds: [msg.fromState.regionId],
        port: downward ? "bottom" : "top",
        t: round4(tStart),
      },
      end: {
        targetIds: [msg.toState.regionId],
        port: downward ? "top" : "bottom",
        t: round4(tEnd),
      },
      startMarker: "none",
      endMarker: "arrow_filled",
      ...(Object.keys(pathOverrides).length > 0
        ? { tokenOverrides: pathOverrides }
        : {}),
      meta: {
        ...(msg.meta ?? {}),
        sourceMacro: "timing",
        role: "message",
        fromLifeline: msg.fromLifeline.id,
        toLifeline: msg.toLifeline.id,
        atTime: timeSteps[msg.atIdx]!.id,
        toTime: timeSteps[msg.toIdx]!.id,
        kind: msg.kind,
      },
    };

    if (msg.label !== undefined) {
      const msgGlyphId = `glyph_msg_${msg.msgId}`;
      glyphs[msgGlyphId] = {
        id: msgGlyphId,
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
        id: `cst_anchor_msg_${msg.msgId}`,
        type: "anchor",
        entityId: msgGlyphId,
        targetId: pathId,
        position: 0.5,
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
