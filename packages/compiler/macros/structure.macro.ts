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
// 1. STRUCTURE MACRO INPUT TYPES (Session 2 — leaf classifier kinds only)
// ============================================================================

/**
 * Leaf UML classifier kinds. Session 3 (`§2`) unlocks the container kinds
 * (`package`, `component`, `part`); until then any other value is rejected.
 */
export type StructureNodeKind =
  | "class"
  | "interface"
  | "enum"
  | "object"
  | "stereotype"
  | "metaclass"
  | "node"
  | "artifact";

/** One classifier compartment band (each `items` entry is its own text line). */
export interface StructureCompartment {
  items: string[];
}

export interface StructureNode {
  id: string;
  kind: StructureNodeKind;
  label: string;
  /** Optional stereotype override (auto-derived per `kind`); `""` suppresses it. */
  stereotype?: string;
  /** Optional name-compartment vector icon. */
  icon?: string;
  /** Optional compartment bands rendered below the name compartment. */
  compartments?: StructureCompartment[];
  semanticRole?: string;
  maxLabelWidth?: number;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

/** UML relationship presets (markers / dash / default labels). */
export type StructureRelationshipKind =
  | "association"
  | "directed_association"
  | "inheritance"
  | "realization"
  | "aggregation"
  | "composition"
  | "dependency"
  | "include"
  | "extend"
  | "deploy";

export interface StructureRelationship {
  /** Optional id; defaults to `${from}_to_${to}` (+ `_${idx}` on collision). */
  id?: string;
  from: string;
  to: string;
  kind: StructureRelationshipKind;
  fromMultiplicity?: string;
  toMultiplicity?: string;
  label?: string;
  fromPort?: PathEndpoint["port"];
  toPort?: PathEndpoint["port"];
  fromMarker?: MarkerType;
  toMarker?: MarkerType;
  curveType?: PathCurveType;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface StructureNote {
  id: string;
  text: string;
  attachTo: string;
  side?: "left" | "right" | "top" | "bottom";
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface StructureMacroInput {
  macro: "structure";
  id?: string;
  themeId?: string;
  direction?: "TB" | "LR" | "BT" | "RL";
  nodes: StructureNode[];
  relationships?: StructureRelationship[];
  notes?: StructureNote[];
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. PRESETS & HELPERS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const NO_RADIUS = "{primitives.radius.none}";
const HAIRLINE = "{primitives.border.width.hairline}";
const NEUTRAL_400 = "{primitives.color.neutral.400}";
const DASHED = "{primitives.border.dash.dashed}";

const LEAF_KINDS: ReadonlySet<string> = new Set([
  "class",
  "interface",
  "enum",
  "object",
  "stereotype",
  "metaclass",
  "node",
  "artifact",
]);

/** Auto stereotype per kind (`class` / `object` have none). */
const AUTO_STEREOTYPE: Readonly<Record<StructureNodeKind, string | undefined>> = {
  class: undefined,
  interface: "\u2039interface\u203A",
  enum: "\u2039enumeration\u203A",
  object: undefined,
  stereotype: "\u2039stereotype\u203A",
  metaclass: "\u2039metaclass\u203A",
  node: "\u2039node\u203A",
  artifact: "\u2039artifact\u203A",
};

interface RelationshipPreset {
  startMarker: MarkerType;
  endMarker: MarkerType;
  dashed: boolean;
  label?: string;
}

const RELATIONSHIP_PRESETS: Readonly<
  Record<StructureRelationshipKind, RelationshipPreset>
> = {
  association: { startMarker: "none", endMarker: "none", dashed: false },
  directed_association: {
    startMarker: "none",
    endMarker: "arrow_open",
    dashed: false,
  },
  inheritance: {
    startMarker: "none",
    endMarker: "triangle_hollow",
    dashed: false,
  },
  realization: {
    startMarker: "none",
    endMarker: "triangle_hollow",
    dashed: true,
  },
  aggregation: {
    startMarker: "diamond_hollow",
    endMarker: "none",
    dashed: false,
  },
  composition: { startMarker: "diamond", endMarker: "none", dashed: false },
  dependency: { startMarker: "none", endMarker: "arrow_open", dashed: true },
  include: {
    startMarker: "none",
    endMarker: "arrow_open",
    dashed: true,
    label: "\u2039include\u203A",
  },
  extend: {
    startMarker: "none",
    endMarker: "arrow_open",
    dashed: true,
    label: "\u2039extend\u203A",
  },
  deploy: {
    startMarker: "none",
    endMarker: "arrow_open",
    dashed: true,
    label: "\u2039deploy\u203A",
  },
};

const RELATIONSHIP_KINDS: ReadonlySet<string> = new Set(
  Object.keys(RELATIONSHIP_PRESETS)
);

const NOTE_SIDES: ReadonlySet<string> = new Set([
  "left",
  "right",
  "top",
  "bottom",
]);

function assertValidMacroId(rawId: unknown, context: string): EntityID {
  if (
    typeof rawId !== "string" ||
    rawId.length === 0 ||
    !ENTITY_ID_REGEX.test(rawId)
  ) {
    throw new Error(
      `[UDSG StructureMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertStringLabel(rawLabel: unknown, context: string): string {
  if (typeof rawLabel !== "string") {
    throw new Error(
      `[UDSG StructureMacro] Invalid ${context} label (expected string, got ${typeof rawLabel}).`
    );
  }
  return rawLabel;
}

// ============================================================================
// 3. STRUCTURE MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `StructureMacroInput` (UML structural classifier
 * diagrams) into atomic UDSG primitives:
 *
 * - Each leaf classifier expands into a sharp-cornered `reg_node_<id>` frame
 *   (single `ContainConstraint` name compartment when `compartments` is empty,
 *   or a transparent `zIndex: 11` wrapper containing flush `zIndex: 10`
 *   `reg_comp_*` bands with `stack_v` / `align: "stretch"` / zero padding).
 * - `kind` auto-derives a `‹stereotype›` line (suppressible with `""`); an
 *   `icon` plus a stereotype compose a transparent `stack_h` header row.
 * - `object` underlines its name (`content.decoration: "underline"`).
 * - Relationships expand into `connector.sync` `Path`s with UML marker/dash
 *   presets plus `t = 0.15` / `0.85` multiplicity labels.
 * - Notes expand into `folded_corner` regions with dashed orthogonal callouts.
 */
export function compileStructureMacro(
  input: StructureMacroInput
): UniversalDiagramSceneGraph {
  if (!Array.isArray(input.nodes) || input.nodes.length === 0) {
    throw new Error("[UDSG StructureMacro] Structure diagram requires at least one node.");
  }
  if (input.relationships !== undefined && !Array.isArray(input.relationships)) {
    throw new Error('[UDSG StructureMacro] "relationships" must be an array when provided.');
  }
  if (input.notes !== undefined && !Array.isArray(input.notes)) {
    throw new Error('[UDSG StructureMacro] "notes" must be an array when provided.');
  }

  const direction = input.direction ?? "TB";
  if (
    direction !== "TB" &&
    direction !== "LR" &&
    direction !== "BT" &&
    direction !== "RL"
  ) {
    throw new Error(
      `[UDSG StructureMacro] Invalid direction "${String(input.direction)}" (expected "TB", "LR", "BT", or "RL").`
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
    ...(input.meta
      ? { meta: { ...input.meta, sourceMacro: "structure" } }
      : { meta: { sourceMacro: "structure" } }),
  };

  // --------------------------------------------------------------------------
  // 3a. Classifier nodes
  // --------------------------------------------------------------------------
  const seenNodeIds = new Set<string>();

  for (const node of input.nodes) {
    const nodeId = assertValidMacroId(node.id, "node");
    if (seenNodeIds.has(nodeId)) {
      throw new Error(`[UDSG StructureMacro] Duplicate node id "${nodeId}".`);
    }
    seenNodeIds.add(nodeId);

    if (!LEAF_KINDS.has(node.kind)) {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" has invalid kind "${String(node.kind)}" (expected one of: ${[...LEAF_KINDS].join(", ")}).`
      );
    }

    const label = assertStringLabel(node.label, `node "${nodeId}"`);

    if (node.stereotype !== undefined && typeof node.stereotype !== "string") {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" stereotype must be a string when provided.`
      );
    }
    if (node.icon !== undefined && (typeof node.icon !== "string" || node.icon.length === 0)) {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" icon must be a non-empty string when provided.`
      );
    }
    if (node.compartments !== undefined) {
      if (!Array.isArray(node.compartments)) {
        throw new Error(
          `[UDSG StructureMacro] Node "${nodeId}" compartments must be an array when provided.`
        );
      }
      node.compartments.forEach((comp, idx) => {
        if (
          !comp ||
          typeof comp !== "object" ||
          !Array.isArray(comp.items) ||
          comp.items.some((it) => typeof it !== "string")
        ) {
          throw new Error(
            `[UDSG StructureMacro] Node "${nodeId}" compartment #${idx} must provide an "items" array of strings.`
          );
        }
      });
    }

    const nodeRole = node.semanticRole ?? "entity.primary";
    const nodeOverrides = { ...(node.tokenOverrides ?? {}) };
    // Every classifier kind uses sharp corners across all 4 themes.
    const nodeFrameOverrides: Record<string, string | number> = {
      ...nodeOverrides,
      cornerRadius: NO_RADIUS,
    };
    const seamOverrides: Record<string, string | number> = {
      ...nodeOverrides,
      stroke: NEUTRAL_400,
      strokeWidth: HAIRLINE,
      cornerRadius: NO_RADIUS,
    };

    // Resolve the effective stereotype (`""` suppresses; `class`/`object` have none).
    const stereotype =
      node.stereotype !== undefined
        ? node.stereotype
        : AUTO_STEREOTYPE[node.kind];
    const hasStereotype = typeof stereotype === "string" && stereotype.length > 0;
    const hasIcon = typeof node.icon === "string" && node.icon.length > 0;

    // Name-compartment content: stereotype + (icon + label row when both present).
    const headerChildren: EntityID[] = [];

    if (hasStereotype) {
      const stereoGlyphId = `glyph_stereo_${nodeId}`;
      glyphs[stereoGlyphId] = {
        id: stereoGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.node",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text: stereotype!,
          align: "center",
        },
      };
      headerChildren.push(stereoGlyphId);
    }

    const labelContent = {
      contentType: "text" as const,
      text: label,
      align: "center" as const,
      ...(node.maxLabelWidth !== undefined ? { maxWidth: node.maxLabelWidth } : {}),
      ...(node.kind === "object" ? { decoration: "underline" as const } : {}),
    };

    if (hasIcon && hasStereotype) {
      // `icon` + `stereotype`: compose `[icon, label]` in a transparent `stack_h`
      // header row below the stereotype line inside `stack_v`.
      const rowRegionId = `reg_header_row_${nodeId}`;
      const iconGlyphId = `glyph_icon_${nodeId}`;
      const labelGlyphId = `glyph_node_${nodeId}`;

      regions[rowRegionId] = {
        id: rowRegionId,
        kind: "region",
        zIndex: 11,
        semanticRole: nodeRole,
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: { fill: "none", strokeWidth: "{primitives.border.width.none}" },
        meta: { sourceMacro: "structure", role: "header_row", nodeId },
      };

      glyphs[iconGlyphId] = {
        id: iconGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.icon.default",
        fieldId: rootFieldId,
        content: { contentType: "vector_icon", iconKey: node.icon!, aspectRatio: 1 },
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
        id: `cst_contain_header_row_${nodeId}`,
        type: "contain",
        parentRegionId: rowRegionId,
        childIds: [iconGlyphId, labelGlyphId],
        layout: "stack_h",
        align: "center",
        paddingToken: "space.none",
        gapToken: "space.xs",
      });

      headerChildren.push(rowRegionId);
    } else {
      if (hasIcon) {
        const iconGlyphId = `glyph_icon_${nodeId}`;
        glyphs[iconGlyphId] = {
          id: iconGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.icon.default",
          fieldId: rootFieldId,
          content: { contentType: "vector_icon", iconKey: node.icon!, aspectRatio: 1 },
        };
        headerChildren.push(iconGlyphId);
      }
      const labelGlyphId = `glyph_node_${nodeId}`;
      glyphs[labelGlyphId] = {
        id: labelGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.node",
        fieldId: rootFieldId,
        content: labelContent,
      };
      headerChildren.push(labelGlyphId);
    }

    if (node.compartments !== undefined && node.compartments.length > 0) {
      // Compartmented node: transparent outer frame on top of flush bands.
      const wrapperId = `reg_node_${nodeId}`;
      const wrapperChildren: EntityID[] = [];

      regions[wrapperId] = {
        id: wrapperId,
        kind: "region",
        zIndex: 11,
        semanticRole: nodeRole,
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: {
          ...nodeFrameOverrides,
          fill: "none",
        },
        meta: { ...(node.meta ?? {}), sourceMacro: "structure", nodeId, kind: node.kind },
      };

      // Header (name) compartment
      const headerCompId = `reg_comp_${nodeId}_header`;
      regions[headerCompId] = {
        id: headerCompId,
        kind: "region",
        zIndex: 10,
        semanticRole: nodeRole,
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: seamOverrides,
        meta: { sourceMacro: "structure", role: "compartment_header", nodeId },
      };
      constraints.push({
        id: `cst_contain_comp_${nodeId}_header`,
        type: "contain",
        parentRegionId: headerCompId,
        childIds: headerChildren,
        layout: "stack_v",
        align: "center",
        paddingToken: "space.md",
        gapToken: "space.xs",
      });
      wrapperChildren.push(headerCompId);

      // Body compartments (one band per `compartments[]` entry).
      node.compartments.forEach((comp, idx) => {
        const compId = `reg_comp_${nodeId}_${idx}`;
        const compGlyphId = `glyph_comp_${nodeId}_${idx}`;

        regions[compId] = {
          id: compId,
          kind: "region",
          zIndex: 10,
          semanticRole: nodeRole,
          fieldId: rootFieldId,
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
          tokenOverrides: seamOverrides,
          meta: { sourceMacro: "structure", role: "compartment", nodeId, compartmentIndex: idx },
        };
        glyphs[compGlyphId] = {
          id: compGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: {
            contentType: "text",
            text: comp.items.join("\n"),
            align: "left",
            ...(node.maxLabelWidth !== undefined ? { maxWidth: node.maxLabelWidth } : {}),
          },
        };
        constraints.push({
          id: `cst_contain_comp_${nodeId}_${idx}`,
          type: "contain",
          parentRegionId: compId,
          childIds: [compGlyphId],
          layout: "stack_v",
          align: "start",
          paddingToken: "space.md",
          gapToken: "space.xs",
        });
        wrapperChildren.push(compId);
      });

      constraints.push({
        id: `cst_contain_node_${nodeId}`,
        type: "contain",
        parentRegionId: wrapperId,
        childIds: wrapperChildren,
        layout: "stack_v",
        align: "stretch",
        paddingToken: "space.none",
        gapToken: "space.none",
      });
    } else {
      // Single-compartment node: one `reg_node_<id>` containing the header content.
      const regionId = `reg_node_${nodeId}`;
      regions[regionId] = {
        id: regionId,
        kind: "region",
        zIndex: 10,
        semanticRole: nodeRole,
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: nodeFrameOverrides,
        meta: { ...(node.meta ?? {}), sourceMacro: "structure", nodeId, kind: node.kind },
      };
      constraints.push({
        id: `cst_contain_node_${nodeId}`,
        type: "contain",
        parentRegionId: regionId,
        childIds: headerChildren,
        layout: "stack_v",
        align: "center",
        paddingToken: "space.md",
        gapToken: "space.xs",
      });
    }
  }

  // --------------------------------------------------------------------------
  // 3b. Relationships
  // --------------------------------------------------------------------------
  const relationships = input.relationships ?? [];
  const usedRelationshipIds = new Set<string>();

  relationships.forEach((rel, idx) => {
    const fromId = assertValidMacroId(rel.from, "relationship.from");
    const toId = assertValidMacroId(rel.to, "relationship.to");

    if (!seenNodeIds.has(fromId)) {
      throw new Error(
        `[UDSG StructureMacro] Relationship #${idx} references unknown source "${rel.from}".`
      );
    }
    if (!seenNodeIds.has(toId)) {
      throw new Error(
        `[UDSG StructureMacro] Relationship #${idx} references unknown target "${rel.to}".`
      );
    }
    if (!RELATIONSHIP_KINDS.has(rel.kind)) {
      throw new Error(
        `[UDSG StructureMacro] Relationship #${idx} has invalid kind "${String(rel.kind)}" (expected one of: ${[...RELATIONSHIP_KINDS].join(", ")}).`
      );
    }

    let relId: string;
    if (rel.id !== undefined) {
      relId = assertValidMacroId(rel.id, "relationship");
      if (usedRelationshipIds.has(relId)) {
        throw new Error(`[UDSG StructureMacro] Duplicate relationship id "${relId}".`);
      }
    } else {
      const candidate = `${fromId}_to_${toId}`;
      relId = usedRelationshipIds.has(candidate) ? `${candidate}_${idx}` : candidate;
    }
    usedRelationshipIds.add(relId);

    const preset = RELATIONSHIP_PRESETS[rel.kind];
    const pathId = `path_${relId}`;

    const pathOverrides: Record<string, string | number> = {
      ...(preset.dashed ? { strokeDash: DASHED } : {}),
      ...(rel.tokenOverrides ?? {}),
    };

    paths[pathId] = {
      id: pathId,
      kind: "path",
      zIndex: 5,
      semanticRole: rel.semanticRole ?? "connector.sync",
      fieldId: rootFieldId,
      curveType: rel.curveType ?? "orthogonal",
      start: {
        targetIds: [`reg_node_${fromId}`],
        ...(rel.fromPort !== undefined ? { port: rel.fromPort } : {}),
      },
      end: {
        targetIds: [`reg_node_${toId}`],
        ...(rel.toPort !== undefined ? { port: rel.toPort } : {}),
      },
      startMarker: rel.fromMarker ?? preset.startMarker,
      endMarker: rel.toMarker ?? preset.endMarker,
      ...(Object.keys(pathOverrides).length > 0
        ? { tokenOverrides: { ...pathOverrides } }
        : {}),
      meta: {
        ...(rel.meta ?? {}),
        sourceMacro: "structure",
        relationshipId: relId,
        from: fromId,
        to: toId,
        kind: rel.kind,
      },
    };

    // Main label (explicit or preset default for include/extend/deploy).
    const labelText = rel.label ?? preset.label;
    if (labelText !== undefined) {
      const labelGlyphId = `glyph_rel_${relId}`;
      glyphs[labelGlyphId] = {
        id: labelGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.edge",
        fieldId: rootFieldId,
        content: { contentType: "text", text: labelText, align: "center" },
      };
      constraints.push({
        id: `cst_anchor_rel_${relId}`,
        type: "anchor",
        entityId: labelGlyphId,
        targetId: pathId,
        position: 0.5,
      });
    }

    if (rel.fromMultiplicity !== undefined) {
      const fromGlyphId = `glyph_rel_${relId}_from_mult`;
      glyphs[fromGlyphId] = {
        id: fromGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.edge",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text: assertStringLabel(rel.fromMultiplicity, `relationship "${relId}" fromMultiplicity`),
          align: "center",
        },
      };
      constraints.push({
        id: `cst_anchor_rel_${relId}_from_mult`,
        type: "anchor",
        entityId: fromGlyphId,
        targetId: pathId,
        position: 0.15,
      });
    }

    if (rel.toMultiplicity !== undefined) {
      const toGlyphId = `glyph_rel_${relId}_to_mult`;
      glyphs[toGlyphId] = {
        id: toGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.edge",
        fieldId: rootFieldId,
        content: {
          contentType: "text",
          text: assertStringLabel(rel.toMultiplicity, `relationship "${relId}" toMultiplicity`),
          align: "center",
        },
      };
      constraints.push({
        id: `cst_anchor_rel_${relId}_to_mult`,
        type: "anchor",
        entityId: toGlyphId,
        targetId: pathId,
        position: 0.85,
      });
    }
  });

  // --------------------------------------------------------------------------
  // 3c. Notes
  // --------------------------------------------------------------------------
  const notes = input.notes ?? [];
  const seenNoteIds = new Set<string>();
  const isHorizontal = direction === "LR" || direction === "RL";

  for (const note of notes) {
    const noteId = assertValidMacroId(note.id, "note");
    if (seenNoteIds.has(noteId)) {
      throw new Error(`[UDSG StructureMacro] Duplicate note id "${noteId}".`);
    }
    seenNoteIds.add(noteId);

    const text = assertStringLabel(note.text, `note "${noteId}"`);
    const attachTo = assertValidMacroId(note.attachTo, "note.attachTo");
    if (!seenNodeIds.has(attachTo)) {
      throw new Error(
        `[UDSG StructureMacro] Note "${noteId}" references unknown attachTo "${note.attachTo}".`
      );
    }
    const side = note.side ?? "left";
    if (!NOTE_SIDES.has(side)) {
      throw new Error(
        `[UDSG StructureMacro] Note "${noteId}" has invalid side "${String(note.side)}" (expected "left", "right", "top", or "bottom").`
      );
    }

    const noteRegionId = `reg_note_${noteId}`;
    const noteGlyphId = `glyph_note_${noteId}`;

    regions[noteRegionId] = {
      id: noteRegionId,
      kind: "region",
      zIndex: 10,
      semanticRole: note.semanticRole ?? "entity.secondary",
      fieldId: rootFieldId,
      definition: { mode: "parametric", shape: "folded_corner" },
      clipChildren: false,
      ...(note.tokenOverrides ? { tokenOverrides: { ...note.tokenOverrides } } : {}),
      meta: { ...(note.meta ?? {}), sourceMacro: "structure", role: "note", noteId },
    };

    glyphs[noteGlyphId] = {
      id: noteGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId: rootFieldId,
      content: { contentType: "text", text, align: "center" },
    };

    constraints.push({
      id: `cst_contain_note_${noteId}`,
      type: "contain",
      parentRegionId: noteRegionId,
      childIds: [noteGlyphId],
      layout: "stack_v",
      align: "center",
      paddingToken: "space.md",
      gapToken: "space.xs",
    });

    // Map `side` to a Dagre rank direction so the note never floats to rank 0.
    const noteLeads = isHorizontal
      ? side === "left" || side === "top"
      : side === "top" || side === "left";
    const startTargetIds = noteLeads
      ? [noteRegionId]
      : [`reg_node_${attachTo}`];
    const endTargetIds = noteLeads
      ? [`reg_node_${attachTo}`]
      : [noteRegionId];

    paths[`path_note_${noteId}_to_${attachTo}`] = {
      id: `path_note_${noteId}_to_${attachTo}`,
      kind: "path",
      zIndex: 5,
      semanticRole: "connector.sync",
      fieldId: rootFieldId,
      curveType: "orthogonal",
      start: { targetIds: startTargetIds },
      end: { targetIds: endTargetIds },
      startMarker: "none",
      endMarker: "none",
      tokenOverrides: { strokeDash: DASHED, stroke: NEUTRAL_400 },
      meta: {
        sourceMacro: "structure",
        role: "note_anchor",
        noteId,
        attachTo,
        side,
      },
    };
  }

  return {
    version: "1.0.0",
    rootFieldId,
    themeId: input.themeId ?? "blueprint-light",
    entities: { fields, regions, paths, glyphs },
    operators: { booleans: [], constraints },
  };
}
