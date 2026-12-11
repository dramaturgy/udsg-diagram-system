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
// 1. STRUCTURE MACRO INPUT TYPES
// ============================================================================

/**
 * UML structural classifier kinds. The container kinds (`package`, `component`,
 * `part`) and composite `parent` nesting unlock in Session 3 (`§2`).
 */
export type StructureNodeKind =
  | "class"
  | "interface"
  | "enum"
  | "object"
  | "stereotype"
  | "metaclass"
  | "node"
  | "artifact"
  | "package"
  | "component"
  | "part";

/** One classifier compartment band (each `items` entry is its own text line). */
export interface StructureCompartment {
  items: string[];
}

/** Border-mounted port (`reg_port_<nodeId>_<portId>`), connectable by relationships. */
export interface StructurePort {
  id: string;
  /** Optional port label (a labeled port grows to fit its text; a bare port is 12×12). */
  label?: string;
  position: "top" | "bottom" | "left" | "right";
  /** Normalized position along the parent edge (`0..1`, default `0.5`). */
  at?: number;
  semanticRole?: string;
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
  /**
   * `component` only: draw the two decorative left-edge tabs (default `true`).
   */
  tabs?: boolean;
  /** Optional border-mounted ports (composite-structure / component diagrams). */
  ports?: StructurePort[];
  /**
   * Container nesting: id of a parent `package` / `component` / `node` / `class`
   * node. Order-independent (children may be declared before their parent).
   */
  parent?: string;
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
  /** A `node.id`, a `node.id.port.id` pair, or a globally unique `port.id`. */
  from: string;
  /** A `node.id`, a `node.id.port.id` pair, or a globally unique `port.id`. */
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
const SOLID = "{primitives.border.dash.solid}";

/** Kinds that render as a leaf classifier box (no children). */
const CLASSIFIER_KINDS: ReadonlySet<string> = new Set([
  "class",
  "interface",
  "enum",
  "object",
  "stereotype",
  "metaclass",
  "node",
  "artifact",
  "part",
]);

/** Kinds that may host `parent` children (compound containers). */
const CONTAINER_KINDS: ReadonlySet<string> = new Set([
  "package",
  "component",
  "node",
  "class",
]);

const ALL_KINDS: ReadonlySet<string> = new Set([
  ...CLASSIFIER_KINDS,
  "package",
  "component",
]);

const PORT_POSITIONS: ReadonlySet<string> = new Set([
  "top",
  "bottom",
  "left",
  "right",
]);

/** Auto stereotype per kind (`class` / `object` / `package` / `part` have none). */
const AUTO_STEREOTYPE: Readonly<Record<StructureNodeKind, string | undefined>> = {
  class: undefined,
  interface: "\u2039interface\u203A",
  enum: "\u2039enumeration\u203A",
  object: undefined,
  stereotype: "\u2039stereotype\u203A",
  metaclass: "\u2039metaclass\u203A",
  node: "\u2039node\u203A",
  artifact: "\u2039artifact\u203A",
  package: undefined,
  component: "\u2039component\u203A",
  part: undefined,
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
 * - Container kinds (`package` / `component` / composite `class` / `node`) with
 *   `parent` children become a `ContainConstraint(layout: "free")` compound
 *   cluster (bottom-up, order-independent); `package` adds a sharp `rectangle`
 *   tab mounted on top with an `EncloseConstraint(axis: "x")`, and `component`
 *   adds two decorative left-edge tabs.
 * - `ports[]` mount `reg_port_<nodeId>_<portId>` sub-Regions on the node border,
 *   connectable via `nodeId.portId` / unique-port-id relationship endpoints.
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
  // 3a. Node registration & validation (order-independent)
  // --------------------------------------------------------------------------
  const nodeById = new Map<string, StructureNode>();

  input.nodes.forEach((node) => {
    const id = assertValidMacroId(node.id, "node");
    if (nodeById.has(id)) {
      throw new Error(`[UDSG StructureMacro] Duplicate node id "${id}".`);
    }
    nodeById.set(id, node);
  });

  for (const [nodeId, node] of nodeById) {
    if (!ALL_KINDS.has(node.kind)) {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" has invalid kind "${String(node.kind)}" (expected one of: ${[...ALL_KINDS].join(", ")}).`
      );
    }

    assertStringLabel(node.label, `node "${nodeId}"`);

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
    if (node.tabs !== undefined && typeof node.tabs !== "boolean") {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" tabs must be a boolean when provided.`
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

    if (node.ports !== undefined) {
      if (!Array.isArray(node.ports)) {
        throw new Error(
          `[UDSG StructureMacro] Node "${nodeId}" ports must be an array when provided.`
        );
      }
      const seenPortIds = new Set<string>();
      node.ports.forEach((port, idx) => {
        if (!port || typeof port !== "object") {
          throw new Error(
            `[UDSG StructureMacro] Node "${nodeId}" port #${idx} must be an object.`
          );
        }
        const portId = assertValidMacroId(port.id, `node "${nodeId}" port`);
        if (seenPortIds.has(portId)) {
          throw new Error(
            `[UDSG StructureMacro] Node "${nodeId}" has duplicate port id "${portId}".`
          );
        }
        seenPortIds.add(portId);
        if (!PORT_POSITIONS.has(port.position)) {
          throw new Error(
            `[UDSG StructureMacro] Node "${nodeId}" port "${portId}" has invalid position "${String(port.position)}" (expected "top", "bottom", "left", or "right").`
          );
        }
        if (port.at !== undefined && (typeof port.at !== "number" || port.at < 0 || port.at > 1)) {
          throw new Error(
            `[UDSG StructureMacro] Node "${nodeId}" port "${portId}" at must be a number in [0, 1] when provided.`
          );
        }
        if (port.label !== undefined && typeof port.label !== "string") {
          throw new Error(
            `[UDSG StructureMacro] Node "${nodeId}" port "${portId}" label must be a string when provided.`
          );
        }
        if (port.semanticRole !== undefined && typeof port.semanticRole !== "string") {
          throw new Error(
            `[UDSG StructureMacro] Node "${nodeId}" port "${portId}" semanticRole must be a string when provided.`
          );
        }
      });
    }
  }

  // Parent map + cycle / kind validation.
  const parentOf = new Map<string, string>();
  const childrenOf = new Map<string, string[]>();

  for (const [nodeId, node] of nodeById) {
    if (node.parent === undefined) continue;
    const parentId = assertValidMacroId(node.parent, `node "${nodeId}" parent`);
    if (parentId === nodeId) {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" cannot be its own parent.`
      );
    }
    if (!nodeById.has(parentId)) {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" references unknown parent "${node.parent}".`
      );
    }
    const parentKind = nodeById.get(parentId)!.kind;
    if (!CONTAINER_KINDS.has(parentKind)) {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" cannot have parent "${parentId}" (kind "${parentKind}" cannot contain children; expected one of: ${[...CONTAINER_KINDS].join(", ")}).`
      );
    }
    parentOf.set(nodeId, parentId);
    const list = childrenOf.get(parentId) ?? [];
    list.push(nodeId);
    childrenOf.set(parentId, list);
  }

  // Reject parent cycles.
  for (const nodeId of nodeById.keys()) {
    const seen = new Set<string>([nodeId]);
    let cursor = parentOf.get(nodeId);
    while (cursor !== undefined) {
      if (seen.has(cursor)) {
        throw new Error(
          `[UDSG StructureMacro] Node "${nodeId}" has a cyclic parent chain.`
        );
      }
      seen.add(cursor);
      cursor = parentOf.get(cursor);
    }
  }

  // Deterministic child order (independent of `parent` declaration order).
  for (const [parentId, list] of childrenOf) {
    childrenOf.set(parentId, [...list].sort((a, b) => a.localeCompare(b)));
  }

  // A node that is itself a container cannot also declare compartments
  // (`containByParent` allows one `ContainConstraint` per parent region).
  for (const [nodeId, node] of nodeById) {
    if (
      (childrenOf.get(nodeId)?.length ?? 0) > 0 &&
      node.compartments !== undefined &&
      node.compartments.length > 0
    ) {
      throw new Error(
        `[UDSG StructureMacro] Node "${nodeId}" cannot declare both "compartments" and container children.`
      );
    }
  }

  const depthCache = new Map<string, number>();
  const depthOf = (nodeId: string): number => {
    const cached = depthCache.get(nodeId);
    if (cached !== undefined) return cached;
    const parent = parentOf.get(nodeId);
    const depth = parent === undefined ? 0 : depthOf(parent) + 1;
    depthCache.set(nodeId, depth);
    return depth;
  };

  // Port index: `nodeId.portId` keys + globally unique bare port ids.
  const portRegionId = (nodeId: string, portId: string): EntityID =>
    `reg_port_${nodeId}_${portId}`;
  const portKey = (nodeId: string, portId: string): string => `${nodeId}.${portId}`;
  const portByKey = new Set<string>();
  const portOwners = new Map<string, string[]>();

  for (const [nodeId, node] of nodeById) {
    for (const port of node.ports ?? []) {
      portByKey.add(portKey(nodeId, port.id));
      const owners = portOwners.get(port.id) ?? [];
      owners.push(nodeId);
      portOwners.set(port.id, owners);
    }
  }

  const resolveEndpointTarget = (
    rawRef: unknown,
    idx: number,
    role: "source" | "target"
  ): EntityID => {
    if (typeof rawRef !== "string" || rawRef.length === 0) {
      throw new Error(
        `[UDSG StructureMacro] Relationship #${idx} has an invalid ${role} "${String(rawRef)}".`
      );
    }
    if (nodeById.has(rawRef)) return `reg_node_${rawRef}`;
    if (rawRef.includes(".")) {
      const parts = rawRef.split(".");
      if (
        parts.length !== 2 ||
        !ENTITY_ID_REGEX.test(parts[0]!) ||
        !ENTITY_ID_REGEX.test(parts[1]!)
      ) {
        throw new Error(
          `[UDSG StructureMacro] Relationship #${idx} has an invalid ${role} "${rawRef}" (expected "nodeId.portId").`
        );
      }
      const [nodeId, portId] = parts as [string, string];
      if (!nodeById.has(nodeId)) {
        throw new Error(
          `[UDSG StructureMacro] Relationship #${idx} references unknown ${role} "${rawRef}".`
        );
      }
      if (!portByKey.has(portKey(nodeId, portId))) {
        throw new Error(
          `[UDSG StructureMacro] Relationship #${idx} references unknown port target "${rawRef}".`
        );
      }
      return portRegionId(nodeId, portId);
    }
    if (!ENTITY_ID_REGEX.test(rawRef)) {
      throw new Error(
        `[UDSG StructureMacro] Relationship #${idx} has an invalid ${role} "${rawRef}".`
      );
    }
    const owners = portOwners.get(rawRef);
    if (owners && owners.length === 1) return portRegionId(owners[0]!, rawRef);
    if (owners && owners.length > 1) {
      throw new Error(
        `[UDSG StructureMacro] Relationship #${idx} ${role} "${rawRef}" is an ambiguous port id (declared on ${owners.join(", ")}); use "nodeId.portId".`
      );
    }
    throw new Error(
      `[UDSG StructureMacro] Relationship #${idx} references unknown ${role} "${rawRef}".`
    );
  };

  // --------------------------------------------------------------------------
  // 3b. Emit classifier nodes bottom-up (deepest nested parents first)
  // --------------------------------------------------------------------------
  const emitNode = (nodeId: string): void => {
    const node = nodeById.get(nodeId)!;
    const childIds = childrenOf.get(nodeId) ?? [];
    const isContainerNode = childIds.length > 0;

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

    const stereotype =
      node.stereotype !== undefined ? node.stereotype : AUTO_STEREOTYPE[node.kind];
    const hasStereotype = typeof stereotype === "string" && stereotype.length > 0;
    const hasIcon = typeof node.icon === "string" && node.icon.length > 0;

    const labelContent: Glyph["content"] = {
      contentType: "text",
      text: node.label,
      align: "center",
      ...(node.maxLabelWidth !== undefined ? { maxWidth: node.maxLabelWidth } : {}),
      ...(node.kind === "object" ? { decoration: "underline" as const } : {}),
    };

    /**
     * Registers the name-compartment content (stereotype / icon / label) and
     * returns its ordered child ids. `allowHeaderRow` composes `[icon, label]`
     * into a transparent `stack_h` row when both an icon and a stereotype exist.
     */
    const registerHeader = (allowHeaderRow: boolean): EntityID[] => {
      const headerChildren: EntityID[] = [];

      if (hasStereotype) {
        const stereoGlyphId = `glyph_stereo_${nodeId}`;
        glyphs[stereoGlyphId] = {
          id: stereoGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: { contentType: "text", text: stereotype!, align: "center" },
        };
        headerChildren.push(stereoGlyphId);
      }

      if (hasIcon && hasStereotype && allowHeaderRow) {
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

      return headerChildren;
    };

    const regionId = `reg_node_${nodeId}`;
    const isPackage = node.kind === "package";
    // Sharp `zone.boundary` body shared by empty + populated packages.
    const packageBodyOverrides: Record<string, string | number> = {
      ...nodeOverrides,
      cornerRadius: NO_RADIUS,
      strokeDash: SOLID,
    };

    if (isContainerNode) {
      // ---------------------------------------------------------------------
      // Container node: `reg_node_<id>` is a `layout: "free"` compound cluster.
      // ---------------------------------------------------------------------
      regions[regionId] = {
        id: regionId,
        kind: "region",
        zIndex: 2,
        semanticRole: isPackage ? "zone.boundary" : "entity.primary",
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: isPackage ? packageBodyOverrides : nodeFrameOverrides,
        meta: {
          ...(node.meta ?? {}),
          sourceMacro: "structure",
          nodeId,
          kind: node.kind,
          role: "container",
        },
      };

      const containerChildren: EntityID[] = [];

      // Composite containers carry their name as a top header band; packages
      // carry it in the mounted tab below.
      if (!isPackage) {
        containerChildren.push(...registerHeader(false));
      }

      for (const childId of childIds) {
        containerChildren.push(`reg_node_${childId}`);
      }

      constraints.push({
        id: `cst_contain_container_${nodeId}`,
        type: "contain",
        parentRegionId: regionId,
        childIds: containerChildren,
        layout: "free",
        align: "start",
        // Package padding clears a nested package's top tab (`pad >= tabHeight`)
        // so stacked tabs never collide.
        paddingToken: isPackage ? "space.xl" : "space.lg",
        // Match the leaf `stack_v` header gap so a container's `‹stereotype›` /
        // name line spacing is consistent with leaf classifiers.
        gapToken: "space.xs",
      });
    } else if (isPackage) {
      // ---------------------------------------------------------------------
      // Empty package: sharp `zone.boundary` body; the tab holds the name.
      // ---------------------------------------------------------------------
      regions[regionId] = {
        id: regionId,
        kind: "region",
        zIndex: 2,
        semanticRole: "zone.boundary",
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: packageBodyOverrides,
        meta: { ...(node.meta ?? {}), sourceMacro: "structure", nodeId, kind: node.kind },
      };
    } else if (node.compartments !== undefined && node.compartments.length > 0) {
      // ---------------------------------------------------------------------
      // Compartmented node: transparent outer frame over flush bands.
      // ---------------------------------------------------------------------
      const headerChildren = registerHeader(true);
      const wrapperChildren: EntityID[] = [];

      regions[regionId] = {
        id: regionId,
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
        parentRegionId: regionId,
        childIds: wrapperChildren,
        layout: "stack_v",
        align: "stretch",
        paddingToken: "space.none",
        gapToken: "space.none",
      });
    } else {
      // ---------------------------------------------------------------------
      // Single-compartment node: one `reg_node_<id>` containing the header.
      // ---------------------------------------------------------------------
      const headerChildren = registerHeader(true);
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

    // -----------------------------------------------------------------------
    // Package tab: sharp `rectangle` mounted on top, holding the name.
    // -----------------------------------------------------------------------
    if (isPackage) {
      const tabId = `reg_pkg_tab_${nodeId}`;
      regions[tabId] = {
        id: tabId,
        kind: "region",
        zIndex: 11,
        semanticRole: node.semanticRole ?? "entity.secondary",
        fieldId: rootFieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        tokenOverrides: { ...nodeOverrides, cornerRadius: NO_RADIUS },
        meta: { sourceMacro: "structure", role: "package_tab", nodeId },
      };
      const tabChildren = registerHeader(true);
      constraints.push({
        id: `cst_contain_pkg_tab_${nodeId}`,
        type: "contain",
        parentRegionId: tabId,
        childIds: tabChildren,
        layout: "stack_v",
        align: "center",
        paddingToken: "space.xs",
        gapToken: "space.xs",
      });
      constraints.push({
        id: `cst_mount_pkg_tab_${nodeId}`,
        type: "mount",
        entityId: tabId,
        parentRegionId: regionId,
        position: "top",
        at: 0.5,
      });
      constraints.push({
        id: `cst_enclose_pkg_tab_${nodeId}`,
        type: "enclose",
        entityId: tabId,
        targetId: regionId,
        axis: "x",
      });
    }

    // -----------------------------------------------------------------------
    // Decorative `component` left-edge tabs. Suppressed when a left-edge port
    // is present so the decorative tab never overlaps a functional port.
    // -----------------------------------------------------------------------
    const hasLeftPort = (node.ports ?? []).some((port) => port.position === "left");
    if (node.kind === "component" && node.tabs !== false && !hasLeftPort) {
      [0.22, 0.4].forEach((at, idx) => {
        const tabId = `reg_comp_tab_${nodeId}_${idx}`;
        regions[tabId] = {
          id: tabId,
          kind: "region",
          zIndex: 11,
          semanticRole: nodeRole,
          fieldId: rootFieldId,
          definition: { mode: "parametric", shape: "rectangle", width: 12, height: 6 },
          clipChildren: false,
          tokenOverrides: { ...nodeFrameOverrides },
          meta: { sourceMacro: "structure", role: "component_tab", nodeId, tabIndex: idx },
        };
        constraints.push({
          id: `cst_mount_comp_tab_${nodeId}_${idx}`,
          type: "mount",
          entityId: tabId,
          parentRegionId: regionId,
          position: "left",
          at,
        });
      });
    }

    // -----------------------------------------------------------------------
    // Border-mounted ports.
    // -----------------------------------------------------------------------
    for (const port of node.ports ?? []) {
      const portId = portRegionId(nodeId, port.id);
      const portMeta = {
        sourceMacro: "structure",
        role: "port",
        nodeId,
        portId: port.id,
      };

      if (port.label !== undefined) {
        regions[portId] = {
          id: portId,
          kind: "region",
          zIndex: 11,
          semanticRole: port.semanticRole ?? nodeRole,
          fieldId: rootFieldId,
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
          tokenOverrides: { ...nodeOverrides },
          meta: portMeta,
        };
        const portGlyphId = `glyph_port_${nodeId}_${port.id}`;
        glyphs[portGlyphId] = {
          id: portGlyphId,
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.node",
          fieldId: rootFieldId,
          content: { contentType: "text", text: port.label, align: "center" },
        };
        constraints.push({
          id: `cst_contain_port_${nodeId}_${port.id}`,
          type: "contain",
          parentRegionId: portId,
          childIds: [portGlyphId],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.xs",
          gapToken: "space.xs",
        });
      } else {
        regions[portId] = {
          id: portId,
          kind: "region",
          zIndex: 11,
          semanticRole: port.semanticRole ?? nodeRole,
          fieldId: rootFieldId,
          definition: { mode: "parametric", shape: "rectangle", width: 12, height: 12 },
          clipChildren: false,
          tokenOverrides: { ...nodeOverrides },
          meta: portMeta,
        };
      }

      constraints.push({
        id: `cst_mount_port_${nodeId}_${port.id}`,
        type: "mount",
        entityId: portId,
        parentRegionId: regionId,
        position: port.position,
        ...(port.at !== undefined ? { at: port.at } : {}),
      });
    }
  };

  const emissionOrder = [...nodeById.keys()].sort((a, b) => {
    const byDepth = depthOf(b) - depthOf(a);
    if (byDepth !== 0) return byDepth;
    return a.localeCompare(b);
  });
  for (const nodeId of emissionOrder) emitNode(nodeId);

  // --------------------------------------------------------------------------
  // 3c. Relationships
  // --------------------------------------------------------------------------
  const relationships = input.relationships ?? [];
  const usedRelationshipIds = new Set<string>();

  relationships.forEach((rel, idx) => {
    const fromTarget = resolveEndpointTarget(rel.from, idx, "source");
    const toTarget = resolveEndpointTarget(rel.to, idx, "target");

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
      const fromSlug = String(rel.from).replace(/\./g, "_");
      const toSlug = String(rel.to).replace(/\./g, "_");
      const candidate = `${fromSlug}_to_${toSlug}`;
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
        targetIds: [fromTarget],
        ...(rel.fromPort !== undefined ? { port: rel.fromPort } : {}),
      },
      end: {
        targetIds: [toTarget],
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
        from: rel.from,
        to: rel.to,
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
  // 3d. Notes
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
    if (!nodeById.has(attachTo)) {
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
