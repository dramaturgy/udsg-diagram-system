# Milestone-3 — 4-Pass Deterministic Layout Solver | status: DONE

**Commit:** `2fbf441`

### Delivered (`packages/solver` — `@udsg/solver`)

#### 1. Dependencies & Workspace Setup
- Installed `@dagrejs/dagre` (`^3.1.4`, synchronous Sugiyama layered DAG + compound cluster engine with built-in TypeScript types) and `polygon-clipping` (`^0.15.7`, synchronous Martinez-Rueda-Feito 2D polygon `union` / `intersection` / `difference` engine with built-in types) cleanly while preserving all cross-platform `node_modules` bindings.
- Created `packages/solver/package.json` (`@udsg/solver`, depending on `@udsg/schema` and `@udsg/tokens`) and `packages/solver/tsconfig.json` (`references: [{ "path": "../schema" }, { "path": "../tokens" }]`).
- Registered `@udsg/solver` in `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, `package-lock.json`, and `node_modules/@udsg/solver`.

#### 2. Solved Scene Graph Contract & Pure Geometry (`packages/solver/solver.ts`, `packages/solver/geometry.ts`)
- Implemented pure, synchronous `solveSceneGraph(sceneGraph: UniversalDiagramSceneGraph, resolver: DesignTokenResolver): SolvedSceneGraph` executing Passes 1 $\rightarrow$ 2 $\rightarrow$ 3 $\rightarrow$ 4 deterministically with `1e-2` coordinate rounding (`-0` normalized to `0`) and zero mutation of input scene graphs.
- Emits `SolvedSceneGraph` containing `canvasBounds`, `fields` (bounds, resolved track bands, polar origin/radii), `regions` (bounds, discretized/clipped `MultiPolygon` rings, visual `centroid`, `ResolvedVisualStyle`), `paths` (resolved target IDs, routed `points`, `svgPathData`, `totalLength`, `ResolvedVisualStyle`), and `glyphs` (bounds, pre-wrapped `lines[]`, `ResolvedVisualStyle`).

#### 3. Pass 1 — Bottom-Up Intrinsic Measurement (`packages/solver/pass1-measure.ts`)
- Implemented deterministic character-advance & word-wrapping metrics (`maxWidth`, `\n` newlines, oversized token chunking) for `text` `Glyph`s alongside `vector_icon` and `raster_image` aspect-ratio sizing.
- Implemented post-order `ContainConstraint` measurement (`stack_v`, `stack_h`, `grid`, `free`) with inscribed-bounds multipliers for `diamond`, `ellipse`, `hexagon`, and `cylinder` shapes so enclosed labels stay strictly inside non-rectangular borders.

#### 4. Pass 2 — Top-Down Field & Constraint Solve (`packages/solver/pass2-fields.ts`)
- Implemented all 4 `Field` modes (`topological` via `@dagrejs/dagre` with compound group clusters, `track` unifying X/Y tracks with monotonic `DistributeConstraint`s across `Region`s and `Path`s + parallel peer sub-stacking + cross-track edge-label clearance, `cartesian`, and `polar` angular/radial mapping) plus nested composite `Field` coordinate propagation.
- Enforced `IntervalConstraint` axis locking (`intervalLockedAxes`) so `OffsetConstraint`s never clobber interval-owned axes on nested self-call activation bars (**Guardrail #2**), and deferred all `AnchorConstraint`s to Pass 4 (**Guardrail #4**).

#### 5. Pass 3 — Boolean Geometry Evaluation (`packages/solver/pass3-booleans.ts`)
- Discretized solved `parametric`, `derived`, and `boundary_driven` `Region`s into closed 2D polygons and evaluated `operators.booleans` (`union`, `intersect`, `subtract`) in topological dependency order via `polygon-clipping` with tight `BoundingBox`es and interior-verified visual centroids (including concave crescent scanline chords).

#### 6. Pass 4 — Obstacle-Aware Routing & Anchor Placement (`packages/solver/pass4-routing.ts`)
- Resolved `PathEndpoint.targetIds` fallback priority lists in topological wave order while preserving Pass-2 solved axial coordinates on horizontal/vertical sequence `Path`s (**Guardrail #3**).
- Implemented deterministic H/V channel A* orthogonal routing (plus right-hand self-call loops, `linear`, `bezier`, and polar `arc` trajectories) honoring `permeable` vs. `strict` `Field` container boundaries, `boundary_driven` polygon refinement, and post-Pass-3 `AnchorConstraint` placement + deterministic collision nudging (**Guardrail #4**).

#### 7. Deterministic Vitest Suite (`packages/solver/__tests__/`)
- Added `macro-layouts.test.ts` and `geometry-routing-determinism.test.ts` verifying zero overlapping peer node bounding boxes across topological flowcharts, swimlanes, and UML sequence diagrams (`examples/auth-sequence.udsg.json` + OAuth2 macro), `BooleanGeometry` clipping + centered intersection labels, `polar` layout, `permeable` vs. `strict` obstacle routing, fallback `targetIds`, deep-frozen input immutability, and byte-identical repeated runs.
