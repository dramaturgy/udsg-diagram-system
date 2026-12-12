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
  UniversalDiagramSceneGraph,
} from "@udsg/schema";

// ============================================================================
// 1. COMMUNICATION MACRO INPUT TYPES
// ============================================================================

export type CommunicationDirection = "TB" | "LR" | "BT" | "RL";
export type CommunicationParticipantKind = "object" | "rect" | "actor";
export type CommunicationMessageKind = "sync" | "async" | "reply";

export interface CommunicationParticipant {
  id: string;
  label: string;
  /** Participant visual kind (default `"object"`; `"rect"` aliases `"object"`). */
  kind?: CommunicationParticipantKind;
  /** Optional `‹stereotype›` line above the participant name. */
  stereotype?: string;
  /** Vector icon key (defaults to `"person"` when `kind === "actor"`). */
  icon?: string;
  /** Underline the participant name (default `true` for `"object"`/`"rect"`, `false` for `"actor"`). */
  underline?: boolean;
  semanticRole?: string;
  maxLabelWidth?: number;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface CommunicationMessage {
  id?: string;
  from: string;
  to: string;
  label: string;
  /** Optional UML sequence expression override (e.g. `"1a"`, `"1.1"`, `"2"`); defaults to 1-based array index (`"1"`, `"2"`, ...). */
  seq?: string;
  /** Optional `"[cond]"` guard formatted as `"<seq> <guard>: <label>"`. */
  guard?: string;
  /** Message semantics (default `"sync"`). */
  kind?: CommunicationMessageKind;
  fromPort?: PathEndpoint["port"];
  toPort?: PathEndpoint["port"];
  /** Connector trajectory (default `"orthogonal"`). */
  curveType?: PathCurveType;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface CommunicationMacroInput {
  macro: "communication";
  id?: string;
  themeId?: string;
  /** Layout direction (default `"LR"`). */
  direction?: CommunicationDirection;
  participants: CommunicationParticipant[];
  messages?: CommunicationMessage[];
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. PRESETS & HELPERS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const NO_RADIUS = "{primitives.radius.none}";
const NO_BORDER = "{primitives.border.width.none}";
const DASHED = "{primitives.border.dash.dashed}";
const TRANSPARENT = "none";

const DEFAULT_ACTOR_ICON = "person";

const DIRECTIONS: ReadonlySet<string> = new Set(["TB", "LR", "BT", "RL"]);
const PARTICIPANT_KINDS: ReadonlySet<string> = new Set([
  "object",
  "rect",
  "actor",
]);
const MESSAGE_KINDS: ReadonlySet<string> = new Set(["sync", "async", "reply"]);

/**
 * Known vector icon keys + aliases, mirroring `packages/renderer/icons.ts`
 * (the compiler intentionally does not depend on the renderer).
 */
const KNOWN_ICON_KEYS: ReadonlySet<string> = new Set([
  // Canonical icon keys.
  "activity",
  "alert",
  "bell",
  "box",
  "check",
  "clock",
  "cloud",
  "code",
  "cpu",
  "cross",
  "database",
  "dot",
  "file",
  "folder",
  "globe",
  "hard-drive",
  "info",
  "key",
  "layers",
  "lock",
  "mail",
  "monitor",
  "person",
  "search",
  "server",
  "settings",
  "shield",
  "smartphone",
  "terminal",
  "user",
  "users",
  "wifi",
  "zap",
  // Aliases.
  "api",
  "service",
  "db",
  "postgres",
  "storage",
  "disk",
  "gateway",
  "web",
  "browser",
  "auth",
  "security",
  "cache",
  "redis",
  "queue",
  "client",
  "mobile",
  "actor",
  "warning",
  "error",
]);

function assertValidMacroId(rawId: unknown, context: string): EntityID {
  if (
    typeof rawId !== "string" ||
    rawId.length === 0 ||
    !ENTITY_ID_REGEX.test(rawId)
  ) {
    throw new Error(
      `[UDSG CommunicationMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertNonEmptyString(raw: unknown, context: string): string {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    throw new Error(
      `[UDSG CommunicationMacro] ${context} must be a non-empty string.`
    );
  }
  return raw;
}

function normalizeIconKey(iconKey: string): string {
  return iconKey.trim().toLowerCase().replace(/_/g, "-");
}

function formatStereotype(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith("\u2039") && trimmed.endsWith("\u203A")) ||
    (trimmed.startsWith("\u00AB") && trimmed.endsWith("\u00BB"))
  ) {
    return trimmed;
  }
  return `\u2039${trimmed}\u203A`;
}

function formatGuard(raw: string | undefined): string {
  if (raw === undefined) return "";
  const trimmed = raw.trim();
  if (trimmed.length === 0) return "";
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
    return ` ${trimmed}`;
  }
  return ` [${trimmed}]`;
}

function directionalArrows(direction: CommunicationDirection): {
  forward: string;
  reverse: string;
} {
  switch (direction) {
    case "LR":
      return { forward: "\u2192 ", reverse: "\u2190 " };
    case "RL":
      return { forward: "\u2190 ", reverse: "\u2192 " };
    case "TB":
      return { forward: "\u2193 ", reverse: "\u2191 " };
    case "BT":
      return { forward: "\u2191 ", reverse: "\u2193 " };
  }
}

interface ResolvedMessage {
  index: number;
  id?: string;
  from: string;
  to: string;
  label: string;
  seq: string;
  guard?: string;
  kind: CommunicationMessageKind;
  fromPort?: PathEndpoint["port"];
  toPort?: PathEndpoint["port"];
  curveType: PathCurveType;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

// ============================================================================
// 3. COMMUNICATION MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `CommunicationMacroInput` (UML 2.5 communication
 * diagrams) into atomic UDSG primitives:
 *
 * - Root `topological` `field_root` (default `direction: "LR"`).
 * - Participants → sharp-cornered `reg_obj_<id>` object rectangles (`underline: true`
 *   default, optional `‹stereotype›` and `icon`, `stack_h` `[icon, name]` header
 *   row when both exist) or transparent `actor` stick-figures (`person` icon + label).
 * - Messages → grouped by canonical unordered participant pair `{u, v}` into a
 *   single `Path` per link (`path_link_<linkKey>`), oriented `first.from -> first.to`
 *   so reply messages never create Dagre 2-cycles, with all messages stacked into
 *   one anchored `glyph_link_<linkKey>` label pill (directional prefixes on
 *   bidirectional links; clean `"<seq>[ <guard>]: <label>"` on unidirectional and
 *   self-links).
 */
export function compileCommunicationMacro(
  input: CommunicationMacroInput
): UniversalDiagramSceneGraph {
  if (input.id !== undefined) {
    assertValidMacroId(input.id, "macro");
  }

  if (!Array.isArray(input.participants) || input.participants.length === 0) {
    throw new Error(
      "[UDSG CommunicationMacro] Communication diagram requires at least one participant."
    );
  }
  if (input.messages !== undefined && !Array.isArray(input.messages)) {
    throw new Error(
      '[UDSG CommunicationMacro] "messages" must be an array when provided.'
    );
  }

  const direction: CommunicationDirection = input.direction ?? "LR";
  if (!DIRECTIONS.has(direction)) {
    throw new Error(
      `[UDSG CommunicationMacro] Invalid direction "${String(input.direction)}" (expected "TB", "LR", "BT", or "RL").`
    );
  }

  const rootFieldId = "field_root";
  const fields: Record<EntityID, Field> = {};
  const regions: Record<EntityID, Region> = {};
  const paths: Record<EntityID, Path> = {};
  const glyphs: Record<EntityID, Glyph> = {};
  const constraints: SpatialConstraint[] = [];

  fields[rootFieldId] = {
    id: rootFieldId,
    kind: "field",
    zIndex: 0,
    semanticRole: "canvas.root",
    parentRegionId: null,
    mode: "topological",
    direction,
    collisionPolicy: "permeable",
    meta: {
      ...(input.meta ?? {}),
      sourceMacro: "communication",
      ...(input.id !== undefined ? { macroId: input.id } : {}),
    },
  };

  // --------------------------------------------------------------------------
  // 3a. Validate & emit participants
  // --------------------------------------------------------------------------
  const participantById = new Map<string, CommunicationParticipant>();

  for (const participant of input.participants) {
    if (!participant || typeof participant !== "object") {
      throw new Error(
        "[UDSG CommunicationMacro] Each participant must be an object."
      );
    }
    const id = assertValidMacroId(participant.id, "participant");
    if (participantById.has(id)) {
      throw new Error(
        `[UDSG CommunicationMacro] Duplicate participant id "${id}".`
      );
    }
    assertNonEmptyString(participant.label, `Participant "${id}" label`);

    const kind: CommunicationParticipantKind = participant.kind ?? "object";
    if (!PARTICIPANT_KINDS.has(kind)) {
      throw new Error(
        `[UDSG CommunicationMacro] Participant "${id}" has invalid kind "${String(participant.kind)}" (expected "object", "rect", or "actor").`
      );
    }
    if (
      participant.stereotype !== undefined &&
      typeof participant.stereotype !== "string"
    ) {
      throw new Error(
        `[UDSG CommunicationMacro] Participant "${id}" stereotype must be a string when provided.`
      );
    }
    if (
      participant.underline !== undefined &&
      typeof participant.underline !== "boolean"
    ) {
      throw new Error(
        `[UDSG CommunicationMacro] Participant "${id}" underline must be a boolean when provided.`
      );
    }
    if (
      participant.maxLabelWidth !== undefined &&
      (typeof participant.maxLabelWidth !== "number" ||
        !Number.isFinite(participant.maxLabelWidth) ||
        participant.maxLabelWidth <= 0)
    ) {
      throw new Error(
        `[UDSG CommunicationMacro] Participant "${id}" maxLabelWidth must be a positive number when provided.`
      );
    }

    const icon =
      kind === "actor"
        ? participant.icon ?? DEFAULT_ACTOR_ICON
        : participant.icon;
    if (icon !== undefined) {
      if (typeof icon !== "string" || icon.trim().length === 0) {
        throw new Error(
          `[UDSG CommunicationMacro] Participant "${id}" icon must be a non-empty string when provided.`
        );
      }
      if (!KNOWN_ICON_KEYS.has(normalizeIconKey(icon))) {
        throw new Error(
          `[UDSG CommunicationMacro] Participant "${id}" has unknown icon "${icon}".`
        );
      }
    }

    participantById.set(id, participant);
  }

  for (const [id, participant] of participantById) {
    const kind: CommunicationParticipantKind = participant.kind ?? "object";
    const isActor = kind === "actor";
    const regionId = `reg_obj_${id}`;
    const labelGlyphId = `glyph_obj_${id}`;
    const nodeRole = participant.semanticRole ?? "entity.primary";
    const hasStereotype =
      typeof participant.stereotype === "string" &&
      participant.stereotype.trim().length > 0;
    const icon = isActor
      ? participant.icon ?? DEFAULT_ACTOR_ICON
      : participant.icon;
    const hasIcon = typeof icon === "string" && icon.trim().length > 0;
    const underline = isActor
      ? participant.underline === true
      : participant.underline !== false;

    const labelContent: Glyph["content"] = {
      contentType: "text",
      text: participant.label,
      align: "center",
      decoration: underline ? "underline" : "none",
      ...(participant.maxLabelWidth !== undefined
        ? { maxWidth: participant.maxLabelWidth }
        : {}),
    };

    if (isActor) {
      regions[regionId] = {
        id: regionId,
        kind: "region",
        zIndex: 10,
        semanticRole: nodeRole,
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: {
          fill: TRANSPARENT,
          stroke: TRANSPARENT,
          ...(participant.tokenOverrides ?? {}),
        },
        meta: {
          ...(participant.meta ?? {}),
          sourceMacro: "communication",
          role: "participant",
          participantId: id,
          kind,
        },
      };

      const childIds: EntityID[] = [];
      if (hasStereotype) {
        const stereoGlyphId = `glyph_stereo_${id}`;
        glyphs[stereoGlyphId] = {
          id: stereoGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: {
            contentType: "text",
            text: formatStereotype(participant.stereotype!),
            align: "center",
          },
        };
        childIds.push(stereoGlyphId);
      }

      const iconGlyphId = `glyph_icon_${id}`;
      glyphs[iconGlyphId] = {
        id: iconGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.icon.default",
        fieldId: rootFieldId,
        content: {
          contentType: "vector_icon",
          iconKey: icon!,
          aspectRatio: 1,
        },
        tokenOverrides: { size: 28 },
      };
      childIds.push(iconGlyphId);

      glyphs[labelGlyphId] = {
        id: labelGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.node",
        fieldId: rootFieldId,
        content: labelContent,
      };
      childIds.push(labelGlyphId);

      constraints.push({
        id: `cst_contain_obj_${id}`,
        type: "contain",
        parentRegionId: regionId,
        childIds,
        layout: "stack_v",
        align: "center",
        paddingToken: "space.xs",
        gapToken: "space.xs",
      });
    } else {
      regions[regionId] = {
        id: regionId,
        kind: "region",
        zIndex: 10,
        semanticRole: nodeRole,
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: {
          cornerRadius: NO_RADIUS,
          ...(participant.tokenOverrides ?? {}),
        },
        meta: {
          ...(participant.meta ?? {}),
          sourceMacro: "communication",
          role: "participant",
          participantId: id,
          kind,
        },
      };

      const childIds: EntityID[] = [];
      if (hasStereotype) {
        const stereoGlyphId = `glyph_stereo_${id}`;
        glyphs[stereoGlyphId] = {
          id: stereoGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: {
            contentType: "text",
            text: formatStereotype(participant.stereotype!),
            align: "center",
          },
        };
        childIds.push(stereoGlyphId);
      }

      if (hasIcon && hasStereotype) {
        const rowRegionId = `reg_header_row_${id}`;
        const iconGlyphId = `glyph_icon_${id}`;

        regions[rowRegionId] = {
          id: rowRegionId,
          kind: "region",
          zIndex: 11,
          semanticRole: nodeRole,
          fieldId: rootFieldId,
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
          tokenOverrides: {
            fill: TRANSPARENT,
            strokeWidth: NO_BORDER,
          },
          meta: {
            sourceMacro: "communication",
            role: "header_row",
            participantId: id,
          },
        };

        glyphs[iconGlyphId] = {
          id: iconGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.icon.default",
          fieldId: rootFieldId,
          content: {
            contentType: "vector_icon",
            iconKey: icon!,
            aspectRatio: 1,
          },
        };

        glyphs[labelGlyphId] = {
          id: labelGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: labelContent,
        };

        constraints.push({
          id: `cst_contain_header_row_${id}`,
          type: "contain",
          parentRegionId: rowRegionId,
          childIds: [iconGlyphId, labelGlyphId],
          layout: "stack_h",
          align: "center",
          paddingToken: "space.none",
          gapToken: "space.xs",
        });

        childIds.push(rowRegionId);
      } else {
        if (hasIcon) {
          const iconGlyphId = `glyph_icon_${id}`;
          glyphs[iconGlyphId] = {
            id: iconGlyphId,
            kind: "glyph",
            zIndex: 12,
            semanticRole: "glyph.icon.default",
            fieldId: rootFieldId,
            content: {
              contentType: "vector_icon",
              iconKey: icon!,
              aspectRatio: 1,
            },
          };
          childIds.push(iconGlyphId);
        }

        glyphs[labelGlyphId] = {
          id: labelGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: labelContent,
        };
        childIds.push(labelGlyphId);
      }

      constraints.push({
        id: `cst_contain_obj_${id}`,
        type: "contain",
        parentRegionId: regionId,
        childIds,
        layout: "stack_v",
        align: "center",
        paddingToken: "space.md",
        gapToken: "space.xs",
      });
    }
  }

  // --------------------------------------------------------------------------
  // 3b. Validate & group messages by canonical unordered participant pair
  // --------------------------------------------------------------------------
  const rawMessages = input.messages ?? [];
  const seenMessageIds = new Set<string>();
  const groups = new Map<string, ResolvedMessage[]>();

  rawMessages.forEach((msg, index) => {
    if (!msg || typeof msg !== "object") {
      throw new Error(
        `[UDSG CommunicationMacro] Message #${index} must be an object.`
      );
    }

    let msgId: string | undefined;
    if (msg.id !== undefined) {
      msgId = assertValidMacroId(msg.id, "message");
      if (seenMessageIds.has(msgId)) {
        throw new Error(
          `[UDSG CommunicationMacro] Duplicate message id "${msgId}".`
        );
      }
      seenMessageIds.add(msgId);
    }

    if (typeof msg.from !== "string" || !participantById.has(msg.from)) {
      throw new Error(
        `[UDSG CommunicationMacro] Message #${index} references unknown participant "${String(msg.from)}" in "from".`
      );
    }
    if (typeof msg.to !== "string" || !participantById.has(msg.to)) {
      throw new Error(
        `[UDSG CommunicationMacro] Message #${index} references unknown participant "${String(msg.to)}" in "to".`
      );
    }

    assertNonEmptyString(msg.label, `Message #${index} label`);

    let seq: string;
    if (msg.seq !== undefined) {
      assertNonEmptyString(msg.seq, `Message #${index} seq`);
      seq = msg.seq.trim();
    } else {
      seq = String(index + 1);
    }

    if (msg.guard !== undefined && typeof msg.guard !== "string") {
      throw new Error(
        `[UDSG CommunicationMacro] Message #${index} guard must be a string when provided.`
      );
    }

    const kind: CommunicationMessageKind = msg.kind ?? "sync";
    if (!MESSAGE_KINDS.has(kind)) {
      throw new Error(
        `[UDSG CommunicationMacro] Message #${index} has invalid kind "${String(msg.kind)}" (expected "sync", "async", or "reply").`
      );
    }

    const [a, b] = msg.from <= msg.to ? [msg.from, msg.to] : [msg.to, msg.from];
    const pairKey = `${a}__${b}`;
    const list = groups.get(pairKey) ?? [];
    list.push({
      index,
      ...(msgId !== undefined ? { id: msgId } : {}),
      from: msg.from,
      to: msg.to,
      label: msg.label,
      seq,
      ...(msg.guard !== undefined ? { guard: msg.guard } : {}),
      kind,
      ...(msg.fromPort !== undefined ? { fromPort: msg.fromPort } : {}),
      ...(msg.toPort !== undefined ? { toPort: msg.toPort } : {}),
      curveType: msg.curveType ?? "orthogonal",
      ...(msg.semanticRole !== undefined ? { semanticRole: msg.semanticRole } : {}),
      ...(msg.tokenOverrides !== undefined ? { tokenOverrides: msg.tokenOverrides } : {}),
      ...(msg.meta !== undefined ? { meta: msg.meta } : {}),
    });
    groups.set(pairKey, list);
  });

  // --------------------------------------------------------------------------
  // 3c. Emit one `Path` + one stacked `Glyph` per unordered participant pair
  // --------------------------------------------------------------------------
  const usedLinkKeys = new Set<string>();
  const arrows = directionalArrows(direction);

  for (const linkMessages of groups.values()) {
    const first = linkMessages[0]!;
    const linkStart = first.from;
    const linkEnd = first.to;
    const isSelf = linkStart === linkEnd;
    const isBidirectional =
      !isSelf && linkMessages.some((m) => m.from === linkEnd && m.to === linkStart);

    const baseLinkKey = `${linkStart}_to_${linkEnd}`;
    let linkKey = baseLinkKey;
    let suffix = 2;
    while (usedLinkKeys.has(linkKey)) {
      linkKey = `${baseLinkKey}_${suffix}`;
      suffix++;
    }
    usedLinkKeys.add(linkKey);

    const pathId = `path_link_${linkKey}`;
    const glyphId = `glyph_link_${linkKey}`;

    let startMarker: MarkerType = "none";
    let endMarker: MarkerType = "none";
    let dashed = false;

    if (!isBidirectional) {
      const allNonSync = linkMessages.every((m) => m.kind !== "sync");
      if (allNonSync) {
        dashed = true;
        endMarker = "arrow_open";
      } else {
        dashed = false;
        endMarker = "arrow_filled";
      }
    }

    const pathOverrides: Record<string, string | number> = {
      ...(dashed ? { strokeDash: DASHED } : {}),
      ...(first.tokenOverrides ?? {}),
    };

    paths[pathId] = {
      id: pathId,
      kind: "path",
      zIndex: 5,
      semanticRole: first.semanticRole ?? "connector.sync",
      fieldId: rootFieldId,
      curveType: first.curveType,
      start: {
        targetIds: [`reg_obj_${linkStart}`],
        ...(first.fromPort !== undefined ? { port: first.fromPort } : {}),
      },
      end: {
        targetIds: [`reg_obj_${linkEnd}`],
        ...(first.toPort !== undefined ? { port: first.toPort } : {}),
      },
      startMarker,
      endMarker,
      ...(Object.keys(pathOverrides).length > 0
        ? { tokenOverrides: pathOverrides }
        : {}),
      meta: {
        ...(first.meta ?? {}),
        sourceMacro: "communication",
        role: isSelf ? "self_link" : isBidirectional ? "bidirectional_link" : "link",
        from: linkStart,
        to: linkEnd,
        messageCount: linkMessages.length,
        ...(linkMessages.some((m) => m.id !== undefined)
          ? { messageIds: linkMessages.map((m) => m.id ?? `msg_${m.index + 1}`) }
          : {}),
      },
    };

    const lines = linkMessages.map((msg) => {
      const core = `${msg.seq}${formatGuard(msg.guard)}: ${msg.label}`;
      if (!isBidirectional) return core;
      return `${msg.from === linkStart ? arrows.forward : arrows.reverse}${core}`;
    });

    glyphs[glyphId] = {
      id: glyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.edge",
      fieldId: rootFieldId,
      content: {
        contentType: "text",
        text: lines.join("\n"),
        align: lines.length > 1 ? "left" : "center",
      },
    };

    constraints.push({
      id: `cst_anchor_link_${linkKey}`,
      type: "anchor",
      entityId: glyphId,
      targetId: pathId,
      position: 0.5,
    });
  }

  return {
    version: "1.0.0",
    rootFieldId,
    themeId: input.themeId ?? "blueprint-light",
    entities: { fields, regions, paths, glyphs },
    operators: { booleans: [], constraints },
  };
}
