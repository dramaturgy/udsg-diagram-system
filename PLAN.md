# UDSG Implementation Roadmap & Milestone Tracker

This document tracks completed engineering milestones and the active implementation plan for the **Universal Diagram Scene Graph (UDSG)** engine. Refer to `docs/architecture-note.md` for foundational design rationale and `AGENTS.md` for architectural invariants.

---

## Milestone-1 — Schema & Token Validation | status: DONE

**Commit:** `3cbea37`

### Delivered
1. **TypeScript Project References & Workspace Setup:**
   - Configured `tsconfig.base.json` (`composite: true`, strict TypeScript checks, `@udsg/*` path aliases), solution-style root `tsconfig.json` for topological `tsc -b` builds, `tsconfig.test.json` for test suite typechecking, and `vitest.config.mts`.
   - Set up workspace packages `@udsg/schema` (`packages/schema/`) and `@udsg/tokens` (`packages/tokens/`).
2. **Strict Schema Parity & `Ajv` Draft 2020-12 Validator (`packages/schema/`):**
   - Synchronized `packages/schema/udsg.schema.json` 1:1 with `packages/schema/udsg.types.ts` (`allOf` inheriting `#/$defs/BaseEntityProps` with `"unevaluatedProperties": false` on all 4 atomic primitives; `oneOf` with `"additionalProperties": false` across `Region.definition`, `Glyph.content`, and `SpatialConstraint`).
   - Implemented `packages/schema/validator.ts` (`createSceneGraphValidator`, `isValidSceneGraph`, `validateSceneGraph`, `assertValidSceneGraph`) powered by `Ajv2020` (`strict: true`) + `ajv-formats`.
   - Added Vitest suite `packages/schema/__tests__/udsg.schema.test.ts` covering positive fixtures across all 4 primitives and 2 operators as well as negative invariant checks.
3. **`DesignTokenResolver` Test Suite (`packages/tokens/`):**
   - Added `packages/tokens/__tests__/token-resolver.test.ts` verifying `blueprint-light.json` against `token.schema.json`, style resolution precedence (`DEFAULT_FALLBACK_STYLE` $\rightarrow$ parent role $\rightarrow$ `semanticRole` $\rightarrow$ `tokenOverrides`), namespace inheritance (`entity.*`, `zone.*`, `connector.*`), multi-hop/circular alias handling, `resolveNumericToken`, and `setTheme` cache invalidation.

---

## Milestone-2 — Macro Compiler | status: DONE

**Commit:** `6fd4188`

### Delivered
1. **Workspace Wiring (`packages/compiler/` — `@udsg/compiler`):**
   - Wired `@udsg/compiler` into TypeScript project references (`packages/schema` $\rightarrow$ `packages/compiler`) and Vitest module resolution.
2. **Macro Dispatcher & Invariant Gate (`packages/compiler/macro-compiler.ts`):**
   - Implemented `compileMacro`, `compileDiagramInput`, and `isMacroInput`, gating every compiled scene graph through both `assertValidSceneGraph` (`Ajv2020`) and `assertReferentialIntegrity`.
3. **Domain Macros (`packages/compiler/macros/`):**
   - `flowchart.macro.ts`: Compiles topological flowcharts (`mode: "topological"`), track-based swimlane flowcharts (`mode: "track"` with cross-axis `TrackConstraint`s and cycle-safe DFS forward-edge `DistributeConstraint`s), subgraph `groups` (`zone.boundary` + `ContainConstraint`), icons, and sync/async labeled edges (`AnchorConstraint` at `position: 0.5`).
   - `sequence.macro.ts`: Compiles hybrid UML sequence diagrams (`mode: "track"` participant X tracks + `Y = 0` header track + monotonic Y `DistributeConstraint`), participant headers, dashed vertical lifeline stems (`connector.lifeline`), `IntervalConstraint`-driven `derived` activation bars, ordered fallback `targetIds: [activationRegionId, lifelinePathId]`, and self-call child activations (`OffsetConstraint` `+Δx` and `+1` `zIndex`).
   - Saved reference example fixtures in `examples/auth-sequence.macro.json` and `examples/auth-sequence.udsg.json`.
4. **RFC 6902 JSON Patch Engine (`packages/compiler/patch-engine.ts`):**
   - Implemented pure, immutable RFC 6902 + RFC 6901 JSON Patch operations (`add`, `remove`, `replace`, `move`, `copy`, `test`) with post-patch `Ajv2020` validation and exhaustive `EntityID` / `trackId` / `sourceOperatorId` referential integrity verification.
   - Verified with unit tests in `packages/compiler/__tests__/` (`flowchart.macro.test.ts`, `sequence.macro.test.ts`, `patch-engine.test.ts`).

---

## Milestone-3 — 4-Pass Deterministic Layout Solver | status: PLANNED

### Implementation Plan for `packages/solver` (`@udsg/solver`)

#### 1. Dependencies & Workspace Setup
- Install `@dagrejs/dagre` (synchronous Sugiyama layered DAG + compound cluster engine with built-in TypeScript types—resolving the published registry version dynamically via `npm install @dagrejs/dagre` rather than hardcoding a nonexistent/fragile major semver range) and `polygon-clipping` (`^0.15.7`, synchronous Martinez-Rueda-Feito 2D polygon `union` / `intersection` / `difference` engine with built-in types)—both are pure, cross-platform JavaScript with zero native bindings.
- Create `packages/solver/package.json` (`@udsg/solver`, depending on `@udsg/schema` and `@udsg/tokens`) and `packages/solver/tsconfig.json` (`references: [{ "path": "../schema" }, { "path": "../tokens" }]`).
- Register `@udsg/solver` in `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, `package-lock.json`, and `node_modules/@udsg/solver`.

#### 2. Solved Scene Graph Contract (`packages/solver/solver.ts`)
- Pure, synchronous entry point `solveSceneGraph(sceneGraph: UniversalDiagramSceneGraph, resolver: DesignTokenResolver): SolvedSceneGraph` executing Passes 1 $\rightarrow$ 2 $\rightarrow$ 3 $\rightarrow$ 4 deterministically (rounding output coordinates to `1e-2` precision to eliminate floating-point noise).
- Emits `SolvedSceneGraph` containing `canvasBounds`, `fields` (bounds, resolved track bands, polar origin), `regions` (bounds, discretized/clipped `MultiPolygon` rings, `ResolvedVisualStyle`), `paths` (resolved target IDs, routed `points`, `svgPathData`, `totalLength`, `ResolvedVisualStyle`), and `glyphs` (bounds, pre-wrapped `lines[]`, `ResolvedVisualStyle`).

#### 3. Pass 1 — Bottom-Up Intrinsic Measurement (`packages/solver/pass1-measure.ts`)
- **Leaf `Glyph` Metrics:** Uses `DesignTokenResolver` to resolve font family, font size, line height, icon size, and padding:
  - `text`: Deterministic character-width & word-wrapping engine respecting `maxWidth` and `\n` newlines, recording `lines[]` and intrinsic `(width, height)`.
  - `vector_icon` & `raster_image`: Intrinsic `(width, height)` from `style.size` and `aspectRatio`.
- **Bottom-Up `ContainConstraint` Propagation:** Traverses the containment DAG in post-order (`stack_v`, `stack_h`, `grid`, `free`), resolving `paddingToken` and `gapToken` via `resolver.resolveNumericToken(...)` and applying inscribed-bounds multipliers for `diamond`, `ellipse`, `hexagon`, and `cylinder` shapes so enclosed labels never clip against non-rectangular borders.

#### 4. Pass 2 — Top-Down Field & Constraint Solve (`packages/solver/pass2-fields.ts`)
Solves `Field`s outer-to-inner without domain-specific conditionals:
- **`topological`:** Runs `@dagrejs/dagre` (`multigraph: true, compound: true`) honoring `direction` (`TB`, `LR`, `BT`, `RL`), token-driven node/rank spacing, and compound `ContainConstraint(layout: "free")` subgraph groups.
- **`track` (Swimlanes & Hybrid Sequence Fields):**
  - Partitions `"x"` and/or `"y"` `TrackDefinition`s (`"auto"` tracks expand to fit member widths plus cross-track edge-label clearance).
  - Solves monotonic `DistributeConstraint`s across **both `Region`s and `Path`s** (handling timeline message `Path`s in hybrid fields as well as ranked nodes in swimlanes, sub-stacking parallel same-lane/same-rank nodes so peers never overlap).
  - Evaluates `IntervalConstraint`s (`axis: "x" | "y"`, deriving `Region` span between `startRefId` and `endRefId` and cross-axis `thickness` via `resolver.resolveNumericToken`) and records interval-locked axes per target `Region`.
  - Evaluates `OffsetConstraint`s in topological reference order (`+Δx, +Δy` relative to parent activation `Region`s or lifeline `Path`s), **preserving any axis already bound by an `IntervalConstraint`** (e.g., applying only `dx` when `axis === "y"` is interval-bound on nested self-call activation bars so `IntervalConstraint` vertical spans are never clobbered).
  - Stretches `"stretch"` track regions across the full orthogonal span of the `Field`.
- **`cartesian`:** Evaluates `DistributeConstraint`s, `IntervalConstraint`s, and `OffsetConstraint`s (respecting interval-bound axes and overlapping Venn sets), deterministically grid-packing any unconstrained free regions.
- **`polar`:** Maps `"angular"` and `"radial"` tracks/distributions inside `polarConfig` (`startAngleDeg`, `endAngleDeg`, `innerRadiusRatio`) to `(x, y)` coordinates.
- Positions child `Glyph`s inside solved `ContainConstraint` parent `Region`s (`start`, `center`, `end`, `stretch`), while **deferring all `AnchorConstraint` resolution to Pass 4** (after Pass 3 materializes `derived` `BooleanGeometry` regions).

#### 5. Pass 3 — Boolean Geometry Evaluation (`packages/solver/pass3-booleans.ts`)
- Discretizes solved `parametric` (`rectangle`, `diamond`, `hexagon`, 48-segment `ellipse`/`cylinder`) and `boundary_driven` `Region`s into closed 2D polygons.
- Evaluates `operators.booleans` (`union`, `intersect`, `subtract`) in dependency order via `polygon-clipping`, populating each `derived` `Region`'s `MultiPolygon`, tight `BoundingBox`, and visual centroid.

#### 6. Pass 4 — Obstacle-Aware Routing & Anchor Placement (`packages/solver/pass4-routing.ts`)
- **`PathEndpoint.targetIds` Fallback & Axial Coordinate Preservation:** Selects the highest-priority resolved target entity, attaching cleanly to `Region` ports/faces or along target `Path` stems. When a `Path` already has a solved axial coordinate from Pass 2 (e.g., a horizontal sequence message `Path` positioned on `Y` by `DistributeConstraint` without explicit `port` hints), clamps its endpoint attachment to that solved `Y` (or `X`) coordinate along the target vertical `Path` or `Region` side-edge rather than snapping to the target's midpoint (`height / 2`).
- **Permeability & Obstacle-Aware Routing:**
  - Collects obstacle boxes while excluding endpoints, `zone.boundary` group wrappers, zero-size anchors, and parent `Region`s of `collisionPolicy: "permeable"` `Field`s (routing around `"strict"` `Field` containers and sibling node obstacles).
  - Routes `orthogonal` connectors via deterministic H/V channel A* search (plus clean right-hand loops for self-referential orthogonal paths), `linear` segments, `bezier` curves, and polar `arc`s.
- **`AnchorConstraint` & Label Collision Avoidance (Post-Pass 3):** Resolves **all** `AnchorConstraint`s—including labels anchored to `derived` `BooleanGeometry` `Region`s whose polygons and centroids are computed in Pass 3—placing `Glyph`s on `Region` cardinals/centroids or at normalized `t` along routed `Path`s with normal stroke clearance and deterministic overlap nudging.

#### 7. Critical Edge-Case Guardrails
1. **Verify `@dagrejs/dagre` Semver Range:** Resolve `@dagrejs/dagre` via `npm install @dagrejs/dagre` without hardcoding an invalid major semver range so `npm install` succeeds cleanly across registries.
2. **Prevent `OffsetConstraint` from Clobbering `IntervalConstraint` (Self-Calls):** When an entity (such as `reg_act_api_m2_self_validate` in `examples/auth-sequence.udsg.json`) is governed simultaneously by an `IntervalConstraint` (`axis: "y"`) and an `OffsetConstraint` (`delta: { dx: 8, dy: 0 }`), `pass2-fields.ts` tracks interval-owned axes and only applies `OffsetConstraint` on unbound axes (`x`), preserving the computed `[m2, m3]` `y` span.
3. **Preserve Message `Y` Coordinates on Horizontal Sequence Paths:** When a `Path` receives a solved `Y` (or `X`) coordinate in Pass 2 (`cst_distribute_timeline`) and attaches to a vertical `Path` (`path_lifeline_*`) or side-edge of an activation `Region` without explicit `port` hints, `pass4-routing.ts` clamps attachment `y` to the `Path`'s solved `Y` instead of snapping to `target.y + target.height / 2`—keeping horizontal messages strictly horizontal.
4. **Defer `AnchorConstraint`s on `derived` Regions Until After Pass 3:** Pass 2 only positions `ContainConstraint` children; all `AnchorConstraint`s (including labels centered inside Venn `BooleanGeometry` intersections) are resolved exclusively in `pass4-routing.ts` after `pass3-booleans.ts` has computed `derived` `Region` bounds and visual centroids.

#### 8. Deterministic Vitest Suite (`packages/solver/__tests__/`)
- Verify compiled topological flowcharts, swimlane flowcharts, and UML sequence diagrams (`examples/auth-sequence.macro.json` + multi-participant OAuth2 macro) solve with **zero overlapping peer node bounding boxes**, horizontal `y`-aligned sequence messages, intact self-call `[m2, m3]` interval heights + `+8px` X offsets, and centered Venn intersection labels.
- Verify `BooleanGeometry` (`union`, `intersect`, `subtract`), `polar` field layout, obstacle-avoiding `orthogonal` routing across `permeable` vs `strict` fields, fallback `targetIds` resolution, and byte-identical output across repeated runs.
