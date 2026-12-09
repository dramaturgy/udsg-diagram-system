// ============================================================================
// 1. ROOT SCENE GRAPH & TOKEN INTERFACE
// ============================================================================

export type EntityID = string;
/** Identifier for a `SpatialConstraint` operator entry */
export type ConstraintID = string;

export interface UniversalDiagramSceneGraph {
  /** Schema version for forward compatibility */
  version: "1.0.0";
  /** Root coordinate space (parentRegionId must be null) */
  rootFieldId: EntityID;
  /** Active design token dictionary reference */
  themeId: string;
  /** Flat normalized entity registries for O(1) lookup and JSON Patch edits */
  entities: {
    fields: Record<EntityID, Field>;
    regions: Record<EntityID, Region>;
    paths: Record<EntityID, Path>;
    glyphs: Record<EntityID, Glyph>;
  };
  /** Relational operators evaluated during Solver Passes 1–4 */
  operators: {
    booleans: BooleanGeometry[];
    constraints: SpatialConstraint[];
  };
}

export interface BaseEntity {
  id: EntityID;
  /** Stacking order within its parent Field */
  zIndex: number;
  /** Maps entity to the active Design Token Dictionary (e.g., "entity.primary") */
  semanticRole: string;
  /** Optional token overrides for surgical user edits (e.g., { fill: "{color.danger}" }) */
  tokenOverrides?: Record<string, string | number>;
  /** Optional metadata for AI agent traceability (e.g., source macro ID) */
  meta?: Record<string, unknown>;
}

// ============================================================================
// 2. THE 4 ATOMIC PRIMITIVES
// ============================================================================

/**
 * PRIMITIVE 1: FIELD
 * Coordinate system and spatial partitioning rules.
 */
export type FieldMode = "cartesian" | "polar" | "track" | "topological";

export interface TrackDefinition {
  id: string;
  index: number;
  axis: "x" | "y" | "angular" | "radial";
  /** Fixed size in tokens/px, or "auto" to fit content */
  size: number | "auto";
}

export interface Field extends BaseEntity {
  kind: "field";
  /** Null for the root canvas; set when embedded inside a composite Region */
  parentRegionId: EntityID | null;
  mode: FieldMode;
  /** Primary flow direction for topological/track modes */
  direction?: "TB" | "LR" | "BT" | "RL";
  /** Partition definitions when mode === "track" */
  tracks?: TrackDefinition[];
  /** Polar origin/angle bounds when mode === "polar" */
  polarConfig?: {
    startAngleDeg: number;
    endAngleDeg: number;
    innerRadiusRatio: number;
  };
  /** Determines whether external Paths can route across this Field's boundary */
  collisionPolicy: "strict" | "permeable";
}

/**
 * PRIMITIVE 2: REGION
 * Any closed 2D bounded surface.
 */
export type RegionDefinition =
  | {
      mode: "parametric";
      shape:
        | "rectangle"
        | "circle"
        | "ellipse"
        | "diamond"
        | "hexagon"
        | "cylinder"
        | "trapezoid"
        | "folded_corner"
        | "cut_corner";
      /** Optional explicit dimensions; usually omitted and driven by Constraints */
      width?: number;
      height?: number;
      /**
       * Trapezoid top-edge width as a fraction of `bounds.width` (default 0.6).
       * `0 <= r <= 1` produces an upright pyramid/frustum (r=0 → triangle apex);
       * `r > 1` produces an inverted funnel where the top edge is r× the bottom edge.
       */
      topWidthRatio?: number;
      /**
       * Folded-corner cut size as a fraction of `min(width, height)` (default 0.18,
       * clamped `0.05..0.45`). Only meaningful for `shape: "folded_corner"` (notes).
       */
      foldRatio?: number;
      /**
       * Cut-corner size as a fraction of `min(width, height)` (default 0.4, clamped
       * `0.05..0.5`). Only meaningful for `shape: "cut_corner"` (e.g. UML frame
       * operator pentagons).
       */
      cutRatio?: number;
      /**
       * Which corner `shape: "cut_corner"` clips (default `"bottom-right"`).
       */
      cutCorner?: "top-left" | "top-right" | "bottom-left" | "bottom-right";
    }
  | {
      mode: "boundary_driven";
      /** Ordered list of closed Path IDs forming the perimeter */
      boundaryPathIds: EntityID[];
    }
  | {
      mode: "derived";
      /** Populated by a BooleanGeometry operator or Interval constraint */
      sourceOperatorId: EntityID;
    };

export interface Region extends BaseEntity {
  kind: "region";
  fieldId: EntityID;
  definition: RegionDefinition;
  clipChildren: boolean;
}

/**
 * PRIMITIVE 3: PATH
 * Zero-thickness 1D vector trajectory.
 */
export type PathCurveType = "linear" | "orthogonal" | "bezier" | "arc";
export type MarkerType =
  | "none"
  | "arrow_open"
  | "arrow_filled"
  | "triangle_hollow"
  | "diamond"
  | "diamond_hollow"
  | "circle"
  | "circle_hollow"
  | "bar";

export interface PathEndpoint {
  /** Ordered fallback list of target Entity IDs (e.g., [ActivationRegion, LifelinePath]) */
  targetIds: EntityID[];
  /** Optional normalized attachment point (0.0 to 1.0 along perimeter or path length) */
  t?: number;
  /** Cardinal port hint */
  port?: "auto" | "top" | "bottom" | "left" | "right" | "center";
}

export interface Path extends BaseEntity {
  kind: "path";
  fieldId: EntityID;
  curveType: PathCurveType;
  start: PathEndpoint;
  end: PathEndpoint;
  /** Optional intermediate routing hints in normalized or field coordinates */
  waypoints?: Array<{ x: number; y: number }>;
  startMarker: MarkerType;
  endMarker: MarkerType;
}

/**
 * PRIMITIVE 4: GLYPH
 * Indivisible visual content mark.
 */
export type GlyphPayload =
  | {
      contentType: "text";
      text: string;
      maxWidth?: number;
      align?: "left" | "center" | "right";
      /** Optional text decoration (`"underline"` draws explicit per-line strokes). */
      decoration?: "none" | "underline";
    }
  | {
      contentType: "vector_icon";
      iconKey: string;
      aspectRatio?: number;
    }
  | {
      contentType: "raster_image";
      uri: string;
      aspectRatio: number;
    };

export interface Glyph extends BaseEntity {
  kind: "glyph";
  fieldId: EntityID;
  content: GlyphPayload;
  /** Optional clockwise rotation in degrees (e.g., -90 for vertical swimlane headers) */
  rotation?: number;
}

// ============================================================================
// 3. THE 2 RELATIONAL OPERATORS
// ============================================================================

/**
 * OPERATOR 1: BOOLEAN GEOMETRY
 * Computes a derived Region from overlapping Regions.
 */
export interface BooleanGeometry {
  id: EntityID;
  operation: "union" | "intersect" | "subtract";
  operandRegionIds: [EntityID, EntityID, ...EntityID[]];
  /** The derived Region entity that receives the computed geometry */
  outputRegionId: EntityID;
}

/**
 * OPERATOR 2: SPATIAL CONSTRAINTS
 * Declarative layout equations resolved by the 4-pass solver.
 */
export type SpatialConstraint =
  | ContainConstraint
  | TrackConstraint
  | AnchorConstraint
  | IntervalConstraint
  | OffsetConstraint
  | DistributeConstraint
  | AlignConstraint
  | HierarchyConstraint
  | MountConstraint
  | EncloseConstraint;

export interface ContainConstraint {
  id: EntityID;
  type: "contain";
  parentRegionId: EntityID;
  childIds: EntityID[];
  layout: "stack_v" | "stack_h" | "grid" | "free";
  align: "start" | "center" | "end" | "stretch";
  /** Token key for internal padding (e.g., "space.md") */
  paddingToken: string;
  gapToken?: string;
}

export interface TrackConstraint {
  id: EntityID;
  type: "track";
  entityId: EntityID;
  fieldId: EntityID;
  trackId: string;
  alignInTrack?: "start" | "center" | "end" | "stretch";
}

export interface AnchorConstraint {
  id: EntityID;
  type: "anchor";
  /** Entity being positioned (typically a Glyph label or badge) */
  entityId: EntityID;
  /** Target Region or Path it attaches to */
  targetId: EntityID;
  /** Normalized position (0.0 to 1.0 along Path, or preset anchor on Region) */
  position:
    | number
    | "center"
    | "top"
    | "bottom"
    | "left"
    | "right"
    | "top-left"
    | "top-right"
    | "bottom-left"
    | "bottom-right";
  offset?: { dx: number; dy: number };
}

export interface IntervalConstraint {
  id: EntityID;
  type: "interval";
  /** The Region whose span is dynamically derived (e.g., UML activation bar, Gantt bar) */
  targetRegionId: EntityID;
  axis: "x" | "y";
  startRefId: EntityID;
  endRefId: EntityID;
  /** Cross-axis thickness in pixels or token reference */
  thickness: number | string;
  /**
   * Optional padding token applied along `axis` under `spanMode: "span"`
   * (expands both ends) or as the outward offset for `"at-start"` / `"at-end"`.
   * When `paddingStartToken` / `paddingEndToken` are given they override the
   * corresponding side; otherwise this symmetric token applies to both.
   */
  paddingToken?: string;
  /**
   * Optional per-end override of the min-coordinate ("start") side padding under
   * `spanMode: "span"`. Falls back to `paddingToken`.
   */
  paddingStartToken?: string;
  /**
   * Optional per-end override of the max-coordinate ("end") side padding under
   * `spanMode: "span"`. Falls back to `paddingToken`.
   */
  paddingEndToken?: string;
  /**
   * Along-axis sizing strategy:
   * - `"span"` (default): the derived Region spans `[minCoord - pad, maxCoord + pad]`.
   * - `"at-start"`: a thin band of size `thickness` pinned at `minCoord - pad`.
   * - `"at-end"`: a thin band of size `thickness` pinned at `maxCoord + pad`.
   * - `"center"`: a thin band of size `thickness` centered between the refs.
   */
  spanMode?: "span" | "at-start" | "at-end" | "center";
}

export interface OffsetConstraint {
  id: EntityID;
  type: "offset";
  entityId: EntityID;
  referenceEntityId: EntityID;
  delta: { dx: number; dy: number };
}

export interface DistributeConstraint {
  id: EntityID;
  type: "distribute";
  entityIds: EntityID[];
  axis: "x" | "y" | "angular";
  /** Enforces strict monotonic ordering along the axis */
  monotonic: boolean;
  gapToken: string;
  /**
   * Angular member placement strategy (only meaningful on `axis: "angular"`).
   * `"equal-angle"` (default) preserves uniform angular slices (`360° / n`);
   * `"equal-gap"` solves member angles so the residual arc gaps between
   * consecutive members are equal, compensating for each member's tangential
   * footprint. Falls back to `"equal-angle"` when the residual gap would be
   * non-positive.
   */
  spacingMode?: "equal-angle" | "equal-gap";
}

export interface AlignConstraint {
  /**
   * Optional constraint identity: `AlignConstraint` does not participate in
   * `derived` Region source references, so the id can be omitted.
   */
  id?: ConstraintID;
  type: "align";
  /**
   * Ordered target `Region` IDs. `entityIds[0]` is the reference anchor entity;
   * remaining Regions align their `mode` edge/center to the anchor along `axis`.
   */
  entityIds: EntityID[];
  axis: "x" | "y";
  mode: "center" | "start" | "end";
}

/**
 * Declarative bottom-up hierarchy: centers `parentId` over its `childIds[]` and
 * packs sibling subtrees along `axis` (sibling subtree gap = `gapToken`).
 * Unlike `AlignConstraint` (which snaps every member to `entityIds[0]`), this
 * composes balanced parent-over-children trees (org charts, decision trees).
 */
export interface HierarchyConstraint {
  /**
   * Optional constraint identity: `HierarchyConstraint` does not participate in
   * `derived` Region source references, so the id can be omitted.
   */
  id?: ConstraintID;
  type: "hierarchy";
  /** The parent `Region` centered over its `childIds[]`. */
  parentId: EntityID;
  /** Ordered child `Region` IDs packed left-to-right (increasing `axis`). */
  childIds: EntityID[];
  /** Axis the subtree spans are packed/centered along. */
  axis: "x" | "y";
  /** Token key for the sibling-subtree gap (e.g., "space.xxl"). */
  gapToken: string;
}

/**
 * Border-mounted sub-Region attachment: pins `entityId` (a port / pin / tab) to
 * the named edge of `parentRegionId`, straddling its border so the mounted
 * Region remains a connectable routing target.
 */
export interface MountConstraint {
  /**
   * Optional constraint identity: `MountConstraint` does not participate in
   * `derived` Region source references, so the id can be omitted.
   */
  id?: ConstraintID;
  type: "mount";
  /** The mounted `Region` (port / pin / tab). */
  entityId: EntityID;
  /** The host `Region` whose edge the mounted entity straddles. */
  parentRegionId: EntityID;
  /** The parent edge the mounted entity attaches to. */
  position: "top" | "bottom" | "left" | "right";
  /** Normalized position along the parent edge (`0..1`, default `0.5`). */
  at?: number;
  /** Optional additive nudge in pixels. */
  offset?: { dx: number; dy: number };
}

/**
 * Grows `targetId` along `axis` until it fully encloses `entityId` (evaluated
 * after `OffsetConstraint` placement). A general "host follows its annotation"
 * rule: e.g. a fragment frame grows to fit its corner tab, or a container grows
 * to fit a badge. Never shrinks the target.
 */
export interface EncloseConstraint {
  /**
   * Optional constraint identity: `EncloseConstraint` does not participate in
   * `derived` Region source references, so the id can be omitted.
   */
  id?: ConstraintID;
  type: "enclose";
  /** The Region whose extent must be contained by `targetId`. */
  entityId: EntityID;
  /** The Region that grows along `axis` to enclose `entityId`. */
  targetId: EntityID;
  /** Axis the enclosure is enforced on. */
  axis: "x" | "y";
}