# UDSG Architecture Notes & Reference Specification

This document is the canonical architectural blueprint for the **Universal Diagram Scene Graph (UDSG)** engine. It captures the foundational design thesis, package boundaries, extension rules, mathematical bedrock, 4-pass solver invariants, diagnostic principles, and token/renderer contracts.

> **How to Read This Document:** UDSG is an open-ended, continuously evolving engine aimed at universal diagram support. This note separates **enduring architectural invariants** (layer boundaries, pass ordering, pure determinism, no domain leakage) from **illustrative current implementations** (today's macros, shapes, warning codes, bundled fonts, and solver constants). Treat current lists and defaults as replaceable snapshots with source-of-truth pointers—not ceilings on what UDSG can support.

---

## 1. Core Architectural Thesis & End-to-End Pipeline

Traditional diagramming systems fail as universal AI targets because they operate at the wrong level of abstraction:
- **Raw SVG / Canvas Coordinates:** LLMs are strong at semantic structure and relationships, but weak at spatial math (`x, y` layout, Bézier control points, collision avoidance) and token-consistent styling.
- **Graph-Theoretic Models (Nodes & Edges):** Boxes-and-arrows models handle flowcharts well, but break down on Sankey ribbons, Venn intersections, radar grids, UML activation bars, co-circular rings, and nested statecharts without special-case hacks.

**UDSG separates concerns into a deterministic five-stage pipeline:**
1. **Declarative Intent:** A caller provides a high-level **Domain Macro**, a raw `UniversalDiagramSceneGraph`, or an **RFC 6902 JSON Patch**—referencing `semanticRole` keys and declarative constraints rather than raw coordinates or hex colors.
2. **Macro Compiler & Integrity Gate (`packages/compiler`):** Expands domain macros into normalized atomic primitives (`compileDiagramInput` / `compileMacro`) and applies atomic RFC 6902 edits (`applySceneGraphPatch`). Both gates enforce Draft 2020-12 JSON Schema (`assertValidSceneGraph` via `Ajv2020`) and exhaustive ID/reference integrity (`assertReferentialIntegrity`).
3. **4-Pass Deterministic Solver & Diagnostics (`packages/solver`):** `solveSceneGraph(sceneGraph, resolver)` executes Passes 1 $\rightarrow$ 4 purely and synchronously, producing a `SolvedSceneGraph` with rounded geometry and non-fatal layout diagnostics (`warnings: LayoutWarning[]`).
4. **Token Resolver & Renderer (`packages/tokens` + `packages/renderer`):** `DesignTokenResolver` binds `semanticRole`s + `tokenOverrides` to an active `TokenDictionary`. `renderSvg` and `renderPng` serialize `SolvedSceneGraph` deterministically into `.svg` and raster `.png` outputs using repository-bundled fonts.
5. **Delivery Surfaces (`packages/cli`, `packages/mcp-server`, `packages/opencode-plugin`):** Standalone `udsg` CLI, local stdio MCP server (returning compact `layout` telemetry, `warnings[]`, and base64 PNGs), and the self-contained `opencode-plugin-udsg` bundle.

---

## 2. Package Dependency DAG & Responsibility Boundaries

Workspace dependencies form a strict acyclic graph:

```
@udsg/schema ──▶ @udsg/tokens
@udsg/schema ──▶ @udsg/compiler
@udsg/{schema, tokens} ──▶ @udsg/solver
@udsg/{schema, tokens, solver} ──▶ @udsg/renderer
@udsg/{schema, tokens, compiler, solver, renderer} ──▶ @udsg/cli
@udsg/{schema, tokens, compiler, solver, renderer} ──▶ @udsg/mcp-server
@udsg/mcp-server ──▶ opencode-plugin-udsg   (esbuild-bundled: no runtime workspace deps)
```

| Layer | Owns | Must Never Contain |
| :--- | :--- | :--- |
| **`packages/schema/`** | Canonical scene-graph types (`udsg.types.ts`), 1:1 Draft 2020-12 `udsg.schema.json`, `validator.ts` | Solver math, theme values, macro-specific types |
| **`packages/tokens/`** | `TokenDictionary` schema, theme catalog, alias/inheritance resolver, `resolveNumericToken` | Entity geometry or rendering code |
| **`packages/compiler/`** | Domain macros (`packages/compiler/macros/*`), style inheritance, RFC 6902 patch engine, `assertReferentialIntegrity` | Raw solver geometry, SVG serialization |
| **`packages/solver/`** | Domain-agnostic 4-pass layout, `polygon-clipping`, `@dagrejs/dagre`, routing, `diagnostics.ts` | Macro/domain hacks (e.g., `if (id.includes("uml"))` or macro-name switches) |
| **`packages/renderer/`** | Pure serialization of `SolvedSceneGraph` to SVG & PNG, icon registry, bundled static fonts | Layout calculations, path routing, or schema mutation |
| **`packages/cli/`, `mcp-server/`, `opencode-plugin/`** | File I/O, CLI flags, stdio JSON-RPC framing (`stdout` JSON-RPC only; `stderr` logs), compact MCP `layout` telemetry, standalone `esbuild` bundle | Core solver or compiler logic |

---

## 3. How UDSG Evolves: Extension Decision Protocol

When extending UDSG for a new diagram family, visual idiom, or engine upgrade, follow this three-tier escalation rule:

1. **Tier 1 — Compose with Existing Primitives & Constraints (New Macro in `packages/compiler/macros/`):**
   First test whether the new domain (e.g., Gantt timelines, ER diagrams, BPMN, C4, DFD, treemaps, chord diagrams, circuit schematics) can compile cleanly down to the existing 4 primitives and relational operators. Domain defaults, ID conventions, and branch style rules belong strictly in the macro layer. Prefer composing domain-specific node visuals in macros from `Region`s + `ContainConstraint`s + `Glyph`s (`text` / `vector_icon` from `packages/renderer/icons.ts`, or nested `Region`s) before extending the core schema.
2. **Tier 2 — Generalize a Primitive, Operator, or Solver Pass (`packages/schema/` + `packages/solver/`):**
   Only when a new domain exposes a genuine, **domain-agnostic** geometric or layout gap (just as balanced trees motivated `HierarchyConstraint`, Venn sets motivated `BooleanGeometry`, and funnels motivated `trapezoid`), extend the bedrock schema and general solver passes. When adding new `parametric` `Region` shapes, `Path` `MarkerType`s, or icon primitives, name and model them geometrically (e.g., `parallelogram`, `stadium`, `open_channel`, `double_ring`, `crow_foot`—never `bpmn_*`, `c4_*`, or `dfd_*`), and wire new shapes symmetrically across `packages/schema/`, Pass-1 inscribed bounds (`pass1-measure.ts`), Pass-3/4 polygon discretization (`geometry.ts`, `pass4-routing.ts`), and SVG element + `<clipPath>` emission (`svg-renderer.ts`). Never leak diagram-specific conditionals into `packages/solver/` or `packages/renderer/`. Keep `UniversalDiagramSceneGraph.version` backward-compatible (`"1.0.0"`) for additive schema extensions.
3. **Tier 3 — Upgrade Assets, Heuristics & Metrics (`packages/tokens/`, `packages/renderer/`, `packages/solver/`):**
   Theme palettes, icon entries (`packages/renderer/icons.ts`), bundled font families, Pass-1 text measurement factors, Pass-4 routing heuristics, and `diagnostics.ts` thresholds are tunable engineering choices—not architectural laws. Replace or improve them freely as long as layer contracts stay synchronized (e.g., font upgrades sync Pass-1 calibration + renderer font loading + plugin asset copy; routing upgrades preserve determinism and existing golden regression tests).

---

## 4. The Extensible Bedrock Model: 4 Primitives + 2 Operators

Every visual artifact compiles to four atomic primitives and two relational operators stored in flat `EntityID`-keyed registries (`entities.fields`, `entities.regions`, `entities.paths`, `entities.glyphs`). See `packages/schema/udsg.types.ts` for the live canonical type unions.

### A. The 4 Atomic Primitives

1. **`Field` (Coordinate & Partitioning Space)**
   - Defines coordinate rules inside the root canvas (`parentRegionId: null`) or nested inside a composite `Region` (`parentRegionId`).
   - **Modes:** `cartesian` (2D `(x, y)`), `polar` (radial `(r, θ)` via `polarConfig`), `track` (discrete ordered bands along `x`, `y`, `angular`, or `radial` via `tracks[]`), and `topological` (layered DAG flow with `direction`: `TB` | `LR` | `BT` | `RL`).
   - **Boundary Policy (`collisionPolicy`):** `"strict"` (opaque obstacle to external paths) or `"permeable"` (allows cross-boundary `Path`s to traverse parent borders).

2. **`Region` (2D Bounded Surface)**
   - Closed 2D layout surface holding fill, stroke, `clipChildren` clipping masks, or an embedded child `Field`. Every `Region` maintains a closed 2D boundary polygon (`geometry.ts`) for Pass-1 inscribed sizing, Pass-3 boolean clipping, Pass-4 port/obstacle geometry, and `<clipPath>` masking; `svg-renderer.ts` may pair that closed footprint with composite `<g>` strokes (e.g., secondary rims, double borders, or selective open/parallel strokes over a filled surface, mirroring `cylinder`'s `bodyPath` + `rimPath` pattern).
   - **Definition Modes:**
     - `parametric`: Built-in geometric primitives (currently `rectangle`, `circle`, `ellipse`, `diamond`, `hexagon`, `cylinder`, `trapezoid` with optional `topWidthRatio`, `folded_corner` with optional `foldRatio`, and `cut_corner` with optional `cutRatio`/`cutCorner`).
     - `boundary_driven`: Closed perimeter formed by an ordered loop of `boundaryPathIds[]` (e.g., Sankey ribbons, radar series).
     - `derived`: Dynamically materialized from a `BooleanGeometry` operator or an `IntervalConstraint` (`sourceOperatorId`).

3. **`Path` (1D Trajectory)**
   - Zero-thickness vector curve (`"linear"`, `"orthogonal"`, `"bezier"`, `"arc"`) with optional directional markers (`startMarker`, `endMarker`): filled/open arrows (`arrow_filled` / `arrow_open`), hollow/filled relationship heads (`triangle_hollow`, `diamond`, `diamond_hollow`, `circle`, `circle_hollow`), and `bar`.
   - Endpoints (`start`, `end`) specify an **ordered fallback array** `targetIds[]`, optional `port` (`"auto" | "top" | "bottom" | "left" | "right" | "center"`), and optional normalized edge fraction `t` (`0.0–1.0`).
   - Optional `waypoints[]` override auto-routing **only between** resolved ports—they never move an endpoint off its resolved port.

4. **`Glyph` (Atomic Content Mark)**
   - Indivisible visual content mark with optional clockwise `rotation` (degrees): `text` (`maxWidth`, `align`, `decoration: "none" | "underline"`), `vector_icon` (`iconKey`), or `raster_image` (`uri`, `aspectRatio`). Underlines are emitted as explicit per-line strokes (rasterizers ignore SVG `text-decoration`).

### B. The 2 Relational Operators

1. **`BooleanGeometry`:** Evaluates overlapping `Region`s within the same `Field` (`union`, `intersect`, `subtract`) to populate a first-class `derived` `Region` (`outputRegionId`).
2. **`SpatialConstraint`:** Declarative layout equations evaluated across the 4 solver passes (see `udsg.types.ts` for exact fields):
   - **`contain`:** Expands `parentRegionId` around `childIds[]` (`stack_v`, `stack_h`, `grid`, `free`) with `paddingToken` and `gapToken`.
   - **`track`:** Pins an entity to a discrete `trackId` (`alignInTrack`: `"start" | "center" | "end" | "stretch"`).
   - **`anchor`:** Attaches a `Glyph` (or badge) to a `Path` (`0.0–1.0`) or `Region` (cardinal/corner presets or perimeter fraction) with optional additive `offset?: { dx, dy }`.
   - **`interval`:** Derives a `derived` `Region`'s span along `"x"` or `"y"` between `startRefId` and `endRefId`, with optional `paddingToken` (span expansion / outward offset), optional per-end `paddingStartToken` / `paddingEndToken`, and `spanMode` (`"span" | "at-start" | "at-end" | "center"` for thin positional bands); one interval per axis composes a 2-D span.
   - **`offset`:** Maintains a fixed top-left $\rightarrow$ top-left `(dx, dy)` delta from `referenceEntityId`.
   - **`distribute`:** Enforces `gapToken` spacing and optional `monotonic` ordering along `"x"`, `"y"`, or `"angular"` (supporting `spacingMode`: `"equal-angle"` vs. `"equal-gap"`).
   - **`align`:** Aligns `entityIds[1..n]` (`"start" | "center" | "end"`) to `entityIds[0]` along `"x"` or `"y"` (`assertReferentialIntegrity` enforces matching `fieldId` across all `entityIds`).
   - **`hierarchy`:** Bottom-up tree layout centering `parentId` over `childIds[]` and packing sibling subtrees along `"x"` or `"y"` with `gapToken`.
   - **`mount`:** Straddles `entityId` (a port/pin/tab `Region`) on a named edge of `parentRegionId` (`position`, optional `at` edge fraction, optional additive `offset`); the mounted `Region` stays a connectable routing target (auto ports bias toward `mount.position` for external targets, and toward the inward opposite face for internal descendants) and its declared straddle is ancestry-exempt from `REGION_OVERLAP`.
   - **`enclose`:** Grows `targetId` along `"x"` or `"y"` to fully enclose `entityId` (evaluated after `offset` placement; never shrinks) — e.g. a host frame fitting its corner tab.

---

## 5. Illustrative Domain Decompositions (Non-Exhaustive)

UDSG is designed to support arbitrary diagram types. The table below is **not** a closed catalog—it shows representative stress-tests proving how diverse visual structures decompose onto the same 4 primitives and 2 operators with zero domain-specific solver branches (current built-in macros live in `packages/compiler/macros/`):

| Diagram Idiom | `Field` Configuration | Primitive & Operator Composition |
| :--- | :--- | :--- |
| **Flowcharts & Swimlanes** *(e.g., `flowchart` macro)* | `topological` (with `groups`), or `track` (cross-axis lanes + DFS forward-edge `distribute` chains + optional `column` `AlignConstraint`) | Parametric node `Region`s + `contain` labels; `zone.boundary` / flush `zone.lane` containers; `orthogonal` `Path`s + `anchor` edge labels. |
| **Temporal Lifelines** *(e.g., `sequence` macro)* | `track` X-axis (participants) + header track + monotonic `Y` `distribute` | Participant headers; dashed `connector.lifeline` stems; `interval`-driven `derived` activation bars; `targetIds` fallback lists; `offset` self-call bars. |
| **Polar Cycles & Satellites** *(e.g., `ring` macro)* | `polar` with `radial` + `angular` tracks | `equal-gap` angular `distribute`; `shape: "circle"` badges; port-omitted co-circular `arc` `Path`s; `connector.async` `orthogonal` satellite callouts. |
| **Balanced Hierarchies & Trees** *(e.g., `tree` macro)* | `track` (flush tier `zone.lane` bands + margin badges) or `cartesian` | `HierarchyConstraint` subtree-span packing + depth `distribute`; explicit opposite `port` `connector.sync` edges triggering shared-trunk bus routing. |
| **Pyramids, Funnels & Matrices** | `cartesian` (`axis: "y"` `distribute`) or 2D `track` matrix | Sloped `trapezoid` (`topWidthRatio`) tiers; flush zero-gap `zone.lane` matrix bands with rotated (`rotation`) row headers. |
| **Radial & Ribbon Charts** | `polar` (radar) / `track` columns (Sankey) | `boundary_driven` `Region`s bounded by radial/arc grid `Path`s (radar) or offset cubic `bezier` ribbons + vertical cap `Path`s (Sankey). |
| **Set Overlaps & Nested Statecharts** | `cartesian` (Venn) or recursive `permeable` `topological` `Field`s | `BooleanGeometry` (`intersect`, `union`, `subtract`) $\rightarrow$ `derived` `zone.overlap.*` `Region`s; nested `Field`s (`parentRegionId`) with reserved header title bands. |
| **UML Classifiers, Notes & Frames** (e.g., `structure` macro) | `cartesian` (diagonal `interval` bounds) or `topological` | Compartment box = one `Region` + same-region `linear` divider `Path`s; hollow marker relationship `Path`s (`triangle_hollow` / `diamond_hollow` / `circle_hollow`); `folded_corner` note `Region`s; `mount` ports/tabs; `zone.frame` frames (`derived` + dual-axis `interval` + guard `anchor`); `text` `decoration: "underline"` object names. |
| **UML Use Case Diagrams** (e.g., `usecase` macro) | `topological` (dashed `zone.boundary` system frame with a `top`-anchored title) | Transparent actor `Region`s (icon + name `stack_v`); `shape: "ellipse"` use cases; `association` / dashed `include` / `extend` / `generalization` relationship `Path`s. |
| **UML Activity Diagrams & Interaction Overviews** (e.g., `activity` macro) | `topological` (or `track` with `partitions[]` swimlanes) | Ink `initial` / bullseye `final` / crossed `finalFlow` `circle` `Region`s; rounded `action`s; `decision` / `merge` diamonds; thin `derived` `fork` / `join` bars (single-axis `interval` span); opaque `zone.frame` `ref` frames. |
| **UML State Machines** (e.g., `state` macro) | `topological` (recursive `permeable` `Field`s) | Rounded `state` `Region`s with an `entry` / `exit` / `do` action `stack_v`; `initial` / `final` / `choice` / `history` pseudostates; nested `Field`s (`parentRegionId`) with reserved header bands; self-transition loops. |
| **UML Communication Diagrams** (e.g., `communication` macro) | `topological` (default `LR`) | Transparent `actor` `Region`s and sharp underlined object rectangles; one `Path` per unordered participant pair carrying a stacked multi-line `anchor` label (`→` / `←` directional prefixes); right-face self-link loops. |
| **UML Timing Diagrams** (e.g., `timing` macro) | `track` (lifeline-header + level-label `x` tracks + one `x` track per tick; flush `zone.lane` level bands on `y`) | `derived` pulse bars at `(interval, level)` intersections; `linear` vertical transitions; `1.5px` dotted tick-hairline `derived` `Region`s; inter-lifeline `sync` / `async` `Path`s. |

---

## 6. The 4-Pass Deterministic Solver Pipeline & Invariants

To eliminate circular layout dependencies (containers sizing around children while children align inside parents and connectors dodge final boxes), `packages/solver/solver.ts` executes four pure, synchronous passes over a deep-immutable input scene graph.

### Global Solver Contract
- Final coordinates are rounded consistently (`1e-2`, `-0` normalized to `0`), iteration orders are deterministically ID-sorted, and post-Pass-4 canvas normalization shifts fields, track bands, polygons, paths, and `shiftCurveGeometry` (including `arc` `center` coordinates) uniformly.
- Numeric spacing, snap, and penalty constants below represent **current defaults** inside `packages/solver/`—they may be tuned as heuristics improve, provided pass invariants and determinism hold.

### Pass Boundaries & Pass-to-Pass Guardrails
1. **Pass 1 — Bottom-Up Intrinsic Measurement (`pass1-measure.ts`):**
   - Measures `Glyph`s deterministically: character-advance word-wrapping calibrated to the renderer's bundled static fonts, icon/image aspect ratios, and rotated AABB bounds ($W = w_0 |\cos\theta| + h_0 |\sin\theta|,\ H = w_0 |\sin\theta| + h_0 |\cos\theta|$) while preserving `unrotatedWidth` and `unrotatedHeight` for the renderer.
   - Evaluates `ContainConstraint`s post-order (`stack_v`, `stack_h`, `grid`, `free`) with inscribed-bounds expansions for non-rectangular shapes (`diamond`, `ellipse`, `hexagon`, `cylinder`, `trapezoid`, `folded_corner`, `cut_corner`, and 1:1 `diameter` locking for `circle`).
   - Reserves **top header bands** (`headerBandHeight`, `headerMinWidth`) on container `Region`s hosting both child `Region`s and a `"top"` / `"top-left"` / `"top-right"` anchored title `Glyph`.
   - Reserves per-side inward **mount footprints** (`mountInsets`) for each `Region` hosting `MountConstraint`s: every mounted `Region` is measured first (cycle-guarded) and intrudes `mountSize/2 ± offset` inward on its `position` face, and the host grows outward by `max(0, maxInwardOnFace + space.xs − declaredPad)` on the intruded faces only (perpendicular faces never bloat). When `>= 2` `MountConstraint`s share a host face (`parentRegionId`, `position`), Pass 1 additionally reserves the **minimum edge length** that keeps their spans `space.xs`-separated (`minMountWidth` for `top`/`bottom`, `minMountHeight` for `left`/`right`; distinct `at` fractions per adjacent pair plus each coincident-`at` cluster's combined span and end margins), folding it into the host `width` / `height` so sibling ports on one border stay `REGION_OVERLAP`-free.

2. **Pass 2 — Top-Down Field & Constraint Solve (`pass2-fields.ts`):**
   - Solves `topological` (`@dagrejs/dagre` + compound clusters), `track` (unified X/Y tracks, zero-gap `zone.lane` / `cornerRadius === 0` flush stacking, margin badge gutters), `cartesian`, and `polar` fields (content-proportional tight bounds + damped fixed-point `equal-gap` exact circle-occlusion coverage `ringArcCoverage` with uniform fallback to prevent $2\pi$ overflow).
   - Evaluates `HierarchyConstraint` (bottom-up asymmetric subtree spans, odd-fan-out middle-child centering vs. even midpoint centering, cycle guard) immediately before `AlignConstraint` (`entityIds[0]` anchor).
   - Evaluates `AlignConstraint` authoritatively in `topological`, `track`, and `cartesian` fields (`polar` does not evaluate it). `solveTopologicalField` runs the post-Dagre snap in **Pass A** (leaf nodes, `MountConstraint` hosts, and children inside `free` containers, before `wrapFreeGroupContainers`) and **Pass B** (aligns touching a `free`-container wrapper, after `wrapFreeGroupContainers` materializes true wrapper bounds and before `MountConstraint` / `EncloseConstraint` evaluation) — Pass B recursively translates the moved wrapper's contained `Region` / `Glyph` subtree by its `(dx, dy)`; both passes honor `intervalLockedAxes` and skip `nonFreeContainedRegionIds` / `mountedEntityIds` / `freeGroupIds` (Pass A only). It then runs `straightenTopologicalChains` — **guarded disjoint-face `1 ↔ 1` cross-rank straightening**: an eligible cross-rank `1 ↔ 1` edge whose attachment faces are disjoint (`crossOverlap <= 0`) snaps the target center onto its source along the field cross-axis, bounded by `K = 4` deterministic ID-sorted passes (multi-hop chains) and an M22 `outwardMountOverhang`-inclusive `>= 48px` (`baseNodeSep`) peer-clearance guard; explicit `endpoint.port` / `t` locks, `waypoints`, self-loops, mounted-port targets, `free`-container boundary edges, and `AlignConstraint`-locked targets are excluded.
   - Evaluates `IntervalConstraint` and `OffsetConstraint` (`top-left → top-left`), then `EncloseConstraint` (grow a host to fit an offset annotation), then propagates nested embedded child `Field` coordinates (`parentRegionId`).
   - Evaluates `MountConstraint`s (straddle a port/pin/tab `Region` on a host edge) after containment / free-wrapper placement (and after `zone.lane` stretch expansion in `track` fields), excluding mounted entities from the Dagre node set / cartesian grid-pack / polar ring placement; `stack_v` / `stack_h` / `grid` hosts re-evaluate their mounts after `positionContainedChildren` so mounted descendants follow, and `positionContainedChildren` shifts their contained-child inner box per-side by the host's reserved `mountInsets` so header/name content stays put while the host expands just enough to clear wide named ports. `wrapFreeGroupContainers` folds each child's **outward** port overhang into the wrapper bounds and expands a `free` container's four edges per-side by `pad + mountInsets` (re-applying the `minMountWidth` / `minMountHeight` face floor), so a border port clears interior `part`s and child ports. `solveTopologicalField` adds each Dagre node's per-side outward port overhang to its `setNode` extent (`width + outLeft + outRight`, `height + outTop + outBottom`) and shifts the measured body back by `(outLeft − outRight)/2` / `(outTop − outBottom)/2`, so `ranksep` / `nodesep` keeps a full `>= 48px` lane around a straddling port (`SHORT_SEGMENT`-free) while the host border stays put; a `free` compound cluster carries the overhang nominally (its Dagre footprint is child-derived).
   - **Guardrail #2 (`intervalLockedAxes`):** `OffsetConstraint`, `AlignConstraint`, and `HierarchyConstraint` must never overwrite an axis owned by an `IntervalConstraint` (preserving derived span geometry such as UML self-call bars).
   - **Guardrail #4 (Deferred Anchors):** All `AnchorConstraint`s are deferred to Pass 4 so labels and titles attach to finalized geometry.

3. **Pass 3 — Boolean Geometry Evaluation (`pass3-booleans.ts`):**
   - Discretizes solved `parametric`, `derived`, and `boundary_driven` `Region`s into closed polygon rings (`geometry.ts`) and evaluates `operators.booleans` (`union`, `intersect`, `subtract`) in topological dependency order via `polygon-clipping`, computing tight `BoundingBox`es and interior-verified visual centroids.

4. **Pass 4 — Obstacle-Aware Routing & Anchor Placement (`pass4-routing.ts`):**
   - **Port & Axial Precedence (Guardrail #3):** Resolves `PathEndpoint.targetIds[]` fallback lists in topological wave order. Evaluates explicit cardinal `port` locks **before** auto-port selection and **before** Pass-2 `pathAxialCoords` locks (preserving Pass-2 sequence axial alignment). `port: "auto"` then scores candidate faces with the analytic **face-pair bend estimator** (`0` = clear opposing overlap, `1` = orthogonal L-quadrant match, `2+` = detour) evaluated against the opposite endpoint's already-resolved port, preferring the host-facing face on perpendicular box overlap and lower-bend lateral/vertical entries on anisotropic diagonal targets (the legacy box-normalized `normX`/`normY` heuristic survives only as the equal-bend tie-breaker and the no-opposite-box fallback). A connector targeting/sourcing a mounted port attaches on the port's **outward** `mount.position` face for external targets and the inward `oppositeCardinalPort(mount.position)` face **only** for strictly-inside or `ContainConstraint`/nested-`Field` descendant targets, so external connectors never run occluded behind the host body. Pointed `diamond` cardinal ports pin at `t = 0.5`; eligible shared faces distribute across `[0.2, 0.8]` sorted by each path's **resolved straight-lane cross coordinate** (the coordinate a face-overlap-aligned path actually lands on; otherwise the opposite endpoint's default cross coordinate), so a non-overlapping lateral fan-in stays clear of an aligned sibling lane (`PATH_CROSSING`-free); a multi-edge `auto` **vertical** (`top`/`bottom`) face group with **≥ 2** eligible edges is then re-homed **atomically** onto its adjacent faces when that strictly lowers the group's estimated bends (non-`bus`/`auto` groups only — explicit `endpoint.port` locks and M15 shared-trunk bus groups are never re-homed, and a straight sibling keeps its base `t`).
   - **Shared-Trunk Orthogonal Bus Routing:** Multi-path `orthogonal` `connector.sync` fan-outs with explicit opposite `port`s, exclusive face ownership, no `waypoints`/`start.t`/edge-label/`pathAxialCoords`, and sufficient forward clearance unify onto a shared `t = 0.5` stem and a crossbar bisecting the widest `zone.lane`-divider-free sub-corridor (tying toward parent), falling back cleanly to `[0.2, 0.8]` re-spread if obstructed.
   - **Co-Circular vs. Chord-Bulge `arc` Routing:** Same-radius auto `arc`s in `polar` fields intersect $(cx, cy, R)$ directly against solved `pass3` card perimeters in cyclic stage order (`largeArcFlag = Δθ > π`), falling back to outward-bowing chord-bulge routing when obstructed or when radii/ports differ.
   - **Routing Order, Obstacles & Polyline Hygiene:** Routes `connector.async` after non-async paths with already-routed segments as keep-out obstacles. Uses H/V channel A* respecting `strict` vs. `permeable` `Field` boundaries, stub capping (`capStubToOppositeRegion`), **border-clear exit stubs and A\* channels** (`ROUTE_BORDER_EPS`: a stub that lands within `BORDER_EPS` of an unrelated `Region` border perpendicular to its direction backs off via the `4px` decrement, and the channel A* nudges border-coincident grid coordinates and rejects border-collinear lanes — `SEGMENT_ON_BORDER`-free; the guard keys off the region-only obstacle set so synthetic routed-segment/label keep-outs never over-constrain the lane), **non-`polar` face-overlap straight-lane alignment** (an opposing cardinal pair whose attachment faces' cross-axis intervals overlap — beyond the `16px` collinear threshold — snaps to a single clear lane, re-projecting one or both endpoints into the overlap; a label-/`Region`-blocked lane is re-selected clear of obstacles and raw borders via `shiftStraightLane`, `polar` fields and Pass-2 `pathAxialCoords` locks excluded, pointed-shape centers preserved — a `diamond`/`circle`/`ellipse` vertex wins over the flat-face midpoint when the opposite flat face covers it, while two pointed shapes aim the lane at a cardinal tip (the target `end` tip when it lies in the faces' overlap, else the source `start` tip, using the Region center)), **crossing-aware** (an aligned lane that would cross an already-routed sibling connector is rejected, falling through to the A* router so `PATH_CROSSING` is never introduced), `dedupeConsecutivePoints`, and `removeReversalSpikes`.
   - **Anchor Placement & Avoidance:** Clamps container titles inside Pass-1 header bands; insets non-container edge/corner anchors; places vertical-segment edge labels laterally on the clear side; and searches collision-free placements against non-lane `Region`s, `zone.lane` hairlines, and non-host routed segments, honoring explicit additive `AnchorConstraint.offset` directly.

---

## 7. Post-Layout Diagnostics & Exemption Policy (`packages/solver/diagnostics.ts`)

`solveSceneGraph` aggregates Pass-4 checks and `detectPostLayoutWarnings` into `SolvedSceneGraph.warnings: LayoutWarning[]` (deterministically sorted by code, `entityIds`, and `indices`). Diagnostics never throw, never mutate geometry, and never write to `stdout`.

Current active `LayoutWarningCode`s in `packages/solver/diagnostics.ts` (extensible as new layout quality checks are added):
- **`LABEL_OVERLAP`:** Anchored label AABB overlaps a non-lane `Region`, another anchored label, or a non-host routed segment (exempts the label's own host segment, `zone.lane`/wrapper regions, own endpoint proximity, and the label's own targets' border-flush compartment/decorative-tab descendants). Also covers a mounted port's contained label `Glyph` overlapping a **non-descendant** contained/anchored label `Glyph` of its host `Region` (a footprint regression that was previously silent).
- **`LABEL_ON_HAIRLINE`:** Anchored label AABB straddles a `zone.lane` divider line.
- **`WAYPOINT_STALE`:** Explicit `waypoints[]` point falls outside the expanded union AABB of `start`/`end` regions.
- **`SEGMENT_ON_BORDER`:** Non-endpoint routed segment runs along a `Region` border (exempts own `start`/`end` target `Region`s and their border-flush compartment/decorative-tab descendants).
- **`PATH_COLLINEAR_OVERLAP`:** Distinct segments share a collinear overlap (exempts only `(0,0)` shared stem and `(1,1)` shared crossbar for same-group emitted shared-trunk bus paths).
- **`PATH_CROSSING`:** Distinct routed segments intersect strictly in both interiors (shared endpoints, T-junctions, and collinear overlaps excluded).
- **`PATH_THROUGH_LABEL`:** A routed path segment crosses another node's label `Glyph` box (exempts UML `connector.lifeline` stems and labels inside a mounted sub-`Region` such as port/tab text).
- **`PATH_THROUGH_PORT`:** A routed path segment runs through a decorative (un-targeted) `MountConstraint` port on the path's own resolved endpoint host.
- **`SHORT_SEGMENT`:** Non-UML `orthogonal`/`linear` polyline connector total routed length falls below the minimum connector threshold (`MIN_CONNECTOR_SEGMENT_PX`, currently `48px`; excludes sampled `bezier`/`arc` geometry, explicit `waypoints[]`, and UML lifelines/`derived` activation targets).
- **`REGION_OVERLAP`:** Peer `Region`s in the same `Field` have non-trivial polygon intersection (exempts direct/transitive `contain` and nested-`Field` ancestry, `mount` border-straddle ancestry, `derived`/`boundary_driven` regions, and a `zone.*` grouped over non-zone content). Note that `ContainConstraint` encloses children *inside* parent padding while `REGION_OVERLAP` flags uncontained overlapping peers: small border-mounted marks should use `AnchorConstraint`-positioned `Glyph`s, whereas connectable border-straddling sub-regions use the general Tier-2 `MountConstraint` (registered as ancestry) rather than an ad-hoc `REGION_OVERLAP` exemption.

> **Architectural Rule:** Never add ad-hoc detector exemptions to silence a warning from a macro or layout change—tune the macro or routing so the solved geometry is genuinely clean.

---

## 8. Design Tokens, Renderer, Fonts & Stateful Revision Protocol

### Token Resolution Hierarchy (`packages/tokens/token-resolver.ts`)
`DesignTokenResolver` resolves visual properties deterministically in strict precedence order:
1. `DEFAULT_FALLBACK_STYLE`
2. Hierarchical `semanticRole` inheritance (e.g., `entity.status.danger` $\rightarrow$ `entity.primary`; `zone.lane` $\rightarrow$ `zone.boundary`)
3. Active `TokenDictionary` multi-hop alias dereferencing (`{primitives.color.blue.500}`, and shorthand `resolveNumericToken("space.md")` $\rightarrow$ `"{primitives.space.md}"`)
4. Entity-level `tokenOverrides` (explicit overrides)

Canonical semantics distinguish neutral surface cards (`entity.primary`) from theme highlights (`entity.accent`) and zero-gap flush bands (`zone.lane`).

### Deterministic Renderer & Bundled Font Contract (`packages/renderer/`)
- **Paint Order & SVG $\rightarrow$ PNG Pipeline (`svg-renderer.ts` $\rightarrow$ `png-renderer.ts`):** `renderSvg` emits `<defs>` directional `<marker orient="auto">` definitions, `<clipPath id="clip_<regionId>">` masks, and any font/style declarations, then paints elements in strict `(zIndex ASC, primitiveOrder ASC, id ASC)` order with `1e-2`-rounded coordinates and XML-escaped attributes. `renderPng(solved)` rasterizes the output of `renderSvg(solved)` directly via `@resvg/resvg-js`, so any SVG `<defs>`/`<style>` additions (e.g., `@font-face` rules) must remain **byte-deterministic** and preserve `Resvg` rasterization parity.
- **Rotation Transform Ordering:** Lays out `<text>`/`<tspan>` lines, edge-label `<rect>` pills, `vector_icon` groups, and `<image>` bounds inside `(unrotatedWidth, unrotatedHeight)` centered at `(cx, cy)` before applying `transform="rotate(<deg> <cx> <cy>)"`.
- **Hairline Rules (`svg-renderer.ts`):** A non-boolean interval-derived `Region` whose short axis is `<= 1.5px` and whose fill is `"none"` (e.g. a UML combined-fragment operand divider) renders as a single centerline SVG `<line>` (with `stroke-linecap="round"` and optional `stroke-dasharray`) instead of a 1px-tall `<rect>`, whose two stroked edges would double/offset under dashes. Thicker derived bands (activation bars, Gantt spans) keep the `<rect>` surface.
- **Synchronous Icon Resolution (`packages/renderer/icons.ts`):** `vector_icon` lookup and rendering must remain **synchronous and deterministic** (no runtime network fetches or async imports inside `renderSvg`/`renderPng`), whether backed by built-in icons, an npm icon library, or a library + local fallback.
- **Shared Bundled Font & OpenType Parity Contract (`packages/renderer/`):** Bundled font files live under `packages/renderer/fonts/` (mirrored into `packages/opencode-plugin/fonts/` by `build.mjs`) and are resolved relative to the renderer module across source/Vitest, `dist/`, and standalone plugin bundles. PNG rasterization sets **`loadSystemFonts: false`** so OS fonts never leak into renders. Note the distinction between **OpenType `name`-table families** (used by `resvg`'s `fontFiles`—why `normalizeSvgFontFamily` appends OpenType family names such as `"Inter 18pt"`) and **CSS `font-family` bindings** (e.g., if SVG rendering adds `@font-face` rules); SVG font delivery/portability remains flexible as long as SVG and PNG stay visually aligned. Built-in themes and bundled fonts may be swapped, upgraded, or expanded at any time, provided three invariants stay in sync:
  1. The `packages/renderer/` font files and loader/registry (currently in `png-renderer.ts`, shareable with `svg-renderer.ts`, plus `packages/opencode-plugin/build.mjs` asset copy).
  2. Theme `fontFamily` tokens (`packages/tokens/themes/`) and OpenType/CSS family mapping (`normalizeSvgFontFamily` / any `@font-face` declarations in `svg-renderer.ts`).
  3. Character-advance measurement calibration in `packages/solver/pass1-measure.ts`.

### Sidecar State, Patching & MCP Telemetry
- Every rendered diagram keeps its companion `<name>.udsg.json` (`version: "1.0.0"`).
- Structural or style edits compile into **RFC 6902 JSON Patch** operations (`packages/compiler/patch-engine.ts`), atomically gated by `Ajv2020` and `assertReferentialIntegrity` before re-running Passes 1–4.
- `packages/mcp-server/` exposes a compact `layout` summary (`regions`/`glyphs` AABBs and `paths` `startPort`/`endPort`/`bendCount`) plus `warnings[]` directly from `SolvedSceneGraph` so callers verify geometry without parsing `.svg` output.

---

## 9. External-User Contract & Shipped Knowledge Surface

UDSG's product surface for out-of-repo users is **only** `packages/opencode-plugin/` (the built `opencode-plugin-udsg` bundle): the `skills/universal-diagram/` artifact, the 4 MCP tools (`create_diagram`, `patch_diagram`, `switch_theme`, `inspect_tokens`), the `layout`/`warnings[]` telemetry, and the `udsg` CLI. Such callers have **zero access** to `packages/*`, `examples/`, or `docs/` — so any undocumented constraint interaction, silent no-op, or internal-only workaround is an **engine/skill defect**, never something a caller is expected to guess (`AGENTS.md` §1 item 5).

### The shipped knowledge surface

| Artifact | Role | Version-stamped? |
| :--- | :--- | :--- |
| `SKILL.md` | Always-in-context entry point: invariants, co-design workflow, family→macro table, warning remedies, reference map. | ✅ `vX.Y.Z` |
| `references/macros-catalog.md`, `references/semantic-roles.md`, `references/udsg-spec.md`, `references/udsg-recipes.md` | Macro schemas, token roles, scene-graph spec (incl. the field-mode applicability matrix), and the **recipe index**. | ✅ `vX.Y.Z` |
| `references/quality-playbook.md` | Open-ended, class-indexed `Family × Concern` (`F1`–`F9` × `C1`–`C9`) catalogue of known traps, each `Symptom → Cause → Fix → Reference → Worked example`. | ❌ (no header) |
| `references/clean-room-eval.md` | Harness-agnostic reproduction rubric + methodology (`D1`–`D5` scoring dims, `F·C` coverage matrix, tiered battery). The runnable harness + captured runs stay repo-only. | ❌ |
| `references/corpus/` | Canonical, `warnings: []`, byte-reproducible `.udsg.json` + `.svg` *"what good looks like"* reference artifacts + an index. | ❌ |
| `references/recipes/*.md` | One file per recipe (lazy-loadable) holding the copy-ready JSON snippet; the index (`udsg-recipes.md`) links to them. | ❌ |

**Stamping rule (release bump):** only the **five** stamped artifacts (`SKILL.md` + the four versioned references above) carry the `vX.Y.Z` header. The playbook, the rubric, the corpus (incl. its index), and the per-recipe files are **intentionally unstamped** — their content must never drift with a release version. The `skill-recipes.test.ts` version-header test enumerates exactly the stamped set.

### The parity guard (gating, deterministic)

A gating test enumerates the **closed schema surface** from the source of truth — 10 macros, 10 constraints, 4 field modes, 9 region shapes, 9 markers, 10 warning codes, 4 themes — and asserts every member is referenced across the shipped docs. This is **intentionally coupled to the surface**: adding a macro/constraint/field-mode/shape/marker/warning-code/theme must update the shipped docs **and** the parity counts in the same change. The parity check closes the *enumerable* surface; the playbook stays open-ended (unfilled `F·C` cells are recorded as an explicit follow-up round, never a silent hole).

### Engine-change obligations

- **Behavioral / constraint / macro-ergonomic changes** (solver evaluation order, constraint interactions, `Field.mode` no-ops such as `distribute` in `topological` or `align` in `polar`, macro ergonomics) must sync the shipped docs (`SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, `references/recipes/*`) so external users are never surprised by an undocumented default (`AGENTS.md` §4).
- **Corpus / eval re-baseline:** the shipped corpus and the eval baseline are deterministic snapshots captured against a frozen engine build. Any future solver/routing/diagnostic change **must re-baseline** them rather than assume the frozen references still hold.
- **External-path test coverage:** each user-facing behavior is exercised at least once through the natural external workflow (macro `compile` / MCP `create_diagram` + `patch_diagram` driven by `layout`/`warnings[]` telemetry), not solely through raw scene graphs tuned to solver internals (`AGENTS.md` §4).
