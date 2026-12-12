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
// 1. STATE MACRO INPUT TYPES
// ============================================================================

export type StateDirection = "TB" | "LR" | "BT" | "RL";

export type StateNodeKind =
  | "state"
  | "initial"
  | "final"
  | "choice"
  | "history"
  | "composite";

/** A state-machine node (simple state, pseudostate, or composite state). */
export interface StateNode {
  id: string;
  kind: StateNodeKind;
  /** Node label; optional for pseudostates. */
  label?: string;
  /** `entry / …` action lines (`state` / `composite` only). */
  entry?: string | string[];
  /** `exit / …` action lines (`state` / `composite` only). */
  exit?: string | string[];
  /** `do / …` action lines (`state` / `composite` only). */
  do?: string | string[];
  /** Nested child states (`composite` only); ids are globally unique. */
  children?: StateNode[];
  /** Deep-history marker (`H*`) — `history` only. */
  deep?: boolean;
  semanticRole?: string;
  maxLabelWidth?: number;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

/** A directed state transition (`connector.sync` orthogonal `arrow_filled` path). */
export interface StateTransition {
  /** Optional id; defaults to `<from>_to_<to>` (+ `_<idx>` on collision). */
  id?: string;
  from: string;
  to: string;
  label?: string;
  fromPort?: PathEndpoint["port"];
  toPort?: PathEndpoint["port"];
  curveType?: PathCurveType;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface StateMacroInput {
  macro: "state";
  id?: string;
  themeId?: string;
  /** Layout direction (default `"TB"`). */
  direction?: StateDirection;
  nodes: StateNode[];
  transitions?: StateTransition[];
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. PRESETS & HELPERS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const NEUTRAL_900 = "{primitives.color.neutral.900}";
const RADIUS_LG = "{primitives.radius.lg}";

const DIRECTIONS: ReadonlySet<string> = new Set(["TB", "LR", "BT", "RL"]);

const NODE_KINDS: ReadonlySet<string> = new Set([
  "state",
  "initial",
  "final",
  "choice",
  "history",
  "composite",
]);

/** Ink fill + stroke for the solid UML pseudostates (theme-safe on dark themes). */
const INK_OVERRIDES: Record<string, string> = {
  fill: NEUTRAL_900,
  stroke: NEUTRAL_900,
};

/** Intrinsic diameter of the `initial` filled pseudostate (px). */
const INITIAL_DIAMETER = 20;
/** Intrinsic diameter of the `final` stop ring (px). */
const FINAL_DIAMETER = 22;
/** Size of the `final` centered ink dot icon (px). */
const FINAL_DOT_SIZE = 12;
/** 1:1 diamond side for the `choice` pseudostate (px). */
const CHOICE_SIZE = 40;

function assertValidMacroId(rawId: unknown, context: string): EntityID {
  if (
    typeof rawId !== "string" ||
    rawId.length === 0 ||
    !ENTITY_ID_REGEX.test(rawId)
  ) {
    throw new Error(
      `[UDSG StateMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertStringLabel(rawLabel: unknown, context: string): string {
  if (typeof rawLabel !== "string") {
    throw new Error(
      `[UDSG StateMacro] Invalid ${context} label (expected string, got ${typeof rawLabel}).`
    );
  }
  return rawLabel;
}

/** Deterministic region-id prefix for a state node kind. */
function regionIdFor(node: StateNode): EntityID {
  const prefix =
    node.kind === "initial"
      ? "reg_init_"
      : node.kind === "final"
        ? "reg_final_"
        : node.kind === "choice"
          ? "reg_choice_"
          : node.kind === "history"
            ? "reg_hist_"
            : "reg_state_";
  return `${prefix}${node.id}`;
}

/**
 * Flattens `entry` / `exit` / `do` into `"<kw> / <value>"` lines (one per array
 * element), validating that every value is a string.
 */
function collectActionLines(
  node: StateNode,
  context: string
): string[] {
  const lines: string[] = [];

  const push = (keyword: string, raw?: string | string[]): void => {
    if (raw === undefined) return;
    const items = Array.isArray(raw) ? raw : [raw];
    for (const item of items) {
      if (typeof item !== "string") {
        throw new Error(
          `[UDSG StateMacro] Node ${context} "${keyword}" values must be strings.`
        );
      }
      lines.push(`${keyword} / ${item}`);
    }
  };

  push("entry", node.entry);
  push("exit", node.exit);
  push("do", node.do);
  return lines;
}

// ============================================================================
// 3. STATE MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `StateMacroInput` (UML state machine / statechart
 * diagrams) into atomic UDSG primitives:
 *
 * - Root `topological` `field_root` (default `direction: "TB"`).
 * - `state` → a rounded rectangle (`cornerRadius: radius.lg`) with a single
 *   `ContainConstraint(stack_v)` holding the centered name `Glyph` plus an
 *   optional left-aligned `entry / …` / `exit / …` / `do / …` action `Glyph`
 *   (no flush square `reg_comp_*` bands inside the rounded frame).
 * - `initial` → a compact ink-filled `circle` pseudostate.
 * - `final` → a compact stop ring hosting a centered ink `dot` vector icon.
 * - `choice` → a `diamond` (1:1 `{ 40, 40 }` when unlabeled).
 * - `history` → a compact `circle` holding a centered `"H"` / `"H*"` `Glyph`.
 * - `composite` → a `zone.boundary` `reg_state_<id>` whose `ContainConstraint`
 *   header holds the name `Glyph` and whose nested `permeable` `topological`
 *   child `Field` (`parentRegionId: reg_state_<id>`) hosts the child states, so
 *   `computeParentHeaderAllowance` reserves the header band.
 * - `transitions` → `connector.sync` orthogonal `arrow_filled` `Path`s with
 *   anchored guard labels; `from === to` self-transitions default both ports to
 *   `"right"`, and a `Path`'s `fieldId` resolves to the lowest common ancestor
 *   `Field` of its two endpoints (cross-hierarchy transitions).
 *
 * **Deferred:** orthogonal composite-state regions (a nested `track` field) are
 * intentionally out of scope — see `references/macros-catalog.md` / `SKILL.md`.
 */
export function compileStateMacro(
  input: StateMacroInput
): UniversalDiagramSceneGraph {
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new Error("[UDSG StateMacro] State diagram requires at least one node.");
  }
  if (input.transitions !== undefined && !Array.isArray(input.transitions)) {
    throw new Error('[UDSG StateMacro] "transitions" must be an array when provided.');
  }

  const direction = input.direction ?? "TB";
  if (!DIRECTIONS.has(direction)) {
    throw new Error(
      `[UDSG StateMacro] Invalid direction "${String(input.direction)}" (expected "TB", "LR", "BT", or "RL").`
    );
  }

  const fields: Record<EntityID, Field> = {};
  const regions: Record<EntityID, Region> = {};
  const paths: Record<EntityID, Path> = {};
  const glyphs: Record<EntityID, Glyph> = {};
  const constraints: SpatialConstraint[] = [];

  const rootFieldId = "field_root";

  fields[rootFieldId] = {
    id: rootFieldId,
    kind: "field",
    zIndex: 0,
    semanticRole: "canvas.root",
    parentRegionId: null,
    mode: "topological",
    direction,
    collisionPolicy: "permeable",
    ...(input.meta
      ? { meta: { ...input.meta, sourceMacro: "state" } }
      : { meta: { sourceMacro: "state" } }),
  };

  // --------------------------------------------------------------------------
  // 3a. Recursive registration & validation (globally-unique ids)
  // --------------------------------------------------------------------------
  interface FlatStateNode {
    node: StateNode;
    /** Owning Field id (`field_root` or a composite's nested `field_state_*`). */
    fieldId: EntityID;
    /** Immediate parent composite id (null for root nodes). */
    parentCompositeId: string | null;
  }

  const flat: FlatStateNode[] = [];
  const byId = new Map<string, FlatStateNode>();

  const registerNode = (
    node: StateNode,
    fieldId: EntityID,
    parentCompositeId: string | null
  ): void => {
    const nodeId = assertValidMacroId(node.id, "node");
    if (byId.has(nodeId)) {
      throw new Error(`[UDSG StateMacro] Duplicate node id "${nodeId}".`);
    }
    if (typeof node.kind !== "string" || !NODE_KINDS.has(node.kind)) {
      throw new Error(
        `[UDSG StateMacro] Node "${nodeId}" has invalid kind "${String(node.kind)}" (expected one of: ${[...NODE_KINDS].join(", ")}).`
      );
    }

    if (node.label !== undefined) {
      assertStringLabel(node.label, `node "${nodeId}"`);
    }

    const hasActions =
      node.entry !== undefined || node.exit !== undefined || node.do !== undefined;
    if (hasActions && node.kind !== "state" && node.kind !== "composite") {
      throw new Error(
        `[UDSG StateMacro] Node "${nodeId}" of kind "${node.kind}" cannot declare entry/exit/do (only "state" and "composite" support actions).`
      );
    }

    if (node.deep !== undefined) {
      if (typeof node.deep !== "boolean") {
        throw new Error(
          `[UDSG StateMacro] Node "${nodeId}" has non-boolean "deep" (expected boolean).`
        );
      }
      if (node.kind !== "history") {
        throw new Error(
          `[UDSG StateMacro] Node "${nodeId}" has "deep" but its kind "${node.kind}" is not "history".`
        );
      }
    }

    if (node.kind === "composite") {
      if (node.children !== undefined && !Array.isArray(node.children)) {
        throw new Error(
          `[UDSG StateMacro] Composite node "${nodeId}" "children" must be an array when provided.`
        );
      }
    } else if (node.children !== undefined) {
      throw new Error(
        `[UDSG StateMacro] Node "${nodeId}" of kind "${node.kind}" cannot declare "children" (only "composite" states nest).`
      );
    }

    const entry: FlatStateNode = { node, fieldId, parentCompositeId };
    byId.set(nodeId, entry);
    flat.push(entry);

    if (node.kind === "composite") {
      const childFieldId = `field_state_${nodeId}`;
      for (const child of node.children ?? []) {
        registerNode(child, childFieldId, nodeId);
      }
    }
  };

  for (const node of input.nodes) {
    registerNode(node, rootFieldId, null);
  }

  // --------------------------------------------------------------------------
  // 3b. Node registration maps (fields, glyph ids, region ids)
  // --------------------------------------------------------------------------
  const nodeFieldId = new Map<string, EntityID>();
  const regionIdByNode = new Map<string, EntityID>();

  for (const entry of flat) {
    nodeFieldId.set(entry.node.id, entry.fieldId);
    regionIdByNode.set(entry.node.id, regionIdFor(entry.node));
  }

  // --------------------------------------------------------------------------
  // 3c. Emit nodes → Regions / Glyphs / Constraints / nested Fields
  // --------------------------------------------------------------------------
  const pushLabelGlyph = (
    glyphId: string,
    fieldId: EntityID,
    text: string,
    align: "left" | "center" | "right",
    semanticRole: string,
    maxWidth: number | undefined,
    zIndex = 12
  ): void => {
    glyphs[glyphId] = {
      id: glyphId,
      kind: "glyph",
      zIndex,
      semanticRole,
      fieldId,
      content: {
        contentType: "text",
        text,
        align,
        ...(maxWidth !== undefined ? { maxWidth } : {}),
      },
    };
  };

  for (const entry of flat) {
    const node = entry.node;
    const nodeId = node.id;
    const fieldId = entry.fieldId;
    const regionId = regionIdByNode.get(nodeId)!;

    const baseMeta = {
      ...(node.meta ?? {}),
      sourceMacro: "state",
      nodeId,
      kind: node.kind,
    };

    const actionLines = collectActionLines(node, `"${nodeId}"`);

    switch (node.kind) {
      case "initial": {
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId,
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
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId,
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
        const dotGlyphId = `glyph_final_dot_${nodeId}`;
        glyphs[dotGlyphId] = {
          id: dotGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.icon.default",
          fieldId,
          content: { contentType: "vector_icon", iconKey: "dot", aspectRatio: 1 },
          tokenOverrides: {
            size: FINAL_DOT_SIZE,
            fill: NEUTRAL_900,
            stroke: NEUTRAL_900,
          },
          meta: { sourceMacro: "state", role: "final_dot", nodeId },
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

      case "choice": {
        if (node.label !== undefined) {
          regions[regionId] = {
            id: regionId,
            kind: "region",
            zIndex: 10,
            semanticRole: node.semanticRole ?? "entity.primary",
            fieldId,
            definition: { mode: "parametric", shape: "diamond" },
            clipChildren: false,
            ...(node.tokenOverrides ? { tokenOverrides: { ...node.tokenOverrides } } : {}),
            meta: baseMeta,
          };
          const labelGlyphId = `glyph_choice_${nodeId}`;
          pushLabelGlyph(
            labelGlyphId,
            fieldId,
            node.label,
            "center",
            "glyph.label.node",
            node.maxLabelWidth
          );
          constraints.push({
            id: `cst_contain_${nodeId}`,
            type: "contain",
            parentRegionId: regionId,
            childIds: [labelGlyphId],
            layout: "stack_v",
            align: "center",
            paddingToken: "space.sm",
            gapToken: "space.xs",
          });
        } else {
          regions[regionId] = {
            id: regionId,
            kind: "region",
            zIndex: 10,
            semanticRole: node.semanticRole ?? "entity.primary",
            fieldId,
            definition: {
              mode: "parametric",
              shape: "diamond",
              width: CHOICE_SIZE,
              height: CHOICE_SIZE,
            },
            clipChildren: false,
            ...(node.tokenOverrides ? { tokenOverrides: { ...node.tokenOverrides } } : {}),
            meta: baseMeta,
          };
        }
        break;
      }

      case "history": {
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId,
          definition: { mode: "parametric", shape: "circle" },
          clipChildren: false,
          ...(node.tokenOverrides ? { tokenOverrides: { ...node.tokenOverrides } } : {}),
          meta: { ...baseMeta, deep: node.deep === true },
        };
        const histGlyphId = `glyph_hist_${nodeId}`;
        pushLabelGlyph(
          histGlyphId,
          fieldId,
          node.deep === true ? "H*" : "H",
          "center",
          "glyph.label.edge",
          undefined
        );
        constraints.push({
          id: `cst_contain_${nodeId}`,
          type: "contain",
          parentRegionId: regionId,
          childIds: [histGlyphId],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.xs",
          gapToken: "space.xs",
        });
        break;
      }

      case "state": {
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 10,
          semanticRole: node.semanticRole ?? "entity.primary",
          fieldId,
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
          tokenOverrides: {
            cornerRadius: RADIUS_LG,
            ...(node.tokenOverrides ?? {}),
          },
          meta: baseMeta,
        };

        const childIds: EntityID[] = [];
        if (node.label !== undefined) {
          const labelGlyphId = `glyph_state_${nodeId}`;
          pushLabelGlyph(
            labelGlyphId,
            fieldId,
            node.label,
            "center",
            "glyph.label.node",
            node.maxLabelWidth
          );
          childIds.push(labelGlyphId);
        }
        if (actionLines.length > 0) {
          const actionsGlyphId = `glyph_actions_${nodeId}`;
          pushLabelGlyph(
            actionsGlyphId,
            fieldId,
            actionLines.join("\n"),
            "left",
            "entity.secondary",
            node.maxLabelWidth
          );
          childIds.push(actionsGlyphId);
        }

        if (childIds.length > 0) {
          constraints.push({
            id: `cst_contain_${nodeId}`,
            type: "contain",
            parentRegionId: regionId,
            childIds,
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
            gapToken: "space.xs",
          });
        }
        break;
      }

      case "composite": {
        regions[regionId] = {
          id: regionId,
          kind: "region",
          zIndex: 2,
          semanticRole: node.semanticRole ?? "zone.boundary",
          fieldId,
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
          ...(node.tokenOverrides ? { tokenOverrides: { ...node.tokenOverrides } } : {}),
          meta: { ...baseMeta, role: "composite_state" },
        };

        // Header `ContainConstraint(stack_v)` — `computeParentHeaderAllowance`
        // reserves this band before the nested child `Field` is placed below it,
        // and `collectRegionLabelGlyphBoxes` protects the title from transitions.
        const headerChildIds: EntityID[] = [];
        if (node.label !== undefined) {
          const headerGlyphId = `glyph_state_${nodeId}`;
          pushLabelGlyph(
            headerGlyphId,
            fieldId,
            node.label,
            "center",
            "glyph.label.node",
            node.maxLabelWidth
          );
          headerChildIds.push(headerGlyphId);
        }
        if (actionLines.length > 0) {
          const actionsGlyphId = `glyph_actions_${nodeId}`;
          pushLabelGlyph(
            actionsGlyphId,
            fieldId,
            actionLines.join("\n"),
            "left",
            "entity.secondary",
            node.maxLabelWidth
          );
          headerChildIds.push(actionsGlyphId);
        }
        if (headerChildIds.length > 0) {
          constraints.push({
            id: `cst_contain_${nodeId}`,
            type: "contain",
            parentRegionId: regionId,
            childIds: headerChildIds,
            layout: "stack_v",
            align: "center",
            paddingToken: "space.md",
            gapToken: "space.xs",
          });
        }

        const hasChildren = (node.children?.length ?? 0) > 0;
        if (hasChildren) {
          const childFieldId = `field_state_${nodeId}`;
          fields[childFieldId] = {
            id: childFieldId,
            kind: "field",
            zIndex: 0,
            semanticRole: "canvas.root",
            parentRegionId: regionId,
            mode: "topological",
            direction,
            collisionPolicy: "permeable",
            meta: { sourceMacro: "state", role: "composite_field", nodeId },
          };
        }
        break;
      }
    }
  }

  // --------------------------------------------------------------------------
  // 3d. Transitions → `connector.sync` `Path`s (+ anchored guard labels)
  // --------------------------------------------------------------------------
  const transitions = input.transitions ?? [];
  const usedTransitionIds = new Set<string>();

  /** Walks a `Field`'s ancestor chain (`parentRegionId` → owning `Field`). */
  const fieldChain = (fieldId: EntityID): EntityID[] => {
    const chain: EntityID[] = [];
    const seen = new Set<EntityID>();
    let cursor: EntityID | undefined = fieldId;
    while (cursor && !seen.has(cursor)) {
      seen.add(cursor);
      chain.push(cursor);
      const parentRegionId: EntityID | null | undefined = fields[cursor]?.parentRegionId;
      cursor = parentRegionId
        ? regions[parentRegionId]?.fieldId
        : undefined;
    }
    return chain;
  };

  /** Lowest common ancestor `Field` of two endpoint `Field`s. */
  const lowestCommonAncestorField = (a: EntityID, b: EntityID): EntityID => {
    const chainB = new Set(fieldChain(b));
    for (const candidate of fieldChain(a)) {
      if (chainB.has(candidate)) return candidate;
    }
    return rootFieldId;
  };

  transitions.forEach((transition, idx) => {
    if (typeof transition.from !== "string" || !byId.has(transition.from)) {
      throw new Error(
        `[UDSG StateMacro] Transition #${idx} references unknown source "${String(transition.from)}".`
      );
    }
    if (typeof transition.to !== "string" || !byId.has(transition.to)) {
      throw new Error(
        `[UDSG StateMacro] Transition #${idx} references unknown target "${String(transition.to)}".`
      );
    }

    let transitionId: string;
    if (transition.id !== undefined) {
      transitionId = assertValidMacroId(transition.id, "transition");
      if (usedTransitionIds.has(transitionId)) {
        throw new Error(`[UDSG StateMacro] Duplicate transition id "${transitionId}".`);
      }
    } else {
      const candidate = `${transition.from}_to_${transition.to}`;
      transitionId = usedTransitionIds.has(candidate) ? `${candidate}_${idx}` : candidate;
    }
    usedTransitionIds.add(transitionId);

    const fromRegionId = regionIdByNode.get(transition.from)!;
    const toRegionId = regionIdByNode.get(transition.to)!;
    const isSelf = transition.from === transition.to;
    // Self-transitions default to a right-face loop (matching the MCP `layout`
    // startPort/endPort telemetry; the auto-port would otherwise pick `bottom`).
    const fromPort = transition.fromPort ?? (isSelf ? "right" : undefined);
    const toPort = transition.toPort ?? (isSelf ? "right" : undefined);

    const pathId = `path_${transitionId}`;
    paths[pathId] = {
      id: pathId,
      kind: "path",
      zIndex: 5,
      semanticRole: transition.semanticRole ?? "connector.sync",
      fieldId: lowestCommonAncestorField(
        nodeFieldId.get(transition.from)!,
        nodeFieldId.get(transition.to)!
      ),
      curveType: transition.curveType ?? "orthogonal",
      start: {
        targetIds: [fromRegionId],
        ...(fromPort !== undefined ? { port: fromPort } : {}),
      },
      end: {
        targetIds: [toRegionId],
        ...(toPort !== undefined ? { port: toPort } : {}),
      },
      startMarker: "none" as MarkerType,
      endMarker: "arrow_filled" as MarkerType,
      ...(transition.tokenOverrides
        ? { tokenOverrides: { ...transition.tokenOverrides } }
        : {}),
      meta: {
        ...(transition.meta ?? {}),
        sourceMacro: "state",
        transitionId,
        from: transition.from,
        to: transition.to,
        selfTransition: isSelf,
      },
    };

    if (transition.label !== undefined) {
      const edgeGlyphId = `glyph_edge_${transitionId}`;
      pushLabelGlyph(
        edgeGlyphId,
        paths[pathId]!.fieldId,
        assertStringLabel(transition.label, `transition "${transitionId}" label`),
        "center",
        "glyph.label.edge",
        undefined
      );
      constraints.push({
        id: `cst_anchor_edge_${transitionId}`,
        type: "anchor",
        entityId: edgeGlyphId,
        targetId: pathId,
        position: 0.5,
      });
    }
  });

  return {
    version: "1.0.0",
    rootFieldId,
    themeId: input.themeId ?? "blueprint-light",
    entities: { fields, regions, paths, glyphs },
    operators: { booleans: [], constraints },
  };
}
