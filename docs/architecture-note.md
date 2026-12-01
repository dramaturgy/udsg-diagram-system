# UDSG Architecture Notes & Reference Specification

This document captures the foundational design rationale, mathematical primitives, and domain stress-test decompositions for the **Universal Diagram Scene Graph (UDSG)**. It serves as the canonical architectural reference for implementing `packages/compiler`, `packages/solver`, and `packages/renderer`.

---

## 1. Core Architectural Thesis

Traditional diagramming systems fail as universal AI targets because they operate at the wrong level of abstraction:
- **Raw SVG / Canvas Coordinates:** LLMs are strong at semantic structure and relationships, but weak at spatial math (`x, y` layout, Bézier control points, collision avoidance) and token-consistent styling.
- **Graph-Theoretic Models (Nodes & Edges):** Boxes-and-arrows models handle flowcharts and network topologies well, but break down on Sankey ribbons, Venn intersections, radar grids, UML activation bars, and nested statecharts without special-case hacks.

**UDSG solves this by separating concerns into a deterministic pipeline:**
1. **AI Agent (Intent):** Emits high-level **Domain Macros** or **RFC 6902 JSON Patches** referencing semantic roles (`entity.primary`, `connector.async`)—never raw coordinates or hex colors.
2. **Macro Compiler (`packages/compiler`):** Translates domain macros into a normalized Scene Graph built from **4 atomic primitives** and **2 relational operators**.
3. **4-Pass Deterministic Solver (`packages/solver`):** Computes bottom-up intrinsic sizes, resolves multi-axis field coordinates, evaluates boolean geometry, and routes obstacle-aware paths.
4. **Token Resolver & Renderer (`packages/tokens` + `packages/renderer`):** Binds `semanticRole` keys to an active theme dictionary and outputs crisp `.svg` / `.png` alongside a stateful `.udsg.json` sidecar file.

---

## 2. The Bedrock Model: 4 Primitives + 2 Operators

Every visual artifact—regardless of domain—reduces to four indivisible primitives and two relational operators.

### A. The 4 Atomic Primitives

1. **`Field` (Coordinate & Partitioning Space)**
   - Defines how coordinates behave inside the root canvas (`parentRegionId: null`) or inside a nested container `Region`.
   - **Modes:**
     - `cartesian`: Standard continuous 2D `(x, y)` plane.
     - `polar`: Radial `(r, θ)` plane defined by origin, angle sweep, and inner radius ratio.
     - `track`: Space partitioned into discrete ordered bands (`x`, `y`, `angular`, or `radial` tracks).
     - `topological`: Graph space governed by adjacency and flow direction (`TB`, `LR`, `BT`, `RL`).
   - **Boundary Policy:** `strict` (opaque obstacle) or `permeable` (allows cross-boundary `Paths` to traverse parent borders).

2. **`Region` (2D Bounded Surface)**
   - Any closed 2D area capable of holding fill, stroke, clipping masks, or an embedded child `Field`.
   - **Definition Modes:**
     - `parametric`: Standard closed shapes (`rectangle`, `ellipse`, `diamond`, `hexagon`, `cylinder`).
     - `boundary_driven`: Closed perimeter formed by an ordered loop of `Path` IDs (e.g., Sankey ribbons).
     - `derived`: Dynamically computed by a `BooleanGeometry` operator or `Interval` constraint.

3. **`Path` (1D Trajectory)**
   - Zero-thickness vector curve (`linear`, `orthogonal`, `bezier`, `arc`) with optional directional markers (`startMarker`, `endMarker`).
   - Endpoints (`start`, `end`) specify an **ordered fallback array** of `targetIds[]`, allowing dynamic attachment priority.

4. **`Glyph` (Atomic Content Mark)**
   - Indivisible visual content anchored to a coordinate or distributed along a `Path` / `Region`:
     - `text`: Plain or wrapped typographic run with intrinsic line-wrapping metrics.
     - `vector_icon`: Scalable icon referenced by `iconKey` from the icon registry.
     - `raster_image`: Embedded external image with locked `aspectRatio`.

### B. The 2 Relational Operators

1. **`BooleanGeometry`**
   - Evaluates overlapping `Regions` within the same `Field` to produce a new first-class `derived` `Region` (which can hold its own `semanticRole`, fill, and `Glyph` labels):
     - `union(A, B) -> C`
     - `intersect(A, B) -> C`
     - `subtract(A, B) -> C`

2. **`SpatialConstraints`**
   - Declarative layout equations resolved deterministically:
     - **`contain`:** Expands `parentRegionId` to enclose `childIds[]` plus `paddingToken` (`stack_v`, `stack_h`, `grid`, `free`).
     - **`track`:** Pins an entity to a discrete band (`trackId`) inside a `track` Field.
     - **`anchor`:** Attaches a `Glyph` (e.g., edge label or badge) to a normalized `t` position (`0.0–1.0`) or cardinal anchor on a target `Path` or `Region`.
     - **`interval`:** Derives a `Region`'s span along an axis (`x` or `y`) from the distance between two external references (`startRefId`, `endRefId`).
     - **`offset`:** Maintains a fixed `(dx, dy)` delta from a `referenceEntityId`.
     - **`distribute`:** Enforces monotonic ordering and `gapToken` spacing across a sequence of entities.

---

## 3. Domain Stress-Test Decompositions

All standard diagram types compile down to the exact same 4 primitives and 2 operators without custom solver logic:

| Diagram Type | `Field` Configuration | Primitive & Operator Composition |
| :--- | :--- | :--- |
| **Flowchart Swimlanes** | `mode: "track"` (horizontal or vertical lane bands) | Nodes are parametric `Regions` constrained to a lane via `track` along the cross-axis, while ordered sequentially via `distribute` / topological flow along the primary axis. |
| **Radar Chart** | `mode: "polar"` | Axes are radial `Paths`; gridlines are concentric circular `Paths`; each data series is a `boundary_driven` polygonal `Region` whose vertices are constrained to `(r, θ)` points along each axis. |
| **Sankey Diagram** | `mode: "track"` (columns of nodes) | Each flow ribbon is a `boundary_driven` `Region` bounded by two offset cubic Bézier `Paths` (top & bottom edges) and two vertical `Paths` (left & right caps), where vertical separation is proportional to flow scalar value. |
| **Venn Diagram** | `mode: "cartesian"` | Base sets are overlapping circular `Regions`. A `BooleanGeometry` (`intersect`) operator generates a first-class derived `Region` for the overlap, styled with `zone.overlap.intersection` and labeled via an anchored text `Glyph`. |
| **UML Sequence Diagram** | Hybrid `Field`: `track` X-axis (participants) + monotonic `Y`-axis (time) | **Header:** `Region` + `Glyph` pinned to `Y = 0` on `Track X`.<br>**Lifeline Stem:** Dashed vertical `Path` anchored to header bottom.<br>**Activation Bar:** Narrow `Region` with `X` centered on the stem and `Y` bounds driven by an `interval` constraint between call and return message `Paths`.<br>**Messages:** Horizontal `Paths` using fallback `targetIds: [activationRegionId, lifelinePathId]`.<br>**Self-Calls:** Child activation `Region` with an `offset` constraint (`+Δx`) and `+1` `zIndex`. |
| **Hierarchical Statechart** | Recursive `mode: "topological"` `Fields` with `collisionPolicy: "permeable"` | **Simple State:** `Region` with `contain` constraint around text `Glyph`.<br>**Composite State:** Parent `Region` split by a separator `Path` into header `Glyph` and inner child `Field`.<br>**Parallel Regions:** Inner `Field` set to `mode: "track"` separated by dashed `Paths`.<br>**Transitions:** `Paths` that route around sibling obstacles while crossing permeable ancestor `Field` borders. |

---

## 4. The 4-Pass Deterministic Solver Pipeline

To eliminate circular layout dependencies (e.g., parent containers sizing around children while children align inside parents), `packages/solver` executes four strict passes in order:

1. **Pass 1 — Bottom-Up Intrinsic Measurement (`pass1-measure.ts`):**
   - Measure leaf `Glyphs` (text line-wrapping using resolved font tokens, icon aspect ratios).
   - Propagate `contain` constraints from innermost leaf `Regions` upward to compute minimum bounding boxes for all composite containers.
2. **Pass 2 — Top-Down Field & Constraint Solve (`pass2-fields.ts`):**
   - Resolve `track`, `distribute`, `offset`, and `interval` constraints within each `Field` (Cartesian, Polar, Track, or Topological DAG via `@dagrejs/dagre`).
3. **Pass 3 — Boolean Geometry Evaluation (`pass3-booleans.ts`):**
   - Now that base `Region` coordinates are finalized, execute polygon clipping (`union`, `intersect`, `subtract`) to materialize `derived` `Regions`.
4. **Pass 4 — Boundary-Aware Routing & Label Collision (`pass4-routing.ts`):**
   - Resolve `PathEndpoint.targetIds` fallback priority lists.
   - Route orthogonal/curved `Paths` around `strict` obstacles while traversing `permeable` parent `Fields`.
   - Resolve `anchor` constraints for edge `Glyphs` (`t = 0.5`) with collision avoidance against path strokes.

---

## 5. Design Tokens & Stateful Revision Protocol

### Token Resolution Hierarchy
Entities never store raw styles. `DesignTokenResolver` (`packages/tokens/token-resolver.ts`) resolves visual properties in strict precedence order:
1. `DEFAULT_FALLBACK_STYLE`
2. Base `semanticRole` inheritance (e.g., `entity.status.danger` inherits unset properties from `entity.primary`)
3. Active `TokenDictionary` alias dereferencing (`{primitives.color.blue.500}`)
4. Entity-level `tokenOverrides` (used for surgical user highlights)

### Sidecar State & JSON Patch Workflow
- Every rendered asset (`docs/diagram.svg` / `docs/diagram.png`) is paired with a normalized **`docs/diagram.udsg.json`** sidecar file.
- Because `entities` are stored as flat dictionaries keyed by `EntityID`, user edit requests compile into **RFC 6902 JSON Patch** operations (`add`, `replace`, `remove`) validated by `packages/compiler/patch-engine.ts` for referential integrity before re-running Passes 1–4.