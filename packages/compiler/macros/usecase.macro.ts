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
// 1. USE CASE MACRO INPUT TYPES
// ============================================================================

export type UseCaseDirection = "TB" | "LR" | "BT" | "RL";
export type UseCaseActorSide = "left" | "right";
export type UseCaseRelationshipKind =
  | "association"
  | "include"
  | "extend"
  | "generalization";

/** Optional system boundary (`reg_system`) drawn around the use cases. */
export interface UseCaseSystem {
  /** Optional stable id (recorded in `meta`; the Region id is always `reg_system`). */
  id?: string;
  label: string;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
}

export interface UseCaseActor {
  id: string;
  label: string;
  /** Vector icon key (default `"person"`). */
  icon?: string;
  /** Which side of the system boundary the actor is laid out on (default `"left"`). */
  side?: UseCaseActorSide;
  semanticRole?: string;
  maxLabelWidth?: number;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface UseCaseNode {
  id: string;
  label: string;
  semanticRole?: string;
  maxLabelWidth?: number;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface UseCaseRelationship {
  /** Optional id; defaults to `<from>_to_<to>` (+ `_<idx>` on collision). */
  id?: string;
  /** An `actor.id` or `usecase.id`. */
  from: string;
  /** An `actor.id` or `usecase.id`. */
  to: string;
  kind: UseCaseRelationshipKind;
  label?: string;
  fromPort?: PathEndpoint["port"];
  toPort?: PathEndpoint["port"];
  curveType?: PathCurveType;
  semanticRole?: string;
  tokenOverrides?: Record<string, string | number>;
  meta?: Record<string, unknown>;
}

export interface UseCaseMacroInput {
  macro: "usecase";
  id?: string;
  themeId?: string;
  /** System boundary label; a bare string or a `{ label, semanticRole, tokenOverrides }` object. */
  system?: string | UseCaseSystem;
  /** Layout direction (default `"LR"` — actor-left / system-center / actor-right). */
  direction?: UseCaseDirection;
  actors: UseCaseActor[];
  usecases: UseCaseNode[];
  relationships?: UseCaseRelationship[];
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. PRESETS & HELPERS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

const DASHED = "{primitives.border.dash.dashed}";
const TRANSPARENT = "none";

const DIRECTIONS: ReadonlySet<string> = new Set(["TB", "LR", "BT", "RL"]);
const ACTOR_SIDES: ReadonlySet<string> = new Set(["left", "right"]);

const DEFAULT_ACTOR_ICON = "person";

/**
 * Known vector icon keys + aliases, mirroring the `packages/renderer/icons.ts`
 * registry (the compiler intentionally does not depend on the renderer). Keys are
 * normalized the same way as `resolveIconBody` (lowercased, `_` → `-`).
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

interface RelationshipPreset {
  startMarker: MarkerType;
  endMarker: MarkerType;
  dashed: boolean;
  label?: string;
}

const RELATIONSHIP_PRESETS: Readonly<
  Record<UseCaseRelationshipKind, RelationshipPreset>
> = {
  association: { startMarker: "none", endMarker: "none", dashed: false },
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
  generalization: {
    startMarker: "none",
    endMarker: "triangle_hollow",
    dashed: false,
  },
};

const RELATIONSHIP_KINDS: ReadonlySet<string> = new Set(
  Object.keys(RELATIONSHIP_PRESETS)
);

function assertValidMacroId(rawId: unknown, context: string): EntityID {
  if (
    typeof rawId !== "string" ||
    rawId.length === 0 ||
    !ENTITY_ID_REGEX.test(rawId)
  ) {
    throw new Error(
      `[UDSG UseCaseMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertStringLabel(rawLabel: unknown, context: string): string {
  if (typeof rawLabel !== "string") {
    throw new Error(
      `[UDSG UseCaseMacro] Invalid ${context} label (expected string, got ${typeof rawLabel}).`
    );
  }
  return rawLabel;
}

function normalizeIconKey(iconKey: string): string {
  return iconKey.trim().toLowerCase().replace(/_/g, "-");
}

// ============================================================================
// 3. USE CASE MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `UseCaseMacroInput` (UML use case diagrams) into atomic
 * UDSG primitives:
 *
 * - Root `topological` `field_root` (default `direction: "LR"` — actor-left /
 *   system-center / actor-right reading order).
 * - Optional `system` boundary → `zone.boundary` `reg_system` wrapping the use
 *   cases in a `ContainConstraint(layout: "free")` compound cluster, with a
 *   `top`-anchored `glyph_system` title (Pass-1 reserves its header band).
 * - Actors → transparent `reg_actor_<id>` (`fill: none`, `stroke: none`) holding a
 *   centered `stack_v` of a `person` `vector_icon` (`size: 28`) + name label.
 * - Use cases → `shape: "ellipse"` `reg_uc_<id>` with a centered label glyph.
 * - Relationships → `connector.sync` orthogonal `Path`s: solid `association`;
 *   `include` / `extend` dashed `arrow_open` with a default `‹include›` /
 *   `‹extend›` label; solid `generalization` with a hollow `triangle_hollow`.
 * - Secondary actors (`side: "right"`) are ranked to the right of the system by
 *   orienting their `association` as `usecase -> actor`.
 */
export function compileUseCaseMacro(
  input: UseCaseMacroInput
): UniversalDiagramSceneGraph {
  if (!Array.isArray(input.usecases)) {
    throw new Error('[UDSG UseCaseMacro] "usecases" must be an array.');
  }
  if (!Array.isArray(input.actors)) {
    throw new Error('[UDSG UseCaseMacro] "actors" must be an array.');
  }
  if (input.relationships !== undefined && !Array.isArray(input.relationships)) {
    throw new Error('[UDSG UseCaseMacro] "relationships" must be an array when provided.');
  }
  if (input.usecases.length === 0 && input.actors.length === 0) {
    throw new Error(
      "[UDSG UseCaseMacro] Use case diagram requires at least one actor or use case."
    );
  }

  const direction = input.direction ?? "LR";
  if (!DIRECTIONS.has(direction)) {
    throw new Error(
      `[UDSG UseCaseMacro] Invalid direction "${String(input.direction)}" (expected "TB", "LR", "BT", or "RL").`
    );
  }

  const system =
    input.system === undefined
      ? undefined
      : typeof input.system === "string"
        ? { label: input.system }
        : input.system;
  if (system !== undefined) {
    assertStringLabel(system.label, "system");
    if (system.id !== undefined) {
      assertValidMacroId(system.id, "system");
    }
    if (input.usecases.length === 0) {
      throw new Error(
        '[UDSG UseCaseMacro] A "system" boundary requires at least one use case (a boundary with an empty `free` ContainConstraint is degenerate).'
      );
    }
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
      ? { meta: { ...input.meta, sourceMacro: "usecase" } }
      : { meta: { sourceMacro: "usecase" } }),
  };

  // --------------------------------------------------------------------------
  // 3a. Registration & validation (globally-unique actor/usecase ids)
  // --------------------------------------------------------------------------
  const actorById = new Map<string, UseCaseActor>();
  const usecaseById = new Map<string, UseCaseNode>();
  const referenceIds = new Map<string, "actor" | "usecase">();

  input.actors.forEach((actor) => {
    const id = assertValidMacroId(actor.id, "actor");
    if (actorById.has(id)) {
      throw new Error(`[UDSG UseCaseMacro] Duplicate actor id "${id}".`);
    }
    if (referenceIds.has(id)) {
      throw new Error(
        `[UDSG UseCaseMacro] Actor id "${id}" collides with a use case id (ids must be unique across actors and use cases).`
      );
    }
    actorById.set(id, actor);
    referenceIds.set(id, "actor");
  });

  input.usecases.forEach((usecase) => {
    const id = assertValidMacroId(usecase.id, "usecase");
    if (usecaseById.has(id)) {
      throw new Error(`[UDSG UseCaseMacro] Duplicate use case id "${id}".`);
    }
    if (referenceIds.has(id)) {
      throw new Error(
        `[UDSG UseCaseMacro] Use case id "${id}" collides with an actor id (ids must be unique across actors and use cases).`
      );
    }
    usecaseById.set(id, usecase);
    referenceIds.set(id, "usecase");
  });

  const actorRegionId = (id: string): EntityID => `reg_actor_${id}`;
  const usecaseRegionId = (id: string): EntityID => `reg_uc_${id}`;

  const actorSideById = new Map<string, UseCaseActorSide>();
  for (const [actorId, actor] of actorById) {
    const side = actor.side ?? "left";
    if (!ACTOR_SIDES.has(side)) {
      throw new Error(
        `[UDSG UseCaseMacro] Actor "${actorId}" has invalid side "${String(actor.side)}" (expected "left" or "right").`
      );
    }
    actorSideById.set(actorId, side);

    const icon = actor.icon ?? DEFAULT_ACTOR_ICON;
    if (typeof icon !== "string" || icon.length === 0) {
      throw new Error(
        `[UDSG UseCaseMacro] Actor "${actorId}" icon must be a non-empty string when provided.`
      );
    }
    if (!KNOWN_ICON_KEYS.has(normalizeIconKey(icon))) {
      throw new Error(
        `[UDSG UseCaseMacro] Actor "${actorId}" has unknown icon "${icon}".`
      );
    }
  }

  // --------------------------------------------------------------------------
  // 3b. Actors → transparent `reg_actor_<id>` (icon + name `stack_v`)
  // --------------------------------------------------------------------------
  for (const [actorId, actor] of actorById) {
    const regionId = actorRegionId(actorId);
    const iconGlyphId = `glyph_icon_${actorId}`;
    const labelGlyphId = `glyph_actor_${actorId}`;
    const icon = actor.icon ?? DEFAULT_ACTOR_ICON;

    regions[regionId] = {
      id: regionId,
      kind: "region",
      zIndex: 10,
      semanticRole: actor.semanticRole ?? "entity.primary",
      fieldId: rootFieldId,
      definition: { mode: "parametric", shape: "rectangle" },
      clipChildren: false,
      tokenOverrides: {
        fill: TRANSPARENT,
        stroke: TRANSPARENT,
        ...(actor.tokenOverrides ?? {}),
      },
      meta: {
        ...(actor.meta ?? {}),
        sourceMacro: "usecase",
        role: "actor",
        actorId,
        side: actorSideById.get(actorId),
      },
    };

    glyphs[iconGlyphId] = {
      id: iconGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.icon.default",
      fieldId: rootFieldId,
      content: { contentType: "vector_icon", iconKey: icon, aspectRatio: 1 },
      tokenOverrides: { size: 28 },
    };

    glyphs[labelGlyphId] = {
      id: labelGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId: rootFieldId,
      content: {
        contentType: "text",
        text: assertStringLabel(actor.label, `actor "${actorId}"`),
        align: "center",
        ...(actor.maxLabelWidth !== undefined ? { maxWidth: actor.maxLabelWidth } : {}),
      },
    };

    constraints.push({
      id: `cst_contain_actor_${actorId}`,
      type: "contain",
      parentRegionId: regionId,
      childIds: [iconGlyphId, labelGlyphId],
      layout: "stack_v",
      align: "center",
      paddingToken: "space.none",
      gapToken: "space.xs",
    });
  }

  // --------------------------------------------------------------------------
  // 3c. Use cases → `shape: "ellipse"` `reg_uc_<id>` (centered label)
  // --------------------------------------------------------------------------
  for (const [usecaseId, usecase] of usecaseById) {
    const regionId = usecaseRegionId(usecaseId);
    const labelGlyphId = `glyph_uc_${usecaseId}`;

    regions[regionId] = {
      id: regionId,
      kind: "region",
      zIndex: 10,
      semanticRole: usecase.semanticRole ?? "entity.primary",
      fieldId: rootFieldId,
      definition: { mode: "parametric", shape: "ellipse" },
      clipChildren: false,
      ...(usecase.tokenOverrides ? { tokenOverrides: { ...usecase.tokenOverrides } } : {}),
      meta: {
        ...(usecase.meta ?? {}),
        sourceMacro: "usecase",
        role: "usecase",
        usecaseId,
      },
    };

    glyphs[labelGlyphId] = {
      id: labelGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId: rootFieldId,
      content: {
        contentType: "text",
        text: assertStringLabel(usecase.label, `usecase "${usecaseId}"`),
        align: "center",
        ...(usecase.maxLabelWidth !== undefined
          ? { maxWidth: usecase.maxLabelWidth }
          : {}),
      },
    };

    constraints.push({
      id: `cst_contain_uc_${usecaseId}`,
      type: "contain",
      parentRegionId: regionId,
      childIds: [labelGlyphId],
      layout: "stack_v",
      align: "center",
      paddingToken: "space.md",
      gapToken: "space.xs",
    });
  }

  // --------------------------------------------------------------------------
  // 3d. System boundary → `zone.boundary` `reg_system` (free cluster + title)
  // --------------------------------------------------------------------------
  if (system !== undefined) {
    regions.reg_system = {
      id: "reg_system",
      kind: "region",
      zIndex: 2,
      semanticRole: system.semanticRole ?? "zone.boundary",
      fieldId: rootFieldId,
      definition: { mode: "parametric", shape: "rectangle" },
      clipChildren: false,
      ...(system.tokenOverrides ? { tokenOverrides: { ...system.tokenOverrides } } : {}),
      meta: {
        sourceMacro: "usecase",
        role: "system_boundary",
        ...(system.id !== undefined ? { systemId: system.id } : {}),
      },
    };

    const usecaseRegionIds = [...usecaseById.keys()].map(usecaseRegionId);

    constraints.push({
      id: "cst_contain_system",
      type: "contain",
      parentRegionId: "reg_system",
      childIds: usecaseRegionIds,
      layout: "free",
      align: "start",
      paddingToken: "space.lg",
      gapToken: "space.md",
    });

    glyphs.glyph_system = {
      id: "glyph_system",
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId: rootFieldId,
      content: { contentType: "text", text: system.label, align: "center" },
    };

    constraints.push({
      id: "cst_anchor_system",
      type: "anchor",
      entityId: "glyph_system",
      targetId: "reg_system",
      position: "top",
    });
  }

  // --------------------------------------------------------------------------
  // 3e. Relationships → `connector.sync` `Path`s (+ anchored edge labels)
  // --------------------------------------------------------------------------
  const relationships = input.relationships ?? [];
  const usedRelationshipIds = new Set<string>();

  const resolveEndpointRegion = (
    rawRef: unknown,
    idx: number,
    role: "source" | "target"
  ): EntityID => {
    if (typeof rawRef !== "string" || rawRef.length === 0) {
      throw new Error(
        `[UDSG UseCaseMacro] Relationship #${idx} has an invalid ${role} "${String(rawRef)}".`
      );
    }
    if (actorById.has(rawRef)) return actorRegionId(rawRef);
    if (usecaseById.has(rawRef)) return usecaseRegionId(rawRef);
    throw new Error(
      `[UDSG UseCaseMacro] Relationship #${idx} references unknown ${role} "${rawRef}" (expected an actor or use case id).`
    );
  };

  relationships.forEach((rel, idx) => {
    if (!RELATIONSHIP_KINDS.has(rel.kind)) {
      throw new Error(
        `[UDSG UseCaseMacro] Relationship #${idx} has invalid kind "${String(rel.kind)}" (expected one of: ${[...RELATIONSHIP_KINDS].join(", ")}).`
      );
    }

    const fromRef = resolveEndpointRegion(rel.from, idx, "source");
    const toRef = resolveEndpointRegion(rel.to, idx, "target");

    let relId: string;
    if (rel.id !== undefined) {
      relId = assertValidMacroId(rel.id, "relationship");
      if (usedRelationshipIds.has(relId)) {
        throw new Error(`[UDSG UseCaseMacro] Duplicate relationship id "${relId}".`);
      }
    } else {
      const candidate = `${rel.from}_to_${rel.to}`;
      relId = usedRelationshipIds.has(candidate) ? `${candidate}_${idx}` : candidate;
    }
    usedRelationshipIds.add(relId);

    // Orient an `association` so the actor sits on its declared side of the
    // system: left actors lead (`actor -> usecase`), right actors trail
    // (`usecase -> actor`). Directed kinds keep their declared `from`/`to`.
    let startTarget = fromRef;
    let endTarget = toRef;
    let startPort = rel.fromPort;
    let endPort = rel.toPort;
    if (rel.kind === "association" && fromRef !== toRef) {
      const fromIsActor = actorById.has(rel.from);
      const toIsActor = actorById.has(rel.to);
      if (fromIsActor !== toIsActor) {
        const actorRef = fromIsActor ? fromRef : toRef;
        const actorId = fromIsActor ? rel.from : rel.to;
        const side = actorSideById.get(actorId) ?? "left";
        const actorLeads = side === "left";
        const actorIsStart = actorRef === startTarget;
        if (actorLeads !== actorIsStart) {
          startTarget = endTarget;
          endTarget = actorRef;
          const tmpPort = startPort;
          startPort = endPort;
          endPort = tmpPort;
        }
      }
    }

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
        targetIds: [startTarget],
        ...(startPort !== undefined ? { port: startPort } : {}),
      },
      end: {
        targetIds: [endTarget],
        ...(endPort !== undefined ? { port: endPort } : {}),
      },
      startMarker: preset.startMarker,
      endMarker: preset.endMarker,
      ...(Object.keys(pathOverrides).length > 0
        ? { tokenOverrides: { ...pathOverrides } }
        : {}),
      meta: {
        ...(rel.meta ?? {}),
        sourceMacro: "usecase",
        relationshipId: relId,
        from: rel.from,
        to: rel.to,
        kind: rel.kind,
      },
    };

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
  });

  return {
    version: "1.0.0",
    rootFieldId,
    themeId: input.themeId ?? "blueprint-light",
    entities: { fields, regions, paths, glyphs },
    operators: { booleans: [], constraints },
  };
}
