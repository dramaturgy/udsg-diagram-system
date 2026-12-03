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

## Milestone-4 — Theme Catalog & Deterministic SVG/PNG Renderer | status: DONE

**Commit:** `d6a7a54`

### Delivered (`packages/tokens`, `packages/renderer`, and `examples/`)

#### 1. Workspace, Themes & Bundled Font Wiring
- **Built-In Theme Catalog (`packages/tokens/themes/`):**
  - Added `blueprint-dark.json`, `monochrome-print.json`, and `sketch-whiteboard.json` alongside `blueprint-light.json` (using `Inter` / `Geist` + `JetBrains Mono` / `Geist Mono`, all validated against `token.schema.json`).
  - Exported `loadThemeDictionary(themeId)` and `listAvailableThemes()` from `@udsg/tokens` (`packages/tokens/theme-catalog.ts`).
- **Renderer Package & Native Node ESM (`packages/renderer/` — `@udsg/renderer`):**
  - Installed `@resvg/resvg-js` (`^2.6.2`), preserving both `@resvg/resvg-js-darwin-arm64` and `@resvg/resvg-js-linux-arm64-gnu` (plus existing `@rolldown/binding-darwin-arm64`, `lightningcss-darwin-arm64`, and `fsevents`) in `node_modules` with zero spurious `package-lock.json` churn.
  - Registered `@udsg/renderer` in `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, and `package-lock.json`.
  - Normalized `"type": "module"`, JSON import attributes (`with { type: "json" }`), and explicit `.js` relative import specifiers across `@udsg/*` packages so `tsc -b` outputs in `dist/` execute directly under native `node`.
- **Bundled Repository Fonts & Metric Calibration (`packages/renderer/fonts/`, `packages/solver/pass1-measure.ts`):**
  - Loaded curated static weight `.ttf` files (`Regular`, `Medium`, `SemiBold`, `Bold`, `Italic`, `BoldItalic`) from the 4 checked-in OFL font families (`Inter`, `Geist`, `JetBrains_Mono`, `Geist_Mono`), resolving `fonts/` across both Vitest (`./fonts`) and compiled `dist/` (`../fonts`) with `loadSystemFonts: false`.
  - Normalized `"Inter"` in SVG `font-family` stacks to include `"Inter 18pt"` (`sansSerifFamily: "Inter 18pt"`, `monospaceFamily: "JetBrains Mono"`), and calibrated `pass1-measure.ts` character-advance factors (`W`, `M`, digits `0-9`, wide symbols `@`/`%`/`&`, uppercase `A-Z`, and `700` bold weight scale) against real OpenType glyph metrics.

#### 2. Deterministic SVG & PNG Renderer (`packages/renderer/`)
- **`svg-renderer.ts` (`renderSvg(solved: SolvedSceneGraph, options?: SvgRenderOptions): string`):**
  - Emits self-contained `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H" width="W" height="H">` with XML-escaped attributes/text and `1e-2`-rounded coordinates.
  - Emits `<defs>` directional `<marker>` definitions (`arrow_filled`, `arrow_open`, `diamond`, `circle`, `bar`) and `<clipPath id="clip_<regionId>">` masks for `Region`s with `clipChildren: true`.
  - Enforces deterministic `(zIndex ASC, primitiveOrder ASC, id ASC)` paint order across rounded `rectangle`s, `ellipse`s, 3D `cylinder` caps, `MultiPolygon` rings (`fill-rule="evenodd"`), `SolvedPath` trajectories, `Path`-anchored edge-label pills, pre-wrapped `<tspan>` text lines, built-in vector icons (`icons.ts`), and `<image>` glyphs.
- **`png-renderer.ts` (`renderPng(svgOrSolved: string | SolvedSceneGraph, options?: PngRenderOptions): Uint8Array`):**
  - Rasterizes SVG strings or `SolvedSceneGraph`s via `@resvg/resvg-js` defaulting to `scale: 2` (2x HiDPI) using the bundled static `.ttf` weights.

#### 3. Golden Artifacts & Test Suites
- Generated and visually verified `examples/auth-sequence.svg` and `examples/auth-sequence.png` from `examples/auth-sequence.macro.json`.
- Added `packages/tokens/__tests__/themes.test.ts`, `packages/renderer/__tests__/renderer.test.ts`, and `examples/__tests__/golden.test.ts`.
- Verified `npm run build`, `npm run typecheck`, `npm test`, and `npm run test:golden` all pass.

---

## Milestone-5 — Standalone `udsg` CLI | status: DONE

**Commit:** `4ed0974`

### Delivered (`packages/cli` — `@udsg/cli` and `skills/universal-diagram/scripts/`)

#### 1. CLI Package & Workspace Wiring (`packages/cli/`)
- Created `packages/cli/package.json` (`"type": "module"`, `"bin": { "udsg": "./dist/udsg.js" }`, `"postbuild": "chmod +x dist/udsg.js"`, depending on `@udsg/schema`, `@udsg/tokens`, `@udsg/compiler`, `@udsg/solver`, and `@udsg/renderer`), `packages/cli/tsconfig.json`, and `packages/cli/index.ts`.
- Registered `@udsg/cli` across `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, root `package.json` (`"build": "tsc -b && chmod +x packages/cli/dist/udsg.js"`), `package-lock.json` (preserving cross-platform `darwin-arm64` + `linux-arm64-gnu` native bindings with zero churn), `node_modules/@udsg/cli`, and `node_modules/.bin/udsg`.
- Preserved `#!/usr/bin/env node` on line 1 of `packages/cli/dist/udsg.js` with `+x` executable permissions and symlink-safe `realpathSync` entrypoint detection so direct `./packages/cli/dist/udsg.js`, `node packages/cli/dist/udsg.js`, `npx udsg`, and `npm link` execute natively under Node.js.

#### 2. Subcommands & Skill Script (`packages/cli/udsg.ts`, `skills/universal-diagram/scripts/validate-and-render.sh`)
- Implemented zero-dependency typed argument parsing (`--out`, `--theme`, `--format svg,png`, `--scale`, `--render`, `--no-render`, `--help`, `--version`) and all 4 subcommands:
  1. **`udsg compile <input.json>`:** Validates & compiles Macro or raw UDSG JSON, writes `<name>.udsg.json`, and by default solves & renders `<name>.svg` and `<name>.png` alongside it (unless `--no-render` is passed).
  2. **`udsg patch <target.udsg.json> <patch.json>`:** Applies atomic RFC 6902 JSON Patch operations via `applySceneGraphPatch`, updates `<name>.udsg.json`, and re-renders `<name>.svg` and `<name>.png` by default (accepting explicit `--render` or `--no-render`).
  3. **`udsg render <input.udsg.json>`:** Solves `<name>.udsg.json` under its `themeId` or `--theme <themeId>` override and writes `<name>.svg` and/or `<name>.png` without mutating the `.udsg.json` sidecar.
  4. **`udsg validate <input.json>`:** Validates Macro or `.udsg.json` inputs (`Ajv2020` + referential integrity), exiting `0` on valid inputs and `1` with actionable `stderr` diagnostics on invalid inputs.
- Added executable `skills/universal-diagram/scripts/validate-and-render.sh` wrapping `udsg validate` + `udsg compile` as referenced by `skills/universal-diagram/SKILL.md`.

#### 3. End-to-End CLI Test Suite & Verification
- Added `packages/cli/__tests__/cli.test.ts` verifying shebang & executable permissions, byte-identical golden compilation (`examples/auth-sequence.{udsg.json,svg,png}`), `--no-render` / `--format` / `--scale` / `--theme` flags, lossless RFC 6902 patching and rollback on broken references, non-mutating theme swaps, `validate` exit codes, and `validate-and-render.sh` execution.
- Verified `npm run build`, `npm run typecheck`, `npm test`, `npm run test:golden`, and live `npx udsg` smoke renders across themes.

---

## Milestone-6 — MCP Server & OpenCode Integration | status: DONE

**Commit:** `4b60734`

### Delivered (`packages/mcp-server` — `@udsg/mcp-server`, `opencode.json`, and `.claude-plugin/plugin.json`)

#### 1. Dependencies & Workspace Setup
- Installed `@modelcontextprotocol/sdk` (`^1.32.2`) and `zod` (`^4.6.7`) via an isolated pure-JS staging install, preserving all cross-platform `darwin-arm64` + `linux-arm64-gnu` native bindings in `node_modules` and zero `"libc"` churn in `package-lock.json`.
- Created `packages/mcp-server/package.json` (`"type": "module"`) and `packages/mcp-server/tsconfig.json`, and registered `@udsg/mcp-server` across `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, root `package.json`, and `node_modules/@udsg/mcp-server`.

#### 2. Stdio MCP Server & 4 Diagram Tools (`packages/mcp-server/index.ts`, `packages/mcp-server/tools/`)
- Implemented `createUdsgMcpServer` and `startStdioMcpServer` (`McpServer` + `StdioServerTransport`) with `#!/usr/bin/env node` shebang, symlink-safe `realpathSync` entrypoint detection, and strict `stdio` JSON-RPC hygiene (routing console stdout methods to `stderr` while keeping `DesignTokenResolver` diagnostics strictly on `stderr`).
- Implemented and registered all 4 MCP tools:
  1. **`create_diagram` (`tools/create-diagram.ts`):** Accepts `{ input, outputPath, themeId?, formats?, scale? }`, compiles Macro (`flowchart`, `sequence`) or raw atomic `UniversalDiagramSceneGraph` inputs, writes `<name>.udsg.json`, `<name>.svg`, and `<name>.png`, and returns structured artifact metadata (`structuredContent` + JSON text block) alongside a base64 `{ type: "image", data, mimeType: "image/png" }` block for immediate visual inspection.
  2. **`patch_diagram` (`tools/patch-diagram.ts`):** Accepts `{ udsgPath, patch, formats?, scale? }`, atomically applies RFC 6902 JSON Patch operations (`Ajv2020` + referential integrity verified before touching disk), re-renders `<name>.svg` and `<name>.png`, and returns updated artifact metadata + a fresh base64 `image/png` block.
  3. **`switch_theme` (`tools/switch-theme.ts`):** Accepts `{ udsgPath, themeId, persistTheme?: boolean, formats?, scale? }`, re-renders `<name>.udsg.json` under `themeId` (persisting `themeId` by default so follow-up patches retain the switched theme, or leaving `<name>.udsg.json` untouched when `persistTheme: false`), and returns updated artifact paths + a fresh base64 `image/png` block.
  4. **`inspect_tokens` (`tools/inspect-tokens.ts`):** Accepts `{ themeId? }`, returning `availableThemes`, `semanticRoles` definitions, `resolvedSemanticRoles` visual styles, and `primitives` token scales.

#### 3. OpenCode & Claude Code Harness Integration (`opencode.json`, `.claude-plugin/plugin.json`)
- Added root `opencode.json` using the direct `"mcp": { "udsg": { "type": "local", "command": ["node", "./packages/mcp-server/dist/index.js"], "enabled": true } }` contract validated against `https://opencode.ai/config.json` (`#/$defs/McpLocalConfig`).
- Added `.claude-plugin/plugin.json` registering the `universal-diagram` plugin and bundling the local stdio MCP server (`${CLAUDE_PLUGIN_ROOT}/packages/mcp-server/dist/index.js`) alongside the auto-discovered `skills/universal-diagram/SKILL.md` skill as documented in `README.md`.

#### 4. End-to-End MCP Test Suite & Verification (`packages/mcp-server/__tests__/mcp-server.test.ts`)
- Verified full `inspect_tokens` $\rightarrow$ `create_diagram` $\rightarrow$ `patch_diagram` $\rightarrow$ `switch_theme` roundtrips across both `InMemoryTransport` and spawned `StdioClientTransport` child processes (`node packages/mcp-server/dist/index.js`), confirming byte-identical PNG base64 visual blocks, atomic patch rollback on broken references, pure JSON-RPC 2.0 `stdout` framing under active `stderr` diagnostics, and schema/README parity for `opencode.json` and `.claude-plugin/plugin.json`.
- Verified `npm run build`, `npm run typecheck`, `npm test`, `npm run test:schema`, and `npm run test:golden` all pass.

---

## Milestone-7 — Distributable OpenCode Plugin (`opencode-plugin-udsg`) | status: DONE

### Delivered (`packages/opencode-plugin` — `opencode-plugin-udsg` and root `package.json`)

#### 1. Package & `esbuild` Bundler Setup (`packages/opencode-plugin/`)
- Created `packages/opencode-plugin/package.json` (`"name": "opencode-plugin-udsg"`, `"type": "module"`, `"exports": { ".": "./dist/index.js" }`, `"bin": { "udsg": "./dist/cli.js" }`, `"files": ["dist", "fonts", "skills"]`) with `@resvg/resvg-js` as its sole native runtime dependency and `esbuild` (`^0.28.2`) as a `devDependency` (preserving cross-platform `darwin-arm64` + `linux-arm64` binaries in `node_modules`).
- Wired `packages/opencode-plugin` across `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, root `package.json`, `package-lock.json`, and `node_modules/opencode-plugin-udsg`.

#### 2. Dual OpenCode V2 + V1 Plugin Entry Point (`packages/opencode-plugin/src/index.ts`)
- Implemented `packages/opencode-plugin/src/index.ts` resolving `dist/mcp-server.js`, `dist/cli.js`, `skills/`, and `fonts/` relative to `import.meta.url`.
- Supports both OpenCode V2 (`@opencode/plugin` `setup(ctx)` registering `udsg` via `ctx.mcp.transform` and `universal-diagram` via `ctx.skill.transform`) and OpenCode V1 (`@opencode-ai/plugin` `server()` / `UdsgPlugin` `config` hook injecting `mcp.udsg` and `skills.paths`).

#### 3. Standalone Bundles, Asset Copy & Root GitHub Install (`packages/opencode-plugin/build.mjs`, `package.json`)
- Implemented `packages/opencode-plugin/build.mjs` bundling `packages/mcp-server/index.ts` $\rightarrow$ `dist/mcp-server.js` and `packages/cli/udsg.ts` $\rightarrow$ `dist/cli.js` (with `#!/usr/bin/env node`, ESM `createRequire` shim, and `+x` permissions), inlining all `@udsg/*` workspace packages while keeping `@resvg/resvg-js` external, and copying `packages/renderer/fonts/` $\rightarrow$ `packages/opencode-plugin/fonts/` and `skills/universal-diagram/` $\rightarrow$ `packages/opencode-plugin/skills/universal-diagram/`.
- Exposed `"exports": { ".": "./packages/opencode-plugin/dist/index.js" }` and `"prepare"` in root `package.json` so `opencode plugin add github:<owner>/udsg-diagram-system` works directly.

#### 4. Isolation Verification (`packages/opencode-plugin/__tests__/plugin-bundle.test.ts`)
- Added Vitest suite spawning `node packages/opencode-plugin/dist/mcp-server.js` from isolated `/tmp` working directories (and verifying out-of-tree extracted `node_modules/opencode-plugin-udsg` layouts) to confirm `create_diagram` produces byte-identical golden `.udsg.json`, `.svg`, and `@resvg/resvg-js` `.png` outputs with zero reliance on monorepo source paths.

---

## Milestone-8 — `v1.1.0` Quality & Token-Efficiency Pass | status: DONE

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
