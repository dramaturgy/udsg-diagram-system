# Milestone-8 — `v1.1.0` Quality & Token-Efficiency Pass | status: DONE

### Delivered (`skills/universal-diagram/`, `packages/schema/`, `packages/tokens/`, `packages/compiler/`, `packages/solver/`, `packages/renderer/`, and `packages/opencode-plugin/`)

#### 1. Skill References & Agent Guardrails (`skills/universal-diagram/`) | status: DONE
- **New Atomic Recipes Reference (`skills/universal-diagram/references/udsg-recipes.md`):**
  - Author compact, copy-ready, schema-valid `UniversalDiagramSceneGraph` (`version: "1.0.0"`) JSON snippets—verified against `Ajv2020` and `assertReferentialIntegrity`—covering the 4 most common non-macro layouts:
    1. **Raw `polar` Rings & Mindmaps:** Compact circular process rings (`DistributeConstraint` on `"angular"` + `arc` / `linear` `Path`s) and hub-and-spoke radial mindmaps (`radial` + `angular` `tracks[]`).
    2. **Flush `track` Swimlanes & 2D Matrices:** Zero-gap `zone.lane` stretch `Region`s across `x` and/or `y` `tracks[]` with cell `TrackConstraint`s and rotated row headers (`rotation: -90`).
    3. **`cartesian` Pyramids & Layered Tiers:** Vertically distributed tier `Region`s (`DistributeConstraint` on `axis: "y"`, centered widths / `ContainConstraint` rows) without manual `(x, y)` coordinates.
    4. **Nested `contain` Containers:** Multi-level `ContainConstraint` hierarchies (`stack_v`, `stack_h`, `grid`, `free`) and composite `Region`s hosting embedded child `Field`s (`parentRegionId`).
- **`SKILL.md` Token-Efficiency & Visual Guardrails (`skills/universal-diagram/SKILL.md`):**
  - **(a) Recipe Routing:** Direct non-macro layouts explicitly to `references/udsg-recipes.md` (alongside `references/udsg-spec.md` for full field definitions).
  - **(b) Strict Tool & Context Discipline:** Strictly forbid reading repository source files, inspecting `.opencode/`, or running `bash`/`node` scripts to construct or mutate JSON when MCP tools are available—instruct agents to use MCP tools `inspect_tokens`, `create_diagram`, and **at most 2 `patch_diagram` calls** only.
  - **(c) No Unsolicited Chrome:** Forbid generating diagram title headers, subtitles, captions, or legend footers unless explicitly requested in the user's prompt.
  - **(d) Circular Step / Milestone Badges:** Instruct using `shape: "circle"` for numbered step/milestone badges (e.g., `"1"`, `"2"`, `"3"`), and sync `references/macros-catalog.md`, `references/semantic-roles.md`, and `references/udsg-spec.md` with `shape: "circle"`, `zone.lane`, and `Glyph.rotation`.
  - **Guardrail (`shape: "circle"` End-to-End Schema/Solver/Renderer Support):** Add `"circle"` to `RegionDefinition` (`packages/schema/udsg.types.ts` & `packages/schema/udsg.schema.json`), `FlowchartNodeShape` (`packages/compiler/macros/flowchart.macro.ts`), `SequenceParticipant.shape` (`packages/compiler/macros/sequence.macro.ts`), Pass-1 measurement (`expandForInscribedShape` & `computeInscribedInnerBox` locking `diameter = Math.max(width, height)` for true 1:1 circular badges), polygon discretization (`packages/solver/geometry.ts`), and `<circle>` / `<clipPath>` emission (`packages/renderer/svg-renderer.ts`) so `shape: "circle"` never triggers schema rejection or elliptical distortion.

#### 2. Routing & Anchor Polish (`packages/solver/pass4-routing.ts`, `packages/solver/solver.ts`)
- **(a) Collinear `4px` Fast-Path for `orthogonal` Paths:**
  - When an `orthogonal` path has opposing cardinal ports (`right` $\leftrightarrow$ `left` with `startPt.x <= endPt.x` / `startPt.x >= endPt.x`, or `bottom` $\leftrightarrow$ `top` with `startPt.y <= endPt.y` / `startPt.y >= endPt.y`) whose cross-axis coordinates align within `4px` (`<= 4`) and no obstacle intersects the straight segment:
  - Snap both endpoints to a shared axis-aligned coordinate (clamped to the overlapping interior span of both target faces and re-projected onto polygon perimeters via `intersectPolygonHorizontal` / `intersectPolygonVertical`) so `[alignedStart, alignedEnd]` renders as a crisp 2-point horizontal/vertical line with zero unneeded Z-jog elbows.
- **(b) Multi-Port Slot Distribution Across `[0.2, 0.8]`:**
  - Pre-group paths attaching to the same `(regionId, port)` cardinal face (`top`, `bottom`, `left`, `right`).
  - **Guardrail (Preserve Explicit `t` & Pass-2 Sequence Axial Locks):** Leave endpoints with an explicit `endpoint.t` or a Pass-2 `pathAxialCoords` lock on the face's cross-axis untouched so UML sequence messages on activation bars retain exact `DistributeConstraint` `Y` alignment.
  - When $N \ge 2$ eligible endpoints share a `Region` face, sort them deterministically by the opposite endpoint's cross-axis coordinate (`oppositeHint.y` for `left`/`right` faces; `oppositeHint.x` for `top`/`bottom` faces; tie-broken by `path.id` ASC and endpoint role) and assign evenly spaced normalized fractions:
    $$t_i = 0.2 + \frac{0.6 \cdot i}{N - 1} \quad (i = 0 \dots N - 1)$$
    ($t = 0.5$ when $N = 1$), re-projecting onto non-rectangular polygon edges (`diamond`, `hexagon`, `ellipse`, `cylinder`, `circle`) so fan-in/fan-out connectors separate cleanly without unnecessary crossings.
- **(c) Inward `space.sm` Inset for `Region` Edge & Corner `AnchorConstraint`s:**
  - Thread `resolver: DesignTokenResolver` into `runPass4Routing` (`packages/solver/solver.ts` $\rightarrow$ `packages/solver/pass4-routing.ts`) and resolve `inset = resolver.resolveNumericToken("space.sm", 8)`.
  - Inset `AnchorConstraint`s targeting `Region` cardinal edges (`"top"`, `"bottom"`, `"left"`, `"right"`) and perimeter/corner fractions (`typeof position === "number"`) inward inside the target `Region` bounds by `space.sm` (keeping `position: "center"` anchored at `targetReg.centroid` for Venn/node centers).

#### 3. Compact Polar Layout & Flush Swimlanes (`packages/solver/pass2-fields.ts`, `packages/tokens/`, `packages/compiler/macros/flowchart.macro.ts`)
- **(a) Content-Proportional `polar` Default Radii (`packages/solver/pass2-fields.ts`):**
  - Replace the oversized `count * (maxEntityDiag + space.xl)` circumference formula and the `0.5 * finalOuterRadius` single-ring placement mismatch that left an empty outer canvas moat.
  - Compute compact default circumference radius from actual member chord widths + `space.lg` (`resolver.resolveNumericToken("space.lg", 24)`): sum per-member chord spans $\sum (\text{chord}_i + \text{gap})$ divided by `sweepRad` (bounded below by pairwise chord clearance for $N \ge 2$ so adjacent nodes never overlap).
  - When no `radial` `tracks[]` are defined, place single-ring members directly on the solved ring radius (honoring `innerRadiusRatio` when $> 0$) and size polar `bounds` tightly around `ringRadius + maxHalfExtent + fieldPad`.
- **(b) `zone.lane` Semantic Role & Zero-Gap Stacked Swimlanes (`packages/tokens/themes/`, `packages/compiler/macros/flowchart.macro.ts`, `packages/solver/pass2-fields.ts`):**
  - Add `"zone.lane"` to all 4 theme dictionaries (`blueprint-light.json`, `blueprint-dark.json`, `monochrome-print.json`, `sketch-whiteboard.json`) inheriting from `zone.boundary` with sharp corners, solid stroke, and hairline border.
  - **Guardrail (`cornerRadius` Token Property Key):** Use UDSG's canonical `"cornerRadius": "{primitives.radius.none}"` (`0`), `"strokeWidth": "{primitives.border.width.hairline}"` (`1`), and `"strokeDash": "{primitives.border.dash.solid}"` (`[]`) to match `ResolvedVisualStyle` in `packages/tokens/token-resolver.ts`.
  - Update `compileFlowchartMacro` (`packages/compiler/macros/flowchart.macro.ts`) so swimlane regions default to `lane.semanticRole ?? "zone.lane"`.
  - Update `solveTrackField` (`packages/solver/pass2-fields.ts`) so track axes with flush stretch lanes (`semanticRole === "zone.lane"` or resolved `cornerRadius === 0`) set `defaultTrackGap = 0`, stacking adjacent swimlane/matrix bands edge-to-edge (`band[i].start === band[i - 1].end`).

#### 4. Optional Glyph Rotation (`packages/schema/`, `packages/solver/pass1-measure.ts`, `packages/solver/solver.ts`, `packages/renderer/svg-renderer.ts`)
- **Schema Parity (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`):**
  - Add optional `rotation?: number` (clockwise degrees, e.g., `-90` for vertical swimlane headers) to `Glyph` in `udsg.types.ts` and `"rotation": { "type": "number" }` in `udsg.schema.json` (`#/$defs/Glyph`), preserving additive `version: "1.0.0"` sidecar compatibility.
- **Pass-1 Rotated AABB Measurement (`packages/solver/pass1-measure.ts`, `packages/solver/solver.ts`):**
  - Measure unrotated intrinsic glyph dimensions `(unrotatedWidth, unrotatedHeight)` first; when `rotation` is non-zero (`Math.abs(rotation % 360) > 1e-6`), compute the axis-aligned bounding box:
    $$W = w_0 |\cos\theta| + h_0 |\sin\theta|, \quad H = w_0 |\sin\theta| + h_0 |\cos\theta|$$
    so Pass-1 `ContainConstraint` sizing, Pass-2 track gutters, and Pass-4 overlap nudging reserve exact rotated extents.
  - **Guardrail (Unrotated Layout Box Before SVG Rotation):** Carry `unrotatedWidth` and `unrotatedHeight` through `MeasuredGlyph` $\rightarrow$ `SolvedGlyph` so `svg-renderer.ts` lays out `<text>`/`<tspan>` alignments, edge-label `<rect>` pills, `vector_icon` groups, and `<image>` bounds inside the unrotated `(w_0, h_0)` box centered at `(cx, cy) = (x + W / 2, y + H / 2)` before applying `transform="rotate(<deg> <cx> <cy>)"`—preventing double-rotated aspect distortion while omitting `transform` entirely when `rotation` is unset or `0`.

#### 5. Version Sync (`v1.1.0`), Testable Deliverables & Standalone Re-bundle
- **Release Version Alignment (`1.1.0`):**
  - Bump package/CLI/MCP release versions to `1.1.0` across root `package.json`, `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts`, and `packages/mcp-server/index.ts` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`).
- **Vitest Coverage Additions:**
  - `packages/solver/__tests__/`: Collinear `<= 4px` straight-line orthogonal fast-path (plus obstacle-blocked detour fallback), multi-port `[0.2, 0.8]` face slot distribution sorted by opposite cross-axis coordinate, inward `space.sm` `Region` edge/corner `AnchorConstraint` insets, compact `polar` circumference sizing without outer moat bloat, and zero-gap `zone.lane` stacked swimlanes.
  - `packages/schema/__tests__/`, `packages/tokens/__tests__/`, `packages/compiler/__tests__/`, `packages/renderer/__tests__/`: `Glyph.rotation` schema validation + rotated AABB measurement + SVG `transform="rotate(...)"` output, `shape: "circle"` 1:1 badge compilation/rendering, `zone.lane` resolution across all 4 themes, and `Ajv2020` + referential-integrity validation of all JSON recipes in `skills/universal-diagram/references/udsg-recipes.md`.
- **Rebuild, Golden Check & Plugin Bundle Gate:**
  - Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (verifying `examples/auth-sequence.*` and `examples/live-test.*` golden parity), rebuild `packages/opencode-plugin/` (`npm run build`) syncing `dist/mcp-server.js`, `dist/cli.js`, `fonts/`, and `skills/universal-diagram/` (including `references/udsg-recipes.md`), and verify isolated `/tmp` plugin bundle execution passes.
