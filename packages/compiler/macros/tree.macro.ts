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
// 1. TREE MACRO INPUT TYPES
// ============================================================================

/** One depth-level band (e.g. "Executive", "Directors", "Squad Leads"). */
export interface TreeTier {
  id: string;
  /** Optional margin badge rendered on the tier band. */
  label?: string;
  /** Band size along the depth axis (`number` px or `"auto"`, default `"auto"`). */
  size?: number | "auto";
}

/** A hierarchy node (recursive). */
export interface TreeNode {
  id: string;
  label: string;
  /** Optional secondary line rendered below the label. */
  subtitle?: string;
  /** Own region semantic role (falls back to the inherited branch role). */
  semanticRole?: string;
  /** Branch style propagated to descendants + this node's outgoing connectors. */
  branchSemanticRole?: string;
  branchTokenOverrides?: Record<string, string | number>;
  /** Node-level token overrides (own region only). */
  tokenOverrides?: Record<string, string | number>;
  maxLabelWidth?: number;
  /**
   * Optional explicit 0-based tier override for skip-level reports: place this
   * node on a deeper tier band than its tree depth while keeping its connector
   * to its actual parent (e.g. a team lead reporting directly to the root).
   * Must be an integer `>=` the node's natural tree depth.
   */
  tier?: number;
  children?: TreeNode[];
}

export interface TreeMacroInput {
  macro: "tree";
  id?: string;
  themeId?: string;
  /** `"TB"` (top→bottom, default) | `"LR"` (left→right). */
  orientation?: "TB" | "LR";
  /** Sibling-subtree gap token (default `space.xxl`). */
  gapToken?: string;
  /** Optional tier bands; exactly one entry per depth level when present. */
  tiers?: TreeTier[];
  root: TreeNode;
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. HELPERS
// ============================================================================

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function assertValidMacroId(rawId: unknown, context: string): string {
  if (
    typeof rawId !== "string" ||
    rawId.length === 0 ||
    !ENTITY_ID_REGEX.test(rawId)
  ) {
    throw new Error(
      `[UDSG TreeMacro] Invalid ${context} id "${String(rawId)}" (must be a non-empty string matching /^[a-zA-Z0-9_-]+$/)`
    );
  }
  return rawId;
}

function assertStringLabel(rawLabel: unknown, context: string): string {
  if (typeof rawLabel !== "string") {
    throw new Error(
      `[UDSG TreeMacro] Invalid ${context} label (expected string, got ${typeof rawLabel}).`
    );
  }
  return rawLabel;
}

interface FlatNode {
  node: TreeNode;
  depth: number;
  parentId?: string;
}

function flattenTree(root: TreeNode): FlatNode[] {
  const flat: FlatNode[] = [];
  const seen = new Set<string>();

  const visit = (node: TreeNode, treeDepth: number, parentId?: string): void => {
    const nodeId = assertValidMacroId(node.id, "node");
    if (seen.has(nodeId)) {
      throw new Error(`[UDSG TreeMacro] Duplicate node id "${nodeId}".`);
    }
    seen.add(nodeId);

    // `tier` overrides the depth band (skip-level reports) but never moves a node
    // above its natural tree depth.
    let tier = treeDepth;
    if (node.tier !== undefined) {
      if (
        !Number.isInteger(node.tier) ||
        node.tier < treeDepth ||
        node.tier < 0
      ) {
        throw new Error(
          `[UDSG TreeMacro] Node "${nodeId}" has invalid tier ${String(node.tier)} (expected an integer >= ${treeDepth}).`
        );
      }
      tier = node.tier;
    }

    flat.push({ node, depth: tier, parentId });
    if (node.children !== undefined) {
      if (!Array.isArray(node.children)) {
        throw new Error(
          `[UDSG TreeMacro] Node "${nodeId}" children must be an array when provided.`
        );
      }
      for (const child of node.children) {
        visit(child, treeDepth + 1, nodeId);
      }
    }
  };

  visit(root, 0);
  return flat;
}

/** Resolved branch style propagated down the tree. */
interface ResolvedBranchStyle {
  branchSemanticRole?: string;
  branchTokenOverrides: Record<string, string | number>;
}

function mergeBranchStyle(
  inherited: ResolvedBranchStyle,
  node: TreeNode
): ResolvedBranchStyle {
  return {
    branchSemanticRole: node.branchSemanticRole ?? inherited.branchSemanticRole,
    branchTokenOverrides: {
      ...inherited.branchTokenOverrides,
      ...(node.branchTokenOverrides ?? {}),
    },
  };
}

// ============================================================================
// 3. TREE MACRO COMPILER
// ============================================================================

/**
 * Compiles a declarative `TreeMacroInput` into a `track` Field hierarchy:
 * depth tiers (`tiers[]`) place nodes along the depth axis, per-edge
 * `DistributeConstraint`s guarantee a `>= 48px` inter-tier corridor, and one
 * `HierarchyConstraint` per internal node centers each parent over its children
 * while packing sibling subtrees. Multi-child parents automatically route their
 * connectors as a unified shared trunk (Pass 4 §3).
 */
export function compileTreeMacro(
  input: TreeMacroInput
): UniversalDiagramSceneGraph {
  if (!input.root || typeof input.root !== "object") {
    throw new Error("[UDSG TreeMacro] A `root` node is required.");
  }

  const orientation = input.orientation ?? "TB";
  if (orientation !== "TB" && orientation !== "LR") {
    throw new Error(
      `[UDSG TreeMacro] Invalid orientation "${String(input.orientation)}" (expected "TB" or "LR").`
    );
  }
  const isHorizontal = orientation === "LR";
  const depthAxis: "x" | "y" = isHorizontal ? "x" : "y";
  const hierarchyAxis: "x" | "y" = isHorizontal ? "y" : "x";
  const startPort: "bottom" | "right" = isHorizontal ? "right" : "bottom";
  const endPort: "top" | "left" = isHorizontal ? "left" : "top";
  const tierBadgePosition: "left" | "top" = isHorizontal ? "top" : "left";

  const gapToken = input.gapToken ?? "space.xxl";
  const fieldId = "field_tree";

  const flat = flattenTree(input.root);
  const maxDepth = flat.reduce((max, entry) => Math.max(max, entry.depth), 0);

  // Tiers (optional): exactly one entry per depth level.
  let tiers: TreeTier[] | undefined;
  if (input.tiers !== undefined) {
    if (!Array.isArray(input.tiers)) {
      throw new Error('[UDSG TreeMacro] "tiers" must be an array when provided.');
    }
    if (input.tiers.length !== maxDepth + 1) {
      throw new Error(
        `[UDSG TreeMacro] "tiers" must provide exactly one entry per depth level (expected ${maxDepth + 1}, got ${input.tiers.length}).`
      );
    }
    const seenTierIds = new Set<string>();
    input.tiers.forEach((tier, idx) => {
      const tierId = assertValidMacroId(tier.id, "tier");
      if (seenTierIds.has(tierId)) {
        throw new Error(`[UDSG TreeMacro] Duplicate tier id "${tierId}".`);
      }
      seenTierIds.add(tierId);
      if (
        tier.size !== undefined &&
        tier.size !== "auto" &&
        (typeof tier.size !== "number" || !Number.isFinite(tier.size) || tier.size < 0)
      ) {
        throw new Error(
          `[UDSG TreeMacro] Tier #${idx} ("${tierId}") has invalid size ${String(tier.size)} (expected a non-negative number or "auto").`
        );
      }
    });
    tiers = input.tiers;
  }

  const fields: Record<EntityID, Field> = {};
  const regions: Record<EntityID, Region> = {};
  const paths: Record<EntityID, Path> = {};
  const glyphs: Record<EntityID, Glyph> = {};
  const constraints: SpatialConstraint[] = [];

  const tracks: TrackDefinition[] = [];
  if (tiers) {
    tiers.forEach((tier, index) => {
      tracks.push({
        id: `track_tier_${tier.id}`,
        index,
        axis: depthAxis,
        size: tier.size ?? "auto",
      });
    });
  }

  fields[fieldId] = {
    id: fieldId,
    kind: "field",
    zIndex: 0,
    semanticRole: "canvas.root",
    parentRegionId: null,
    mode: "track",
    direction: orientation,
    ...(tracks.length > 0 ? { tracks } : {}),
    collisionPolicy: "permeable",
    ...(input.meta
      ? { meta: { ...input.meta, sourceMacro: "tree" } }
      : { meta: { sourceMacro: "tree" } }),
  };

  // --- Tier bands + margin badges ---
  if (tiers) {
    tiers.forEach((tier) => {
      const laneRegionId = `reg_tier_${tier.id}`;
      regions[laneRegionId] = {
        id: laneRegionId,
        kind: "region",
        zIndex: 1,
        semanticRole: "zone.lane",
        fieldId,
        definition: { mode: "parametric", shape: "rectangle" },
        clipChildren: false,
        meta: { sourceMacro: "tree", role: "tier", tierId: tier.id },
      };
      constraints.push({
        id: `cst_track_tier_${tier.id}`,
        type: "track",
        entityId: laneRegionId,
        fieldId,
        trackId: `track_tier_${tier.id}`,
        alignInTrack: "stretch",
      });

      if (tier.label !== undefined) {
        const badgeGlyphId = `glyph_tier_${tier.id}`;
        glyphs[badgeGlyphId] = {
          id: badgeGlyphId,
          kind: "glyph",
          zIndex: 3,
          semanticRole: "entity.secondary",
          fieldId,
          content: {
            contentType: "text",
            text: assertStringLabel(tier.label, `tier "${tier.id}"`),
            align: "center",
          },
        };
        constraints.push({
          id: `cst_anchor_tier_${tier.id}`,
          type: "anchor",
          entityId: badgeGlyphId,
          targetId: laneRegionId,
          position: tierBadgePosition,
        });
      }
    });
  }

  // --- Nodes (pre-order: region + label/subtitle + contain + depth track) ---
  const internalNodes: FlatNode[] = [];

  const emitNode = (
    entry: FlatNode,
    inherited: ResolvedBranchStyle
  ): void => {
    const { node, depth } = entry;
    const nodeId = node.id;
    const regionId = `reg_node_${nodeId}`;
    const labelGlyphId = `glyph_node_${nodeId}`;
    const childIds: EntityID[] = [];

    const regionRole =
      node.semanticRole ?? inherited.branchSemanticRole ?? "entity.primary";
    const regionOverrides = {
      ...inherited.branchTokenOverrides,
      ...(node.tokenOverrides ?? {}),
    };

    regions[regionId] = {
      id: regionId,
      kind: "region",
      zIndex: 10,
      semanticRole: regionRole,
      fieldId,
      definition: { mode: "parametric", shape: "rectangle" },
      clipChildren: false,
      ...(Object.keys(regionOverrides).length > 0
        ? { tokenOverrides: { ...regionOverrides } }
        : {}),
      meta: { sourceMacro: "tree", nodeId, depth },
    };

    glyphs[labelGlyphId] = {
      id: labelGlyphId,
      kind: "glyph",
      zIndex: 12,
      semanticRole: "glyph.label.node",
      fieldId,
      content: {
        contentType: "text",
        text: assertStringLabel(node.label, `node "${nodeId}"`),
        align: "center",
        ...(node.maxLabelWidth !== undefined
          ? { maxWidth: node.maxLabelWidth }
          : {}),
      },
    };
    childIds.push(labelGlyphId);

    if (node.subtitle !== undefined) {
      const subtitleGlyphId = `glyph_sub_${nodeId}`;
      glyphs[subtitleGlyphId] = {
        id: subtitleGlyphId,
        kind: "glyph",
        zIndex: 12,
        semanticRole: "glyph.label.node",
        fieldId,
        content: {
          contentType: "text",
          text: assertStringLabel(node.subtitle, `node "${nodeId}" subtitle`),
          align: "center",
          ...(node.maxLabelWidth !== undefined
            ? { maxWidth: node.maxLabelWidth }
            : {}),
        },
      };
      childIds.push(subtitleGlyphId);
    }

    constraints.push({
      id: `cst_contain_node_${nodeId}`,
      type: "contain",
      parentRegionId: regionId,
      childIds,
      layout: "stack_v",
      align: "center",
      paddingToken: "space.md",
      gapToken: "space.xs",
    });

    if (tiers) {
      constraints.push({
        id: `cst_track_node_${nodeId}`,
        type: "track",
        entityId: regionId,
        fieldId,
        trackId: `track_tier_${tiers[depth]!.id}`,
        alignInTrack: "center",
      });
    }
  };

  // Effective branch style per node id (parent's effective style is what a node inherits).
  const effectiveStyleByNode = new Map<string, ResolvedBranchStyle>();
  // Resolved (tier-aware) depth per node id, from the flattened tree.
  const flatById = new Map<string, FlatNode>(flat.map((entry) => [entry.node.id, entry]));

  const walk = (entry: FlatNode, inherited: ResolvedBranchStyle): void => {
    emitNode(entry, inherited);
    const effective = mergeBranchStyle(inherited, entry.node);
    effectiveStyleByNode.set(entry.node.id, effective);

    const children = entry.node.children ?? [];
    if (children.length > 0) internalNodes.push(entry);

    for (const child of children) {
      walk(flatById.get(child.id)!, effective);
    }
  };

  walk(flat[0]!, { branchTokenOverrides: {} });

  // --- Connectors (parent -> child) + depth-axis distribute + hierarchy ---
  for (const entry of internalNodes) {
    const parentId = entry.node.id;
    const parentRegionId = `reg_node_${parentId}`;
    const childIds = (entry.node.children ?? []).map((c) => c.id);
    const branchStyle = effectiveStyleByNode.get(parentId)!;

    for (const childId of childIds) {
      const pathId = `path_${parentId}_to_${childId}`;
      paths[pathId] = {
        id: pathId,
        kind: "path",
        zIndex: 5,
        semanticRole: "connector.sync",
        fieldId,
        curveType: "orthogonal",
        start: { targetIds: [parentRegionId], port: startPort },
        end: { targetIds: [`reg_node_${childId}`], port: endPort },
        startMarker: "none",
        endMarker: "arrow_filled",
        ...(Object.keys(branchStyle.branchTokenOverrides).length > 0
          ? { tokenOverrides: { ...branchStyle.branchTokenOverrides } }
          : {}),
        meta: { sourceMacro: "tree", from: parentId, to: childId },
      };

      constraints.push({
        id: `cst_distribute_depth_${parentId}_${childId}`,
        type: "distribute",
        entityIds: [parentRegionId, `reg_node_${childId}`],
        axis: depthAxis,
        monotonic: true,
        // Tier lanes stack flush (shared borders); inter-tier clearance comes from
        // the lane bands (`space.lg` inner padding) so the shared trunk stays eligible.
        gapToken: tiers ? "space.none" : "space.xxl",
      });
    }

    constraints.push({
      id: `cst_hierarchy_${parentId}`,
      type: "hierarchy",
      parentId: parentRegionId,
      childIds: childIds.map((c) => `reg_node_${c}`),
      axis: hierarchyAxis,
      gapToken,
    });
  }

  return {
    version: "1.0.0",
    rootFieldId: fieldId,
    themeId: input.themeId ?? "blueprint-light",
    entities: { fields, regions, paths, glyphs },
    operators: { booleans: [], constraints },
  };
}
