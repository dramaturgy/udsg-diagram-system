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

## Milestone-3 — 4-Pass Deterministic Layout Solver | status: DONE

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

---

## Milestone-4 — Theme Catalog & Deterministic SVG/PNG Renderer | status: PLANNED

### Scope: `packages/tokens` (`@udsg/tokens`), `packages/renderer` (`@udsg/renderer`), and `examples/`

#### 1. Workspace, Themes & Bundled Font Wiring
- **Built-In Theme Catalog (`packages/tokens/themes/`):**
  - Add `blueprint-dark.json`, `monochrome-print.json`, and `sketch-whiteboard.json` alongside `blueprint-light.json` (using `Inter` / `Geist` + `JetBrains Mono` / `Geist Mono`, all validated against `token.schema.json`).
  - Export `loadThemeDictionary(themeId)` and `listAvailableThemes()` from `@udsg/tokens`.
- **Renderer Package & Dependencies (`packages/renderer/` — `@udsg/renderer`):**
  - Install `@resvg/resvg-js` (`^2.6.2`, Rust-backed synchronous SVG-to-PNG rasterizer with configurable HiDPI scaling and zero headless browser overhead), preserving both `@resvg/resvg-js-darwin-arm64` and `@resvg/resvg-js-linux-arm64-gnu` native optional bindings in `node_modules`.
  - Register `@udsg/renderer` in `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, and `package-lock.json`.
  - Normalize `"type": "module"` and explicit `.js` relative import specifiers across `@udsg/*` packages so `tsc -b` outputs in `dist/` execute directly under native `node`.
- **Bundled Repository Fonts (`packages/renderer/fonts/`):**
  - Load curated static weight `.ttf` files (`Regular` 400, `Medium` 500, `SemiBold` 600, `Bold` 700 + `Italic`) from the checked-in OFL font families (`Inter`, `Geist`, `JetBrains_Mono`, `Geist_Mono`), resolving `fonts/` across both Vitest (`./fonts`) and compiled `dist/` (`../fonts`) with `loadSystemFonts: false` for pixel-identical cross-OS PNGs.
  - **Guardrail (OpenType Family Naming):** Google Fonts' static `Inter_18pt-*.ttf` files declare internal OpenType family `"Inter 18pt"`; normalize `"Inter"` in SVG `font-family` stacks to include `"Inter 18pt"` (`sansSerifFamily: "Inter 18pt"`, `monospaceFamily: "JetBrains Mono"`).
  - **Guardrail (Pass-1 Metric Alignment with Bundled Fonts):** Visually inspect `examples/auth-sequence.png` once rendered via `@resvg/resvg-js` using the real `Inter` and `JetBrains Mono` OpenType glyph metrics; if any bold header or monospace edge label renders wider than `pass1-measure.ts` estimated, calibrate the character-advance factors in `packages/solver/pass1-measure.ts` so node/pill bounding boxes preserve comfortable breathing room.

#### 2. Deterministic SVG & PNG Renderer (`packages/renderer/`)
- **`svg-renderer.ts` (`renderSvg(solved: SolvedSceneGraph, options?: SvgRenderOptions): string`):**
  - Emits self-contained `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H" width="W" height="H">` with XML-escaped attributes/text and `1e-2`-rounded coordinates.
  - **`<defs>` Registry:** Directional `<marker>` definitions (`arrow_filled`, `arrow_open`, `diamond`, `circle`, `bar`) scaled to `style.markerSize` and stroke color, plus `<clipPath id="clip_<regionId>">` masks for `Region`s with `clipChildren: true`.
  - **Deterministic `zIndex` Paint Order:** Renders canvas background (`rootField.style.fill`), then flattens renderable `Region`s, `Path`s, and `Glyph`s sorted by `(zIndex ASC, primitiveOrder ASC, id ASC)`.
  - **Primitives:** Rounded `rectangle`s (`rx`/`ry`), `ellipse`s, 3D `cylinder` caps, `MultiPolygon` rings (`fill-rule="evenodd"` for `BooleanGeometry` & `boundary_driven` shapes), `SolvedPath.svgPathData` trajectories with markers/dash arrays, `Path`-anchored edge-label pills, pre-wrapped `<tspan>` text lines, built-in vector icons, and `<image>` glyphs.
- **`png-renderer.ts` (`renderPng(svgOrSolved: string | SolvedSceneGraph, options?: PngRenderOptions): Uint8Array`):**
  - Rasterizes SVG strings or `SolvedSceneGraph`s via `@resvg/resvg-js` defaulting to `scale: 2` (2x HiDPI) using the bundled static `.ttf` weights.

#### 3. Testable Deliverables for Milestone 4
- **Golden Visual Artifacts:** Generate and check in `examples/auth-sequence.svg` and `examples/auth-sequence.png` directly from `examples/auth-sequence.macro.json` so they can be visually inspected immediately.
- **Unit & Golden Test Suites:**
  - `packages/tokens/__tests__/themes.test.ts`: Validates all 4 theme JSON files against `token.schema.json` and `loadThemeDictionary(...)`.
  - `packages/renderer/__tests__/renderer.test.ts`: Verifies byte-identical SVG determinism, `zIndex` stacking, `clipChildren` `<clipPath>`, `BooleanGeometry` `evenodd` rings, arrowheads, `<tspan>` wrapping, icons, and valid 2x HiDPI PNG buffers with rendered text pixels.
  - `examples/__tests__/golden.test.ts`: Powers `npm run test:golden` by asserting `examples/auth-sequence.macro.json` compiles, solves, and renders byte-identically to `examples/auth-sequence.svg`.
- **Verification Gate:** `npm run build`, `npm run typecheck`, `npm test`, and `npm run test:golden` all pass.

---

## Milestone-5 — Standalone `udsg` CLI | status: PLANNED

### Scope: `packages/cli` (`@udsg/cli`) and `skills/universal-diagram/scripts/`

#### 1. CLI Package & Commands (`packages/cli/udsg.ts`)
- Create `packages/cli/package.json` (`"bin": { "udsg": "./dist/udsg.js" }`, `"postbuild": "chmod +x dist/udsg.js"`, depending on `@udsg/schema`, `@udsg/tokens`, `@udsg/compiler`, `@udsg/solver`, and `@udsg/renderer`) and wire `@udsg/cli` into TypeScript project references, root build `chmod +x`, and Vitest aliases.
- **Guardrail (CLI Shebang & Executable Bit):** Ensure `packages/cli/udsg.ts` starts with `#!/usr/bin/env node` on line 1 and `dist/udsg.js` has `+x` executable permissions after `npm run build` so `npx udsg` and `npm link` work reliably across macOS and Linux shells.
- Implement `udsg` subcommands supporting `--format svg,png` (defaulting to both `svg,png`), `--theme <themeId>`, and `--scale <number>`:
  1. **`udsg compile <input.json> [--out <name.udsg.json>] [--theme <themeId>] [--format svg,png] [--no-render]`:**
     - Validates & compiles Macro JSON (or raw UDSG JSON), writes `<name>.udsg.json`, and by default solves & renders `<name>.svg` and `<name>.png` alongside it so sidecar state and rendered assets never drift.
  2. **`udsg patch <target.udsg.json> <patch.json> [--out <out.udsg.json>] [--render] [--theme <themeId>] [--format svg,png]`:**
     - Applies RFC 6902 JSON Patch operations via `applySceneGraphPatch`, updates `<name>.udsg.json`, and re-renders `<name>.svg` and `<name>.png` (rendering `svg,png` by default unless `--no-render` is passed; `--render` accepted explicitly for `AGENTS.md` / `README.md` CLI compatibility).
  3. **`udsg render <input.udsg.json> [--out <prefix>] [--theme <themeId>] [--format svg,png]`:**
     - Solves `<name>.udsg.json` with its `themeId` or `--theme` override and writes `<name>.svg` and/or `<name>.png`.
  4. **`udsg validate <input.json>`:**
     - Validates Macro or `.udsg.json` inputs (`Ajv2020` + referential integrity), exiting `0` on valid inputs and `1` with actionable error diagnostics on invalid inputs.
- Add `skills/universal-diagram/scripts/validate-and-render.sh` wrapping `udsg` as referenced by `skills/universal-diagram/SKILL.md`.

#### 2. Testable Deliverables for Milestone 5
- **Direct Shell Execution:** `node packages/cli/dist/udsg.js` (and `npx udsg`) runs natively in Node.js without any TypeScript/Vite loader wrapper.
- **End-to-End CLI Test Suite (`packages/cli/__tests__/cli.test.ts`):**
  - Spawns/invokes `udsg compile`, `udsg validate`, `udsg patch`, and `udsg render --theme blueprint-dark` against temp workspaces, verifying `.udsg.json` + `.svg` + `.png` creation, lossless patch updates, theme switching, and non-zero exit codes on invalid schemas.
- **Verification Gate:** `npm run build`, `npm run typecheck`, `npm test`, and live CLI smoke execution against `examples/auth-sequence.macro.json`.

---

## Milestone-6 — MCP Server & OpenCode Integration | status: PLANNED

### Scope: `packages/mcp-server` (`@udsg/mcp-server`) and `opencode.json`

#### 1. Stdio MCP Server (`packages/mcp-server/index.ts`)
- Install `@modelcontextprotocol/sdk` (`^1.32.2`) and `zod` in `@udsg/mcp-server` and wire into workspace TypeScript references and Vitest aliases.
- **Guardrail (Pure `stdio` JSON-RPC Hygiene Across Dependencies):** Confirm `DesignTokenResolver` diagnostics stay strictly on `stderr` (`console.warn`) and verify in child-process stdio tests that neither `@udsg/*` nor any third-party dependency (`@dagrejs/dagre`, `@resvg/resvg-js`, `ajv`) ever writes non-JSON-RPC output to `stdout`.
- Implement 4 MCP tools over `McpServer` + `StdioServerTransport`:
  1. **`create_diagram`:** Accepts `{ input, outputPath, themeId?, formats?, scale? }`, compiles & writes `<name>.udsg.json`, `<name>.svg`, and `<name>.png`, and returns **both** structured artifact paths/metadata **and** a base64 `{ type: "image", data, mimeType: "image/png" }` MCP image content block for immediate visual inspection.
  2. **`patch_diagram`:** Accepts `{ udsgPath, patch, formats?, scale? }`, applies RFC 6902 patches to `<name>.udsg.json`, re-renders `<name>.svg` and `<name>.png`, and returns updated artifact metadata + a fresh base64 `image/png` content block.
  3. **`switch_theme`:** Accepts `{ udsgPath, themeId, persistTheme?: boolean, formats?, scale? }`, re-renders `<name>.udsg.json` under `themeId`, and returns updated artifact paths + a fresh base64 `image/png` content block.
  4. **`inspect_tokens`:** Accepts `{ themeId? }`, returning available theme IDs, `semanticRole` definitions, and resolved primitive tokens.

#### 2. OpenCode Integration (`opencode.json`)
- **Guardrail (`opencode.json` Direct `mcp.udsg` Schema Key):** Place `"udsg"` directly under `"mcp"` (without a nested `"servers"` wrapper, which breaks OpenCode V1 host configs while direct `"mcp": { "udsg": ... }` satisfies `#/$defs/McpLocalConfig` in `https://opencode.ai/config.json` across OpenCode versions), and validate `opencode.json` against the `$schema` before finishing:
  ```json
  {
    "$schema": "https://opencode.ai/config.json",
    "mcp": {
      "udsg": {
        "type": "local",
        "command": ["node", "./packages/mcp-server/dist/index.js"],
        "enabled": true
      }
    }
  }
  ```

#### 3. Testable Deliverables for Milestone 6
- **End-to-End MCP Roundtrip Suite (`packages/mcp-server/__tests__/mcp-server.test.ts`):**
  - Connects an `@modelcontextprotocol/sdk` `Client` to the UDSG MCP server (both in-memory transport and spawned `StdioClientTransport` child process running `node packages/mcp-server/dist/index.js`), exercising `inspect_tokens` $\rightarrow$ `create_diagram` $\rightarrow$ `patch_diagram` $\rightarrow$ `switch_theme` and asserting every returned `image/png` base64 block decodes to a valid PNG matching the written file on disk.
- **Live Harness Readiness:** `opencode.json` validated and ready for immediate interactive agent diagram generation & visual self-verification.
- **Verification Gate:** `npm run build`, `npm run typecheck`, `npm test`, and `npm run test:golden` all pass.
