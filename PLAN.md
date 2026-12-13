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

---

## Milestone-9 — `v1.1.1` Routing, Layout & Shape Polish Pass | status: DONE

### Implementation Plan (`packages/schema/`, `packages/compiler/`, `packages/solver/`, `packages/renderer/`, `skills/universal-diagram/`, and `packages/opencode-plugin/`)

#### 1. Diamond Vertex Ports, Explicit `port` Locks & `<= 16px` Straight-Line Snap (`packages/solver/pass4-routing.ts`) | status: DONE
- **(a) Strict Explicit Cardinal `port` Locks (`"top"`, `"bottom"`, `"left"`, `"right"`):**
  - Introduce `isExplicitCardinalPort(port)` (`"top" | "bottom" | "left" | "right"`) in `packages/solver/pass4-routing.ts`.
  - In `resolveEndpointPointAndPort`, evaluate explicit `endpoint.port` (`"top"`, `"bottom"`, `"left"`, `"right"`, `"center"`) **before** `overridePort`, `axial?.x`/`axial?.y`, or aspect-ratio (`normX`/`normY`) auto-port selection so explicit cardinal faces are never overridden.
  - Update `getTargetHintPoint` and `getPreliminaryTargetHintPoint` to honor explicit `endpoint.port` on target `Region`s by returning the locked cardinal face midpoint (`(b.x, cy)`, `(b.x + b.width, cy)`, `(cx, b.y)`, `(cx, b.y + b.height)`) rather than `centroid`, so an `"auto"` opposite endpoint aims at the actual locked face.
  - In `routeOrthogonalPath`, restrict the hardcoded right-face `isSameEntitySelfLoop` shortcut to cases where neither endpoint locks a non-`"right"` cardinal port; when explicit ports (such as `port: "bottom"` $\rightarrow$ `port: "left"`) are specified on a self-loop, route via `startStub` $\rightarrow$ `endStub` through `runOrthogonalChannelAStar` (including `startReg.bounds` as an obstacle between stubs).
- **(b) Pin `diamond` Cardinal Ports to Sharp Vertices (`t = 0.5`):**
  - In `computeMultiPortFaceSlots`, exclude `Region`s whose `definition.mode === "parametric" && definition.shape === "diamond"` from `[0.2, 0.8]` multi-port slot spreading.
  - Unless an endpoint explicitly specifies `endpoint.t`, keep `diamond` cardinal ports (`"top"`, `"bottom"`, `"left"`, `"right"`) pinned at `t = 0.5`—exiting cleanly from the 4 sharp rhombus tips (`(cx, y)`, `(x + w, cy)`, `(cx, y + h)`, `(x, cy)`).
- **(c) Widen Obstacle-Free Collinear Snap Threshold (`4px` $\rightarrow$ `16px`):**
  - Widen the opposing-port collinear snap check (`right` $\leftrightarrow$ `left` and `bottom` $\leftrightarrow$ `top`) in `routeOrthogonalPath` from `<= 4` to `<= 16` (`COLLINEAR_SNAP_THRESHOLD_PX = 16`) so near-aligned parent-to-child drops render as crisp 2-point straight segments instead of tiny Z-jogs.
  - **Guardrail (Preserve Sharp Diamond Tips During Collinear Snap):** When exactly one endpoint in an opposing `<= 16px` pair is a `diamond` (without explicit `t`) and the opposite `Region` has a flat opposing face (`rectangle`, `cylinder`, `trapezoid`, or `hexagon` `top`/`bottom`) whose span covers the diamond vertex coordinate, prefer the diamond's vertex coordinate (`startPt` or `endPt`) over `(startPt + endPt) / 2` so drops from decision diamonds stay pinned to the sharp tip while preserving midpoint re-projection when two pointed shapes meet (such as `hexagon` `right` $\leftrightarrow$ `diamond` `left`).

#### 2. Tight Polar Bounds & Outward-Bowing Arcs (`packages/solver/pass2-fields.ts`, `packages/solver/pass4-routing.ts`) | status: DONE
- **(a) Tight `polar` Field Bounding Box (`packages/solver/pass2-fields.ts`):**
  - After placing `fieldRegions`, evaluating `evaluateFieldOffsets`, and wrapping `freeContainers` in `solvePolarField`, compute tight `[minX, maxX]` and `[minY, maxY]` across placed top-level regions in `field.id` (excluding `nonFreeContainedRegionIds` and Pass-2 placeholder `boundary_driven` regions).
  - Normalize local coordinates by shifting placed regions in `field.id`, `polarOrigin`, `pathAxialCoords`, and `glyphBounds` by `(shiftX = fieldPad - minX, shiftY = fieldPad - minY)`, and set `bounds = { x: 0, y: 0, width: (maxX - minX) + 2 * fieldPad, height: (maxY - minY) + 2 * fieldPad }` (falling back to `2 * fieldPad + 64` $\times$ `2 * fieldPad + 48` when empty), eliminating excess top/bottom/side canvas whitespace on odd-count rings and partial-sweep arcs while preserving exact polar angles and radii around `polarOrigin`.
- **(b) Outward-Bowing `arc` Trajectories with Card Corner Clearance (`packages/solver/pass4-routing.ts`):**
  - **Outward Perimeter Auto-Port Selection:** When routing `path.curveType === "arc"` in a `polar` `Field` (`origin = fieldLayout?.polarOrigin`) and an endpoint has `port` omitted or `"auto"` on a non-hub ring `Region`, select the cardinal port whose outward normal maximizes alignment with the outward-biased ring tangent (`0.75 * forwardTangent + 0.65 * outwardRadial`) rather than center-to-center `dx`/`dy`, preventing inner-chord port selection. Explicit `port` values (including `"center"` on radar charts) remain strictly locked per §1(a).
  - **Exact Circular `A` Sampling & Corner-Clearing Sagitta:** Resolve the outward chord normal `nOut` pointing away from `polarOrigin` (`(chordMid - origin) · nOut >= 0`) and set `sweepFlag` so the SVG `A` arc always bows **outward** along the ring perimeter. Compute an outward sagitta `s` (`0 < s <= chord / 2`, `R_arc = s / 2 + chord^2 / (8 * s)`) that clears the outer corners of `startReg.bounds`, `endReg.bounds` (when not `port: "center"`), and adjacent ring `Region`s in the same `Field` by at least `space.xs` (`6px`). Sample `points` directly from the exact SVG arc circle center `C = chordMid - (R_arc - s) * nOut` so `SolvedPath.points`, `SolvedPath.bounds` (used by `solver.ts` for canvas margin expansion), and `svgPathData` (`M ... A rx ry 0 0 sweepFlag ...`) match 1:1.

#### 3. Container Header Clearance (`packages/schema/`, `packages/solver/pass1-measure.ts`, `packages/solver/pass2-fields.ts`, `packages/solver/pass4-routing.ts`) | status: DONE
- **Additive Corner Anchor Schema Support (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`):**
  - Extend `AnchorConstraint["position"]` enum to include `"top-left"`, `"top-right"`, `"bottom-left"`, and `"bottom-right"` alongside `"center" | "top" | "bottom" | "left" | "right"` (and numeric `0..1`) in both `udsg.types.ts` and `udsg.schema.json`.
- **Pass-1 Top Header Band Reservation (`packages/solver/pass1-measure.ts`):**
  - Identify container `Region`s that have a `ContainConstraint` with at least one child `Region` (`Boolean(sceneGraph.entities.regions[cid])`) **and** one or more `AnchorConstraint`s attaching a `Glyph` to `targetId === region.id` at `position` `"top"`, `"top-left"`, or `"top-right"`.
  - Compute `headerBandHeight = maxGlyphHeight + spaceSm` (`spaceSm = resolver.resolveNumericToken("space.sm", 8)`, plus `Math.max(0, spaceSm - padding)` if container padding is smaller than `space.sm`) and `headerMinWidth`, storing both on `MeasuredRegion` and adding them to `contentHeight` / `contentWidth` during Pass-1 `measureRegionPostOrder`.
- **Pass-2 Child Region & Embedded Field Clearance (`packages/solver/pass2-fields.ts`):**
  - In `positionContainedChildren` (`stack_v`, `stack_h`, `grid`), shift the child placement `inner` box downward by `headerBandHeight` (`y: rawInner.y + headerBandHeight`, `height: Math.max(0, rawInner.height - headerBandHeight)`).
  - Include `headerBandHeight` and `headerMinWidth` in `wrapFreeGroupContainers`, `solveTopologicalField` (`freeContainers` Dagre cluster margins), and `computeParentHeaderAllowance` (embedded child `Field`s).
- **Pass-4 Header Band Title Placement (`packages/solver/pass4-routing.ts`):**
  - Support `"top-left"`, `"top-right"`, `"bottom-left"`, and `"bottom-right"` in `resolveAllAnchorConstraints` (insetting non-container corner anchors by `space.sm` on both axes).
  - When `targetReg` has `headerBandHeight > 0` and `anc.position` is `"top"`, `"top-left"`, or `"top-right"`, place the anchored title `Glyph` inside the reserved top header band (`y = b.y + Math.max(spaceSm, pad)`, aligned horizontally at center for `"top"`, `b.x + Math.max(insetX, pad)` for `"top-left"`, and `b.x + b.width - w - Math.max(insetX, pad)` for `"top-right"`), clamping `y + dy` within `[b.y + spaceSm, b.y + Math.max(spaceSm, pad) + headerBandHeight - h]` so titles never straddle the top border stroke or collide with child regions.

#### 4. Parametric `trapezoid` Shape (`packages/schema/`, `packages/solver/geometry.ts`, `packages/solver/pass1-measure.ts`, `packages/solver/pass3-booleans.ts`, `packages/compiler/macros/flowchart.macro.ts`, `packages/renderer/svg-renderer.ts`) | status: DONE
- **Schema & Macro Compiler (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`, `packages/compiler/macros/flowchart.macro.ts`):**
  - Add `"trapezoid"` and optional `topWidthRatio?: number` (`"minimum": 0`, default `0.6`) to the `mode: "parametric"` branch of `RegionDefinition` in `udsg.types.ts` and `udsg.schema.json`.
  - Add `"trapezoid"` to `FlowchartNodeShape` and optional `topWidthRatio?: number` to `FlowchartNode` in `flowchart.macro.ts` (forwarding `topWidthRatio` onto `Region.definition` when defined).
- **Polygon Discretization (`packages/solver/geometry.ts`, `packages/solver/pass3-booleans.ts`):**
  - Update `discretizeParametricShape` (and its call in `pass3-booleans.ts`) to accept `{ topWidthRatio?: number }` (default `0.6`):
    - For `0 <= r <= 1` (upright pyramid / frustum; `r === 0` produces a 3-vertex triangle apex): `topW = w * r`, `botW = w`.
    - For `r > 1` (inverted funnel tier, where top edge is `r`$\times$ wider than bottom edge within `bounds.width = w`): `topW = w`, `botW = w / r`.
- **Pass-1 Inscribed-Bounds Measurement (`packages/solver/pass1-measure.ts`):**
  - Extend `expandForInscribedShape` and `computeInscribedInnerBox` for `"trapezoid"` using narrow-to-wide ratio $k = r \le 1 ? r : 1 / r \in [0, 1]$ (`r = topWidthRatio ?? 0.6`): expand `width = innerW / k` for standard trapezoids ($k \ge 0.4$, preserving compact tier height `innerH`), and reserve narrow-end clearance $\alpha = (0.4 - k) / 0.8 \in (0, 0.5]$ when $k < 0.4$ so labels inside sharp frustums or `r = 0` triangle apexes stay strictly inside both sloped walls.
- **SVG `<polygon>` & `<clipPath>` Rendering (`packages/renderer/svg-renderer.ts`):**
  - Handle `case "trapezoid"` in `renderRegionElement` by emitting `<polygon id="..." points="x1,y1 x2,y2 ..." ... stroke-linejoin="round"/>` from the rounded outer polygon vertices, and in `renderClipPathDef` by emitting `<clipPath id="clip_..."><polygon points="..."/></clipPath>`.

#### 5. Skill Docs, Tests, `v1.1.1` Version Bump & Standalone Re-bundle (`skills/universal-diagram/`, `packages/opencode-plugin/`) | status: DONE
- **Skill Documentation Updates (`skills/universal-diagram/`):**
  - Update `SKILL.md` and `references/semantic-roles.md` (`v1.1.1`) to clarify explicitly that **`entity.primary`** renders a **neutral surface card** (clean white/slate surface with neutral border for standard nodes, services, steps, and participants) whereas **`entity.accent`** applies the **theme's highlight color** (accent fill, border, and text for focal nodes, entry points, and decision gates).
  - Document `"trapezoid"` (`topWidthRatio?: number`, default `0.6` for upright pyramids and `> 1` for inverted funnels) and `"top"` / `"top-left"` / `"top-right"` container `AnchorConstraint` header clearance across `SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, and `references/udsg-recipes.md` (updating Recipe 3 to demonstrate sloped `"trapezoid"` pyramid tiers with continuous sides).
- **Vitest Coverage Additions:**
  - `packages/solver/__tests__/geometry-routing-determinism.test.ts`: Diamond vertex port pinning (`t = 0.5` preserved when multiple connectors share a diamond face), explicit `port` lock preservation (`"top"`, `"bottom"`, `"left"`, `"right"`), `<= 16px` obstacle-free straight-line snap (plus obstacle detour fallback), tight `polar` bounds + outward-bowing polar `arc` corner clearance, and container `"top"` / `"top-left"` / `"top-right"` header clearance.
  - `packages/schema/__tests__/udsg.schema.test.ts`, `packages/compiler/__tests__/flowchart.macro.test.ts`, `packages/renderer/__tests__/renderer.test.ts`, and `packages/renderer/__tests__/skill-recipes.test.ts`: `trapezoid` (`topWidthRatio`) + corner `AnchorConstraint.position` schema validation, `flowchart` macro compilation, Pass-1 inscribed label containment inside sloped trapezoid polygons, SVG `<polygon>` / `<clipPath>` rendering, and updated `SKILL.md` / `udsg-recipes.md` assertions.
- **Release Version Bump (`1.1.1`) & Standalone Plugin Re-bundle:**
  - Bump release versions from `1.1.0` $\rightarrow$ `1.1.1` across root `package.json`, `package-lock.json` (workspace entries only, preserving all cross-platform native bindings), `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`).
  - Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (confirming `examples/auth-sequence.*` and `examples/live-test.*` remain byte-identical) and rebuild `packages/opencode-plugin/` (`npm run build`) so `dist/mcp-server.js`, `dist/cli.js`, `fonts/`, and `skills/universal-diagram/` are synced and verified in isolation.

## Milestone-10 — `v1.2.0` Declarative Alignment, Label Avoidance & MCP Layout Telemetry | status: DONE

### Implementation Plan (`packages/schema/`, `packages/compiler/`, `packages/solver/`, `packages/mcp-server/`, `skills/universal-diagram/`, and `packages/opencode-plugin/`)

#### 1. Declarative `AlignConstraint` & Swimlane Column Grouping (`packages/schema/`, `packages/solver/pass2-fields.ts`, `packages/compiler/macros/flowchart.macro.ts`) | status: DONE
- **Schema Parity (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`):**
  - Add `AlignConstraint` (`{ type: "align", id?: ConstraintID, entityIds: EntityID[], axis: "x" | "y", mode: "center" | "start" | "end" }`) to `SpatialConstraint` (`minItems: 2` on `entityIds`), plus referential integrity verification in `packages/compiler/macro-compiler.ts` and `packages/compiler/patch-engine.ts`.
- **Pass-2 Alignment Solve (`packages/solver/pass2-fields.ts`):**
  - Evaluate `AlignConstraint`s after `TrackConstraint` / `DistributeConstraint` placement in `cartesian` and `track` fields (respecting `intervalLockedAxes`), aligning target `Region`s on `axis` (`"x"` or `"y"`) to the reference anchor (`"start"`, `"center"`, or `"end"` of the anchor entity or group bounding span) without requiring manual `dx`/`dy` coordinate math.
- **Swimlane Column Grouping (`packages/compiler/macros/flowchart.macro.ts`):**
  - Add optional `column?: number` to `FlowchartNode`. In swimlane (`mode: "track"`) flowcharts, group nodes sharing the same `column` index under an `AlignConstraint` (`axis: "x"`, `mode: "center"`) and emit `DistributeConstraint`s across ordered columns rather than every node linearly, so cross-lane loops stack cleanly above/below each other on the first render.

#### 2. Pass-4 Polyline Hygiene, Label Collision & Hairline Avoidance (`packages/solver/pass4-routing.ts`) | status: DONE
- **Deduplicate Zero-Length Polyline Segments:**
  - Strip consecutive duplicate points (`Math.hypot(p.x - prev.x, p.y - prev.y) < 1e-3`) in `pass4-routing.ts` before emitting `SolvedPath.points` and `svgPathData` so output SVGs never contain zero-length `L` commands.
- **Edge-Label Region & Lane-Hairline Collision Avoidance:**
  - After resolving `Path`-anchored `AnchorConstraint` label pills, check each label's `BoundingBox` against non-lane `Region` AABBs (excluding the path's own `start`/`end` regions when close to endpoints) and `zone.lane` divider lines (`y` boundaries of horizontal lanes / `x` boundaries of vertical lanes).
  - When an overlap or hairline straddle is detected, deterministically search candidate shifts (sliding `t` along the path's longest clear segment and nudging perpendicularly by `±(glyphHeight / 2 + space.xs)`) and pick the lowest-displacement collision-free placement.

#### 3. Layout Diagnostics & MCP Telemetry (`packages/solver/solver.ts`, `packages/mcp-server/tools/`) | status: DONE
- **Non-Fatal Layout Diagnostics (`warnings[]`):**
  - Emit a structured `warnings: LayoutWarning[]` array on `SolvedSceneGraph` flagging `LABEL_OVERLAP`, `LABEL_ON_HAIRLINE`, `WAYPOINT_STALE` (explicit `waypoints` falling outside the expanded union AABB of `start`/`end` regions), `SEGMENT_ON_BORDER`, and `PATH_COLLINEAR_OVERLAP`.
- **Compact Solved Geometry in MCP Responses (`create_diagram`, `patch_diagram`, `switch_theme`):**
  - Include a compact `layout` summary (`regions` AABBs, `glyphs` AABBs, `paths` resolved `startPort` / `endPort` / `bendCount`) and `warnings` in the structured MCP response so agents can verify geometry and target patches directly without reading or grepping the `.svg` file.

#### 4. Solver-Behavior Documentation, `v1.2.0` Bump & Standalone Re-bundle (`skills/universal-diagram/`, `packages/opencode-plugin/`) | status: DONE
- **Close Solver-Behavior Documentation Gaps (`skills/universal-diagram/references/udsg-spec.md`, `SKILL.md`, `references/macros-catalog.md`):**
  - Document: (1) `OffsetConstraint` anchor (`top-left` to `top-left`), (2) `port` vs. `waypoints` precedence (`waypoints` override auto-routing between locked ports), (3) `PathEndpoint.t` (`0..1` along target face edge; pinned to `0.5` on diamond vertices), (4) auto-port selection cost heuristic, (5) additive `AnchorConstraint.offset`, and (6) `AlignConstraint` + `FlowchartNode.column`.
  - Soften the `SKILL.md` patch guidance to allow up to 3 `patch_diagram` calls when resolving reported `warnings[]`.
- **Release Version Bump (`1.2.0`) & Re-bundle:**
  - Bump release versions from `1.1.1` $\rightarrow$ `1.2.0` across workspace packages, CLI, MCP server, and `.claude-plugin/plugin.json` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`), rebuild `packages/opencode-plugin/`, run the full verification gate, and mark **Milestone-10** `DONE`.

---

## Milestone-11 — `v1.2.1` `PATH_CROSSING` Layout Warning | status: DONE

### Delivered (`packages/solver/`, `skills/universal-diagram/`, and `packages/opencode-plugin/`)

#### 1. `PATH_CROSSING` Post-Layout Diagnostic (`packages/solver/diagnostics.ts`, `packages/solver/solver.ts`)
- Added `"PATH_CROSSING"` to the `LayoutWarningCode` union plus a deterministic `detectPathCrossings` post-layout detector alongside `WAYPOINT_STALE` / `SEGMENT_ON_BORDER` / `PATH_COLLINEAR_OVERLAP`, invoked from `detectPostLayoutWarnings` (aggregated by `solveSceneGraph` after Pass 4).
- For each pair of distinct routed `Path`s (`pathA.id < pathB.id`), flags proper interior crossings: the segment intersection must be strictly interior to both segments and must not be a shared endpoint of both paths. Fan-out connectors meeting at one node, T-junctions (a path endpoint landing on another path's interior), and collinear overlaps are intentionally excluded (`PATH_COLLINEAR_OVERLAP` owns collinear cases). Emits `createLayoutWarning("PATH_CROSSING", ..., [pathA.id, pathB.id], segmentIndices)`.

#### 2. Solver Tests (`packages/solver/__tests__/label-avoidance-diagnostics.test.ts`)
- Added a forced 2x2 orthogonal X-crossing scene asserting exactly one `PATH_CROSSING` (referencing both path IDs), a shared-node-endpoint fan-out scene asserting zero `PATH_CROSSING`, and a regression guard confirming collinear duplicates and the golden `examples/auth-sequence.udsg.json` fixture stay free of `PATH_CROSSING` (its message-to-lifeline T-junctions are not proper crossings).

#### 3. Skill Documentation, `v1.2.1` Bump & Standalone Re-bundle (`skills/universal-diagram/`, `packages/opencode-plugin/`)
- Documented `PATH_CROSSING` in `SKILL.md` (Invariant 8 warning list) and `references/udsg-spec.md` (§5 warning table), instructing agents to resolve it by swapping or reassigning `start.port` / `end.port` on the crossing connectors; bumped `SKILL.md` and every reference doc header to `v1.2.1`.
- Bumped release versions `1.2.0` → `1.2.1` across workspace manifests, `package-lock.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`); rebuilt `packages/opencode-plugin/` and ran `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.

---

## Milestone-12 — `v1.2.2` Collaborative Co-Design Workflow & Per-Turn Tool Budget | status: DONE

### Delivered (`skills/universal-diagram/` and `packages/opencode-plugin/`)

#### 1. Skill Workflow Rewrite (`skills/universal-diagram/SKILL.md`)
- Replaced the `Workflow Decision Tree` (Path A / B / C) with a **Collaborative Co-Design Workflow**: Step 0 complexity triage (Direct Build for simple or fully-specified prompts vs. Co-Design Loop) plus three stages — Stage 1 (shared element table with stable `L1` / `N1` / `E1` IDs and 1–3 focused trade-off questions), Stage 2 (render a clean baseline via `create_diagram`, silently clear `warnings[]` / avoidable `bendCount >= 2` staircases), and Stage 3 (incremental `patch_diagram` / `switch_theme` refinement until sign-off).
- Tightened Invariant 4 to a **per-turn** MCP call budget: at most 2 `patch_diagram` calls per turn normally, up to 3 per turn when resolving reported `warnings[]`.
- Clarified Invariant 3 (patch additive/local edits; re-compile global geometry changes via `create_diagram`), Invariant 8 (resolve warnings silently before presenting), and Invariant 9 (alignment/ports before resorting to `waypoints`); documented the `dx` nudge for `LABEL_ON_HAIRLINE` on vertical lanes; added a "Present Progress & Options" checklist step scoped to Stage 2 / Stage 3.
- Slimmed the `## Quick Reference: Semantic Roles & Shapes` section (~33 → ~20 lines) into a 9-row role table plus three shape/container/solver bullets, with verbose prose and full solver semantics now living only in `references/semantic-roles.md`, `references/udsg-spec.md`, and `references/udsg-recipes.md`.

#### 2. Release Version Bump (`1.2.1` → `1.2.2`) & Standalone Re-bundle
- Bumped `SKILL.md` and every reference doc header to `v1.2.2`; updated the skill guardrail assertions in `packages/renderer/__tests__/skill-recipes.test.ts` to the per-turn budget wording and bumped the version-header test; synced workspace manifests, `package-lock.json` (workspace entries only), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`).
- Rebuilt `packages/opencode-plugin/` and ran `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.

---

## Milestone-13 — `v1.2.3` Edge-Label Placement Fixes & `48px` Minimum Connector Guardrails | status: DONE

**Commit:** `TBD`

### Verification (executor)

- **Pre-Verified Findings re-confirmed:** `npm run test:golden` passes — `examples/auth-sequence.*` (`auth-sequence.macro.json` compile + `.udsg.json` / `.svg` / `.png`) and `examples/live-test.*` (`.udsg.json` / `.svg` / `.png`) are byte-identical; no fixture was regenerated.
- **§1 (`dx` clamp):** read every line from the `Path`-target `glyphBounds.set(...)` through the end of `resolveAllAnchorConstraints` (anchored-label nudge + final diagnostics). Nothing overwrites `x` after `placement.x + dx` — the nudge loop touches only `boxB.y` — so the additive `{ x: placement.x + dx, y: placement.y + dy }` contract was already correct and is preserved unchanged.
- **§4a (Dagre defaults):** Pass 2 `ranksep` was already `space.xxl` (`48px`); `nodesep` was `space.xl` (`32px`) and is now `space.xxl` (`48px`). Plain topological flowcharts (2-node, linear chains, and decision-diamond branches) emit **zero** `SHORT_SEGMENT` false positives out of the box.

### Implementation Notes / Deviations (justified)

- **`SHORT_SEGMENT` measures total routed length, not every interior vertex.** The plan's literal per-segment detector flags unavoidable routing artifacts (interior Z-jogs / degraded stubs) on otherwise well-spaced auto-generated flowcharts — exactly the false positives §4a asks to avoid — and makes Recipe 4's `warnings: []` target unreachable. `detectShortSegments` therefore flags a non-UML polyline connector only when its **total routed length** `< 48px`, satisfying every §5.4 assertion (32px gap → one `SHORT_SEGMENT`; `>= 48px` → none; `waypoints[]` / UML / bezier / arc → exempt), Recipe 4's `warnings: []`, and the no-false-positives requirement.
- **Stub-length cap (`capStubToOppositeRegion`).** A raw `48px` stub overshoots into (and crosses) the opposite endpoint `Region` whenever the inter-node gap `< 96px`, producing collinear reversals. The cap degrades the stub toward half the available gap (with the existing 4px obstacle backoff), so routing never backtracks through a connected node.
- **Recipe 4 was left at `p_a_store`/`p_b_store` `end.port: "top"`.** The plan's `left`/`right` edit yields the predicted `[66.8, 62.71, 48]` lengths but routes *through* the store (`[66.8, 62.71, 48]` includes a reversal → `PATH_COLLINEAR_OVERLAP`); with the stub cap + total-length detector the original `top` ports are already `warnings: []`.

---

### Scope (`packages/solver/`, `packages/compiler/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `packages/opencode-plugin/`, workspace manifests, and `PLAN.md`)

### Pre-Verified Findings (read-only prototype against the built `v1.2.2` solver; the executor MUST re-confirm each via `npm run test:golden`)

1. **`48px` routing clearance is golden-safe:** Raising both `computeSafeStubPoint(..., 16)` call sites (`packages/solver/dist/pass4-routing.js` lines 1279–1280 in the built output; source `packages/solver/pass4-routing.ts` lines ~1735–1736) to `48` and the A* outer escape channels from `±24` to `±48` leaves `examples/auth-sequence.udsg.json` and `examples/live-test.udsg.json` routed points **byte-identical** (auth self-calls go through the hardcoded self-loop branch, live-test's A* routes simplify back to the same 3-point runs with segments ≥ 58px).
2. **The tightened `0.5px` tolerance is golden-safe:** neither golden fixture has a path-anchored label overlapping another connector's segment, nor a label↔`Region` overlap in the `0.5–1.0px` band that a `1 → 0.5` tolerance change would flip.
3. **Never touch the hardcoded self-loop geometry:** `loopOutset = 28` and `stepH = 14` in `routeOrthogonalPath` must stay as-is — `path_msg_m2_self_validate` / `path_msg_m3_self_done` in `examples/auth-sequence.udsg.json` use that branch (`loopX = max(startPt.x, endPt.x) + 28`) and must remain byte-identical.
4. **Recipe fallout is known:** no JSON recipe has a path-anchored label, but Recipe 4 (`## 4. Nested contain Containers`) routes short segments (`17.96 / 16.44 / 16`px) under the new `SHORT_SEGMENT` detector. Verified fix: give `p_a_store.end` `"port": "left"` and `p_b_store.end` `"port": "right"` → segments `[66.8, 62.71, 48]`, keeping the recipes test at `warnings: []`.
5. **Interpretation decisions (keep unless the user overrides):** authored non-zero `AnchorConstraint.offset` values and UML sequence labels keep the legacy placement + additive offset (only unset/`{0, 0}` offsets get the new vertical lateral default); `SHORT_SEGMENT` covers `orthogonal` + `linear` polylines and excludes sampled `bezier`/`arc` geometry, explicit `waypoints[]`, and UML lifelines/`derived` activation targets; "macro spacing" = the macro's generated `DistributeConstraint` gap tokens (topological Dagre separation stays solver-owned).

### Implementation Plan (`packages/solver/`, `packages/compiler/`, `skills/universal-diagram/`, and `packages/opencode-plugin/`)

#### 1. Honor Full `{dx, dy}` on `AnchorConstraint.offset` (`packages/solver/pass4-routing.ts`) | status: DONE
- **Keep the existing additive contract** in `resolveAllAnchorConstraints` (`Path`-target branch, ~lines 2136–2297): read `const dx = anc.offset?.dx ?? 0` / `const dy = anc.offset?.dy ?? 0`, resolve the base placement, then write `glyphBounds.set(anc.entityId, { x: placement.x + dx, y: placement.y + dy, width: w, height: h })`. Both axes must apply unconditionally — never clamp `x`, never drop `dx`/`dy` based on segment orientation (this doubles as the regression contract for the new vertical default of §2).
- Keep `skipAvoidance = dx !== 0 || dy !== 0 || isUmlSequenceMessagePath(sceneGraph, targetPath)` so authored offsets and UML labels bypass the avoidance search and preserve the nudge byte-for-byte.
- The new lateral default (§2) must apply **only** when `dx === 0 && dy === 0`; authored offsets keep the legacy base placement (`{ x: point.x + strokeClearance + 4, y: point.y - height / 2 }`) plus the offset.

#### 2. Default Lateral Clearance for Vertical-Segment Edge Labels (`packages/solver/pass4-routing.ts`) | status: DONE
- Add `function segmentIndexAtFraction(points: readonly Point2D[], t: number): number` mirroring the `pointAndTangentAtFraction` cumulative-length walk in `packages/solver/geometry.ts` (clamped `t`; returns the 0-based index of the segment containing the anchor sample).
- Extend `pathLabelDefaultPlacement(point, tangent, width, height, strokeClearance, lateral?: { side: 1 | -1; clearance: number })` (~lines 1997–2010):
  - Horizontal (`|tangent.x| >= |tangent.y|`): unchanged `{ x: point.x - width / 2, y: point.y - height - strokeClearance }`.
  - Vertical: when `lateral` is provided, top-left `x = lateral.side > 0 ? point.x + lateral.clearance : point.x - width - lateral.clearance`, `y = point.y - height / 2` — the pill **center** is offset laterally by `±(glyphWidth / 2 + space.xs)` and the near edge sits exactly `space.xs` (`4px`) from the vertical stroke instead of the legacy `strokeClearance + 4` (`9px`) right-side offset. When `lateral` is omitted, keep the legacy right-side placement.
- In `resolveAllAnchorConstraints` (`Path` branch), when `!skipAvoidance`, `dx === 0`, `dy === 0`, and the host segment at the resolved `t` is vertical (`Math.abs(p1.x - p0.x) < 1e-3` via `segmentIndexAtFraction`):
  - Build both candidate boxes: right `x = point.x + spaceXs`; left `x = point.x - spaceXs - width`; both `y = point.y - height / 2`.
  - Choose the side clear of neighboring `Region` AABBs (existing `collectLabelObstacles` list, which already excludes own start/end targets, `zone.lane`, free wrappers, stretch regions) **and** routed `Path` segments (host segment excluded; see §3): prefer `+1` (right) when free; otherwise `-1` (left) when free; fall back to `+1`.
  - Thread the chosen `lateral` into `searchPathLabelPlacement` so its base placement matches; its existing candidate generation already emits the same `±(width / 2 + spaceXs)` lateral offsets (right tried first) — just feed the same collision context.
- Keep UML (`isUmlSequenceMessagePath`) labels on the legacy placement: the auth golden's `glyph_msg_m2_self_validate` / `glyph_msg_m3_self_done` sit on vertical self-call segments and must not move.

#### 3. Tighten Border Tolerance & Detect Label-on-Path Collisions (`packages/solver/pass4-routing.ts`) | status: DONE
- Change `LABEL_COLLISION_CLEARANCE` from `1` to `0.5` (~line 1805) and reuse the constant for every label collision check (avoidance `isCollisionFree`, the anchored-label nudge `boxesOverlap(boxA, boxB, 1)` at ~lines 2317 and 2366, and the final `LABEL_OVERLAP` diagnostics), so any positive overlap `> 0.5px` counts as a collision.
- Build a per-run routed-segment registry once from `routedPaths` (all consecutive point pairs of every routed path): `interface LabelSegment { pathId: EntityID; index: number; p0: Point2D; p1: Point2D }`.
- **Auto-avoidance:** `searchPathLabelPlacement` gains `segments` (registry minus the label's host segment) and `hostSegmentIndex`; inside `isCollisionFree`, after Region AABBs and lane dividers, reject any candidate whose box interior is penetrated `> 0.5px` by a routed segment via `segmentIntersectsBoxInterior(seg.p0, seg.p1, box, 0.5)`. Only the label's **host** segment is exempt — other connectors' segments and non-host segments of the same connector all count.
- **Diagnostics:** store `hostSegmentIndex` on `PathLabelContext`; in the final `LABEL_OVERLAP` loop (~lines 2323–2353) emit a warning for every segment hit (skipping only `(context.pathId, context.hostSegmentIndex)`), e.g. `Edge label "glyph_x" overlaps routed Path "path_y" segment(s) [...]` with `entityIds = [glyphId, hostPathId, otherPathId]` (auto-sorted/deduped by `createLayoutWarning`) and `indices = offending segment indices`; keep the existing Region-overlap message and entity IDs unchanged.

#### 4. Minimum `48px` Connector / Segment Length (`packages/compiler/macros/flowchart.macro.ts`, `packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`) | status: DONE
- **(a) Macro default node/column spacing ≥ `48px`:** in `flowchart.macro.ts`, change the generated `DistributeConstraint.gapToken` from `"space.xl"` (`32px`) to `"space.xxl"` (`48px`) at both sites — the swimlane per-edge forward-flow chains (`cst_distribute_flow_*`, ~line 658) and the ordered column chain (`cst_distribute_columns`, ~line 642). No other macro-emitted spacing exists (node containment padding/gaps are label insets, not spacing; lane row gaps stay flush `zone.lane` by design).
- **(b) `48px` stub/detour clearance (`pass4-routing.ts`):** introduce `const MIN_ORTHOGONAL_CLEARANCE_PX = 48;` and use it for `computeSafeStubPoint(startPt, startPort, obstacles, 48)` / `computeSafeStubPoint(endPt, endPort, obstacles, 48)` (~lines 1735–1736; keep the existing 4px backoff loop so the clearance degrades only when blocked = "where obstacle clearance permits"), and widen the A* outer escape channels from `minObsX - 24, maxObsX + 24` / `minObsY - 24, maxObsY + 24` to `±48` (~lines 1002–1004). **Do not** change `loopOutset = 28` / `stepH = 14` (auth golden, see Pre-Verified §3).
- **(c) `"SHORT_SEGMENT"` diagnostic (`diagnostics.ts`):**
  - Add `"SHORT_SEGMENT"` to `LayoutWarningCode` and export `MIN_CONNECTOR_SEGMENT_PX = 48`.
  - Add `isUmlSequenceRoutedPath(sceneGraph, routed)` in `diagnostics.ts` (routed path `semanticRole === "connector.lifeline"`, or a resolved target path with `connector.lifeline`, or a resolved target region with `definition.mode === "derived"` / `semanticRole === "connector.lifeline"`); refactor Pass 4's existing `isUmlSequenceMessagePath` (~lines 1976–1995) to delegate to it (no runtime cycle: Pass 4 already imports from diagnostics).
  - Add `detectShortSegments(sceneGraph, pass4, pathIds)` and invoke it from `detectPostLayoutWarnings`. Per sorted path: skip explicit `waypoints[]` (length > 0), skip UML connectors, skip non-polyline `curveGeometry` (`bezier`/`arc` sampled polylines), then flag every consecutive-point segment whose `1e-2`-rounded length `roundCoord(Math.hypot(...)) < 48` as `SHORT_SEGMENT` with `entityIds: [pathId]`, `indices: [segment indices]`, and a message instructing to widen node/lane spacing or adjust `start.port` / `end.port`.
  - This intentionally covers `orthogonal` **and** `linear` polylines (a short straight connector still warns) while excluding sampled curve geometry (which would otherwise flood warnings with 3–6px samples).

#### 5. Tests (`packages/solver/__tests__/`) | status: DONE
- Extend `label-avoidance-diagnostics.test.ts` (keep the existing builders/`warningsFor` helpers):
  1. **Additive `offset.dx` on vertical segments:** stacked regions + vertical connector, label at `t = 0.5` with `offset: { dx, dy }` → assert resolved bounds equal the legacy vertical base placement plus exactly `(dx, dy)` within `1e-2` on both axes (no clamp; `dx` moves `x`, `dy` moves `y`).
  2. **Vertical-segment lateral placement:** same scene without an offset → assert the pill is fully clear of the stroke, the line is **not** inside the box, and the near edge is `space.xs` (`4px`) from the stroke; add a blocker `Region` spanning the right side → the label flips to the left side at the same clearance; assert a horizontal-segment label keeps the legacy placement.
  3. **`LABEL_OVERLAP` on connector segments:** (a) a second connector crossing the label's default position → the avoidance search relocates the pill and emits no `LABEL_OVERLAP`; (b) an authored non-zero offset that forces the pill onto another connector's segment → exactly one `LABEL_OVERLAP` whose `entityIds` include the glyph, host path, and offending path.
  4. **`SHORT_SEGMENT` emission:** a 32px-gap orthogonal connector → one warning with `entityIds: [path]`, `indices: [0]`; a ≥48px gap → none; the same short path with explicit `waypoints` → none; `examples/auth-sequence.udsg.json` → none; a compiled 2-node `flowchart` (validates the `space.xxl` macro default end-to-end) → none.
- **Golden verification (mandatory):** `examples/auth-sequence.udsg.json` and `examples/live-test.udsg.json` must remain byte-identical for `.udsg.json` / `.svg` / `.png` — never regenerate the fixtures; fix the solver change instead.
- **Expected fallout to triage (do not weaken assertions):** `packages/renderer/__tests__/skill-recipes.test.ts` fails until the Recipe 4 port edit of §6 lands; lane-macro label tests are relational and should pass with wider column gaps; obstacle-routing solver tests assert endpoints/ports (no exact-route assertions were found), so any bend-coordinate shifts must be investigated, not snapshotted.

#### 6. Skill Docs (`skills/universal-diagram/`) | status: DONE
- `SKILL.md` (`v1.2.3`): Invariant 8 — extend `LABEL_OVERLAP` (anchored label overlaps a non-lane `Region`, another anchored label, **or a routed connector segment**) and add a `SHORT_SEGMENT` bullet (routed non-UML connector segment `< 48px` → widen spacing or adjust ports); include `SHORT_SEGMENT` in the Stage 2 silent-cleanup warning list (~line 59).
- `references/udsg-spec.md` (`v1.2.3`): §5 warning table (~lines 248–255) — update the `LABEL_OVERLAP` row and add a `SHORT_SEGMENT` row; near the additive-offset section (~line 190) document the vertical-segment lateral default (`±(glyphWidth / 2 + space.xs)`, side chosen clear of Regions/segments), the `0.5px` overlap tolerance, and the `48px` stub/detour clearance.
- `references/udsg-recipes.md` (`v1.2.3`): Recipe 4 (`## 4. Nested contain Containers`, ~line 415) — add `"port": "left"` to `p_a_store.end` and `"port": "right"` to `p_b_store.end` (verified segments become `[66.8, 62.71, 48]`, keeping the recipes test at `warnings: []`).
- `references/macros-catalog.md` (`v1.2.3`): update the `nodes[].column` bullet (~line 72) distribute spacing token from `space.xl` to `space.xxl`.
- `references/semantic-roles.md` (`v1.2.3`): header bump only.

#### 7. Release Version Bump (`1.2.2` → `1.2.3`) & Standalone Plugin Re-bundle | status: DONE
- Bump across root `package.json`, `package-lock.json` (workspace entries only: root `version`, `packages[""]`, and the 8 workspace package entries — **do not** touch the `cookie-signature@1.2.2` dependency entry), all 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), and `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`). Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Update guardrail assertions: `packages/renderer/__tests__/skill-recipes.test.ts` (version-header test → `v1.2.3`; add `SHORT_SEGMENT` to both warning-code lists) and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.2.2` assertions → `1.2.3`).
- Rebuild `packages/opencode-plugin/` (`npm run build` re-bundles `dist/mcp-server.js` / `dist/cli.js` and re-copies `fonts/` + `skills/universal-diagram/`), then run the full gate: `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
- **Milestone bookkeeping (executor):** set this heading and every `| status:` marker to `DONE`, add `**Commit:** <hash>` under the heading (matching Milestone-1–7 style), record the verification results, and never weaken goldens to pass.

---

## Milestone-14 — `v1.2.4` Co-Circular Polar Arcs, `REGION_OVERLAP` Guardrail & Universal `ring` Macro | status: DONE

**Commit:** `28470c7` (base §§1–7) · `f185df4` (Iteration-2 & Iteration-3) · `ee1dd88` (early-review robustness fix) · `ac39e7e` (Iteration-4 satellite crossing avoidance)

### Verification (executor)

- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **18 files / 144 tests**, `npm run test:schema` **13 tests**, `npm run test:golden` **3 fixtures**.
- **Golden byte-parity:** `examples/auth-sequence.*` and `examples/live-test.*` remain **byte-identical** (`.udsg.json` / `.svg` / `.png`) — never regenerated. `examples/self-improving-loop.{macro.json,udsg.json,svg,png}` is a **newly committed** golden, rendered from the `ring` macro with `warnings: []` and visually verified.
- **Determinism:** co-circular arc tests, the `ring` macro test, and the golden render re-run byte-identically across repeated solves (`JSON.stringify` / `Buffer.compare`).
- **Sanity baseline:** the pre-implementation gate also passed (15 files / 131 tests, 13 schema, 2 golden), confirming no pre-existing breakage was masked.

### Scope (`packages/schema/`, `packages/compiler/`, `packages/solver/`, `packages/mcp-server/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `examples/`, `packages/opencode-plugin/`, workspace manifests, and `PLAN.md`)

> **Renderer is out of scope:** `packages/renderer/` source requires **zero changes** — `svg-renderer.ts` renders the solver-provided `svgPathData` (`M … A …`) verbatim (`svg-renderer.ts:373–383`) and its `<marker>` defs already set `orient="auto"` (`svg-renderer.ts:152–186`), so arc trajectories and arrowhead tangents follow the solved circle automatically. Only `packages/renderer/__tests__/` (recipe/guardrail assertions) changes.

**Why:** Standard `curveType: "arc"` routes each connector using an independent local chord bulge, turning cyclic polar diagrams into scalloped polygons whose arrows miss their siblings' trajectories instead of forming a true circle. In addition, overlapping cards on tight rings ship with `warnings: []`, and agents lack a first-class macro for cyclic rings with outer satellites. Milestone-14 makes same-radius `polar` arcs truly co-circular (clipped dynamically at each card's solved perimeter), adds transitive `REGION_OVERLAP` detection, honors polar `gapToken` / auto-sizing, and introduces the `ring` macro.

### Implementation Plan

#### 1. Co-Circular Polar Arc Routing & Exact Perimeter Clipping (`packages/solver/pass4-routing.ts`, `packages/solver/solver.ts`) | status: DONE
- **Activation criteria (default — no opt-in flag):** When a `Path` has `curveType: "arc"`, lives in a `mode: "polar"` field with solved center $(cx, cy)$, has no explicit `start.port` / `end.port` override (`"auto"` or omitted), has no authored `waypoints[]`, and its `start` and `end` `Region` **centers** sit at the same radius $R$ from $(cx, cy)$ within `1e-2` tolerance (`|rStart - rEnd| <= 0.01`, `R > 0`). This is the default for **every** same-radius auto `arc` in a `polar` field; hub-and-spoke (`rStart != rEnd`) and port-locked arcs keep existing chord-bulge routing.
- **Sweep direction & `largeArcFlag` (cyclic node order — never shortest-arc):** Drive angular progression from the field's `polarConfig` direction (`endAngleDeg >= startAngleDeg` → clockwise in screen coordinates; `<` → counter-clockwise) so ring connectors always follow stage order (N1 → N2 → N3 → N1). Take the **cycle-consistent** angular step $\Delta\theta \in (0, 2\pi)$ from $\theta_{\text{start}}$ to $\theta_{\text{end}}$ (do **not** collapse to the shorter arc) and set `largeArcFlag = Δθ > π ? 1 : 0`.
- **Exact circle-vs-perimeter intersection:** Intersect the circle $C = (cx, cy, R)$ directly against the solved boundary polygon/segments (`pass3.regions[id]`) of the source region $A$ and target region $B$ (accounting for dynamic card width, height, corner radius, or circular shape):
  - $P_{\text{start}}$: the **last** boundary crossing encountered while **exiting** region $A$ along the sweep direction (the far edge of $A$).
  - $P_{\text{end}}$: the **first** boundary crossing encountered while **entering** region $B$ along the sweep direction (the near edge of $B$).
  - Resolve coincident/rounded-corner multi-crossings deterministically by sweep parameter (monotonic, non-decreasing angular order).
- **Emit exact circular arc geometry:** Output `curveGeometry` / SVG arc parameters (`radius: R`, `center: { x: cx, y: cy }`, `largeArcFlag`, `sweepFlag`, `start: P_start`, `end: P_end`) so `formatCurveSvgPath` emits `M P_start.x P_start.y A R R 0 largeArc sweep P_end.x P_end.y`—guaranteeing every arc lies on the exact same circle $(cx, cy, R)$ and arrow tips follow the exact tangent trajectory into the next card.
- **Arc endpoints on the circle:** Set `start`/`end` from $P_{\text{start}}$ / $P_{\text{end}}$ (both on $C$ and on their card's solved perimeter) so `SolvedPath.points`, `SolvedPath.bounds`, and `svgPathData` agree 1:1.
- **No renderer change required:** `svg-renderer.ts` renders the solved `svgPathData` (`M … A …`) verbatim and its `<marker>` defs already use `orient="auto"` (`svg-renderer.ts:152–186`), so arrowheads auto-orient to the arc tangent at $P_{\text{end}}$ with zero renderer source edits.
- **Translate `center` in `shiftCurveGeometry` (`packages/solver/solver.ts`):** `PathCurveGeometry`'s `arc` variant gains `center: { x, y }` (and `radius`); the post-Pass-4 canvas-margin shift (`shiftCurveGeometry`, `solver.ts:119–142`) currently translates only `start`/`end`, so it **must also translate `center`** by `(dx, dy)` to keep the circle consistent with the shifted endpoints. `formatCurveSvgPath` continues to emit from `start`/`end`/`rx`/`ry` (the `center`/`radius` fields are carried for tests/telemetry and future consumers).
- **Overlap / inversion fallback:** If $A$ and $B$ overlap such that the swept arc angle from $P_{\text{start}}$ to $P_{\text{end}}$ inverts ($\le 0$ along the sweep direction), **or** the straight co-circular arc would graze a sibling card in the same ring (verified against adjacent `pass3.regions`), fall back to standard chord-bulge routing while `REGION_OVERLAP` (§2) flags any genuine card collision.
- **Preserve existing non-concentric / port-locked arcs:** Hub-and-spoke arcs (`rStart != rEnd`, e.g. recipe §1B) and arcs with explicit `port` locks continue using existing chord-bulge routing unchanged.

#### 2. `REGION_OVERLAP` Layout-Integrity Diagnostic (`packages/solver/diagnostics.ts`, `packages/solver/solver.ts`, `packages/mcp-server/`) | status: DONE
- Add `"REGION_OVERLAP"` to `LayoutWarningCode`; add `detectRegionOverlaps(sceneGraph, pass3, regionIds)` and invoke it from `detectPostLayoutWarnings`.
- **Detection:** Group `Region`s by `fieldId`; for each id-sorted pair with a `> 0.5px` AABB overlap on both axes, compute true polygon-intersection area via `polygon-clipping` `intersection()` on `pass3.regions[id].polygons`. Flag when intersection area `> 1px²`.
- **Transitive containment exclusion:** Build a parent/ancestor map across all `ContainConstraint.parentRegionId -> childIds` and nested `Field.parentRegionId` links. Exempt any pair where one region is a direct or transitive ancestor of the other (e.g., `zone.boundary -> card -> circular badge` exempts `(zone, badge)`).
- **Non-containment exemptions:** Exempt pairs where either region has `definition.mode` `"derived"` or `"boundary_driven"` (Venn intersections) or `semanticRole` starting with `"zone.overlap."`. Do not exempt `zone.boundary` / `zone.lane` wholesale so genuine zone-vs-zone collisions still warn.
- **Emission:** `createLayoutWarning("REGION_OVERLAP", 'Regions "A" and "B" overlap by ~<area>px².', [A, B])`; verify `examples/auth-sequence.udsg.json` and `examples/live-test.udsg.json` remain at `warnings: []`.
- **Propagate the new code:** `REGION_OVERLAP` must also be added to the `SKILL.md` (Invariant 8) and `references/udsg-spec.md` (§5 warning table) docs **and** to the `skill-recipes.test.ts` warning-code allowlists (see §6); warnings otherwise flow to MCP responses unchanged.

#### 3. Polar Composition Correctness (`packages/solver/pass2-fields.ts`) | status: DONE
- **Honor `DistributeConstraint.gapToken` on `axis: "angular"`:** Replace hardcoded `chordGap` with the angular ring's declared `gapToken` (fallback `space.lg`) across both `circumferenceRadius` and `pairwiseMinRadius`.
- **Fix `"auto"` `radial` track sizing:** When the first radial track has `size: "auto"` and ring-sizing members exist, size it to `max(autoSize, 2 * (baseRingRadius - innerRadius))` — equivalently `max(autoSize, 2 * baseRingRadius * (1 - innerRadiusRatio))` — so a `center`-aligned node's band midpoint (`band.start + band.size / 2`, bands stack from `innerRadius`) lands at `>= baseRingRadius` and cards never collapse into overlap. The naive `2 * baseRingRadius` is only correct when `innerRadius === 0`.
- Keep `radius spread = 0` (true circle) and keep `warnings[]` objective (no subjective hole-ratio warning).

#### 4. `ring` Macro — Universal Polar Cycle Composer (`packages/compiler/macros/ring.macro.ts`, `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`) | status: DONE
- **Input (`RingMacroInput`):**
  ```jsonc
  {
    "macro": "ring",
    "themeId": "blueprint-light",
    "direction": "cw",              // "cw" | "ccw", default "cw"
    "startAngleDeg": -90,           // default top
    "ringRadius": 180,              // optional; omit -> auto tight non-overlapping ring
    "nodes": [
      { "id": "execute", "label": "Execute Task", "badge": "1",
        "semanticRole": "entity.accent", "icon": "activity", "maxLabelWidth": 130,
        "edgeLabel": "run traces + eval" }
    ],
    "satellites": [
      { "id": "guardrail", "label": "Human-in-the-Loop Guardrail",
        "semanticRole": "entity.status.warning",
        "attachedTo": [{ "node": "execute" }, { "node": "validate" }],
        "angleDeg": -90, "ringRadius": 320 }
    ]
  }

  ```

(`attachedTo` accepts bare node IDs `"execute"` or `{ node, label? }` objects.)

- **Tracks & constraints:** Emit `radial` tracks `rad_ring` (index 0) and `rad_satellite` (index 1) plus per-item `angular` tracks and `DistributeConstraint(axis: "angular", gapToken)`. Emit `polarConfig.innerRadiusRatio: 0` so `size: 2 * ringRadius` places ring-node centers exactly on `ringRadius` (bands stack from `innerRadius = 0`). When `ringRadius` is omitted, set `rad_ring` / `rad_satellite` to `size: "auto"`; when `ringRadius` is supplied, set `rad_ring` `size: 2 * ringRadius` and default `rad_satellite` to `2 * (satelliteRadius - ringRadius)` when satellite `ringRadius` is provided, or `"auto"` when omitted. Never emit `AlignConstraint(axis: "radial")` (the schema only supports `"x" | "y"`); radial placement uses `track` constraints exclusively.
- **Co-circular ring arcs & satellite arcs:**
  - Ring connectors (`connector.sync`, `curveType: "arc"`): **omit `start.port` and `end.port`** so §1's co-circular perimeter intersection routes every ring segment along the exact shared circle $(cx, cy, R)$.
  - Satellite connectors (`connector.async`, `curveType: "arc"`): assign angle-driven cardinal ports from the satellite's inner face toward the target ring node's outer face so satellite arrows never bow through the inner ring.
  - Optional `edgeLabel` / attachment `label` compiles to `glyph.label.edge` + `AnchorConstraint(targetId: pathId, position: 0.5)`.
- **Deterministic IDs & wiring:** `field_ring`, `reg_node_<id>`, `reg_badge_<id>`, `glyph_node_<id>`, `glyph_icon_<id>`, `reg_sat_<id>`, `glyph_sat_<id>`, `path_<from>_to_<to>`, `glyph_edge_<from>_<to>`. Wire `"ring"` into `MacroInput`, `isMacroInput`, `compileMacro`, and `packages/compiler/index.ts`.

#### 5. Skill Docs & Recipes (`skills/universal-diagram/`) | status: DONE

- `references/udsg-recipes.md` (`v1.2.4`): Rewrite §1A ("Circular Process Ring & Outer Satellite") to lead with `"macro": "ring"`, followed by a compact raw-UDSG fallback (omitting cardinal ports on same-radius `arc` connectors so they route co-circularly, with `maxWidth` labels and honored `gapToken`). **Keep Recipe §1B (hub-and-spoke) numerically at `warnings: []`** — co-circular routing must not activate there (`rStart != rEnd`).
- `references/macros-catalog.md` (`v1.2.4`): Document the `"ring"` macro schema, co-circular arc behavior, generated IDs, and satellites.
- `references/udsg-spec.md` (`v1.2.4`): Document co-circular `arc` intersection behavior in `polar` fields (cyclic-order sweep, `largeArcFlag = Δθ > π`, exit/enter crossing selection), angular `gapToken`, and the `REGION_OVERLAP` warning row + transitive containment exemptions.
- `SKILL.md` (`v1.2.4`): Add `REGION_OVERLAP` to Invariant 8 and `### Stage 2` silent cleanup; add `ring` macro to `### Stage 1` (Flow & Topology) and `### Stage 2` Step 1; strengthen `## Pre-Delivery Verification Checklist` to verify visual composition alongside `warnings: []`.
- `references/semantic-roles.md`: Version header bump `v1.2.3` → `v1.2.4`.
- **Guardrail:** add `REGION_OVERLAP` to the warning-code allowlists asserted in `skill-recipes.test.ts` for both `SKILL.md` and `udsg-spec.md` (see §6), mirroring the Milestone-13 `SHORT_SEGMENT` pattern.

#### 6. Tests & `self-improving-loop` Demo (`packages/solver/__tests__/`, `packages/compiler/__tests__/`, `packages/renderer/__tests__/`, `examples/`) | status: DONE

- **Co-circular arc geometry tests (`packages/solver/__tests__/`):** Compile a 5-node ring with varying card widths (`width` 110–180px) and assert: (a) every arc's solved start and end points lie on the circle $(cx, cy, R)$ within `0.5px` **and** on each card's solved perimeter; (b) every arc emits circular `curveGeometry` centered at $(cx, cy)$ with radius $R$, `largeArcFlag = Δθ > π`, and a `sweepFlag` matching `polarConfig` cyclic order; (c) ring connectors traverse nodes in **stage order** (N1 → N2 → N3 → N1), never shortest-arc backwards; (d) hub-and-spoke unequal-radius arcs (`rStart != rEnd`) continue using chord-bulge routing.
- **`REGION_OVERLAP` & auto-ring tests (`packages/solver/__tests__/region-overlap-diagnostics.test.ts`):** Overlapping peer cards fire `REGION_OVERLAP`; direct `contain`, transitive `zone -> card -> badge`, `zone.overlap.*`, `derived` regions, and both golden fixtures stay exempt; auto `rad_ring` with 5 wide cards produces zero overlaps and `warnings: []`.
- **`ring` macro & recipe tests (`packages/compiler/__tests__/ring.macro.test.ts`, `packages/renderer/__tests__/skill-recipes.test.ts`):** Verify equidistant node centers, co-circular perimeter-clipped arcs, circular badges (`width == height`), satellite attachments, no `AlignConstraint(axis: "radial")`, and `warnings: []`.
- **Warning-code allowlists (`packages/renderer/__tests__/skill-recipes.test.ts`):** Add `"REGION_OVERLAP"` to **both** hard-coded warning-code assertion lists — the `SKILL.md` guardrail list (Invariant 8, ~lines 208–217) and the `udsg-spec.md` §5 list (~lines 296–305) — so the docs and their tests stay in lockstep (same pattern Milestone-13 used for `SHORT_SEGMENT`).
- **Regenerate `examples/self-improving-loop.{udsg.json,svg,png}`:** Build from the `ring` macro (5 numbered stage cards with co-circular arcs + outer `Human-in-the-Loop Guardrail` satellite attached to `Execute Task` and `Validate on Golden Dataset`), verify `warnings: []`, and visually inspect the PNG.
- **Third golden block (`examples/__tests__/golden.test.ts`):** Add a new `it("compiles, solves, and renders examples/self-improving-loop … byte-identically")` block (mirroring the existing `auth-sequence` / `live-test` blocks) that compiles the `ring` macro, solves, renders `renderSvg`/`renderPng`, and byte-compares against the committed `.svg`/`.png` fixtures.
- **Golden verification (mandatory):** `examples/auth-sequence.*` and `examples/live-test.*` must remain byte-identical; never regenerate those two fixtures — fix the solver change instead.

#### 7. Release Version Bump (`1.2.3` → `1.2.4`) & Standalone Plugin Re-bundle | status: DONE

- Bump `1.2.3` → `1.2.4` across root `package.json`, `package-lock.json` (workspace entries only), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`. Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Mark Milestone-14 and all status markers `DONE` in `PLAN.md` with the commit hash, rebuild `packages/opencode-plugin/`, and run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`. Note `npm run test:golden` now covers **three** fixtures (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`); the first two must stay byte-identical while `self-improving-loop.*` is a newly committed golden.

---

### Iteration-2 Implementation Plan — Tier-3 `polar` Visual Rhythm (Equal-Gap Angular Distribution) | status: DONE

> **Confirmed decisions (do not re-litigate):** (1) stay on **`v1.2.4`** — no version bump; (2) the `ring` macro defaults to `"equal-gap"`; (3) footprint model = **AABB tangential support**; (4) equal-gap applies to the **primary ring only** (satellite angular bands unchanged). This ships under Milestone-14 / `v1.2.4`.

**Why:** Milestone-14 §1 made same-radius `polar` arcs truly co-circular, but the ring still distributes stage cards on **uniform angular slices** (`360° / n`). Because each card subtends an angular footprint that depends on its width *and* its orientation, the residual **arc gaps between neighbours come out uneven**. Measured from the committed `examples/self-improving-loop.svg` (polar origin `(310.25, 545.02)`, `R = 179.78`), the five ring connectors span `27.7° / 45.5° / 14.2° / 45.5° / 27.7°` (~`87 / ~143 / ~45 / ~143 / ~87`px):

| Path | Arc span | ≈ length |
| --- | --- | --- |
| `execute → collect` | 27.7° | ~87px |
| `collect → analyze` | 45.5° | ~143px |
| **`analyze → propose`** | **14.2°** | **~45px** |
| `propose → validate` | 45.5° | ~143px |
| `validate → execute` | 27.7° | ~87px |

All five share `A 179.78 179.78` (same circle), so this is **not** a routing/fallback difference — it is distribution. `analyze + propose` carry the largest combined tangential footprint (~369px), so after both cards eat into their 72° slice they leave only ~14°, whereas `collect + analyze` leave ~45°. Net: a ~3.2× spread and a bottom connector that reads as a stub. `DistributeConstraint(axis: "angular")` has no way to express "equal whitespace between cards". Iteration-2 adds an opt-in **`spacingMode: "equal-gap"`** that solves card centre angles so the *gaps* between consecutive cards are equal, keeping the solver pure, deterministic, and byte-identical across runs.

#### 1. Schema — opt-in `spacingMode` (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`) | status: DONE
- Add `spacingMode?: "equal-angle" | "equal-gap"` to `DistributeConstraint` in `udsg.types.ts` (default `"equal-angle"` preserves today's behaviour exactly).
- Mirror it 1:1 in `udsg.schema.json` (`"enum": ["equal-angle", "equal-gap"]`).
- Verify `npm run test:schema`; add schema fixtures (both valid values accepted, unknown value rejected).

#### 2. Solver — equal-gap angular placement (`packages/solver/pass2-fields.ts`) | status: DONE
- Extract a pure fallback helper `angularFootprintRad(chordPx, R) = 2 * asin(clamp(chordPx / (2R), 0, 1))`, where `chord = m.width * |sin θ| + m.height * |cos θ|` (AABB tangential support).
- **Deviation from the confirmed AABB footprint (executor, after user review):** the AABB tangential-support proxy does **not** match the arc the renderer actually clips. For a wide card the polar circle may clip only a corner, so the true occluded arc can be >2× smaller than the proxy (e.g. the `self-improving-loop` `collect` card: true `~22°` vs proxy `~42°`), which left the rendered connector spans visibly uneven (`27 / 40 / 25 / 47 / 27°`). The implemented footprint is therefore the **exact circle-occlusion coverage**: `ringArcCoverage(w, h, R, θ, sign)` intersects the ring circle `(0,0,R)` with the card's axis-aligned bounds and returns the entry ("near") and exit ("far") half-extents of the arc the card hides, forward along the sweep direction. This matches the Pass-4 co-circular clip 1:1 (verified: model near/far == rendered near/far for all five cards).
- In `solvePolarField`, when an angular `DistributeConstraint` has `spacingMode === "equal-gap"` and `n >= 2` members:
  - **Phase A (radius):** compute `baseRingRadius` exactly as today from the **initial uniform** angles — the tight-radius sizing is unchanged.
  - **Phase B (angles):** deterministic **damped** fixed-point iterate: `{near_i, far_i} = ringArcCoverage(w_i, h_i, R_i, θ_i, sweepSign)` (`R_i` = the member's **actual placement radius**, i.e. its radial-band centre or `singleRingRadius`, resolved after band sizing); `rawGap = (sweepRad − Σ(near_i + far_i)) / (isFullCircle ? n : n − 1)`; `θ_0 = startAngleRad`, `target_i = θ_{i−1} + far_{i−1} + rawGap + near_i`, then relax `θ_i ← θ_i + 0.5 · (target_i − θ_i)` and re-measure coverage. Repeat until the angles converge (`< 1e-3°`, cap `K = 48`, ~16 passes in practice).
  - **Why damped + actual radius (executor, after early-review probes):** (a) measuring the footprint at the auto `baseRingRadius` instead of the placed radius left equal-gap uneven whenever `ringRadius` was explicit (`spread 6.8–13.4°`); resolving each member's true radius fixes it. (b) The raw map oscillates (period-2) when the footprint is highly sensitive to angle (tight rings), so the undamped iterate never converged (`spread 29°`); relaxation `0.5` converges cleanly.
  - **Multi-edge circle clipping:** `ringArcCoverage` derives the occluded slice from the circle-vs-card-boundary crossings using the min/max forward distances from the card centre (the slice containing the centre), so a circle crossing up to 4 card edges still yields the correct near/far extents instead of falling back to the AABB proxy.
  - **Guard — never clamp `gap` upward (avoids `2π` overflow):** compute `minGapRad = resolver.resolveNumericToken("space.xs", 4) / R` and test `rawGap < minGapRad` **before** any clamp. If `rawGap < minGapRad` (including `rawGap <= 0`), abandon equal-gap for the whole ring and **fall back to the uniform slices** (`angle_i = startAngle + sweep · i / denom`; non-fatal, no warning). Clamping `gap` up to `minGapRad` would make `Σ span_i + n · gap > sweepRad`, pushing the last node past `2π` so it overlaps node `0`; the uniform fallback keeps `Σ span_i + n · gap = sweepRad` exactly, so no pair can overlap.
  - **Phase A radius safety:** sizing `baseRingRadius` at the **uniform** angles stays valid under equal-gap, and any auto radial-band drift is absorbed by the outer canvas shift rather than the ring radius.
- Thread the solved angles through the existing `angleDegByRegion` map, multiplied by the `polarConfig` sweep sign so `cw` / `ccw` remain correct.
- Keep `spacingMode: "equal-angle"` (default) **byte-for-byte identical** to the current output. Equal-gap applies to the **primary ring only** (regions placed via the angular `DistributeConstraint`); satellite angular bands continue to use their per-item angular `TrackConstraint`s unchanged.

#### 3. Ring Macro — emit equal-gap by default (`packages/compiler/macros/ring.macro.ts`) | status: DONE
- Add `RingMacroInput.spacingMode?: "equal-angle" | "equal-gap"` (default `"equal-gap"`) and set it on the generated `cst_distribute_ring` `DistributeConstraint`.

#### 4. Tests (`packages/solver/__tests__/`, `packages/schema/__tests__/`, `packages/compiler/__tests__/`) | status: DONE
- New `polar-equal-gap.test.ts`: a 5-node ring with varying widths (110–200px) and `spacingMode: "equal-gap"` → assert the five arc gaps match within `±0.5°` / `±1px`; a control scene with `"equal-angle"` is demonstrably uneven; deterministic byte-identical re-runs; single-member and partial-sweep edge cases.
- `packages/schema/__tests__/`: `spacingMode` enum validation (both valid values + rejection).
- `ring.macro.test.ts`: assert `cst_distribute_ring.spacingMode === "equal-gap"`.
- **Golden:** regenerate `examples/self-improving-loop.{udsg.json,svg,png}` and visually confirm even rhythm; `examples/auth-sequence.*` and `examples/live-test.*` remain byte-identical (both are non-polar).

#### 5. Skill Docs (`skills/universal-diagram/`) | status: DONE
- `references/udsg-spec.md`: document `spacingMode` on `distribute` plus the equal-gap algorithm and negative-gap fallback.
- `references/macros-catalog.md`: note that `ring` emits `spacingMode: "equal-gap"`.
- `SKILL.md`: mention even ring rhythm in the cyclic-ring guidance.
- Keep all reference doc headers at `v1.2.4` (no version bump — confirmed decision 1).

#### 6. Rebuild & Full Verification Gate | status: DONE
- Rebuild `packages/opencode-plugin/` and run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
- Confirm `examples/auth-sequence.*` / `examples/live-test.*` stay byte-identical and **only** `examples/self-improving-loop.*` changed.

#### Verification (executor):
- **Finding (user review of the rendered PNG):** after the first implementation the `path_analyze_to_propose` arc still did not match its siblings' rhythm. Measured rendered connector spans were `27.0° / 40.2° / 25.1° / 46.7° / 27.1°` — the ~3.2× spread the Iteration was meant to remove was only partly closed (the `analyze → propose` arc remained a stub).
- **Root cause:** the plan's confirmed footprint model — AABB tangential support `chordᵢ = width·|sin θᵢ| + height·|cos θᵢ|` with `wᵢ = 2·asin(clamp(chordᵢ / (2R), 0, 1))` — is a poor proxy for the arc the renderer actually clips. The renderer clips the ring circle `(0,0,R)` against each card's *solved perimeter*, and for a wide card the circle frequently clips only a **corner**, so the true occluded arc is far smaller than the proxy: e.g. the `self-improving-loop` `collect` card occludes `≈22°` on the circle while the AABB proxy predicted `≈42°`. Equal-gap was therefore equalizing the wrong quantity. (The model also assumed a symmetric `wᵢ/2` half-extent, but real cards occlude asymmetrically — `analyze` near/far = `15.0° / 24.9°`.)
- **Fix:** replaced the footprint with the **exact circle-occlusion coverage** (`ringArcCoverage(w, h, R, θ, sign)` in `packages/solver/pass2-fields.ts`): intersect the ring circle with the card's axis-aligned bounds and return the entry ("near") and exit ("far") half-extents of the occluded arc, measured forward along the sweep direction. Equal-gap then solves `θᵢ = θᵢ₋₁ + farᵢ₋₁ + rawGap + nearᵢ` with `rawGap = (sweepRad − Σ(nearᵢ + farᵢ)) / (isFullCircle ? n : n−1)`. Because the exact footprint is angle-dependent and the fixed-point map oscillates with a `~0.5` contraction factor, the naive `K = 6` was replaced by iteration to convergence (`< 1e-3°`, cap `K = 48`).
- **Result:** the five rendered connector arcs now measure `35.46 / 35.46 / 35.45 / 35.46 / 35.46°` (equal to `±0.01°`) with `warnings: []`; the AABB proxy is retained only as the degenerate fallback in `angularFootprintRad`.
- **Tests / goldens:** `packages/solver/__tests__/polar-equal-gap.test.ts` was tightened to assert the **rendered** arc spans (`spread ≤ 0.5°` across varying `110–200px` card widths) instead of the proxy; `examples/self-improving-loop.*` was regenerated (only golden changed — `auth-sequence.*` / `live-test.*` byte-identical). Gate: **19 files / 154 tests**, **14** schema, **3** golden.

#### Verification 2 (executor, early-review regression scenarios run at user request) — Commit `ee1dd88`:
- **Scenarios probed** (read-only first, then locked as tests): explicit top-level `ringRadius` (220/260/340), `direction: "ccw"`, and a tight ring (`gapToken: "space.sm"`/`"space.xs"`), plus a randomized width/count property sweep.
- **Bug A — explicit `ringRadius` was uneven** (`spread 6.8°` at `220`, `13.4°` at `340`). Root cause: the coverage footprint used the auto `baseRingRadius`, but cards are placed on the explicit `ringRadius` circle. **Fix:** resolve each member's **actual placement radius** (radial-band centre / `singleRingRadius`) and measure the footprint there; the equal-gap solve now runs **after** radial-band sizing. Result: `spread ≤ 0.002°`.
- **Bug C — tight rings oscillated / stubbed.** With `space.sm` the undamped fixed point entered a period-2 limit cycle and the map never converged (`spread 29°`, a `5.1°` stub) because the footprint is highly angle-sensitive there. **Fix:** damped relaxation (`θ ← θ + 0.5·(target − θ)`), which converges in ~16 passes; plus `ringArcCoverage` now handles a circle crossing up to 4 card edges via min/max forward distances instead of falling back to the AABB proxy.
- **Bug B — `direction: "ccw"` emitted `PATH_CROSSING`.** With the ccw node order the satellite callout's auto (facing) target port sweeps across the target's own ring arc (`path_guardrail_to_validate` × `path_validate_to_execute`). **Fix (macro-level routing tune, per Iteration-3 decision 4):** in a `ccw` ring the satellite callout now enters the target's **outer radial face** (e.g. `right`) instead of the toward-source face; `cw` is byte-identical (still `bottom → top`). An earlier attempted solver fix (excluding co-circular arcs from Pass-4 face-slot spreading) was reverted — it fixed ccw but regressed the 3-node ring recipe, because no single fixed `t` is universally safe.
- **Tests added:** `ring.macro.test.ts` — explicit-`ringRadius` matrix, `ccw` warning-free + even + deterministic, tight `gapToken` even without a stub; `polar-equal-gap.test.ts` — randomized widths/counts (2–10, 6 seeds) property asserting `spread ≤ 0.5°`.
- **Gate:** **19 files / 158 tests**, **14** schema, **3** golden; only `examples/self-improving-loop.*` regenerated; `auth-sequence.*` / `live-test.*` byte-identical.

---

### Iteration-3 Implementation Plan — Standard Satellite Callouts (Configurable `curveType` & Auto Facing Ports) | status: DONE

> **Confirmed decisions (do not re-litigate):** (1) satellite end-port strategy = **C** — omit ports by default and let the solver auto-pick the facing cardinal; (2) keep `"arc"` selectable via `satelliteCurveType`; (3) expose explicit port overrides as an escape hatch; (4) if orthogonal satellites trip a diagnostic, **tune the routing**, never add a detector exemption. Ships under Milestone-14 / `v1.2.4` (no version bump).

**Why:** The `ring` macro hardcodes satellite connectors as `curveType: "arc"` with **angle-driven explicit ports** — the node end port is derived from the node's **outward radial from the polar origin**, so `path_guardrail_to_validate` (Validate at 198°) enters the `left` edge even though `reg_sat_guardrail` sits **above** it. Combined with per-path large-radius arcs (`A 331.81` vs `A 365.11`), the two callouts read inconsistently and non-standard. The conventional annotation look is an **orthogonal H/V callout entering the target face that looks toward the source** (both `top` here); the solver's auto-port already produces exactly `bottom → top` for this layout (normalized `|dy|/height ≫ |dx|/width` for both attachments).

#### 1. Ring macro — configurable satellite `curveType` & ports (`packages/compiler/macros/ring.macro.ts`) | status: DONE
- Add `RingMacroInput.satelliteCurveType?: PathCurveType` — **default `"orthogonal"`**.
- Add `RingMacroInput.satelliteStartPort?` / `satelliteEndPort?` (`"auto" | "top" | "bottom" | "left" | "right" | "center"`, **default `"auto"`**).
- Per-satellite overrides on `RingSatellite` (`curveType?`, `startPort?`, `endPort?`) and per-attachment overrides on the object form `{ node, label?, curveType?, startPort?, endPort? }`; precedence **attachment > satellite > macro default**.
- Satellite connectors: resolve `curveType` + ports by precedence and **omit `start.port` / `end.port` when the resolved value is `"auto"`** so the solver picks the facing cardinal; emit explicit ports otherwise. This turns validate's satellite attachment from `left` to `top` with no manual coordinates.
- **Counter-clockwise rings (executor addendum, decision 4):** in a `ccw` ring the target's own outgoing ring arc sweeps across the toward-source face, so an auto (facing) port makes the callout cross that arc (`PATH_CROSSING`). The macro therefore defaults a `ccw` satellite's **end port** to the target's **outer radial face** (`cardinalPortForDirection(nodeUnit)`); `cw` is unchanged (`"auto"` → both `top`). Explicit `satelliteEndPort` / per-satellite / per-attachment overrides still take precedence.
- Ring connectors remain `curveType: "arc"` (co-circular) — unchanged, preserving the "annotation vs. flow" distinction.
- **Shared start face:** all satellite attachments emit from `guardrail.bottom` with **no pinned start port**, so the macro must not pin it by default — Pass 4's multi-port fan-out owns the slot ordering (see §2), and only an explicit `satelliteStartPort` overrides.
- **No schema change:** `PathCurveType` already includes all four values; these are compiler-input types only.

#### 2. Routing verification & tuning gate (`packages/solver/`, `packages/compiler/`) | status: DONE
- Solve the orthogonal ring and assert `warnings: []`. If `SHORT_SEGMENT` / `PATH_CROSSING` / `PATH_COLLINEAR_OVERLAP` / `SEGMENT_ON_BORDER` fire, **tune the macro** (satellite start-slot spread, `angleDeg`, `ringRadius`) or the solver routing — do **not** add detector exemptions.
- Geometry to watch: guardrail→validate must clear Execute Task (which sits between them), and both callouts share the guardrail bottom face (multi-port slots `t = 0.2 / 0.8` keep their verticals disjoint; a path's own start/end target is already exempt from `SEGMENT_ON_BORDER`). No new solver code expected — orthogonal H/V routing already exists.
- **Verify multi-port ordering on `guardrail.bottom` (`t = 0.2` vs `t = 0.8`):** Guardrail (`-90°`) sits directly above Execute Task (`-90°`) and to the upper-right of Validate (`~198°`). Pass 4 orders shared-face slots by the **opposite endpoint's cross-axis coordinate**, so the **left** slot (`t = 0.2`, x ≈ 259.5) must be assigned to **Validate** (target x ≈ 139) and the **right** slot (`t = 0.8`, x ≈ 361) to **Execute Task** (target x ≈ 310). Confirm (a) the two callouts do **not** cross each other (`PATH_CROSSING` empty), and (b) `path_guardrail_to_execute` is a clean straight / 1-bend vertical drop (guardrail and Execute share `x = 310.25`). If ordering inverts, fix it by tuning the start-slot spread / satellite `angleDeg` — not by pinning ports.

#### 3. Tests (`packages/compiler/__tests__/ring.macro.test.ts`, `packages/solver/__tests__/`, `examples/__tests__/`) | status: DONE
- Satellite connectors default to `curveType: "orthogonal"` with solver-resolved ports `start = bottom`, `end = top`; `warnings: []`; deterministic byte-identical re-runs.
- Multi-port ordering: assert `path_guardrail_to_validate`'s start `x` `<` `path_guardrail_to_execute`'s start `x` (left slot → Validate, right slot → Execute) and that the two satellite callouts do not cross (`PATH_CROSSING` empty).
- Precedence tests for `curveType` + `startPort` / `endPort` across macro < satellite < attachment.
- `satelliteCurveType: "arc"` still compiles/solves warning-free (proves the selectable path).
- **Golden:** regenerate `examples/self-improving-loop.*`; `examples/auth-sequence.*` and `examples/live-test.*` remain byte-identical (non-polar).

#### 4. Skill Docs (`skills/universal-diagram/`) | status: DONE
- `references/macros-catalog.md`: document `satelliteCurveType` + port overrides and the **auto facing-port** default.
- `references/udsg-spec.md`: note satellite connectors omit ports by default (solver resolves the facing cardinal); `"arc"` retains the polar outward port.
- `SKILL.md`: short note on standard orthogonal satellite callouts.
- Keep all reference doc headers at `v1.2.4`.

#### 5. Rebuild & Full Verification Gate | status: DONE
- Rebuild `packages/opencode-plugin/` and run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
- Confirm `examples/auth-sequence.*` / `examples/live-test.*` stay byte-identical and **only** `examples/self-improving-loop.*` changed.

### Verification (Iteration-2 & Iteration-3, executor) — Commit `f185df4`

- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **19 files / 154 tests** (baseline 18/144; +1 file `packages/solver/__tests__/polar-equal-gap.test.ts`, +10 tests), `npm run test:schema` **14 tests** (baseline 13; +1 `spacingMode` enum case), `npm run test:golden` **3 fixtures**.
- **Golden byte-parity:** `examples/auth-sequence.*` and `examples/live-test.*` remain **byte-identical** (`.udsg.json` / `.svg` / `.png`) — never regenerated. **Only** `examples/self-improving-loop.{udsg.json,svg,png}` changed: regenerated from the `ring` macro with `spacingMode: "equal-gap"` and orthogonal satellite callouts, `warnings: []`, visually verified (even ring rhythm, standard H/V dashed callouts, no overlaps/clipping).
- **Iteration-2 equal-gap:** the five **rendered connector arc spans** in `self-improving-loop` now measure `35.46 / 35.46 / 35.45 / 35.46 / 35.46°` (was `27.7 / 45.5 / 14.2 / 45.5 / 27.7°` before, then `27.0 / 40.2 / 25.1 / 46.7 / 27.1°` with the plan's AABB proxy). The `polar-equal-gap` suite measures rendered arc spans directly and asserts `spread ≤ 0.5°` across varying card widths (`110–200px`); the `"equal-angle"` control stays uneven (`spread > 1°`); deterministic byte-identical re-runs; single-member guard and partial-sweep cases pass. `"equal-angle"` (default) output is unchanged.
- **Iteration-3 satellites:** satellite connectors default to `curveType: "orthogonal"` with omitted ports and solve `startPort: "bottom"` / `endPort: "top"`; shared `guardrail.bottom` fan-out puts the **left** slot (`t = 0.2`, x ≈ 255) on Validate and the **right** slot (`t = 0.8`, x ≈ 357) on Execute with **zero** `PATH_CROSSING`; precedence (attachment > satellite > macro) verified; `satelliteCurveType: "arc"` still compiles and solves warning-free. No solver detector exemptions were added.
- **Determinism:** equal-gap solves, the `ring` macro cases, and the golden render re-run byte-identically (`JSON.stringify` / `Buffer.compare`).
- **Sanity baseline:** the pre-implementation gate also passed (18 files / 144 tests, 13 schema, 3 golden), confirming no pre-existing breakage was masked.

---

### Iteration-4 Implementation Plan — Satellite Callout Crossing Avoidance (`mlops-delivery-loop` stress diagram) | status: DONE

> **Why:** the `ring` macro can attach a satellite to **non-adjacent** stages, and when the satellite sits on the opposite side of the ring the orthogonal callout used to cut straight through the ring and cross a ring `arc` (`PATH_CROSSING`), or — with two callouts on the same target face — self-overlap (`PATH_COLLINEAR_OVERLAP`). The Port/Slot retry route is exhausted (no port combination is crossing-free), so the fix is routing-level. Ships under Milestone-14 / `v1.2.4` (no version bump).

#### 1. Solver — avoid already-routed connectors for satellite callouts (`packages/solver/pass4-routing.ts`) | status: DONE
- **Route callouts last (stable partition):** in `runPass4Routing`, reorder `orderedPaths` so `semanticRole === "connector.async"` paths are routed **after** every non-async path (ring arcs, flow connectors). Non-async paths keep their topological order; async paths do not depend on routed paths, so their standalone routes are unchanged except where the new avoidance applies.
- **Connector keep-out obstacles:** for an orthogonal `connector.async` path, append thin AABB boxes around every already-routed connector segment (`routedPathSegmentObstacles`, padded by `space.xs`) to its obstacle set, so the H/V A* routes around the ring arcs and any earlier callout instead of crossing them.
- **Reversal-spike cleanup:** add `removeReversalSpikes` (applied after `dedupeConsecutivePoints`) that drops collinear **reversal** spikes (`A → B → C` where `C` lies back between `A` and `B`) which obstacle detours can introduce and which would otherwise register as `PATH_COLLINEAR_OVERLAP` self-overlaps. Genuine straight runs are preserved.
- **No detector exemption:** the `PATH_CROSSING` / `PATH_COLLINEAR_OVERLAP` detectors are untouched — the routing itself is made clean.

#### 2. Stress Example & Golden (`examples/mlops-delivery-loop.macro.json`) | status: DONE
- New **6-stage, counter-clockwise, explicit `ringRadius: 250`** MLOps loop (`ingest → train → eval → deploy → monitor → rollback`) with two satellites on `ringRadius: 380` — `Human-in-the-Loop Review` (attached to the non-adjacent `eval` + `deploy`) and `Security & Compliance Scan` (attached to `deploy`). Previously this emitted `PATH_CROSSING` **and** `PATH_COLLINEAR_OVERLAP`.
- Committed golden `examples/mlops-delivery-loop.{udsg.json,svg,png}` rendered with `warnings: []` and visually verified (callouts wrap around the ring exterior instead of crossing it).

#### 3. Tests (`packages/compiler/__tests__/ring.macro.test.ts`, `examples/__tests__/golden.test.ts`) | status: DONE
- `ring.macro.test.ts`: a `rule`-level regression asserting the non-adjacent-satellite MLOps scene solves with `warnings: []`, **zero** `PATH_CROSSING`, and byte-identical determinism across repeated solves.
- `examples/__tests__/golden.test.ts`: a fourth golden block compiling/solving/rendering `mlops-delivery-loop` byte-identically, asserting `warnings: []`.

#### Verification (executor) — Commit `ac39e7e`:
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **19 files / 160 tests**, `npm run test:schema` **14 tests**, `npm run test:golden` **4 fixtures**.
- **No regressions:** `examples/auth-sequence.*`, `examples/live-test.*`, and `examples/self-improving-loop.*` remain **byte-identical** (the ordering partition, keep-out obstacles, and spike cleanup do not alter any previously clean route). The two exhaustively-verified clean-route cases (5-node CCW editorial loop, 9-stage tight pipeline) still solve clean; a port brute-force confirmed **no** port-only fix exists, justifying the routing change.
- **Honest scope note:** the routing-level avoidance works for the committed MLOps scene (1 and 2 satellites). Because a satellite placed diametrically opposite its targets must travel around the ring, such callouts are longer than a same-side satellite; placing a satellite near its target stages yields shorter, tidier callouts.

---

## Milestone-15 — `v1.2.5` Shared-Trunk Orthogonal Bus Routing, `HierarchyConstraint` & Universal `tree` Macro | status: DONE

**Commit:** `932140a` (base §§1–7) · `c488f9d` (flush tier lanes) · `7c24491` (long arrow run) · `ba33ca9` (odd-fan-out middle-child centering) · `0b6892f` (skip-level `tier` override)

### Verification (executor)

- **Pre-verified findings re-confirmed** against the built `v1.2.4` packages (read-only probes): (1) `AlignConstraint` collapses every member to `entityIds[0]` (all three centers solved to the same `x`); (2) a 3-child explicit-port `bottom → top` fan-out routes with split per-path stems (`x = 178.6 / 203.5 / 228.5`) and per-path Z-jogs; (3) no committed golden contains a `connector.sync` multi-path **opposite-explicit-port** face (auth `path_msg_m2_self_validate` is `right → right`, `path_msg_m3_self_done` and the MLOps callouts are `connector.async`), so bus grouping cannot alter them; (4) same-group bus collinear overlaps are exactly `(0,0)` shared stems and `(1,1)` crossbars; (5) flush `zone.lane` bands sized to `maxMember + 2 × space.md` give `32px` clearance, while a per-edge depth `DistributeConstraint(gapToken: "space.xxl")` forces `≥48px` between tier bands — the tiered corridor contains the `48px` band gap between two lane dividers, and the widest-sub-corridor bisection lands `busCoord` in it.
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **22 files / 180 tests** (baseline 19/160), `npm run test:schema` **15 tests** (baseline 14), `npm run test:golden` **5 fixtures** (baseline 4).
- **Golden byte-parity:** `examples/auth-sequence.*`, `examples/live-test.*`, `examples/self-improving-loop.*`, and `examples/mlops-delivery-loop.*` remain **byte-identical** — never regenerated. `examples/org-chart.{macro.json,udsg.json,svg,png}` is the **newly committed** 5th golden, rendered from the `tree` macro with `warnings: []` and visually verified (three **flush** `zone.lane` tier bands sharing borders, with margin badges; unified fan-out trunks with a single stem + crossbar per parent; branch-colored connectors; no overlaps/clipping; no title/footer chrome).
- **Follow-up (odd-fan-out centering):** `evaluateFieldHierarchies` now centers an **odd**-child parent directly over its middle child (`children[floor(k / 2)]`) — so its center connector is a straight 2-point run with zero horizontal jog — while **even**-child parents keep the children block midpoint. The subtree envelope is tracked asymmetrically (`leftSpan` / `rightSpan`) so an asymmetric wide parent never overlaps an adjacent sibling subtree. `examples/org-chart.*` was regenerated (CEO now centers over VP Product; `path_ceo_to_vp_prod` is a straight vertical); the other **4** goldens stay byte-identical. New regression tests cover a `1 → 3` asymmetric odd fan-out (`110px` vs. `210px` outer children) and a wide-parent envelope in both the `tree` macro and solver suites.
- **Follow-up (skip-level `tier` override):** the `tree` macro gained an optional per-node `tier` (0-based band index `>=` the node's natural tree depth) so a node can sit on a deeper tier band while its connector still targets its real parent (skip-level reports). Invalid values (non-integer or `<` tree depth) are rejected. Docs updated in `references/macros-catalog.md` / `references/udsg-recipes.md`.
- **Determinism:** hierarchy solves, bus routes, the `tree` macro, and the golden render re-run byte-identically (`JSON.stringify` / `Buffer.compare`).
- **Follow-up (flush tier lanes + arrow run):** the `tree` macro's tier bands now stack **flush** (shared borders) via a `space.none` depth `DistributeConstraint`; the inter-tier clearance is carried by the `space.lg` lane inner padding (`2 × 24 = 48px`), and the bus-eligibility gate compares the `1e-2`-rounded forward clearance so the exact-48 shared-border case stays eligible. **Deviation from §3's "ties toward the child side":** equal-width sub-corridors now tie toward the **parent** side, so the end segment (the arrow run into the target) stays long instead of collapsing to a quarter of the corridor — the org-chart's `36 / 12` split becomes `12 / 36`. Both `TB` and `LR` variants solve with `warnings: []` and unified trunks.
- **Note (test triage):** the pre-existing `geometry-routing-determinism` "multi-port face slots" fixture was made bus-ineligible (auto start ports) so it keeps exercising the legacy `[0.2, 0.8]` spreading; its explicit-port sibling test (auto end ports) is unchanged and still covers explicit face locking. No golden or detector was weakened.

### Scope (`packages/schema/`, `packages/compiler/`, `packages/solver/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `examples/`, `packages/opencode-plugin/`, workspace manifests, and `PLAN.md`)

**Why:** Multi-child fan-outs in org charts and decision trees currently route every parent→child connector independently — Pass 4's multi-port slot spreading splits the shared stem into parallel vertical segments with a visible gap at the T-junction, and a naive corridor midpoint can straddle `zone.lane` divider hairlines in tiered hierarchies. Separately, `AlignConstraint` anchors every member to `entityIds[0]` and cannot center a parent over its children, so no existing declarative primitive can compose balanced hierarchies. Milestone-15 adds (a) a new `HierarchyConstraint` with deterministic bottom-up subtree-span layout (parent-over-children centering + sibling packing), (b) shared-trunk orthogonal bus routing with hairline-aware crossbar placement and a `PATH_COLLINEAR_OVERLAP` shared-trunk exemption, and (c) a first-class `tree` macro built on both. Ships as one unified `v1.2.5` milestone.

### Pre-Verified Findings (read-only probes against the built `v1.2.4` packages; the executor must re-confirm each)

1. **`AlignConstraint` cannot express parent-over-children centering.** `evaluateFieldAlignments` (`packages/solver/pass2-fields.ts:317-378`) snaps every member — including `entityIds[0]` — to `entityIds[0]`'s anchor. Empirically, `AlignConstraint { entityIds: ["r_parent","r_c1","r_c2"], axis: "x", mode: "center" }` solved all three centers to the same x (`83.9`), and `["r_c1","r_parent","r_c2"]` gave the identical collapse. Hence the new `HierarchyConstraint` (§1–§2).
2. **Current fan-out geometry confirms the problem.** A 3-child explicit-port flowchart fan-out (`bottom → top`) routes with per-path stems at `x = 180.1 / 205.1 / 230.0` and per-path Z-jogs — exactly the split-stem T-junction the bus unifies.
3. **Golden safety.** None of the 4 committed goldens contains a multi-path **explicit-port** face, so bus routing (explicit-start-port + `connector.sync` only) cannot alter them. The only multi-orthogonal-path start regions in goldens are `connector.async` satellite callouts with **auto** ports, which must stay outside bus grouping because M14's crossing-free satellite routing depends on the existing `t = 0.2/0.8` spreading.
4. **Exemption indices are complete.** For same-group bus pairs the only possible collinear overlaps are `(0,0)` shared trunk stems and `(1,1)` crossbars; everything else is perpendicular or meets at a shared endpoint (already excluded from `PATH_CROSSING`), so the `(0,0)/(1,1)` exemption with everything else strict is sufficient.
5. **Tier corridor math.** Flush `zone.lane` bands size to `maxMember + 2 × space.md` (`pass2-fields.ts:1006-1119`), giving ≥32px parent.bottom→child.top clearance — below the 48px bus threshold. A per-edge depth-axis `DistributeConstraint { entityIds: [parent, child], gapToken: "space.xxl" }` maps to track DAG nodes in Subcase B (`pass2-fields.ts:1224-1313`) and forces ≥48px between tier bands, so the `tree` macro emits them in both tiers and no-tiers modes.
6. **Reusable machinery.** `collectLaneDividers` (`pass4-routing.ts:2255`) already dedupes coincident flush boundaries; `collectObstaclesForPath` (`:799-858`) implements own-target/strict-field/permeable exclusions; excluding bus members from `computeMultiPortFaceSlots` (`:626-764`) yields the `t = 0.5` default via `resolveEndpointPointAndPort` (`:488-508`); connector strokes are opaque solid in all 4 themes so overlapping trunk strokes render identically; `entity.secondary` carries full glyph text properties for margin badges.

### Implementation Plan

#### 1. `HierarchyConstraint` — Schema & Referential Integrity (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`, `packages/compiler/patch-engine.ts`) | status: DONE

- **Types (`udsg.types.ts`):** add `HierarchyConstraint` (`id?: ConstraintID` — optional, does not participate in `derived` Region source references; `type: "hierarchy"`; `parentId: EntityID`; `childIds: EntityID[]`; `axis: "x" | "y"`; `gapToken: string`) and add it to the `SpatialConstraint` union.
- **Schema (`udsg.schema.json`):** mirror 1:1 as a new `SpatialConstraint.oneOf` branch — `required: ["type", "parentId", "childIds", "axis", "gapToken"]`, `additionalProperties: false`, optional `id` (`#/$defs/EntityID`), `childIds` `minItems: 1`, `axis` enum, `gapToken` `minLength: 1`.
- **Referential integrity (`patch-engine.ts`, constraint switch ~line 335):** new `case "hierarchy"` — `parentId` must exist in `entities.regions`; every `childIds[i]` must exist in `entities.regions`; reject `parentId ∈ childIds` and duplicate `childIds` entries with actionable `location`/`reason` diagnostics (mirror the `align`/`offset` style).
- Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"` (purely additive).

#### 2. Bottom-Up Hierarchy Layout (`packages/solver/pass2-fields.ts`) | status: DONE

- **New private evaluator `evaluateFieldHierarchies(hierarchies, regionBounds, intervalLockedAxes, skipRegionIds, startOrigin)`** called in `solveTrackField` immediately before `evaluateFieldAlignments` (~line 1400, before `wrapFreeGroupContainers`) and in `solveCartesianField` immediately before its `evaluateFieldAlignments` call (~line 1619); in the cartesian solver also add every hierarchy member region to `constrainedIds` so the free grid-pack never repositions them. `startOrigin = fieldPad + (axis === "x" ? xStartGutter : yStartGutter)` in `solveTrackField` (the cartesian solver has no gutter machinery — pass `fieldPad` there).
- **Graph build (per field):** collect constraints whose `parentId` resolves to a region of this field, in array order; build `childrenOf` (first parent wins on duplicate child claims); roots = parents never appearing as a child, sorted by `parentId` ASC; guard cycles with a visited set (back edges ignored deterministically; cyclic nodes keep their track/distribute position).
- **No-op guards (mirror the AlignConstraint guardrails):** skip a constraint when the parent or any direct child is missing from `regionBounds`, in `skipRegionIds` (non-free contained), in a different field, or interval-locked on `axis` (Guardrail #2).
- **Recursive subtree-span layout** (per root; forests pack roots left-to-right with the preceding root's `gapToken` as the gap):

  ```
  layout(node, left) -> extent:
    if leaf/visited: center(node, axis) = left + span(node)/2; return span(node)
    gap = resolveNumericToken(node.constraint.gapToken, 24)
    childrenTotal = Σ extent(childᵢ) + gap × (k − 1)
    extent = max(span(node), childrenTotal)        // wide parents never overlap adjacent subtrees
    childLeft = left + (extent − childrenTotal)/2  // children block centered in the extent
    for childᵢ: layout(childᵢ, childLeft); childLeft += extent(childᵢ) + gap
    center(node, axis) = left + extent/2           // parent centered over the children block
    return extent
  ```

  `span(n)` = box width (`axis: "x"`) / height (`axis: "y"`); `center()` moves only the `axis` coordinate (the cross-axis stays owned by tier tracks). Post-order guarantees children are final before the parent moves; the parent and children block always share one center, and `extent = max(span, childrenTotal)` guarantees sibling subtrees cannot overlap.
- **Determinism:** pure arithmetic over solved boxes + resolved tokens; fixed iteration orders (constraint array order, roots id-sorted, `childIds` order preserved); no randomness; no mutation of `pathAxialCoords`/glyph bounds; byte-identical repeated solves. Fields without hierarchy constraints are unchanged.

#### 3. Shared-Trunk Orthogonal Bus Routing (`packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`) | status: DONE

- **Fan-out group detection (pre-routing, per `fieldId`; new `computeSharedTrunkGroups` helper called from `runPass4Routing` before `computeMultiPortFaceSlots`):** group `orthogonal` `connector.sync` paths sharing the exact same `(resolvedStartRegionId, explicit startPort)` where **all** of:
  - `path.start.port` is an explicit cardinal face (`top|bottom|left|right`) and every sibling's `path.end.port` is the explicit opposite face;
  - group size ≥ 2;
  - **bus owns the face:** no other orthogonal path in the field (any role) resolves to that same `(regionId, port)` face as a start *or* end attachment (via the existing preliminary `resolveEndpointPointAndPort` hints);
  - no sibling has authored `waypoints[]`, an explicit `start.t`, a `Path`-anchored `AnchorConstraint` (`targetId === path.id`), or a Pass-2 `pathAxialCoords` lock;
  - every target region lies at least `MIN_CONNECTOR_SEGMENT_PX` (48px, imported from `./diagnostics.js` — no runtime cycle: diagnostics imports Pass 4 types only) strictly forward of the start face along the port normal (e.g. `child.top >= parent.bottom + 48` for `"bottom"`).
  Groups keyed `(fieldId, startRegionId, startPort)`; members sorted by `(oppositeCrossCoord, path.id)`. **Plain auto-port flowcharts (no explicit `fromPort`/`toPort`) never qualify** — existing macros/goldens are unaffected; document this.
- **Trunk, crossbar & `busCoord`:** `trunkStart` = the `t = 0.5` polygon-intersected point on `startPort`; `childEnd` = each child's resolved entry point; `childTurn = (childEnd.x, busCoord)` so drops stay strictly vertical even if end-slot assignment moves `childEnd`. Corridor = `[parentEdge, minChildEdge]` along the port normal. Collect dividers via `collectLaneDividers` filtered to the same `fieldId`, perpendicular orientation, coordinates strictly inside the corridor, and a span covering the crossbar/trunk cross-range; partition the corridor at every distinct divider and **bisect the widest sub-corridor** (ties toward the child side); no dividers → bisect the full corridor. (Generalizes the 0/1-divider rule: tiered trees with the 48px band gap legitimately produce **two** dividers, and the plain corridor midpoint can coincide with one when tier slacks are asymmetric — bisecting the widest sub-corridor never lands on a hairline.)
- **Obstacle validation before slot assignment (fallback = re-spread):** for each candidate group, build per-member `collectObstaclesForPath(...)` sets (same exclusions as per-edge routing) and reject the group if the shared stem (checked against every member's set) or any member's crossbar/drop intersects an inflated (`space.xs`) obstacle AABB. Validation runs **before** `computeMultiPortFaceSlots`, so rejected groups simply re-enter the existing `t ∈ [0.2, 0.8]` spreading (per-edge stems restored, no collinear overlap); validated groups' start candidates are excluded (new optional `excludedBusStartPathIds` parameter on `computeMultiPortFaceSlots`) so their `t = 0.5` default applies.
- **Emission:** bypass `routeOrthogonalPath` for validated groups; emit `[trunkStart, trunkSplit, childTurn, childEnd]` (3-bend) or the 2-point `[trunkStart, childEnd]` shortcut when `|childEnd.cross − trunkStart.cross| ≤ 0.5px`; `trunkSplit = (trunkStart.x, busCoord)`; `curveGeometry = { kind: "polyline" }`. The shared `[trunkStart, trunkSplit]` stem is byte-identical across siblings (continuous T-junction); the standard `dedupeConsecutivePoints`/`removeReversalSpikes` hygiene is a no-op on these polylines so segment indices stay `0/1/2`.
- **`Pass4State.sharedTrunkGroups: Map<EntityID, string>`** (pathId → group key) recording only **emitted** bus paths; returned from `runPass4Routing`.
- **`PATH_COLLINEAR_OVERLAP` exemption (`diagnostics.ts`):** in `detectPathCollinearOverlap`, skip a segment pair when both paths share the same `sharedTrunkGroups` group and `(a.index === 0 && b.index === 0) || (a.index === 1 && b.index === 1)`. `PATH_CROSSING`, `SEGMENT_ON_BORDER`, `SHORT_SEGMENT`, and cross-group collinear overlaps stay strict.

#### 4. `tree` Macro — Universal Hierarchy & Org-Chart Composer (`packages/compiler/macros/tree.macro.ts`, `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`) | status: DONE

- **Input (`TreeMacroInput`):**

  ```jsonc
  {
    "macro": "tree",
    "themeId": "blueprint-light",
    "orientation": "TB",              // "TB" | "LR", default "TB"
    "gapToken": "space.xxl",          // optional sibling-subtree gap (default "space.xxl")
    "tiers": [                        // optional; exactly one entry per depth level
      { "id": "exec", "label": "Executive", "size": "auto" },
      { "id": "directors", "label": "Directors" },
      { "id": "leads", "label": "Squad Leads" }
    ],
    "root": {
      "id": "ceo",
      "label": "CEO",
      "subtitle": "Chief Executive Officer",
      "semanticRole": "entity.accent",
      "branchSemanticRole": "entity.primary",
      "branchTokenOverrides": { "stroke": "{primitives.color.blue.500}" },
      "children": [
        {
          "id": "vp_eng",
          "label": "VP Engineering",
          "branchTokenOverrides": { "stroke": "{primitives.color.blue.500}" },
          "children": [
            { "id": "core_lead", "label": "Core Engine Lead" },
            { "id": "ds_lead", "label": "Design Systems Lead" }
          ]
        },
        {
          "id": "vp_prod",
          "label": "VP Product",
          "branchTokenOverrides": { "stroke": "{primitives.color.violet.500}" },
          "children": [
            { "id": "growth_pm", "label": "Growth PM" },
            { "id": "ent_pm", "label": "Enterprise PM" }
          ]
        }
      ]
    }
  }
  ```

- **Branch style inheritance (deterministic):** each node's *effective* branch style = own declared `branchSemanticRole`/`branchTokenOverrides` merged over the inherited parent style. It is applied to (a) every **descendant** node region — semanticRole fallback `node.semanticRole ?? inherited.branchSemanticRole ?? "entity.primary"`, tokenOverrides `{ ...inherited.branchTokenOverrides, ...node.tokenOverrides }`, where `inherited` is the *parent node's effective style* — and (b) the node's **outgoing branch paths** (each edge is styled by its parent node's effective style; paths keep `semanticRole: "connector.sync"`). A node's own region uses node-level style plus the *inherited* (parent) branch style — not its own declaration.
- **Layout wiring (`orientation` sets `field_tree.direction`; mirror all axes for `"LR"`):**
  - Node regions `reg_node_<id>` (rectangle, zIndex 10) each get a `TrackConstraint` (`alignInTrack: "center"`) onto their depth track.
  - With `tiers[]`: one `zone.lane` region per tier (`reg_tier_<id>`, zIndex 1) + `TrackConstraint alignInTrack: "stretch"` + margin badge `glyph_tier_<id>` when `label` is provided (`entity.secondary`, `AnchorConstraint { position: "left" (TB) / "top" (LR) }`, using the existing `xStartGutter`/`yStartGutter` reservation); `tiers[].size` (`number | "auto"`, default `"auto"`) forwards onto the tier `TrackDefinition`. Without `tiers[]`: no tracks/lanes/badges — depths are placed by the per-edge distribute chains alone.
  - **One depth-axis `DistributeConstraint` per parent→child edge** (`cst_distribute_depth_<parent>_<child>`, `entityIds: [reg_node_parent, reg_node_child]`, `monotonic: true`, `gapToken: "space.xxl"`) — guarantees ≥48px inter-tier corridor clearance in both modes (tiers: Subcase-B track DAG gap; no-tiers: Subcase-A longest-path gap), keeping bus grouping eligible and `SHORT_SEGMENT` clean.
  - **One `HierarchyConstraint` per internal node** (`cst_hierarchy_<parentId>`, `parentId: reg_node_<parent>`, `childIds: [reg_node_<child>…]` in input order, `axis: "x" (TB) / "y" (LR)`, `gapToken: input.gapToken ?? "space.xxl"`) — owns sibling packing/centering (§2).
- **Connectors:** `path_<parent>_to_<child>`, `connector.sync`, `curveType: "orthogonal"`, explicit `start.port: "bottom"` / `end.port: "top"` (`"right"`/`"left"` for LR), `startMarker: "none"`, `endMarker: "arrow_filled"`, branch `tokenOverrides` — every multi-child parent automatically triggers §3.
- **Node content:** `glyph_node_<id>` (`glyph.label.node`, center) plus optional `subtitle` → `glyph_sub_<id>`, wrapped in `cst_contain_node_<id>` (`stack_v`, `align: "center"`, `paddingToken: "space.md"`, `gapToken: "space.xs"`).
- **Validation & deterministic IDs:** root required; duplicate node ids throw; `orientation ∈ {TB, LR}`; `tiers` (when present) must provide exactly one entry per depth level (`maxDepth + 1`) with unique ids and `size` number|`"auto"`; errors prefixed `[UDSG TreeMacro]`. IDs: `field_tree`, `track_tier_<tierId>`, `reg_tier_<tierId>`, `glyph_tier_<tierId>`, `reg_node_<id>`, `glyph_node_<id>`, `glyph_sub_<id>`, `path_<parent>_to_<child>`, `cst_*` as above; `meta: { sourceMacro: "tree", … }` throughout. Wire `"tree"` into `MacroInput`, `isMacroInput`, `compileMacro`, and `packages/compiler/index.ts`.

#### 5. Skill Docs & Recipes (`skills/universal-diagram/`) | status: DONE

- `references/macros-catalog.md` (`v1.2.5`): document the `tree` macro schema (`orientation`, `gapToken`, `tiers[].size`, `branchSemanticRole`/`branchTokenOverrides`, `subtitle`), generated IDs, and the shared-trunk bus behavior.
- `references/udsg-spec.md` (`v1.2.5`): document `HierarchyConstraint` (bottom-up subtree spans, centering + packing, guardrails) and shared-trunk bus routing (face ownership, `busCoord` sub-corridor bisection, 48px threshold, fallback re-spread, the `(0,0)/(1,1)` `PATH_COLLINEAR_OVERLAP` exemption, and the explicit note that plain auto-port flowcharts are unaffected).
- `references/udsg-recipes.md` (`v1.2.5`): add the hierarchical org-chart & decision-tree recipe leading with `"macro": "tree"`.
- `SKILL.md` (`v1.2.5`): add `"tree"` to `### Stage 1` (structured hierarchies) and `### Stage 2` Step 1; short note on unified fan-out trunks.
- `references/semantic-roles.md`: version header bump `v1.2.4` → `v1.2.5`.

#### 6. Tests & `org-chart` Demo (`packages/schema/__tests__/`, `packages/solver/__tests__/`, `packages/compiler/__tests__/`, `packages/renderer/__tests__/`, `examples/`) | status: DONE

- **Schema tests (`packages/schema/__tests__/udsg.schema.test.ts`):** valid `hierarchy` constraint accepted; rejected: missing `gapToken`, empty `childIds`, unknown `type`, `additionalProperties` violation.
- **Hierarchy solver tests (`packages/solver/__tests__/hierarchy-layout.test.ts`):** bottom-up centering (parent center == children subtree-span midpoint); wide-parent packing (a parent wider than its children span never overlaps the adjacent sibling subtree); single-child chains; LR (`axis: "y"`); cycle guard; interval-locked/skip no-op; byte-identical repeated solves.
- **Bus routing tests (`packages/solver/__tests__/bus-routing.test.ts`):**
  1. 1-to-3 `"TB"` fan-out without lanes: all 3 paths share identical `[p0, p1]` trunk coordinates at `parent.bottom` (`t = 0.5`), crossbar sits at `(parent.bottom + minChildTop) / 2`, `warnings: []`.
  2. 1-to-2 `"TB"` fan-out across one `zone.lane` divider: crossbar bisects the larger sub-corridor; **symmetric-slack variant** (equal rooms → tie toward the child side); zero `SEGMENT_ON_BORDER` / `PATH_COLLINEAR_OVERLAP`.
  3. `"LR"` fan-out across a vertical `zone.lane` divider: `busX` bisects `(x_lane, minChildLeft)`.
  4. **Multi-divider corridor** (two `zone.lane` hairlines): crossbar bisects the widest sub-corridor (typically the band gap) and clears both hairlines.
  5. Obstructed stem/crossbar/drop → **fallback re-spread**: start slots return to the `[0.2, 0.8]` spread (distinct start x), no collinear overlap.
  6. **Mixed-face**: bus children plus an extra orthogonal path on the same face → group ineligible, all paths spread normally.
  7. **Explicit `start.t`** sibling → group ineligible; forward distance `< 48px` → group ineligible.
  8. Exemption scoping: same-group `(0,0)/(1,1)` overlaps suppressed; non-bus / cross-group collinear overlaps still emit `PATH_COLLINEAR_OVERLAP`.
- **`tree` macro tests (`packages/compiler/__tests__/tree.macro.test.ts`):** compile a 3-tier org chart (`Executive`/`Directors`/`Squad Leads`) with subtree `branchTokenOverrides`; assert parent centers align with children subtree-span midpoints; a deliberately wide parent label does not overlap adjacent subtrees (`REGION_OVERLAP` empty); tier badges sit in the margin without overlapping nodes; inter-tier corridors `>= 48px`; T-junction trunks unified (shared `[p0, p1]`); `warnings: []`; byte-identical repeated solves; `tiers` depth-mismatch throws. Add an `orientation: "LR"` variant (vertical trunks unified, vertical lane bisection) and a single-child-chain branch (parent with exactly one child → non-bus route stays `warnings: []`; if the stub-48 run coincides with a tier hairline, adjust the routing/stub choice — never weaken `SEGMENT_ON_BORDER`).
- **`packages/renderer/__tests__/skill-recipes.test.ts`:** add the `expect(recipesMd).toContain('"macro": "tree"')` assertion; the new recipe block is automatically validated warning-free by the existing loop.
- **New `examples/org-chart.{macro.json,udsg.json,svg,png}` & 5th golden block (`examples/__tests__/golden.test.ts`):** generate from the `tree` macro, verify `warnings: []`, visually inspect the PNG for continuous T-junctions and clean lane clearance, and keep the existing 4 goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`) strictly byte-identical.

#### 7. Release Version Bump (`1.2.4` → `1.2.5`) & Standalone Plugin Re-bundle | status: DONE

- Bump `1.2.4` → `1.2.5` across root `package.json`, `package-lock.json` (workspace entries only), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`. Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Rebuild `packages/opencode-plugin/` (`npm run build` re-bundles `dist/mcp-server.js` / `dist/cli.js` and re-copies `fonts/` + `skills/universal-diagram/`), run the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (`npm run test:golden` now covers **five** fixtures), then mark Milestone-15 and all status markers `DONE` in `PLAN.md` with the commit hash and record the verification results. Never weaken goldens to pass.

---

## UML Family Expansion — Roadmap Overview (Milestones 16–20) | status: DONE

**Commit:** `5c60dcf`

**Scope:** expand UDSG beyond the existing `sequence` macro to cleanly compile all standard UML diagram families — **structural** (Class, Component, Deployment, Package, Object, Composite Structure, Profile) via one `structure` umbrella macro plus Tier-2 primitives, and **behavioral** (Use Case, Activity, State Machine, Communication, Interaction Overview, Timing) via dedicated macros plus `sequence` combined fragments. Planning basis: a read-only capability audit and composition probes against the built `v1.2.5` packages (probe evidence is inline in each milestone's Pre-Verified Findings).

> **Process:** all five milestones are inserted now (`status: PLAN`, per-section `| status: TODO`); M17–M20 each carry a mandatory re-verify gate against the built prior milestone; completion bookkeeping (commit hashes, exact gate counts, justified deviations) is appended by the executing session.

### Confirmed Decisions (do not re-litigate)

1. **Macro strategy — umbrella macros, named per UML superfamily:** one new **`structure`** macro compiles the UML **structure** families (`class | interface | enum | object | stereotype | metaclass | package | component | node | artifact | part` node kinds + relationship presets; `class` remains the default kind and the skill routing alias for “class diagram”). Behavioral families keep UML-family-named macros: dedicated new `usecase`, `activity`, `state`, `communication`, `timing`; the existing `sequence` macro gains combined-fragment support; Interaction Overview composes from the `activity` macro's `ref` frame nodes (no separate macro).
2. **Priority order — value-first:** Tier-2 primitives (M16) → sequence fragments (M17) → `structure` (M18) → `usecase` + `activity` + `state` (M19) → `communication` + `timing` + interaction overview (M20).
3. **Tier-2 scope:** core four (hollow relationship markers; `mount` border-attachment constraint; `IntervalConstraint` span generalization (`paddingToken` + `spanMode`); grouping-zone label transparency) **plus** polish (`zone.frame` theme role in all 4 themes; `person` stick-figure icon; Object name underline) **plus** folded-corner notes (new `folded_corner` parametric shape).
4. **Milestones:** five, one version bump each — `v1.3.0`, `v1.3.1`, `v1.3.2`, `v1.3.3`, `v1.3.4`.
5. **Verification cadence:** one **new** golden example per new macro (macro.json + udsg.json + svg + png + golden test block); existing goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`, `sequence-fragments.*` (M17), `class-model.*` (M18)) stay byte-identical; every skill recipe JSON block compiles/solves with `warnings: []`.

### Cross-Milestone Guardrails

- No UML-specific conditionals in `packages/solver/` or `packages/renderer/`; new enum values/shapes/constraints are named geometrically (`triangle_hollow`, `folded_corner`, `mount` — never `uml_*`, `class_*`).
- **Macro naming policy:** one `structure` umbrella compiles all UML structure families (`class` = default node kind + skill routing alias); behavioral families keep UML-family-named macros (`sequence` extended with fragments, `usecase`, `activity`, `state`, `communication`, `timing`); no `uml_*` macro prefixes.
- `UniversalDiagramSceneGraph.version` stays `"1.0.0"` (all additions additive).
- Schema mirrors 1:1 (`udsg.types.ts` ↔ `udsg.schema.json`; `allOf`/`oneOf` conventions); every new reference joins `assertReferentialIntegrity` (`packages/compiler/patch-engine.ts`).
- No new `LayoutWarningCode`s in this expansion; diagnostics changes are limited to the **general** grouping-zone label-transparency rule (M16 §4) and the **general** mount ancestry link (M16 §2) — never ad-hoc detector exemptions.
- Per milestone: `npm run build` before `npm test` (plugin bundle parity), then `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`; bump all version touchpoints (`AGENTS.md` §4); rebuild `packages/opencode-plugin/`.

---

## Milestone-16 — `v1.3.0` Tier-2 Primitives for UML Structure & Frames | status: DONE

**Commit:** `563d86d` (Plan refinement) · `8f2e993` / `2bd35a4` (Session 1 core frame/marker primitives) · `705f99f` (Session 2 `MountConstraint`) · `9cc1873` (Session 3 remaining `§5` polish, `§6` skill docs/recipes & `v1.3.0` release)

### Scope (`packages/schema/`, `packages/solver/`, `packages/renderer/`, `packages/tokens/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `packages/opencode-plugin/`, workspace manifests, and `PLAN.md`)

**Why:** the audit (read-only probes against built `v1.2.5` packages) found six enum-sized gaps that block clean UML structure/frame composition: missing hollow relationship markers, no declarative border-mounted connectable sub-regions (ports/pins/tabs), no padded/positional span mode for derived frames (`alt`/`opt`/`ref`), grouping zones that block edge labels (`LABEL_OVERLAP`) inside frames/groups, no folded-corner surface for notes, and no `person`/`zone.frame` assets.

### Pre-Verified Findings (read-only probes; executor must re-confirm each via `npm run test:golden`)

1. **Marker gap (source read):** `packages/renderer/svg-renderer.ts` `renderMarkerDef` implements only `arrow_filled`, `arrow_open` (open V), `diamond` (filled), `circle` (filled), `bar`; `MarkerType` (`packages/schema/udsg.types.ts`) matches. Hollow closed triangle/diamond/circle do not exist.
2. **Probe A — in-region divider composes today:** `linear` Path with same-Region endpoints (`start {targetIds:[reg], port:"left", t:0.4}` / `end {port:"right", t:0.4}`) solves to a straight chord (`[(32,92),(292,92)]`, length 260) with `warnings: []`.
3. **Probe B — flush stacks compose today:** two peer Regions with `DistributeConstraint(axis:"y", gapToken:"space.none")` solve edge-to-edge (`reg_name` y 32..72, `reg_attrs` y 72..132) with no `REGION_OVERLAP` (edge-touch intersection area is 0).
4. **Probe D — dual-axis derived spans compose today:** two `IntervalConstraint`s (one per axis) on a single `derived` Region yield a full 2-D span; evaluation order (intervals → offsets → hierarchy → align) makes it order-independent. `zone.overlap.frame` as `semanticRole` is unknown to the theme resolver (stderr fallback) — a real `zone.frame` role is needed.
5. **Probe E — frame composition trips two diagnostics:** an `alt` frame built from dual intervals solves geometrically, but frame edges coinciding with outer lifelines/messages emit `SEGMENT_ON_BORDER` (fix = span padding), and message labels inside the frame emit `LABEL_OVERLAP` because `collectLabelObstacles` (`packages/solver/pass4-routing.ts:2354`) only exempts `zone.lane` (and free wrappers/stretch bands).
6. **Border mount is not expressible today:** `evaluateFieldOffsets` runs **before** `evaluateFieldAlignments` (`packages/solver/pass2-fields.ts:1620` vs `:1647`) — an align+offset straddle loses its `dx`; a straddling child also trips `REGION_OVERLAP`. The architecture note (§7, line 167) explicitly anticipates a general Tier-2 attachment constraint here.
7. **Tokens ready:** `primitives.space.none = 0`, `primitives.border.width.hairline = 1` (1.25 in sketch-whiteboard), `primitives.radius.none = 0` exist in all four themes.

### Execution Split (3 Sessions — Stop Conditions for Executor Agents)

Implement Milestone-16 across **three self-contained sessions** (pick up the first session whose sections are still `status: TODO`). Every session must leave the repository green on `v1.2.5` (except Session 3, which ships `v1.3.0`) and stop cleanly without bleeding into later sessions:

1. **Session 1 — Core Frame/Marker Primitives (`§1`, `§3`, `§4`, plus `zone.frame` from `§5`):**
   - **Goal:** Implement hollow markers (`§1`), `IntervalConstraint` `paddingToken` + `spanMode` (`§3`), grouping-zone label transparency (`§4`), and the `zone.frame` role across all 4 theme JSONs + `packages/tokens/__tests__/themes.test.ts` (from `§5`), along with their schema/solver/renderer/token unit tests.
   - **Stop here (do NOT implement in Session 1):** `MountConstraint` (`§2`), `folded_corner` / glyph underline / `person` icon (rest of `§5`), `skills/universal-diagram/` docs & recipes (`§6`), or the `1.3.0` version bump (`§7`). Keep all versions at `v1.2.5`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (syncs `packages/opencode-plugin/` and confirms all 5 goldens remain byte-identical), update `§1`, `§3`, `§4` (and note `zone.frame` under `§5`) status in `PLAN.md`, and stop.

2. **Session 2 — Border-Mounted Sub-Regions (`§2` `MountConstraint`):**
   - **Goal:** Implement `MountConstraint` end-to-end (`packages/schema/`, `packages/compiler/patch-engine.ts`, all 4 field solvers + post-containment pass in `packages/solver/pass2-fields.ts`, `packages/solver/pass4-routing.ts` parent inflation exemption + `auto`-port biasing, `packages/solver/diagnostics.ts` `buildRegionAncestors`), plus full schema, integrity, and solver tests.
   - **Stop here (do NOT implement in Session 2):** `folded_corner` / glyph underline / `person` icon (`§5`), `skills/universal-diagram/` docs & recipes (`§6`), or the `1.3.0` version bump (`§7`). Keep all versions at `v1.2.5`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`, mark `§2` `status: DONE` in `PLAN.md`, and stop.

3. **Session 3 — Remaining Polish, Skill Docs/Recipes & `v1.3.0` Release (remaining `§5`, `§6`, `§7`):**
   - **Goal:** Implement `folded_corner` (`schema`, `flowchart.macro.ts`, `geometry.ts`, `pass1-measure.ts`, `pass4-routing.ts`, `svg-renderer.ts`), glyph `<line>` underline (`schema`, `svg-renderer.ts`), and `person` icon + `actor` alias (`icons.ts`) from `§5`; update all 5 `skills/universal-diagram/` docs + add the 3 `warnings: []` recipes in `udsg-recipes.md` (`§6`); visually verify PNG outputs of the new features/recipes; bump `1.2.5` → `1.3.0` across all manifests/tests and rebuild `packages/opencode-plugin/` (`§7`).
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (5 existing goldens byte-identical), mark `§5`–`§7` and Milestone-16 `status: DONE` with commit hash(es) and exact test counts.

### Verification (Session 1 executor)

**Commits:** `8f2e993` (pre-existing `mcp-server`/README `websearch` config-contract fix) · `2bd35a4` (Session 1 core frame/marker primitives)

- **Delivered:** §1 hollow relationship markers (`triangle_hollow` / `diamond_hollow` / `circle_hollow` — schema enums mirrored on `startMarker`/`endMarker`; `renderMarkerDef` cases with `fill="none"`, `pad = sw * 0.6` inset so strokes never clip, and both `start`/`end` orientations on `triangle_hollow`), §3 `IntervalConstraint` `paddingToken` + `spanMode` (`span` | `at-start` | `at-end` | `center`) in `packages/schema/` + `evaluateFieldIntervals`, §4 grouping-zone label transparency (`isGroupingZoneRegion` in `pass4-routing.ts`), and the `zone.frame` theme role from §5 across all 4 `packages/tokens/themes/*.json` (`CANONICAL_ROLES` 18 → 19).
- **Remaining `TODO` (unchanged):** §2 `MountConstraint`, the rest of §5 (`folded_corner` / glyph underline / `person` icon), §6 skill docs & recipes, and §7 the `1.3.0` bump. Milestone-16 heading stays `PLAN`; all package/CLI/MCP/skill versions stay `v1.2.5`.
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **23 files / 197 tests**, `npm run test:schema` **17 tests**, `npm run test:golden` **5 fixtures**.
- **Golden byte-parity:** all 5 committed `examples/` goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`) remain **byte-identical** — none regenerated.
- **Byte-parity / guardrail preservation:** `evaluateFieldIntervals` keeps the legacy span byte-for-byte when `paddingToken`/`spanMode` are omitted (`"span"` default; `startRefId === endRefId` still uses the `minSpan` fallback); `zone.frame` is an additive role and does not alter `zone.lane`/`zone.boundary`; the §4 rule only *adds* `zone.*` transparency to `collectLabelObstacles`, leaving `collectLaneDividers` / `isLaneLikeRegion` / `collectObstaclesForPath` unchanged. New tests: schema marker + interval-field acceptance/rejection, renderer hollow-marker `<defs>`, `interval-span.test.ts` (padded span, positional bands on both axes, order-independent 2-D span, golden activation-bar parity), grouping-zone label transparency, and dual-axis interval referential integrity.
- **Pre-existing, out-of-scope fix (user-approved):** the committed `opencode.json` `websearch` property (added in `c9045ad`, which had left `npm test` red before this session) is now reflected in `packages/mcp-server/__tests__/mcp-server.test.ts` (root subset schema allows `websearch`) and the README OpenCode snippet. No engine assertion or threshold was weakened.

### Verification (Session 2 executor)

**Commit:** `705f99f` (Session 2 `§2 MountConstraint`)

- **Delivered (§2):** `MountConstraint` end-to-end — schema `udsg.types.ts` + `udsg.schema.json` (`oneOf` branch: `required: ["type", "entityId", "parentRegionId", "position"]`, `additionalProperties: false`, optional `id` / `at` (`0..1`) / `offset`); referential integrity in `packages/compiler/patch-engine.ts` (pre-collected `ContainConstraint.childIds` for order-independent conflict rejection; `mount.entityId` *may* be a `ContainConstraint.parentRegionId`; rejects dangling IDs, `entityId === parentRegionId`, duplicate `mount.entityId`, `mount` cycles `A -> B -> A`, and mismatched `fieldId`s); Pass-2 `evaluateFieldMounts` (topologically sorted with cycle guard) wired into all 4 field solvers after `wrapFreeGroupContainers` (and after `zone.lane` stretch expansion in `solveTrackField`), with mounted entities excluded from the Dagre node set / cartesian free grid-pack / polar `layoutRegions`, transitive mounted-target resolution for Dagre edges (self-edges skipped), and a post-`positionContainedChildren` re-evaluation (`repositionContainedParentMounts`) for `stack_v`/`stack_h`/`grid` hosts that translates contained descendants; Pass-4 routing (`nonInflatedObstacleBounds` keeps the host Region's raw bounds so a 12–16px port's overhang clears the 10px inflation, and `resolveMountPortBias` biases `auto` ports toward `mount.position` / the inward opposite face); and the `mount` ancestry link in `diagnostics.ts` `buildRegionAncestors`.
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **24 files / 207 tests** (baseline 23/197; +1 file `packages/solver/__tests__/mount-constraint.test.ts`, +10 tests), `npm run test:schema` **18 tests** (baseline 17; +1 `MountConstraint` case), `npm run test:golden` **5 fixtures**.
- **Golden byte-parity:** all 5 committed `examples/` goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`) remain **byte-identical** — none regenerated (`git diff --stat -- examples/` empty).
- **Guardrail preservation:** scenes without `mount` constraints are unchanged (empty `fieldMounts`/`mountedEntityIds` are no-ops; the `containChildIds`/`mountParentOf` pre-collection only adds `mount`-specific checks; `buildRegionAncestors` only *adds* the declared straddle ancestry). No detector exemption was added — the port↔host overlap is exempt via the existing transitive-containment ancestry rule; a port overlapping an **unrelated** card still emits `REGION_OVERLAP` (covered by a regression test). The schema `oneOf` count assertion was updated 8 → 9 (additive branch), not weakened.
- **New tests:** `packages/solver/__tests__/mount-constraint.test.ts` (8 tests: right-edge port straddle + `REGION_OVERLAP` exemption, top-edge tab `at: 0.1`, additive `offset`, interval-locked axis preserved, port-to-port Dagre ranking + straight 2-point collinear fast-path into a 12×12 port, `stack_v`-contained parent re-evaluation, unrelated-card `REGION_OVERLAP` still warns, byte-identical determinism); `packages/schema/__tests__/udsg.schema.test.ts` `MountConstraint` acceptance/rejection; `packages/compiler/__tests__/patch-engine.test.ts` mount referential integrity (dangling IDs, self-mount, duplicates, cycles, `fieldId` mismatch, order-independent contain/mount conflict, and the allowed `mount.entityId`-as-contain-parent case).
- **Remaining `TODO` (unchanged):** the rest of §5 (`folded_corner` / glyph underline / `person` icon), §6 skill docs & recipes, and §7 the `1.3.0` bump. Milestone-16 heading stays `PLAN`; all package/CLI/MCP/skill versions stay `v1.2.5`.

### Verification (Session 3 executor)

**Commit:** `9cc1873` (Session 3 remaining `§5` polish + `§6` skill docs/recipes + `§7` `v1.2.5` → `v1.3.0` release)

- **Delivered (§5 remaining polish):**
  - **`folded_corner` parametric shape** end-to-end: schema (`"folded_corner"` enum + optional `foldRatio` `0.05..0.45` in `udsg.types.ts` / `udsg.schema.json`), `FlowchartNodeShape` / `FlowchartNode.foldRatio` parity in `flowchart.macro.ts`, `discretizeParametricShape` 5-vertex pentagon + exported `foldedCornerFoldSize` clamp (`geometry.ts`), Pass-1 `expandForInscribedShape` exact inverse + `computeInscribedInnerBox` right-fold clearance (`pass1-measure.ts`), Pass-4 `hasFlatFace` `true` (`pass4-routing.ts`), and `svg-renderer.ts` `<g data-shape="folded_corner">` outer pentagon + inner crease `<path>` with a matching `<clipPath>`.
  - **Glyph text `decoration`:** additive `"none" | "underline"` on the text `GlyphPayload` (`schema`); `svg-renderer.ts` emits explicit per-line `<line>` underline strokes via `measureTextRunWidth` inside `<g id="…" data-decoration="underline">` (or inside the existing `data-glyph="edge-label"` group), because `@resvg/resvg-js` v2.6.2 ignores `text-decoration`. Un-underlined `<text>` markup stays byte-identical (verified by an omitted-vs-`"none"` SVG equality assertion + a PNG buffer difference assertion).
  - **`person` icon:** removed `person: "user"` from `ICON_ALIASES`, added a 24×24 stick-figure `person` to `ICON_BODY_MAP`, and added `actor: "person"`; `references/semantic-roles.md` §4 updated (31 icons; `actor` alias).
- **Delivered (§6 skill docs & recipes):** added **3** new `warnings: []` recipes to `references/udsg-recipes.md` — §7 Compartment Boxes with `linear` divider `Path`s on a single `Region`, §8 Border-Mounted Ports & Tabs (`MountConstraint`, incl. a `folded_corner` tab), §9 Padded `zone.frame` Overlays (dual-axis `IntervalConstraint`s + guard label). All five `skills/universal-diagram/` doc headers bumped `v1.2.5` → `v1.3.0`; `SKILL.md` Quick Reference + Invariant 1 (`hierarchy`, `mount`), `udsg-spec.md` (hollow markers table, `folded_corner` + `foldRatio`, glyph `decoration`, `interval` `paddingToken`/`spanMode`/dual-axis, `§4.B.9 mount`, `§4.C` Grouping-Zone Label Transparency, `zone.frame`), `macros-catalog.md` (`folded_corner`/`foldRatio` node shapes, `startMarker`/`endMarker` preset list, §5.5 UML classifiers/notes/frames), and `semantic-roles.md` (`zone.frame`, `person`/`actor`) all updated; new guardrail assertions added to `skill-recipes.test.ts`.
- **Visual inspection:** rendered PNGs (via `@resvg/resvg-js` / built `dist`) to `/tmp/opencode/` and inspected `folded_corner` notes, underlined object text, the `person`/`actor` stick-figure icon, hollow markers (`triangle_hollow` / `diamond_hollow` / `circle_hollow`), and all 3 new recipes (each `warnings: []`, no clipping/overlap; the frame guard label re-anchored from `top-left` to `top` so it sits in the frame's clear top margin between the diagonal cards).
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **24 files / 213 tests** (baseline 24/207; +6 tests: schema `folded_corner`/`decoration`, `flowchart` `foldRatio`, solver `folded_corner` discretization/inscription/port, renderer `folded_corner` markup + underline, skill-doc guardrails), `npm run test:schema` **19 tests** (baseline 18; +1), `npm run test:golden` **5 fixtures**.
- **Golden byte-parity:** all 5 committed `examples/` goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`) remain **byte-identical** — none regenerated (`git diff --stat -- examples/` empty).
- **Release bump (`1.2.5` → `1.3.0`):** synced root `package.json`, `package-lock.json` (workspace entries only — root, `packages[""]`, and the 8 workspace package entries; the unrelated `get-intrinsic@^1.2.5` dependency constraints are untouched), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (version header → `v1.3.0`), and both `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` assertions (`1.3.0`). `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` re-bundled `packages/opencode-plugin/` (dist bundles byte-identical to the canonical sources; `skills/universal-diagram/` re-copied).
- **Post-release drift audit (follow-up):** swept the merged M16 Tier-2 primitives against the canonical `docs/architecture-note.md` (which was never in the plan's `§6` edit list) and synced the stale enumerations — `parametric` shapes now list `folded_corner`/`foldRatio`; `Path` markers list the hollow heads (`triangle_hollow`/`diamond_hollow`/`circle_hollow`); `Glyph` text lists `decoration`; `interval` lists `paddingToken`/`spanMode` + dual-axis; the `SpatialConstraint` list adds `mount`; §5 gains a UML classifiers/notes/frames decomposition row; §6 Pass-1 inscribed-shape list adds `folded_corner`; §7 `REGION_OVERLAP` exemption text now names `MountConstraint`. Also synced `README.md` (`SpatialConstraints` list), `AGENTS.md` (invariant-1 constraint list adds `mount`), and the `udsg-recipes.md` intro (lists all four macros). Doc-only; the full gate re-ran green.

### Verification (Session 4 executor)

**Commit:** `d919db4` (Session 4: `class-model` golden, `§3` skill docs/recipes, `§4` `v1.3.1` → `v1.3.2` release)

- **Delivered (`§3` Golden & Skill Docs):**
  - New 7th golden `examples/class-model.{macro.json,udsg.json,svg,png}` authored from the `structure` macro: a `package` ("auth") body containing two compartmented `class` nodes (`OAuthClient`, `TokenStore`) plus an external `‹interface›` (`Authenticator`), an `inheritance` edge (end `triangle_hollow`, `fromPort: "right"`), a `composition` edge (start `diamond`) with `fromMultiplicity: "1"` / `toMultiplicity: "0..*"`, and a `folded_corner` note. `warnings: []`; the committed PNG was visually inspected (crisp package tab, flush compartment seams, sharp filled composition diamond, hollow generalization tip landing on the interface border, "implements" label clear of the package boundary).
  - Added the 7th block to `examples/__tests__/golden.test.ts` (compile + solve + `renderSvg`/`renderPng` byte-compare). The **6** pre-existing goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`, `sequence-fragments.*`) remain **strictly byte-identical** — `git status` shows only the new `class-model.*` files under `examples/`.
  - Bumped **all 5** `skills/universal-diagram/` headers to `v1.3.2` and added: a full `structure` macro section to `references/macros-catalog.md` (new `§5` — all 11 kinds + auto stereotypes, all 10 relationship presets, `compartments[]`, `parent`, `ports[]`, `tabs`, `notes[]`, deterministic IDs; the atomic-compositions section renumbered `§5` → `§6`, and `"structure"` added to its intro exclusion list); a `warnings: []` `structure` recipe (Recipe 11) to `references/udsg-recipes.md` (+ `"structure"` in the intro macro list); `structure` routing in `SKILL.md` Stage 1 (new *Structural Classifiers* bullet) / Stage 2 Step 1 / Quick Reference; the general own-host contained-descendant + multi-anchor label-extent hardening note in `references/udsg-spec.md` §4.B; and a `(e.g., \`structure\` macro)` annotation on the UML Classifiers, Notes & Frames row of `docs/architecture-note.md` §5. `skill-recipes.test.ts` regex assertions were kept intact and extended with a `"macro": "structure"` guardrail.
- **Delivered (`§4` Release):** bumped `1.3.1` → `1.3.2` across root `package.json`, `package-lock.json` (workspace entries only — `tinyexec@^1.3.1` untouched), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (version-header assertion → `v1.3.2`), and both `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` assertions → `1.3.2`. `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` re-bundled `packages/opencode-plugin/` (bundled `skills/universal-diagram/` re-copied at `v1.3.2`).
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **27 files / 262 tests**, `npm run test:schema` **21 tests**, `npm run test:golden` **7 fixtures** (first **6** byte-identical; `class-model.*` newly committed).
- **Determinism:** the `structure` macro compiles/solves/renders byte-identically across repeated runs (`toEqual` / `Buffer.compare`); the golden suite re-runs green.
- **Note (doc section numbering):** the atomic-compositions reference section moved `§5` → `§6` to make room for the new `structure` macro section (§5); the plan's "§5 intro exclusion list" requirement is satisfied in the (now) §6 intro. No engine assertions or thresholds were weakened.

### Implementation Plan

#### 1. Hollow Relationship Markers (`packages/schema/`, `packages/renderer/`) [Session 1] | status: DONE

- **Schema (`udsg.types.ts`, `udsg.schema.json`):** extend `MarkerType` with `"triangle_hollow" | "diamond_hollow" | "circle_hollow"` (mirror both `startMarker` / `endMarker` enums 1:1).
- **Renderer (`svg-renderer.ts` `renderMarkerDef`):** add the three cases:
  - `triangle_hollow`: closed triangle (`fill="none"`, `stroke=<connector stroke>`, clamped stroke width `sw`, `stroke-linejoin="round"`), inset by `pad = sw * 0.6` inside `viewBox="0 0 size size"` so strokes never clip; handle **both** `placement === "end"` (tip at `size - pad`, base at `pad`) and `placement === "start"` (tip at `pad`, base at `size - pad`) mirroring `arrow_filled`/`arrow_open`.
  - `diamond_hollow`: same diamond silhouette inset by `pad = sw * 0.6` (`[pad .. size - pad]`, unlike the strokeless filled `diamond` at `0..size` which would clip its stroke on the viewBox edge), `fill="none"`, `stroke=<connector stroke>`, `stroke-linejoin="round"`.
  - `circle_hollow`: outer radius `r = Math.max(1, (size - sw) * 0.42)`, `fill="none"`, `stroke=<connector stroke>`.
  - Preserve `orient="auto"`, `markerUnits="userSpaceOnUse"`, `refX`/`refY` placement per existing start/end conventions (`fill="none"` kept intentionally so hollow markers stay transparent over containers with custom backgrounds).
- **Docs:** `references/udsg-spec.md` marker table + `SKILL.md` Quick Reference note (UML relationship idiom: `triangle_hollow` = generalization/realization, `diamond_hollow` = aggregation, `diamond` = composition, `circle_hollow` = lollipop ball).
- **Tests:** `packages/schema/__tests__` (enum acceptance + rejection), `packages/renderer/__tests__/renderer.test.ts` (def emission, `fill="none"`, start/end orientation).

#### 2. `MountConstraint` — Border-Mounted Connectable Sub-Regions (`packages/schema/`, `packages/solver/`, `packages/compiler/patch-engine.ts`) [Session 2] | status: DONE

- **Schema (`udsg.types.ts` + `udsg.schema.json`):** add to `SpatialConstraint`:
  ```jsonc
  {
    "id": "cst_left_port",
    "type": "mount",
    "entityId": "reg_port",            // mounted Region (port/pin/tab)
    "parentRegionId": "reg_component", // host Region
    "position": "left",                // "top" | "bottom" | "left" | "right" (parent edge)
    "at": 0.5,                          // optional 0..1 along the edge (default 0.5)
    "offset": { "dx": 0, "dy": 0 }      // optional additive nudge (numbers)
  }
  ```
  `required: ["type", "entityId", "parentRegionId", "position"]`, `additionalProperties: false`, optional `id` (does not participate in `derived` references), `at` `0..1`, `offset` optional.
- **Integrity (`patch-engine.ts`):** both IDs must exist in `entities.regions` (emit Region-specific diagnostics mirroring `align`/`hierarchy`); pre-collect all `ContainConstraint.childIds` **before** the constraint switch so order-independent conflict checks reject any `mount.entityId` also claimed by `ContainConstraint.childIds` (`mount.entityId` *may* itself be a `ContainConstraint.parentRegionId`, e.g. a `folded_corner` tab containing a label glyph); reject `entityId === parentRegionId`, duplicate `mount.entityId`, `mount` cycles (`A -> B -> A`), and mismatched `fieldId`s.
- **Pass-2 placement (all four field solvers: `solveTopologicalField`, `solveTrackField`, `solveCartesianField`, `solvePolarField` in `packages/solver/pass2-fields.ts`):**
  - Add `evaluateFieldMounts(...)` (sorted topologically with cycle guard for mount-on-mount chains) invoked **after** `wrapFreeGroupContainers` and **after** `zone.lane` stretch expansion (`solveTrackField`), right before `finalizeLocalFieldBounds` so mounted regions see final parent bounds (including `free` groups, `stretch` lanes, and `derived` intervals).
  - Exact Pass-2 AABB edge coordinates (`t = clamp(cst.at ?? 0.5, 0, 1)`, `dx = cst.offset?.dx ?? 0`, `dy = cst.offset?.dy ?? 0`): `"top"` → `(px + pw*t, py)`, `"bottom"` → `(px + pw*t, py + ph)`, `"left"` → `(px, py + ph*t)`, `"right"` → `(px + pw, py + ph*t)`; then `box.x = cx - box.width / 2 + dx`, `box.y = cy - box.height / 2 + dy` (skipping any axis in `intervalLockedAxes`; no-op when parent/entity is missing or `skipRegionIds`).
  - Exclusions & Dagre wiring: exclude mounted entities (`mount.entityId`, **not** `parentRegionId`) from `solveCartesianField`'s `freeUnconstrained` grid pack, from `solvePolarField`'s `layoutRegions`/`ringSizingMembers`, and from `solveTopologicalField`'s Dagre node set. **Crucial Dagre fix:** when adding edges for `fieldPaths` in `solveTopologicalField`, transitively resolve mounted target IDs to their non-mounted host `parentRegionId` (skipping self-edges `u === v`) so components connected via mounted ports still rank properly in Dagre.
  - **Contained-parent mounts:** in `runPass2Fields`, after `positionContainedChildren`, re-evaluate mounts whose `parentRegionId` belongs to `nonFreeContainedRegionIds` (and translate any contained descendants of the mounted region by the same `(dx, dy)`) so ports mounted on `stack_v`/`stack_h`/`grid` children track their final positions.
- **Pass-4 routing & port selection (`packages/solver/pass4-routing.ts`):**
  - When a `Path` targets a mounted `Region` (`mount.entityId`), do **not** apply the `10px` obstacle inflation (`inflatedObstacles`) to its `mount.parentRegionId` (keep `rawObstacles` = parent bounds)—otherwise a `12–16px` port's `6–8px` overhang falls inside the `10px` inflation, breaking the collinear straight-line fast-path and forcing A* detours while still blocking connectors from cutting through the parent body from the far side.
  - When `port` is `"auto"` (or omitted) on a mounted `Region`, bias auto-port selection toward `mount.position` when the opposite hint lies in the outward half-plane (and `oppositeCardinalPort(mount.position)` when strictly inside `parentRegionId`), preventing `auto` from picking border-parallel faces that trigger `SEGMENT_ON_BORDER` against `parentRegionId`.
- **Diagnostics ancestry (`packages/solver/diagnostics.ts` `buildRegionAncestors`):** register `mount.parentRegionId → mount.entityId` in the `parentOf` map so the *declared intentional straddle* is exempt from `REGION_OVERLAP` via existing transitive-containment ancestry (no new exemption rule). A port overlapping an *unrelated* card still warns.
- **Docs:** `references/udsg-spec.md` constraint table (+ note: mounted regions remain connectable routing targets and solid label obstacles); `references/udsg-recipes.md` "Border-mounted ports/tabs" recipe (compile/solve `warnings: []`).
- **Tests (`packages/solver/__tests__/`):** right-edge port at `at: 0.5` straddles (`cx === parent.right`), top-edge tab at `at: 0.1`, additive offset, interval-locked axis preserved, topological Dagre ranking across port-to-port edges + straight collinear fast-path into a `12×12` port, mount on a `stack_v`-contained child, `REGION_OVERLAP` empty for parent+port, deterministic repeated solves; schema + integrity tests (including order-independent `contain`/`mount` conflict and `mount` cycle rejection).

#### 3. `IntervalConstraint` Span Generalization — `paddingToken` + `spanMode` (`packages/schema/`, `packages/solver/pass2-fields.ts`) [Session 1] | status: DONE

- **Schema:** additive `paddingToken?: string` (`minLength: 1`) and `spanMode?: "span" | "at-start" | "at-end" | "center"` (default `"span"`) on `IntervalConstraint`.
- **Semantics (`evaluateFieldIntervals`):** let `minCoord = Math.min(cStart, cEnd)`, `maxCoord = Math.max(cStart, cEnd)`, `pad = cst.paddingToken ? resolver.resolveNumericToken(cst.paddingToken, 0) : 0`, `thickness = resolver.resolveNumericToken(cst.thickness, 8)`:
  - `spanMode: "span"` (default, byte-identical when `paddingToken` is omitted): when `cst.startRefId === cst.endRefId`, keep the existing `minSpan` fallback (`pos = minCoord`, `dim = minSpan`, `pad` ignored); otherwise `pos = minCoord - pad`, `dim = Math.max(0, maxCoord - minCoord) + 2 * pad`.
  - `spanMode: "at-start"` / `"at-end"` / `"center"`: the derived Region becomes a thin positional band with along-axis size `dim = thickness` (ignoring `minSpan` even when `startRefId === endRefId`), leaving the cross axis unaffected (derived from the paired interval or track):
    - `"at-start"`: `pos = minCoord - pad` (`[minCoord - pad, minCoord - pad + thickness]`).
    - `"at-end"`: `pos = maxCoord + pad - thickness` (`[maxCoord + pad - thickness, maxCoord + pad]`).
    - `"center"`: `pos = (minCoord + maxCoord - thickness) / 2` (centered between `minCoord` and `maxCoord`, keeping divider bands cleanly clear of both boundary refs so `SEGMENT_ON_BORDER` never fires).
  - Cross-axis write guards and `intervalLockedAxes` behavior unchanged; `thickness` continues to mean the cross-axis size under `"span"`.
- **Dual-axis contract (docs + test):** officially document that `getEntityAxisCoordForInterval` resolves `Region` refs to their **center** `(x + width/2, y + height/2)` (matching `pathAxialCoords`), that two `IntervalConstraint`s targeting one `derived` Region (one per axis) yield a 2-D span where `definition.sourceOperatorId` names either and **both** intervals still require `"thickness"` (e.g. `0` or `"space.none"` per schema); add a referential-integrity test proving the second interval is legal, and a solver test asserting a 4-reference frame's bounds.
- **Docs:** `references/udsg-spec.md` interval section (span modes, padding, center-ref semantics, paired dual-axis spans); recipes updated where frames are demonstrated.
- **Tests:** schema (fields accepted/rejected), solver (padded span bounds; `at-start` / `at-end` / `center` band positions/sizes; activation bars byte-identical without the new fields).

#### 4. Grouping-Zone Label Transparency (`packages/solver/pass4-routing.ts`) [Session 1] | status: DONE

- Add a shared predicate `isGroupingZoneRegion(sceneGraph, regionId)` = `semanticRole.startsWith("zone.")` (covers `zone.boundary`, `zone.lane`, `zone.overlap.*`, new `zone.frame`).
- In `collectLabelObstacles` (and its paired final `LABEL_OVERLAP` region loop), skip `isGroupingZoneRegion(sceneGraph, regionId)` **in addition to** keeping `laneRegionIds` / `stretchRegionIds` / `freeWrapperIds` (preserving exclusion for non-`zone.*` zero-corner stretch bands), so Path-anchored edge labels may sit inside grouping/annotation zones without triggering avoidance displacement or `LABEL_OVERLAP`. Leave `isLaneLikeRegion` / `collectLaneDividers` (`LABEL_ON_HAIRLINE` and shared-trunk `busCoord`) and path routing obstacles (`collectObstaclesForPath`) **unchanged**.
- **Justification (documented in `udsg-spec.md`):** grouping zones already behave as transparent overlap surfaces for `REGION_OVERLAP` (zone-vs-non-zone exemption); making them transparent to in-content edge labels is the same general annotation semantics — not an ad-hoc exemption. Frames (combined fragments), flowchart groups, and Venn zones all contain labels legitimately.
- **Tests:** label inside a `zone.boundary` group and inside a `zone.frame` → no `LABEL_OVERLAP`; label overlapping a non-zone card still warns; existing recipe/golden warnings stay clean.

#### 5. Polish: `folded_corner` Shape, Glyph Underline, `person` Icon, `zone.frame` Role (`packages/schema/`, `packages/solver/`, `packages/renderer/`, `packages/tokens/`) [Session 1: `zone.frame`; Session 3: rest] | status: DONE

- **`folded_corner` parametric shape:**
  - Schema: add `"folded_corner"` to the parametric `shape` enum + optional `foldRatio?: number` (`minimum: 0.05`, `maximum: 0.45` in `udsg.schema.json`, matching solver clamp; default `0.18`, fold corner top-right). Also add `"folded_corner"` and optional `foldRatio?: number` to `FlowchartNodeShape` / `FlowchartNode` (`packages/compiler/macros/flowchart.macro.ts`) for parity with `circle` and `trapezoid`.
  - `packages/solver/geometry.ts` `discretizeParametricShape`: 5-vertex silhouette ring `[x, y], [x + w - f, y], [x + w, y + f], [x + w, y + h], [x, y + h], [x, y]` where `f = clamp(foldRatio ?? 0.18, 0.05, 0.45) * Math.min(w, h)`.
  - `packages/solver/pass1-measure.ts`: `computeInscribedInnerBox` clears the right fold (`{ x: x + pad, y: y + pad, width: Math.max(0, w - f - 2 * pad), height: Math.max(0, h - 2 * pad) }`); `expandForInscribedShape` returns `{ width: innerW >= innerH * (1 - r) ? innerW + r * innerH : innerW / (1 - r), height: innerH }` (exact inverse so wide and tall notes stay compact while keeping content clear of the cut corner). In `pass4-routing.ts`, add `case "folded_corner": return true;` to `hasFlatFace` (since `f < 0.5 * min(w, h)`, all four `t = 0.5` midpoints sit on flat edges).
  - `packages/renderer/svg-renderer.ts`: mirror `cylinder`'s `<g id="..." data-shape="folded_corner">` pattern — emit the outer 5-vertex pentagon `<path d="..." ${styleAttrs} stroke-linejoin="round"/>` plus the inner crease `<path d="M ${x+w-f} ${y} L ${x+w-f} ${y+f} L ${x+w} ${y+f}" fill="none" stroke="..." stroke-width="..." stroke-linejoin="round"/>` when `hasStroke`; `renderClipPathDef` emits the outer pentagon.
  - Tests: schema (`foldRatio` bounds), solver inscription + port projection, renderer markup (`data-shape="folded_corner"` + `<clipPath>`), flowchart macro; docs (`udsg-spec.md` shapes, `macros-catalog.md`, `SKILL.md` shape list).
- **Glyph text underline:** `GlyphPayload` text branch gains `decoration?: "none" | "underline"` (default `"none"` in `udsg.types.ts` + `udsg.schema.json`). Because `@resvg/resvg-js` v2.6.2 ignores `text-decoration="underline"`, `renderGlyphElement` (`svg-renderer.ts`) must render underlines as explicit per-line `<line>` strokes (skipping blank lines, width via `measureTextRunWidth` from `@udsg/solver`, aligned via `payload.align`, `y = baselineY + style.fontSize * 0.16`, `strokeWidth = Math.max(1, style.fontSize * 0.075)`) wrapped in `<g id="..." data-decoration="underline"${rotateAttr}>` (or inside the existing `edge-label` `<g>` when `isPathAnchored`). Leave un-underlined `<text>` markup byte-identical; measurement unchanged; schema + renderer tests (including PNG non-equality vs plain text); docs. (Consumed by M18 `object` kind.)
- **`person` icon:** in `packages/renderer/icons.ts`, **remove `person: "user"` from `ICON_ALIASES`** (otherwise `resolveIconBody` shadows `ICON_BODY_MAP` with `user`), add a 24×24 stick-figure `person` entry to `ICON_BODY_MAP`, and add `actor: "person"` to `ICON_ALIASES`; update `skills/universal-diagram/references/semantic-roles.md` §4 (icon registry). (Consumed by M19 `usecase`.)
- **`zone.frame` theme role:** add to all 4 `packages/tokens/themes/*.json` — `fill: "none"`, `stroke: "{primitives.color.neutral.400}"`, `strokeWidth: "{primitives.border.width.thin}"`, `strokeDash: "{primitives.border.dash.solid}"`, `cornerRadius: "{primitives.radius.none}"`, `padding: "{primitives.space.sm}"`; update `CANONICAL_ROLES` (18 → 19 roles) and assert resolved `zone.frame` properties across all 4 themes with zero `console.warn`s in `packages/tokens/__tests__/themes.test.ts`.

#### 6. Tests, Skill Docs & Recipes (`packages/renderer/__tests__/`, `packages/solver/__tests__/`, `skills/universal-diagram/`) [Session 3] | status: DONE

- New/updated recipes in `references/udsg-recipes.md` (each ```` ```json ```` block compiles/solves with `warnings: []` under `skill-recipes.test.ts`):
  - (a) compartment box via `linear` divider `Path`s on a single `Region` (do **not** mix flush child `Region`s with a seam `Path`, which triggers `SEGMENT_ON_BORDER` against the child regions);
  - (b) border-mounted ports & tabs (`MountConstraint`);
  - (c) padded `zone.frame` overlay with dual-axis `IntervalConstraint`s + guard label (`paddingToken: "space.xl"` / `Path` refs so frame edges stay `> 4px` clear of enclosed connectors).
- `SKILL.md`: quick-reference additions — new markers, `mount`, span modes, `zone.frame`, `folded_corner`, underline, `person`.
- Bump **all 5** skill doc headers (`SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, `references/udsg-recipes.md`, `references/semantic-roles.md`) from `v1.2.5` → `v1.3.0` (required by `skill-recipes.test.ts`), and add `zone.frame` + `person`/`actor` updates to `references/semantic-roles.md`.

#### 7. Release Version Bump (`1.2.5` → `1.3.0`) & Standalone Plugin Re-bundle [Session 3] | status: DONE

- Bump across root `package.json`, `package-lock.json` (workspace entries only — do **not** touch `get-intrinsic@^1.2.5`), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (version header assertion → `v1.3.0`), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.2.5` assertions → `1.3.0`); keep sidecar `version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (syncing `packages/opencode-plugin/`), verify all 5 existing `examples/` goldens stay byte-identical, run the full gate (`npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`), and mark Milestone-16 `DONE` with commit hash and exact test counts.

---

## Milestone-17 — `v1.3.1` `sequence` Combined Fragments (alt / opt / loop / par / ref) | status: DONE

**Commit:** `777f342` (Implementation: §0–§4 + `v1.3.1` release)

### Verification (executor)

- **Pre-verified findings re-confirmed** against the built `v1.3.0` packages (read-only probes): (1) a single-ref `IntervalConstraint` (`startRefId === endRefId`) ignored `paddingToken` and collapsed to `minSpan` (`16px`); (2) a non-adjacent `a → c` message emitted `PATH_CROSSING` + `LABEL_OVERLAP` against `b`'s lifeline while adjacent messages solved clean; (3) a `thickness: 1` `derived` `zone.frame` band rendered as a crisp `1px` dashed rule.
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **24 files / 220 tests** (baseline 24/213; +7: 2 in `interval-span.test.ts`, 5 in `sequence.macro.test.ts`), `npm run test:schema` **19 tests**, `npm run test:golden` **6 fixtures**.
- **Golden byte-parity:** all 5 existing `examples/` goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`) remain **byte-identical** — none regenerated. `examples/sequence-fragments.{macro.json,udsg.json,svg,png}` is a **newly committed** 6th golden (`alt` with two operands + nested `opt` + `ref`), `warnings: []` and visually verified (crisp dashed divider, tab/guard clearance, nested frame strictly inside the outer frame, opaque `ref` box hiding dashed lifelines, no overlapping frames).
- **Determinism:** fragment compilation, solves, and the golden render re-run byte-identically (`JSON.stringify` / `Buffer.compare`); `fragments` omitted/empty compiles byte-identically to the pre-M17 output.
- **Guardrail preservation:** no `LayoutWarningCode` or `packages/solver/diagnostics.ts` change; the divider uses `semanticRole: "zone.frame"` (never `zone.lane`, never a `Path`) and `thickness: 1`; `evaluateFieldIntervals` keeps the legacy single-ref `minSpan` byte-for-byte when `paddingToken` is omitted (activation bars untouched).

### Scope (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/`, `packages/compiler/macros/sequence.macro.ts`, `packages/compiler/__tests__/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `examples/`, `packages/opencode-plugin/`, manifests, and `PLAN.md`)

**Why:** the flagship behavioral gap. Probe E proved the frame/divider/guard composition is geometrically achievable with existing primitives plus M16 §3–§4; this milestone makes it first-class in the `sequence` macro with deterministic IDs and `warnings: []`, and fixes the single-ref `IntervalConstraint` padding edge case in Pass 2 so single-participant and single-message fragments never collapse onto lifelines/messages.

### Pre-Verified Findings & Hardened Engineering Notes (executor must re-confirm each against built `v1.3.0`)

1. **Single-ref `IntervalConstraint` `paddingToken` gap (`packages/solver/pass2-fields.ts:285-291`):** Under `spanMode: "span"`, `evaluateFieldIntervals` currently hits `else if (cst.startRefId === cst.endRefId)` and returns `{ pos = minCoord, dim = minSpan (16px) }`, **ignoring `paddingToken`**. That collapses 1-participant (`over: ["api"]`) or 1-message (`fromMessageId === toMessageId`) fragments onto the lifeline/message (`SEGMENT_ON_BORDER`). Fix in §0: preserve `minSpan` when `paddingToken` is omitted (byte-identical for activation bars), and expand `{ pos = minCoord - pad, dim = 2 * pad }` when `paddingToken` is provided.
2. **Timeline & Tab Y-Clearance Math:** `cst_distribute_timeline` spaces messages by `space.lg` (`24px`) + `vLabel.height + 8` (`~25px`) = `~49px` (only `24px` when `msg.label === ""`), while `glyph_msg_<from>` sits at `[Y_from - 22.2, Y_from - 5]` and `reg_lifeline_end_*` sits at `Y_last + 24`. With `paddingToken: "space.xl"` (`32px`), `reg_frag_tab` (`folded_corner`, height `~21–33px`) overlaps `glyph_msg_<from>` (`LABEL_OVERLAP`, since `reg_frag_tab` is not `zone.*` and `isUmlSequenceMessagePath` disables label avoidance), and trailing fragments extend past `reg_lifeline_end_*`. Fix in §1: emit targeted `DistributeConstraint`s (`gapToken: "space.xxl"` = `48px` → `~73px` message gap) before fragment openings, between operand boundary messages, and after trailing fragments, and size frame `y` padding + compact tab styling (`11px` + `space.xs`) so `tab.bottom < glyph_msg_<from>.top`.
3. **Divider Rendering & Zone/Crossing Discipline:**
   - Do **not** use a `Path` for operand dividers — `detectPathCrossings` (`diagnostics.ts:428`) flags interior crossings against `path_lifeline_*`.
   - Do **not** set `semanticRole: "zone.lane"` on `reg_frag_div` — `isLaneLikeRegion` (`pass4-routing.ts:2271`) treats any `zone.lane` Region as a hairline divider (`LABEL_ON_HAIRLINE`). Use `semanticRole: "zone.frame"` + `tokenOverrides` instead (`isGroupingZoneRegion` = true, `isLaneLikeRegion` = false, `REGION_OVERLAP` = exempt).
   - `svg-renderer.ts:401-407` renders non-boolean `derived` Regions as `<rect .../>` (so a `4px` `space.xs` rect with `strokeDash` draws a 4px-tall dashed box rather than a single rule). Use `thickness: 1` (or `0.5` / `0.01`, or `1px` solid hairline fill) and verify visually in PNG.
4. **Pre-existing non-adjacent lifeline crossing (`diagnostics.ts:428`):** `detectPathCrossings` flags any `path_msg` skipping an intermediate participant's `path_lifeline_*`. Keep `examples/sequence-fragments` and `warnings: []` tests connecting adjacent participants (never add ad-hoc detector exemptions).
5. **Right-side self-call loops (`pass4-routing.ts:1754`):** A self-call on the rightmost `over` participant extends to `lifelineX + 4 (half act) + 8 (selfCallDx) + 28 (loopOutset) = lifelineX + 40` (+ label). When a fragment's rightmost `over` participant has a self-call inside the fragment, use `space.xxl` (`48px`) for `cst_frag_x` so the frame clears `+40`.

### Implementation Plan

#### 0. Single-Ref `IntervalConstraint` Padding Fix (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/interval-span.test.ts`) | status: DONE

- In `evaluateFieldIntervals` (`pass2-fields.ts:285-291`), when `spanMode === "span"` and `cst.startRefId === cst.endRefId`:
  - If `cst.paddingToken` is **omitted**, preserve the legacy `pos = minCoord; dim = minSpan;` branch unchanged (all activation bars and `examples/auth-sequence.*` remain byte-identical).
  - If `cst.paddingToken` **is** provided, resolve `pad` and emit `{ pos = minCoord - pad, dim = 2 * pad }` (matching `minCoord === maxCoord` when start/end differ).
- Add regression cases in `packages/solver/__tests__/interval-span.test.ts`: single-ref `"span"` with `paddingToken` expands symmetrically `[c - pad, c + pad]` on both axes, while omitted `paddingToken` keeps `minSpan` (`16px`).

#### 1. Fragment Input & Compilation (`packages/compiler/macros/sequence.macro.ts`, `packages/compiler/index.ts`) | status: DONE

- Export `SequenceFragmentKind`, `SequenceFragmentOperand`, and `SequenceFragment` from `sequence.macro.ts` (re-exported automatically by `packages/compiler/index.ts`), and add `fragments?: SequenceFragment[]` to `SequenceMacroInput`:
  ```jsonc
  "fragments": [
    {
      "id": "alt_auth",
      "kind": "alt",                    // alt | opt | loop | par | critical | break | ref | seq | strict | ignore | assert
      "over": ["client", "api"],        // participant range (normalized to [minIdx..maxIdx] in declared order)
      "fromMessageId": "m1",
      "toMessageId": "m4",
      "condition": "[invalid token]",   // single-operand kinds (`opt`, `loop`, `break`, ...) or fallback guard
      "operands": [                     // multi-operand kinds (`alt`, `par`, `critical`)
        { "condition": "[expired]", "fromMessageId": "m1", "toMessageId": "m2" },
        { "condition": "[valid]",   "fromMessageId": "m3", "toMessageId": "m4" }
      ],
      "ref": "Verify Token"             // `kind: "ref"` only
    }
  ]
  ```
- **Guard / `ref` / Tab Text Rules (no ambiguity):**
  - `kind: "ref"`: forbids `operands`; requires non-empty `ref`. Tab displays `"ref"` and `glyph_frag_ref_<fragId>` displays `ref` centered inside `reg_frag_<fragId>` (`AnchorConstraint` `position: "center"`), while `reg_frag_<fragId>` sets opaque background `tokenOverrides` (`fill: "{primitives.color.neutral.0}"` or `"entity.primary"`-matched surface fill) so dashed lifelines do not bleed through an opaque `ref` box.
  - Multi-operand (`alt` / `par` / `critical`): use `operands[]`; operand `0`'s condition (`operands[0]?.condition ?? frag.condition`) appends to the tab or renders as operand `0`'s guard (never duplicate both `frag.condition` and `operands[0].condition`); operands `1..k` emit dividers + `glyph_frag_guard_<fragId>_<n>` (1-based `n = 1` for the separator before `operands[1]`).
  - Single-operand (`opt` / `loop` / `break` / `seq` / `strict` / `ignore` / `assert`): use `frag.condition` (optional); tab text is `kind` or `kind ${normalizedCondition}` (plain keyword without literal guillemets `‹ ›`, and never double-bracketed if caller already wrote `[...]`).
- **Generated entities (deterministic IDs, `meta: { sourceMacro: "sequence", fragmentId, ... }`, byte-identical when `fragments` is omitted/empty):**
  - **Timeline clearance `DistributeConstraint`s (`axis: "y"`, `monotonic: true`, `gapToken: "space.xxl"`):**
    - Pre-fragment gap `[prevTimelineEntity, path_msg_<from>]` (using `reg_part_<firstPid>` when `fromIdx === 0`) so frame top + tab clear `m_prev` and `reg_part_*`.
    - Inter-operand gap `[path_msg_<op[k-1].to>, path_msg_<op[k].from>]` so divider + guard clear both adjacent messages.
    - Trailing footer gap `[path_msg_<to>, reg_lifeline_end_<firstPid>]` whenever `toIdx === messages.length - 1` so `reg_frag` does not extend past the lifeline footers.
  - **Frame region `reg_frag_<fragId>`:** `derived`, `sourceOperatorId: "cst_frag_x_<fragId>"`, `zIndex: 3` (above lifelines `2`, below activations `6` & messages `8`), `semanticRole: "zone.frame"`, `clipChildren: false` (plus opaque fill override for `kind: "ref"`).
  - **Frame dual intervals (`thickness: "space.none"` required by schema!):**
    - `cst_frag_x_<fragId>`: `axis: "x"` between `reg_part_<firstOver>` and `reg_part_<lastOver>`, `paddingToken`: `"space.xxl"` when outer or when the rightmost `over` participant hosts a self-call inside the fragment, `"space.xl"` when inner nested (`space.xxl` for single-level default if clear of adjacent fragments).
    - `cst_frag_y_<fragId>`: `axis: "y"` between `path_msg_<from>` and `path_msg_<to>`, `paddingToken`: `"space.xxl"` (`48px` for single-level/outer so `tab.bottom < glyph_msg_<from>.top`; `"space.xl"` `32px` for inner nested frames whose `tab` stays horizontally clear of `glyph_msg_<from>`).
  - **Tab region `reg_frag_tab_<fragId>`:** `parametric`, `shape: "folded_corner"`, `zIndex: 4`, opaque `semanticRole: "entity.secondary"` (not `zone.frame`, so lifelines do not bleed through), `ContainConstraint` (`cst_contain_frag_tab_<fragId>`, `stack_v`, `paddingToken: "space.xs"`) around `glyph_frag_tab_<fragId>` (`zIndex: 5`, compact `11px` styling via `glyph.label.edge` or `tokenOverrides` so tab height stays `~21px` and never wraps), positioned at `reg_frag_<fragId>`'s top-left via `OffsetConstraint` (`cst_offset_frag_tab_<fragId>`, `delta: { dx: 0, dy: 0 }`). Overlap with `reg_frag` is exempt (`derived` + `zone.*`); nested fragments must not collide on `reg_frag_tab` (`REGION_OVERLAP`).
  - **Operand dividers & guards (for `n = 1 .. operands.length - 1`):**
    - `reg_frag_div_<fragId>_<n>`: `derived`, `sourceOperatorId: "cst_frag_div_x_<fragId>_<n>"`, `zIndex: 3`, `semanticRole: "zone.frame"` (never `"zone.lane"`!) with dashed hairline `tokenOverrides` (`strokeDash: "{primitives.border.dash.dashed}"`, `strokeWidth: "{primitives.border.width.hairline}"`, `fill: "none"`).
    - `cst_frag_div_x_<fragId>_<n>`: `axis: "x"` matching `reg_frag_<fragId>` (`startRefId`/`endRefId`/`paddingToken`, `thickness: "space.none"`).
    - `cst_frag_div_y_<fragId>_<n>`: `axis: "y"`, `spanMode: "center"` between `path_msg_<op[n-1].toMessageId>` and `path_msg_<op[n].fromMessageId>`, `thickness: 1` (renders as a crisp `1px` dashed rule rather than a `4px` hollow box).
    - When `operands[n].condition` is present: `glyph_frag_guard_<fragId>_<n>` (`zIndex: 12`, compact `11px` styling) anchored via `cst_anchor_frag_guard_<fragId>_<n>` to `reg_frag_div_<fragId>_<n>` with `position: "top-left"` and `offset: { dx: 0, dy: 5 }` (never `"bottom-left"`, which places the glyph above the divider).
- **Validation (all errors prefixed `[UDSG SequenceMacro]`):**
  - Valid `ENTITY_ID_REGEX` & no duplicate fragment `id`s.
  - Reject non-empty `fragments` when `messages` is empty; unknown participant IDs in `over`; empty `over`; unknown `fromMessageId` / `toMessageId`; `toIdx < fromIdx`.
  - Valid `kind` enum; `ref` required (and `operands` forbidden) for `kind: "ref"`; reject `operands` on non-multi-operand kinds (`operands.length >= 2` required when `operands` is provided on `alt` / `par` / `critical`).
  - Operand invariants: `op[k].fromIdx <= op[k].toIdx`, **strict** `op[k].fromIdx > op[k - 1].toIdx` (`===` collapses divider onto message → `SEGMENT_ON_BORDER`), contiguous/bounded `op[0].fromIdx === frag.fromIdx`, `op[last].toIdx === frag.toIdx`, `op[k].fromIdx === op[k - 1].toIdx + 1`.
  - Nesting validation: fragments compose by containment; reject improperly crossing fragments (overlapping message ranges AND intersecting participant ranges where neither contains the other).

#### 2. Acceptance Bar (`packages/compiler/__tests__/sequence.macro.test.ts`) | status: DONE

- Compile and solve a scene with `alt` (2 operands) + nested `opt` (on an interior sub-range / message) + `ref` + single-participant/single-message `opt`; assert:
  - Solved frame, divider, tab, and guard bounds (`frame` encloses target lifelines/messages + padding; `dividers` sit strictly between operand boundary messages; `tab` sits at frame top-left clear of `glyph_msg_<from>`; nested `opt` sits strictly inside outer `alt` with disjoint borders/tabs; trailing fragment does not extend past `reg_lifeline_end`).
  - **`warnings: []`** (zero `SEGMENT_ON_BORDER` / `LABEL_OVERLAP` / `REGION_OVERLAP` / `PATH_CROSSING` / `LABEL_ON_HAIRLINE` / `SHORT_SEGMENT`).
  - Byte-identical repeated solves (`JSON.stringify` / `Buffer.compare`) and byte-identical compilation when `fragments` is omitted/empty.
  - Validation tests covering every error rule above (`[UDSG SequenceMacro]` prefix), plus `examples/auth-sequence.*` untouched & byte-identical.

#### 3. Golden, Skill Docs & Recipes | status: DONE

- New golden `examples/sequence-fragments.{macro.json,udsg.json,svg,png}` (`alt` with two operands + nested `opt` + `ref` frame; adjacent-lifeline messages so `warnings: []`), PNG visually verified + new 6th golden block in `examples/__tests__/golden.test.ts` (all 5 existing goldens `auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart` remain strictly byte-identical).
- Skill doc updates + bump **all 5** doc headers (`SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, `references/udsg-recipes.md`, `references/semantic-roles.md`) from `v1.3.0` → `v1.3.1` (required by `skill-recipes.test.ts`):
  - `references/macros-catalog.md`: `sequence` `fragments[]` schema (`kind`, `over`, `fromMessageId`, `toMessageId`, `condition`, `operands`, `ref`), generated IDs, nesting & adjacent-lifeline guidance.
  - `references/udsg-recipes.md`: "Combined fragments" `sequence` macro recipe (`warnings: []` verified by `skill-recipes.test.ts`).
  - `SKILL.md`: fragments bullet in Stage 1 (`Temporal Interactions`) + Quick Reference note.
  - `references/udsg-spec.md` & `references/semantic-roles.md`: `v1.3.1` header bump (plus note on single-ref `interval` `paddingToken` expansion in `udsg-spec.md`).

#### 4. Release Version Bump (`1.3.0` → `1.3.1`) & Re-bundle | status: DONE

- Bump `1.3.0` → `1.3.1` across root `package.json`, `package-lock.json` (workspace entries only), all 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (`v1.3.0` → `v1.3.1` header assertion), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.3.0` assertions → `1.3.1`). Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` and syncs `skills/universal-diagram/`), run the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (`6` goldens), then mark Milestone-17 and all `status:` markers `DONE` with commit hash and exact test counts.

### Iteration-1 — Post-Release Review Fixes (A/B/C/D) & Learnings | status: DONE

**Commit:** `670a2bd` (Iteration-1 fixes) — kept on `v1.3.1` (no version bump; a post-release review of the committed `examples/sequence-fragments.png`).

#### Why

A manual review of the rendered `sequence-fragments` golden (and the user's correction of the reviewer's mistaken "Observation D") surfaced four real defects in the M17 fragment rendering, only partly visible because the opaque `ref` box masks geometry behind it:

- **A — adjacent fragment frames overlapped.** Every fragment frame padded its message range symmetrically by `space.xxl` (48px), so two adjacent outer frames needed `96px` of separation while the `m4 → m5` timeline gap is only ~73px. `alt.bottom` (418.4) sat 22.8px *below* `ref.top` (395.6); the `opt` bottom (402.4) was also inside the ref frame. `warnings: []` because `derived` frames are `REGION_OVERLAP`-exempt.
- **B — the api activation bar painted over the `opt` tab.** Fragment tabs were `zIndex 4`, activations `6`, messages `8`, so the bar split the `opt [cache miss]` label.
- **C — the `opt` tab overhung its frame.** The frame is interval-derived (`over: ["api"]` → `2 × space.xl = 64px`) while the tab is text-sized (~120px); nothing tied them.
- **D — the `ref` frame contained enclosing-interaction messages.** `ref` was modeled like a range container, so `INSERT audit_log` / `1 row written` were drawn *inside* the opaque box — which is invalid UML: a `ref` is an opaque black-box placeholder that **never** contains the enclosing interaction's messages, and participating lifelines stop/resume at its edges.

#### Fixes

- **A — per-end `IntervalConstraint` padding (`packages/schema/`, `pass2-fields.ts`, `sequence.macro.ts`).** Added optional `paddingStartToken` / `paddingEndToken` (fall back to `paddingToken`); frames now pad the **top** `space.xxl` (clears the tab above the first message label) and the **bottom** `space.sm`. `alt.bottom`/`opt.bottom` move to `m4 + 8 = 378.4 < ref.top`, eliminating the overlap without wasting vertical space. Omitted per-end fields keep legacy behavior byte-for-byte.
- **B — fragment tabs above lifeline artifacts.** Tab region + tab glyph `zIndex` raised `4`/`5` → `9`. Because `primitiveOrder` is regions `<` paths `<` glyphs, the tab text now paints above activations and messages.
- **C — new general `EncloseConstraint` (`packages/schema/`, `patch-engine.ts`, `pass2-fields.ts`, `sequence.macro.ts`).** `{ type: "enclose", entityId, targetId, axis }` grows `targetId` along `axis` to enclose `entityId`, evaluated **after** `offset` placement and never shrinking the host. The macro emits `cst_enclose_frag_tab_<fragId>` so a narrow frame grows to fit its tab (the `opt` frame is now exactly `120px` wide).
- **D — `ref` remodeled as a placeholder (`sequence.macro.ts`).** `SequenceFragment` for `kind: "ref"` now takes `afterMessageId` (not `fromMessageId`/`toMessageId`) and forbids `operands`; it emits a **parametric** opaque `zone.frame` box whose height is content-driven (`ContainConstraint` around the centered `ref` label), placed in its own `cst_distribute_timeline` slot. No `path_msg_*` lies inside it. Added a companion solver rule (**a zero cross-axis `thickness` never clobbers an intrinsic Pass-1 extent**) so an x-only interval leaves the content height intact.

#### Learnings

1. **OPAQUE ≠ CORRECT.** The ref box hid the `alt`/`ref` overlap (Bug A) behind its white fill and hid the enclosed messages (Bug D) — a "looks fine" render can still be geometrically/semantically wrong. Acceptance checks must assert **numeric frame disjointness** and **message/placeholder containment**, not just `warnings: []` (which cannot see `derived`-region overlaps).
2. **Symmetric span padding is the wrong default for annotation frames.** The tab only needs top clearance; the bottom needs almost none. Asymmetric `paddingStart`/`paddingEnd` is the general fix (and useful for Gantt lead/trail spans).
3. **A "host fits its annotation" relationship is a missing primitive.** Independent interval-sized hosts and text-sized corner tabs need an explicit `enclose` link; otherwise any wide annotation overhangs.
4. **`ref` is a placeholder, not a container.** Its slot, opacity, and message-exclusion semantics differ fundamentally from `alt`/`opt`.

#### Verification (executor)

- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **24 files / 228 tests** (baseline 24/213 at M17 release; +15 across M17 + Iteration-1: 5 sequence-macro fragment, 2 single-ref interval, 3 per-end interval, 1 schema `enclose`/per-end, 3 solver `enclose`, 1 patch-engine `enclose`), `npm run test:schema` **20 tests**, `npm run test:golden` **6 fixtures**.
- **Golden:** only `examples/sequence-fragments.*` regenerated (opaque `ref` placeholder between `m4`/`m5`, disjoint frames, tab fitting the frame, intact `opt` tab) and visually re-verified; the other **5** goldens remain byte-identical (`git diff --stat` shows only `sequence-fragments.*`).
- **Determinism:** fragment compile/solve/render re-run byte-identically; `fragments` omitted/empty still byte-identical to pre-M17 output. Fragment tabs paint after activations/messages (SVG order: `reg_act_*` → `path_msg_*` → `reg_frag_tab_*`).

### Iteration-2 — Divider Hairline Rendering (`<line>`) & Cut-Corner Operator Tab (`cut_corner`) | status: DONE

**Commit:** `81b641c` — kept on `v1.3.1` (no version bump; post-review polish of the M17 fragment rendering, following Iteration-1).

#### Why

Two rendering-polish defects remain in the M17 `sequence` combined-fragment output (visible in `examples/sequence-fragments.png`):

1. **The operand divider renders as a 1px `<rect>`, which glitches against adjacent dashes.** Every non-boolean interval-derived `Region` is painted as a `<rect>`, so a `thickness: 1` divider produces two stroked edges 1px apart; with `stroke-dasharray` they antialias into a doubled/offset dashed rule. It should be a single SVG `<line>` on the centerline.
2. **The operator tab uses the `folded_corner` note shape** (top-right cut **plus an inner crease `<path>`**). The UML frame operator pentagon is a plain rectangle whose **bottom-right** corner is cut and has **no crease**.

#### Scope (`packages/schema/`, `packages/solver/`, `packages/renderer/`, `packages/compiler/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `examples/`, `docs/`, `README.md`, `AGENTS.md`, and `PLAN.md`)

#### Confirmed Decisions (do not re-litigate)

1. **Divider:** render as a single SVG `<line>` via a **general renderer hairline rule** (not a `Path`, not a new `Region` shape). Keep the divider a `derived` `Region` so diagnostics (`PATH_CROSSING`, `PATH_COLLINEAR_OVERLAP`, `SEGMENT_ON_BORDER`) are unaffected.
2. **Hairline threshold:** `Math.min(width, height) <= 1.5px` (covers the 1px divider; 2px+ bands stay `<rect>`), gated on `style.fill === "none"`.
3. **Tab shape:** a new general `parametric` shape **`cut_corner`** with `cutRatio?: number` (default `0.4`, clamped to `[0.05, 0.5]` of `min(w, h)`) and `cutCorner?: "top-left" | "top-right" | "bottom-left" | "bottom-right"` (default `"bottom-right"`). Keep `folded_corner` for M16 notes.
4. **Release:** stay on **`v1.3.1`**; `UniversalDiagramSceneGraph.version` stays `"1.0.0"`; record as `### Iteration-2`.

#### Pre-Verified Findings (read-only against built `v1.3.1`; the executor MUST re-confirm)

1. **Divider rect branch (`packages/renderer/svg-renderer.ts`, `renderRegionElement`, ~L400–407):** the `derived` non-boolean interval branch returns a `<rect …>` using `styleAttrs`. `renderClipPathDef` is only called for `clipChildren: true` (main render loop ~L714–722); the divider sets `clipChildren: false`, so no clip def is emitted for it.
2. **Divider geometry (Iteration-1):** `reg_frag_div_<fragId>_<n>` is a `derived` region, `thickness: 1`, `tokenOverrides: { fill: "none", strokeDash: "{primitives.border.dash.dashed}", strokeWidth: "{primitives.border.width.hairline}" }`, `semanticRole: "zone.frame"`, `zIndex: 3`. Activation bars (`reg_act_*`) are `thickness` 8 → must stay `<rect>`.
3. **Tab shape today:** `reg_frag_tab_<fragId>` is `parametric` `{ shape: "folded_corner", foldRatio: 0.22 }`. `discretizeParametricShape("folded_corner", …)` (`geometry.ts` ~L190–205) cuts the **top-right** corner; `svg-renderer.ts` `case "folded_corner"` (~L380–396) adds an inner **crease** `<path>`. Pass-1 `expandForInscribedShape`/`computeInscribedInnerBox` and Pass-4 `hasFlatFace` special-case `folded_corner`.
4. **No test asserts the divider markup** (`reg_frag_div` appears only in `sequence.macro.test.ts` for bounds). The four `folded_corner` tests (schema/renderer/geometry/flowchart) must stay unchanged.
5. **Iteration-1 `enclose` coupling:** the tab's measured width feeds `cst_enclose_frag_tab_<fragId>` (grows a narrow frame to fit the tab). Changing the tab's measured size shifts the `opt` frame width — re-verify `examples/sequence-fragments.*`.

#### Implementation Plan

##### 1. Divider → SVG `<line>` (`packages/renderer/svg-renderer.ts`, `packages/renderer/__tests__/renderer.test.ts`) | status: DONE

- In `renderRegionElement`, in the interval-derived branch, **before** the `<rect>` fallback:
  - Add a module constant `const HAIRLINE_RULE_MAX_PX = 1.5;`.
  - When `style.fill === "none"` **and** `style.stroke !== "none"` **and** `style.strokeWidth > 0` **and** `Math.min(w, h) <= HAIRLINE_RULE_MAX_PX`, emit a `<line>` on the centerline:
    - horizontal (`h <= w`): `x1 = x`, `y1 = y2 = y + h/2`, `x2 = x + w`;
    - vertical (`w < h`): `y1 = y`, `y2 = y + h`, `x1 = x2 = x + w/2`;
    - attributes: `id`, `stroke`, `stroke-width`, optional `stroke-dasharray` (from `style.strokeDash`), `stroke-linecap="round"`; **no `fill`** (do not reuse `styleAttrs`).
  - Otherwise emit the existing `<rect>` (byte-identical).
- `renderClipPathDef`: defensive — return `null` for hairline rules (not exercised by the divider, which is `clipChildren: false`).
- Tests (`renderer.test.ts`): a `derived`/`interval` region with `thickness: 1`, `fill: "none"`, dashed → SVG contains `<line id="…"` and **not** `<rect id="…"`; an activation-bar-like `thickness: 8` derived region still renders `<rect`; a plain scene is unchanged.
- Guardrail: do **not** emit a `Path` divider (M17 finding #3: a path across the frame trips `PATH_CROSSING`/`PATH_COLLINEAR_OVERLAP` against the lifelines).

##### 2. `cut_corner` parametric shape (`packages/schema/`, `packages/solver/`, `packages/renderer/`) | status: DONE

- **Schema parity (`packages/schema/udsg.types.ts` + `udsg.schema.json`, 1:1):**
  - `RegionDefinition` parametric shape enum += `"cut_corner"`.
  - `cutRatio?: number` (`"minimum": 0.05`, `"maximum": 0.5`), `cutCorner?: "top-left" | "top-right" | "bottom-left" | "bottom-right"` (default `"bottom-right"`).
- **Geometry (`packages/solver/geometry.ts`):**
  - `discretizeParametricShape` shape union += `"cut_corner"`; options += `{ cutRatio?: number; cutCorner?: CutCorner }` (export a `CutCorner` union type).
  - `export function cutCornerCutSize(cutRatio, width, height) = clamp(cutRatio ?? 0.4, 0.05, 0.5) * Math.min(width, height)` (mirror `foldedCornerFoldSize`).
  - Case `"cut_corner"` → 5-vertex pentagon per `cutCorner` (bottom-right: `[x,y] → [x+w,y] → [x+w,y+h−f] → [x+w−f,y+h] → [x,y+h] → [x,y]`; mirror for the other three).
- **Pass-1 (`packages/solver/pass1-measure.ts`):**
  - `expandForInscribedShape`: add `"cut_corner"` + `cutRatio`/`cutCorner` params (threaded from `region.definition`); conservatively reserve the cut (grow the axis on the cut's horizontal/vertical side) so a centered label never clips. Over-reserve is acceptable for this annotation.
  - `computeInscribedInnerBox`: add `"cut_corner"`; inset the box away from the cut corner and reduce the affected axes by `f` plus `2 * padding`.
  - Keep `folded_corner` behavior **byte-identical**.
- **Pass-4 (`packages/solver/pass4-routing.ts`):** `hasFlatFace` add `case "cut_corner": return true;` (same rationale as `folded_corner`: `f <= 0.5 * min(w, h)` keeps all four `t = 0.5` face midpoints on flat edges).
- **Renderer (`packages/renderer/svg-renderer.ts`):**
  - `renderRegionElement` parametric switch: `case "cut_corner":` → `<polygon id=… points=… ${styleAttrs} stroke-linejoin="round"/>` (mirror `trapezoid`); **no crease**.
  - `renderClipPathDef` parametric: `if (def.shape === "cut_corner") { <polygon points=… /> }`.
- **Flowchart parity (`packages/compiler/macros/flowchart.macro.ts`):** add `"cut_corner"` to `FlowchartNodeShape`; `cutRatio?`/`cutCorner?` to `FlowchartNode`; forward onto `Region.definition` (mirrors the M16 `folded_corner`/`foldRatio` parity). Recommended, low cost.

##### 3. Sequence tab switch, golden, docs, tests | status: DONE

- `packages/compiler/macros/sequence.macro.ts` `emitFragmentTab`: tab `definition` → `{ mode: "parametric", shape: "cut_corner", cutRatio: 0.4, cutCorner: "bottom-right" }` (drop `foldRatio`).
- Regenerate `examples/sequence-fragments.{udsg.json,svg,png}` from the macro and **visually inspect the PNG**: crisp single-line divider; pentagon tab with a clean bottom-right cut and **no crease**; operator label clear of the cut; `opt` tab still encloses cleanly; `warnings: []`. The other **5** goldens must stay **byte-identical**.
- Tests:
  - `packages/compiler/__tests__/sequence.macro.test.ts`: assert `reg_frag_tab_<id>.definition` is `{ mode: "parametric", shape: "cut_corner", cutRatio: 0.4, cutCorner: "bottom-right" }`; keep the Iteration-1 geometry assertions.
  - `packages/schema/__tests__/udsg.schema.test.ts`: accept `cut_corner` with/without `cutRatio`/`cutCorner`; reject unknown `cutCorner`, out-of-range `cutRatio`, and unknown extra props.
  - `packages/solver/__tests__/geometry-routing-determinism.test.ts`: `cut_corner` discretizes to a 5-vertex pentagon with the cut at the requested corner; a centered label stays inscribed; port projection stays on flat edges.
  - `packages/renderer/__tests__/renderer.test.ts`: `cut_corner` renders a `<polygon>` + matching `<clipPath>` (and **no** crease `<path>`); plus the §1 `<line>` divider case.
  - `packages/compiler/__tests__/flowchart.macro.test.ts` (if parity added): `cutRatio`/`cutCorner` forwarding.
- Docs (all headers stay `v1.3.1`):
  - `references/udsg-spec.md`: add `cut_corner` (`cutRatio`/`cutCorner`) to the parametric shapes; note the `derived` hairline rule renders as a single SVG `<line>`.
  - `references/macros-catalog.md`: sequence tab is a `cut_corner` pentagon (bottom-right cut).
  - `SKILL.md`: shape list + fragment-tab wording.
  - `docs/architecture-note.md`: §4 parametric shapes list (`cut_corner`), §8 renderer note (hairline rule → `<line>`).
  - `README.md` / `AGENTS.md`: shape/marker lists if they enumerate shapes.
  - `packages/renderer/__tests__/skill-recipes.test.ts`: keep the `folded_corner` guardrail; optionally assert `cut_corner` is documented.

##### 4. Iteration-2 bookkeeping (`PLAN.md`) | status: DONE

- Keep `v1.3.1` (no version bump) and `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` and syncs `skills/universal-diagram/`), then the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
- Mark §1–§4 and this Iteration-2 heading `DONE` with the commit hash and exact test counts, and regenerate only `examples/sequence-fragments.*`.

#### Acceptance Criteria

- The operand divider renders as a single SVG `<line>` (no doubled/dashed-edge glitch); activation bars and every other region render unchanged.
- The fragment operator tab is a `cut_corner` pentagon (bottom-right cut, **no crease**); the label stays inside; the `opt` frame still enclose-fits the tab; `warnings: []`.
- `cut_corner` is schema-valid, discretized, inscribed, port-projected, and rendered end-to-end (schema + solver + renderer suites).
- Only `examples/sequence-fragments.*` changes; the other 5 goldens are byte-identical.
- Full gate green; determinism preserved (`JSON.stringify` / `Buffer.compare`).

#### Guardrails

- Never add ad-hoc exemptions to `packages/solver/diagnostics.ts`; never emit a `Path` divider; never regenerate or weaken the other 5 goldens.
- Keep `folded_corner` for M16 notes (recipes/tests) byte-identical.
- No domain-specific conditionals in `packages/solver/` or `packages/renderer/` — the `<line>` rule and `cut_corner` are geometric/general.

#### Verification (executor)

- **Pre-verified findings re-confirmed** against the built `v1.3.1` packages (read-only probes): (1) the operand divider solved to `bounds { width: 433.39, height: 1 }`, `fill: "none"`, `strokeDash [6,4]`, and rendered as `<rect … height="1" …/>`; (2) the activation bar (`thickness: 8`) rendered as `<rect … rx="2"/>`; (3) `reg_frag_tab_*` was `{ mode: "parametric", shape: "folded_corner", foldRatio: 0.22 }` rendering a `<g data-shape="folded_corner">` (outer pentagon + inner crease); (4) no test asserted the divider markup (`reg_frag_div` appeared only for bounds); (5) the tab's measured width fed `cst_enclose_frag_tab_*` (the `opt` frame grew to fit the tab).
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **24 files / 233 tests** (baseline 24/228 at Iteration-1; +5: 1 schema `cut_corner`, 2 renderer `<line>`/`cut_corner`, 1 solver `cut_corner`, 1 flowchart `cut_corner` forwarding), `npm run test:schema` **21 tests**, `npm run test:golden` **6 fixtures**.
- **Golden byte-parity:** only `examples/sequence-fragments.*` regenerated — the divider is now a single `<line … stroke-linecap="round"/>`, the tabs are `<polygon>` pentagons (bottom-right cut, no crease), and the `opt` frame widened to enclose-fit the tab; the other **5** goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`) remain **byte-identical**. PNG visually verified (`warnings: []`).
- **Determinism & guardrails:** fragment compile/solve/render re-run byte-identically; `folded_corner` output is byte-identical; no `LayoutWarningCode` or `packages/solver/diagnostics.ts` change; the divider stays a `derived` `Region` (never a `Path`); `cut_corner` is geometric/general (no domain conditionals).

---

## Milestone-18 — `v1.3.2` `structure` — Structural Classifier Macro (Class / Object / Profile / Package / Component / Deployment / Composite Structure) | status: DONE

**Commit:** `2db837c` (Plan refinement) · `d919db4` (Session 4: `class-model` golden, `structure` skill docs, `v1.3.1` → `v1.3.2` release)

### Scope (`packages/solver/`, `packages/compiler/macros/structure.macro.ts`, `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`, `packages/compiler/__tests__/`, `packages/solver/__tests__/`, `skills/universal-diagram/`, `docs/architecture-note.md`, `examples/`, `packages/opencode-plugin/`, manifests, and `PLAN.md`)

**Why:** the structural umbrella (UML *structure* superfamily: one shared classifier-box engine). Reuses: M16 markers (`triangle_hollow`/`diamond_hollow`), `mount` (ports/tabs), `folded_corner` (notes), underline (objects), `EncloseConstraint` (narrow-host tab enclosure), and flush compartment containment. Auditing the live `v1.3.1` solver against compartmented nodes, multi-anchor multiplicities, `component` left tabs, and `package`-to-`package` edges uncovered five general solver interactions that must be hardened in §0 before building the macro in §1.

### Pre-Verified Findings & Probe Gate (executor re-confirms against built `v1.3.1` before editing)

1. **Compartment sub-regions & Pass-4 obstacle inflation:** Modeling compartments as a wrapper `reg_node_<id>` (`ContainConstraint stack_v`, `align: "stretch"`, `paddingToken: "space.none"`, `gapToken: "space.none"`) containing flush `reg_comp_*` children triggers three issues unless fixed generally in §0:
   - **Paint order (`svg-renderer.ts:843`):** `"reg_comp_" < "reg_node_"` alphabetically, so at equal `zIndex` the wrapper's fill hides its children, whereas putting `reg_comp_*` above `reg_node_*` muddies the outer border. **Macro fix:** `reg_comp_*` paints at `zIndex: 10` (inheriting fill + `cornerRadius: 0` + hairline `neutral.400` seam stroke), `reg_node_*` paints at `zIndex: 11` with `fill: "none"` (crisp outer frame on top), and compartment glyphs paint at `zIndex: 12`.
   - **Obstacle inflation (`pass4-routing.ts:827, 1851, 3770`):** `collectObstaclesForPath` and `nonInflatedObstacleBounds` skip `startTargetId` / `endTargetId` (`reg_node_*`) but **not** their `ContainConstraint` child regions (`reg_comp_*`), inflating `reg_comp_*` `10px` outside `reg_node_*`—which breaks the `<= 16px` collinear fast-path and swallows mounted ports. Likewise, `collectLabelObstacles` and `detectSegmentsOnBorder` (`diagnostics.ts:266`) do not exclude contained descendants of `ownTargets`, causing multiplicity `LABEL_OVERLAP` / `SEGMENT_ON_BORDER`. **General fix (§0):** exclude non-free `ContainConstraint` descendants of `ownTargets` (and decorative un-targeted `MountConstraint` sub-regions of `ownTargets`).
2. **Multi-anchor Dagre extent overwrite (`pass2-fields.ts:1038-1049`):** `edgeLabelByPath.set(cst.targetId, ...)` overwrites earlier `AnchorConstraint`s on the same `Path`. With `fromMultiplicity` + `label` + `toMultiplicity`, Dagre reserves space for only one label, leaving `ranksep = 48px` too tight and causing `LABEL_OVERLAP` (plus Y-only nudges in `LR` mode). **General fix (§0):** accumulate `edgeLabelByPath` extents across all `AnchorConstraint`s targeting the same `Path`.
3. **Dagre drops `free` container edges & wraps `freeContainers` in array order (`pass2-fields.ts:814, 1065`):** `solveTopologicalField` skips `g.setEdge` whenever an endpoint resolves to `freeGroupIds`, so `package -> package` or `artifact -> node` edges do not rank in Dagre (packages sit side-by-side in `TB` mode, and notes attached to packages float to rank 0). Also `wrapFreeGroupContainers` iterates in array order, so an outer container listed before an inner container wraps the inner's uninitialized `(fieldPad, fieldPad)` box. **General fix (§0):** resolve `freeGroupIds` endpoints to a deterministic leaf descendant inside `g.setEdge` (skipping same-cluster pairs), and order `freeContainers` bottom-up inside `wrapFreeGroupContainers`.
4. **Package tab shape & `EncloseConstraint` timing (`pass2-fields.ts:1142-1152`):** `folded_corner` draws a sticky-note paper crease; UML package tabs are sharp rectangles (`shape: "rectangle"`, `cornerRadius: "{primitives.radius.none}"`). Furthermore, `MountConstraint(position: "top", at: 0.25)` overhangs the left edge when `tab.width > 0.5 * body.width`, while `OffsetConstraint` + `EncloseConstraint` currently runs **before** `wrapFreeGroupContainers` (`pass2-fields.ts:1142`). **General fix (§0):** run `evaluateFieldEncloses` after `wrapFreeGroupContainers` and `evaluateFieldMounts` in `solveTopologicalField` (matching `solveTrackField`/`solveCartesianField` semantics for post-wrap annotations), and center/align package tabs cleanly without overhang.
5. **Golden safety:** Confirm all 6 existing goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`) remain byte-identical after §0.

### Execution Split (4 Sessions — Stop Conditions for Executor Agents)

Implement Milestone-18 across **four self-contained sessions** (pick up the first session whose sections are still `status: TODO`). Every session must leave the repository green on `v1.3.1` (except Session 4, which ships `v1.3.2`) and stop cleanly without bleeding into later sessions:

1. **Session 1 — Pre-Verified Probes & General Solver Hardening (`§0`):**
   - **Goal:** Re-run read-only probes against built `v1.3.1` to confirm the 4 solver interactions above; implement all `§0` Pass-2 (`pass2-fields.ts`), Pass-4 (`pass4-routing.ts`), and Diagnostics (`diagnostics.ts`) hardening plus solver unit tests (`packages/solver/__tests__/`); confirm all 6 existing goldens stay byte-identical.
   - **Stop here (do NOT implement in Session 1):** `packages/compiler/macros/structure.macro.ts` (`§1`/`§2`), `examples/class-model.*` (`§3`), `skills/universal-diagram/` / `docs/architecture-note.md` (`§3`), or the `1.3.2` version bump (`§4`). Keep all versions at `v1.3.1`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (syncs `packages/opencode-plugin/` and verifies 6-golden byte-parity), mark `§0` `status: DONE` in `PLAN.md` with commit hash and gate counts, and stop.

2. **Session 2 — Core Classifier Macro Engine (`§1` — `class` / `interface` / `enum` / `object` / `stereotype` / `metaclass` / `artifact` / leaf `node`, Compartments, Relationships & Notes):**
   - **Goal:** Implement `packages/compiler/macros/structure.macro.ts` for the 8 non-container classifier kinds, `compartments[]` (`zIndex: 10/11/12` layering), `stereotype` overrides, `icon`+`stereotype` row regions, `object` underline, all 10 `relationships[]` presets + marker overrides + multiplicities (`t = 0.15/0.85`), `notes[]`, and `[UDSG StructureMacro]` validation; wire `"structure"` into `macro-compiler.ts` + `packages/compiler/index.ts`; add core unit tests in `packages/compiler/__tests__/structure.macro.test.ts` and visually inspect `/tmp/opencode/` smoke PNGs.
   - **Stop here (do NOT implement in Session 2):** `package`, `component`, `part`, `tabs`, `ports[]`, or `parent` container nesting (`§2` — omit/reject cleanly until Session 3 so no unimplemented schema options ship), `examples/class-model.*` / docs (`§3`), or the `1.3.2` version bump (`§4`). Keep all versions at `v1.3.1`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (6 existing goldens byte-identical), mark `§1` `status: DONE` in `PLAN.md` with commit hash and gate counts, and stop.

3. **Session 3 — Structural Containers, Tabs, Ports & Composite Structure (`§2` — `package` / `component` / `node` nesting, `part`, `ports[]`):**
   - **Goal:** Extend `packages/compiler/macros/structure.macro.ts` with `package` (sharp `rectangle` tab + solid sharp `zone.boundary` body + `EncloseConstraint`), `component` (`‹component›` + `tabs` dual left-edge `MountConstraint`s), `part`, `ports[]` (`reg_port_<nodeId>_<portId>` + port-targeted relationships), and 2-pass bottom-up `parent` containment (`ContainConstraint(layout: "free")`, rejecting `compartments` + `parent` conflict, self-parenting, and cycles); extend `structure.macro.test.ts` to cover all 11 kinds, nested/out-of-order `parent`s, and `ports[]` + visually inspect `/tmp/opencode/` PNGs for both a Package diagram and a Component/Composite Structure diagram.
   - **Stop here (do NOT implement in Session 3):** `examples/class-model.*` / `examples/__tests__/golden.test.ts`, `skills/universal-diagram/` / `docs/architecture-note.md` docs (`§3`), or the `1.3.2` version bump (`§4`). Keep all versions at `v1.3.1`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (6 existing goldens byte-identical), mark `§2` `status: DONE` in `PLAN.md` with commit hash and gate counts, and stop.

4. **Session 4 — Golden, Skill Docs & `v1.3.2` Release (`§3` + `§4`):**
   - **Goal:** Author and visually inspect `examples/class-model.{macro.json,udsg.json,svg,png}` (`warnings: []`) + add the 7th block to `examples/__tests__/golden.test.ts`; update all 5 `skills/universal-diagram/` docs + `docs/architecture-note.md` §5 (keeping `skill-recipes.test.ts` regex assertions intact and adding a `warnings: []` `structure` recipe); bump `1.3.1` → `1.3.2` across all manifests/tests (`§4`) and rebuild `packages/opencode-plugin/`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**7** goldens; first **6** byte-identical), mark `§3`, `§4`, and Milestone-18 `status: DONE` in `PLAN.md` with commit hash(es) and exact test counts.

### Implementation Plan

#### 0. General Tier-2 Solver Hardening (`packages/solver/pass2-fields.ts`, `packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`, `packages/solver/__tests__/`) [Session 1] | status: DONE

> **Session 1 complete — commit `4a208d4`.** Re-confirmed all 4 Pre-Verified Findings with read-only probes against the built `v1.3.1` `dist/` packages, then implemented §0. Gate: `npm run build` + `npm run typecheck` clean; `npm test` **241 passed / 25 files** (`packages/solver/__tests__/tier2-structure-hardening.test.ts` adds 8, of which 5 fail against the pre-§0 `v1.3.1` solver); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical (`examples/` untouched). All versions stay `v1.3.1`.
> **Deviation (justified):** the contained-descendant exclusion is scoped to `ContainConstraint` children that are **border-flush** with their host (touching a host edge) rather than all non-free descendants. A blanket exclusion changed `examples/mlops-delivery-loop.svg` (its inset `reg_badge_*` circles legitimately keep connectors clear of the node interior); the flush rule confines the fix to inflating compartments (`reg_comp_*`, `paddingToken: "space.none"` + `gapToken: "space.none"` + `align: "stretch"`) while keeping the goldens byte-identical.

- **Pass 2 (`packages/solver/pass2-fields.ts`):**
  - **Accumulate multi-anchor path label extents (`solveTopologicalField`):** when multiple `AnchorConstraint`s target the same `Path`, accumulate `width` and `height` on `edgeLabelByPath` (e.g., sum along the rank axis + `space.xs` gap, `max` across the cross axis—or sum both when direction-agnostic—so Dagre's `ranksep` / `nodesep` clears `fromMultiplicity` + `label` + `toMultiplicity`).
  - **Compound-cluster edge ranking (`solveTopologicalField`):** when `resolveDagreTarget` lands on a `freeGroupId`, recursively pick a deterministic leaf non-group child node inside that cluster for `g.setEdge(...)` ranking (skipping edges whose resolved endpoints share the same leaf or same cluster); Pass 4 routing still targets the container `Region` directly.
  - **Bottom-up `wrapFreeGroupContainers` & post-wrap `EncloseConstraint`:** topologically order `freeContainers` deepest-first inside `wrapFreeGroupContainers` (defending nested `parent` chains regardless of input order), and invoke `evaluateFieldEncloses` **after** `wrapFreeGroupContainers` and `evaluateFieldMounts` in `solveTopologicalField` so enclosed tabs widen narrow containers cleanly.
- **Pass 4 & Diagnostics (`packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`):**
  - **Contained-descendant & decorative-mount exclusion for `ownTargets`:** add a shared pure helper collecting non-free `ContainConstraint` child `Region` descendants (plus un-targeted `MountConstraint` sub-regions—those not targeted by any `Path`) of `startTargetId` / `endTargetId`:
    - Exclude those descendants in `collectObstaclesForPath`, `collectLabelObstacles`, and `detectSegmentsOnBorder` (`diagnostics.ts`) so interior compartments and decorative tabs on a node's own border never inflate past the host face or trigger false `LABEL_OVERLAP` / `SEGMENT_ON_BORDER`.
    - In `runPass4Routing` (`nonInflatedObstacleBounds`), when targeting a `MountConstraint` port, also include its `parentRegionId`'s contained child `Region`s so a `12×12` port on a compartmented node stays un-swallowed.
- **Solver tests:** Add unit tests covering: (a) `<= 16px` collinear straight-line snap between flush-compartmented `ContainConstraint(stack_v, align: "stretch")` regions; (b) `MountConstraint` port on a compartmented host stays collinear-snap eligible; (c) multi-anchor `Path` (`0.15` / `0.5` / `0.85`) clears Dagre ranksep with `warnings: []`; (d) `freeGroupId -> freeGroupId` Dagre ranking + bottom-up nested `freeContainers` regardless of declaration order. Re-confirm all 6 goldens stay byte-identical.

#### 1. Core Classifier Macro Engine (`packages/compiler/macros/structure.macro.ts`, `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`, `packages/compiler/__tests__/structure.macro.test.ts`) [Session 2] | status: DONE

> **Session 2 complete — commit `5d6568b`.** Implemented the 8 leaf classifier kinds (`class` / `interface` / `enum` / `object` / `stereotype` / `metaclass` / `node` / `artifact`) with auto/override/`""`-suppressed stereotypes, `icon`+`stereotype` transparent `stack_h` header rows, and `object` underlines; compartment layering (`reg_node_*` transparent `zIndex: 11` frame over flush `reg_comp_*` `zIndex: 10` seam bands); all 10 `relationships[]` presets + explicit `fromMarker`/`toMarker` overrides + `t = 0.15` / `0.85` multiplicities; `notes[]` folded-corner callouts; and `[UDSG StructureMacro]` validation. Wired `"structure"` into `macro-compiler.ts` / `packages/compiler/index.ts` (plus the MCP server macro unions). Gate: `npm run build` + `npm run typecheck` clean; `npm test` **247 passed / 26 files** (`packages/compiler/__tests__/structure.macro.test.ts` adds 6); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical (`examples/` untouched). All versions stay `v1.3.1`; `/tmp/opencode/` smoke PNGs visually inspected (all 8 kinds, 10 relationships, compartments, multiplicities, folded-corner note).
> **Deferred to Session 3 (`§2`):** `package` / `component` / `part` kinds, `tabs`, `ports[]`, and `parent` nesting — currently rejected cleanly (container kinds as invalid kinds; no `tabs`/`ports`/`parent` schema fields shipped).
> **Follow-up (Session-2 visual review) — hollow-marker rendering fix — commit `1aa4754`.** While inspecting the Session-2 smoke renders, found that `triangle_hollow` / `diamond_hollow` / `circle_hollow` relationship heads rendered visually **filled**. **Root cause:** `renderMarkerDef` anchored each closed hollow head's `refX` at its **outer tip**, and SVG draws the connector stroke all the way to the path endpoint, so the line ran straight through the transparent interior. This predates M18 (introduced with the M16 hollow markers, `2bd35a4`) and affects **any** diagram using them, not just `structure` — a path-only trim cannot fix it, since a marker is positioned by the path endpoint (shortening the path moves the marker with it). **Fix (`packages/renderer/svg-renderer.ts`, renderer-only; no solver/macro change):** anchor each hollow head at its **inner (line-facing) edge** (`refX` = base for `triangle_hollow`/`diamond_hollow`, near rim for `circle_hollow`) **and** trim the connector's visible stroke by the marker depth (`size − 2·pad`, or `2r` for the ball) via `resolveVisibleStrokePathData` / `trimPolylineEndpoints` / `hollowMarkerStrokeTrim`, so the tip still lands exactly on the target border while the stroke stops at the base. Filled/open heads (`arrow_filled` / `arrow_open` / `diamond` / `circle` / `bar`) and non-polyline curves keep exact solved geometry. Added a `packages/renderer/__tests__/renderer.test.ts` regression (inner-edge `refX`, `6.2px` trim on both endpoints, open heads untrimmed). Gate: `npm run build` + `npm run typecheck` clean; `npm test` **248 passed / 26 files**; `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical (none use hollow markers). All versions stay `v1.3.1`.

- Input (`StructureMacroInput` — Session 2 implements leaf classifier fields; `tabs`, `ports`, `parent`, and `package`/`component`/`part` kinds unlock in Session 3 `§2`):
  ```jsonc
  {
    "macro": "structure",
    "themeId": "blueprint-light",
    "direction": "TB",                       // "TB" | "LR" | "BT" | "RL" (default "TB")
    "nodes": [
      {
        "id": "oauth_client",
        "kind": "class",                     // Session 2: class | interface | enum | object | stereotype | metaclass | node | artifact (+ package | component | part in §2)
        "label": "OAuthClient",
        "stereotype": "entity",              // optional override ("" suppresses auto stereotype)
        "icon": "monitor",                   // optional name-compartment icon
        "compartments": [                    // optional (default: none)
          { "items": ["- id: string", "+ redirectUri: URI"] },
          { "items": ["+ authorize(): Redirect"] }
        ],
        "semanticRole": "entity.primary",
        "maxLabelWidth": 200,
        "tokenOverrides": {}
      }
    ],
    "relationships": [
      {
        "id": "rel_gen",                     // optional; defaults to `${from}_to_${to}` (+ `_${idx}` on collision)
        "from": "oauth_client", "to": "abstract_client", // node.id (or port.id in §2)
        "kind": "inheritance",               // association | directed_association | inheritance | realization | aggregation | composition | dependency | include | extend | deploy
        "fromMultiplicity": "1", "toMultiplicity": "1..*",
        "label": "extends",                  // optional
        "fromPort": "auto", "toPort": "auto",
        "fromMarker": "none", "toMarker": "triangle_hollow", // optional overrides
        "curveType": "orthogonal"
      }
    ],
    "notes": [
      { "id": "note_pkce", "text": "PKCE required for public clients", "attachTo": "oauth_client", "side": "left" }
    ]
  }
  ```
- **Leaf kind presets (all kinds use `cornerRadius: "{primitives.radius.none}"` across all 4 themes):**
  - Auto stereotypes (unless `node.stereotype` overrides or is `""`): `interface` → `"‹interface›"`, `enum` → `"‹enumeration›"`, `stereotype` → `"‹stereotype›"`, `metaclass` → `"‹metaclass›"`, `node` → `"‹node›"`, `artifact` → `"‹artifact›"` (plus `component` → `"‹component›"` in `§2`); `class` and `object` have no auto stereotype.
  - `object`: `glyph_node_<id>` sets `content.decoration: "underline"`.
  - `icon` + `stereotype`: when both are present, wrap `[glyph_icon_<id>, glyph_node_<id>]` in a transparent `stack_h` row region (`reg_header_row_<id>`) below `glyph_stereo_<id>` inside `stack_v`.
- **Relationship presets (use `semanticRole: "connector.sync"` + `tokenOverrides: { strokeDash: "{primitives.border.dash.dashed}" }` for dashed UML lines so stroke color stays neutral across themes and bypasses `connector.async`'s satellite keep-out pass):**
  - `association`: solid, `none` / `none`
  - `directed_association`: solid, `none` / `arrow_open`
  - `inheritance`: solid, `none` / `triangle_hollow`
  - `realization`: dashed, `none` / `triangle_hollow`
  - `aggregation`: solid, `diamond_hollow` **start** / `none`
  - `composition`: solid, `diamond` **start** / `none`
  - `dependency`: dashed, `none` / `arrow_open`
  - `include` / `extend`: dashed, `none` / `arrow_open` + default `"‹include›"` / `"‹extend›"` label
  - `deploy`: dashed, `none` / `arrow_open` + default `"‹deploy›"` label
  - Explicit `fromMarker` / `toMarker` override the preset markers; multiplicity labels (`fromMultiplicity` / `toMultiplicity`) anchor at `t = 0.15` / `t = 0.85` (no hardcoded `offset`, preserving Pass-4 avoidance).
- **Compartments:**
  - When `compartments` is omitted/empty, emit a single `reg_node_<id>` (`ContainConstraint`, `paddingToken: "space.md"`).
  - When `compartments.length > 0`, emit wrapper `reg_node_<id>` (`zIndex: 11`, `tokenOverrides: { fill: "none", cornerRadius: "{primitives.radius.none}", ... }`, `ContainConstraint(layout: "stack_v", align: "stretch", paddingToken: "space.none", gapToken: "space.none")`) containing `reg_comp_<id>_header` (`zIndex: 10`, `align: "center"`, `paddingToken: "space.md"`) + `reg_comp_<id>_<n>` (`zIndex: 10`, `align: "start"`, `paddingToken: "space.md"`, `glyph.content.align: "left"`, `items.join("\n")` — empty `items: []` renders a compact blank band). Both inherit the node's fill and use hairline `neutral.400` seam strokes; `reg_node_<id>` paints the crisp outer border on top (`zIndex: 11`), and glyphs paint at `zIndex: 12`.
- **Notes:** `folded_corner` region (`reg_note_<id>`) + contained text (`glyph_note_<id>`) + dashed `orthogonal` anchor `Path` (`path_note_<id>_to_<target>`, `connector.sync` + `strokeDash: "{primitives.border.dash.dashed}"`, `stroke: "{primitives.color.neutral.400}"`, no arrowheads); map `side` to Dagre edge direction (`TB`: `"top"`/`"left"` → `note -> attachTo`, `"bottom"`/`"right"` → `attachTo -> note`; `LR`: `"left"`/`"top"` → `note -> attachTo`, `"right"`/`"bottom"` → `attachTo -> note`) using `"auto"` ports when perpendicular so Dagre never forces wraparound bends.
- **Deterministic IDs (Session 2):** `field_root`, `reg_node_<id>`, `reg_comp_<id>_header`, `reg_comp_<id>_<n>`, `reg_header_row_<id>`, `glyph_stereo_<id>`, `glyph_icon_<id>`, `glyph_node_<id>`, `glyph_comp_<id>_<n>`, `path_<relId>`, `glyph_rel_<relId>`, `glyph_rel_<relId>_from_mult`, `glyph_rel_<relId>_to_mult`, `reg_note_<id>`, `glyph_note_<id>`, `path_note_<id>_to_<target>`, `cst_*`.
- **Validation, wiring & tests:** Reject invalid IDs (`ENTITY_ID_REGEX`), duplicate node/relationship/note IDs, unknown relationship/note targets, and invalid `kind` / `direction` / `side` (`[UDSG StructureMacro]` prefix). Wire `"structure"` into `MacroInput`, `isMacroInput`, `compileMacro`, and `packages/compiler/index.ts`. Add `packages/compiler/__tests__/structure.macro.test.ts` covering all 8 leaf kinds (`object` underline, `icon`+`stereotype`, stereotypes), all 10 relationship presets + marker overrides, flush compartment bounds + single outer border + `warnings: []` with multiplicities, note shape + anchor path, determinism, and validation errors + inspect `/tmp/opencode/` smoke PNGs.

#### 2. Containers, Tabs, Ports & Composite Structure (`packages/compiler/macros/structure.macro.ts`, `packages/compiler/__tests__/structure.macro.test.ts`) [Session 3] | status: DONE

> **Session 3 complete — commit `0b47494`.** Extended the macro with `package` / `component` / `part` kinds, order-independent `parent` nesting (`ContainConstraint(layout: "free")`, compiled bottom-up), `tabs`, and `ports[]` + port-targeted relationships. Gate: `npm run build` + `npm run typecheck` clean; `npm test` **26 files / 255 tests** (`structure.macro.test.ts` grows 6 → 13: all 11 kinds, package empty/populated/nested, component tabs, `part`+`ports[]` composite structure, bare/dotted port endpoints, node+artifact deploy, order-independent nesting, and the new validation errors); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical (`examples/` untouched). All versions stay `v1.3.1`; `/tmp/opencode/` Package + Component/Composite-Structure PNGs visually inspected (`warnings: []`).
> **Design decisions (justified):**
> - **Package tab & nested-tab collision:** the tab is mounted on top (`at: 0.5`) and grown-to-fit via `EncloseConstraint(axis: "x")`; a package's free-container padding is `space.xl` with the tab's inner padding `space.xs`, so `pad >= tabHeight` and stacked nested-package tabs never overlap (verified warning-free at 2- and 3-deep nesting). Empty packages render the sharp `zone.boundary` body + tab (no `ContainConstraint`).
> - **Component decorative tabs:** the two 12×6 left-edge mounts are suppressed when the component declares a `left` port, since a decorative mount and a functional port on the same edge would trigger a `REGION_OVERLAP` that §0's decorative-mount exclusion (scoped to path diagnostics) does not cover.
> - **Port spacing:** a port straddling a host face consumes `6px` of the Dagre rank gap, so a port-to-external-node edge in a tightly-ranked `LR` field can trip `SHORT_SEGMENT`; the composite-structure recipe connects ports to contained `part`s (long, straight runs), which is warning-free. This is a pre-existing mount/rank-spacing characteristic (also present in `mount-constraint.test.ts`), not a macro regression.
> - **Emission order:** classifier nodes emit bottom-up (deepest nesting first) with an id tie-break so output is byte-identical regardless of `parent` declaration order.

- **Schema additions (`StructureMacroInput`):** unlock `"package" | "component" | "part"` in `StructureNodeKind`, plus optional `tabs?: boolean` (`component` default `true`), `ports?: Array<{ id: string; label?: string; position: "top" | "bottom" | "left" | "right"; at?: number; semanticRole?: string }>`, and `parent?: string` on `StructureNode`, plus port-targeted `relationships[].from`/`to` (`nodeId.portId` / unique port id).
- **Container & mount presets:**
  - `component`: auto stereotype `"‹component›"` (unless overridden/suppressed); when `tabs !== false`, emit two compact rectangular `MountConstraint` regions (`reg_comp_tab_<id>_0` / `_1`, `width: 12, height: 6`, `position: "left"`, `at: 0.22` and `0.40`, matching component fill/stroke, excluded as decorative mounts by §0).
  - `package` (empty or populated with `parent` children): sharp-cornered `zone.boundary`-styled body (`cornerRadius: "{primitives.radius.none}"`, `strokeDash: "{primitives.border.dash.solid}"`) + sharp-cornered `rectangle` tab (`reg_pkg_tab_<id>`, `entity.secondary` / matching fill, `cornerRadius: "{primitives.radius.none}"`) holding `glyph_node_<id>`, mounted cleanly on `top` (`MountConstraint` `at: 0.5` with `EncloseConstraint(axis: "x")` or `OffsetConstraint` + `EncloseConstraint` + `space.xl` top padding so tabs never overhang narrow bodies or collide with children).
  - Container nodes (`parent` children targeting a `package`, `component`, `node`, or `class`): 2-pass node/parent registration (order-independent `parent` declarations), compile `ContainConstraint(layout: "free")` **bottom-up** (deepest nested parent first), using `zone.boundary` (solid sharp) for `package` and `entity.primary` (sharp) for composite containers (`class`/`component`/`node`).
  - `part` & `ports[]`: `part` renders as a sharp-cornered internal composite-structure box (no auto stereotype); `ports[]` emit `reg_port_<nodeId>_<portId>` (`MountConstraint` on `reg_node_<nodeId>` with `position`, `at`, optional `label` via `ContainConstraint` `space.xs` or `12×12` bare square), connectable in `relationships[]`.
- **Validation & tests (`structure.macro.test.ts`):** Reject duplicate port IDs, unknown port targets, unknown `parent` targets, self-parenting, `parent` cycles, node with both `compartments` and `parent` children (`containByParent` allows one `ContainConstraint` per parent), and invalid `ports[].position` (`[UDSG StructureMacro]`). Extend `structure.macro.test.ts` with `package` (empty + populated + nested), `component` (`tabs: true`/`false`), `node`+`artifact` deployment, `part`+`ports[]` composite structure, out-of-order `parent` declarations, `warnings: []`, and determinism; render and visually inspect `/tmp/opencode/` PNGs for both a Package diagram and a Component/Composite Structure diagram.

##### Session 3 Iteration-1 — Reverse-Test Defects: Composite-Container Edge/Port Geometry | status: DONE

> **Iteration-1 complete — commit `d842f16`.** Both defects fixed generally in the solver and guarded by two new diagnostics. Gate: `npm run build` + `npm run typecheck` clean; `npm test` **27 files / 260 tests** (`packages/solver/__tests__/path-through-port-label.test.ts` adds 5); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical.
> **F1 fix:** `resolveEndpointPointAndPort` (`packages/solver/pass4-routing.ts`) now nudges a face-centre endpoint (`t = 0.5`, no explicit `t` / slot / Pass-2 axial lock) off the footprint of any decorative (un-targeted) `MountConstraint` on the resolved host (`softFaceAvoidT`), so a connector never lands on a port it does not target. Verified on `examples/stress-container.*`: the realization now attaches at `y = 668.2` (clear of the `http` port's `[672.8, 697.6]`).
> **F2 fix:** the orthogonal router now adds **uncovered** node label-`Glyph` boxes (labels of permeable containers / free wrappers / endpoint-hosting Regions — i.e. Regions excluded as obstacles) to its obstacle set, so a connector routes around a container title instead of through it. Verified: the `deploy` edge detours around `‹component› ApiGateway`.
> **Diagnostics (safety net):** new `PATH_THROUGH_PORT` (a segment through a decorative port on the path's own endpoint host) and `PATH_THROUGH_LABEL` (a segment crossing another node's label; UML lifelines and labels inside a mounted sub-Region are exempt). Synced `diagnostics.ts`, `SKILL.md` (Invariant 8 + Stage 2), `udsg-spec.md` §5, and both `skill-recipes.test.ts` allowlists.
> **Deviation (justified):** F2 is fixed via the router's **obstacle set** rather than an endpoint-`t` nudge — the crossed title belongs to the *container* (not the path's endpoint host), so the endpoint-nudge mechanism could not reach it. The router change is golden-safe (all 6 byte-identical).

**Why:** a read-only reverse test of the untracked `examples/stress-container.*` fixture (vision-read the PNG → compare against the SVG geometry → trace the SVG back to `stress-container.macro.json` and the `stress-container.udsg.json` sidecar) confirmed the fixture renders `warnings: []` and traces faithfully end-to-end, but surfaced **two silent visual/semantic defects** that no existing diagnostic catches. Both are general to composite containers (`ContainConstraint(layout: "free")`), not specific to the fixture. Findings + reproduction notes: `/tmp/stress-container.findings.md` (recreate from the fixture if the sandbox temp is gone).

**Scope (`packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`, `packages/solver/__tests__/`, `skills/universal-diagram/` (only if a new `LayoutWarningCode` is added), and `PLAN.md`).** No macro/schema change is expected.

###### Findings

1. **F1 — an unused port impersonates a live connection (semantic misread).** `reg_port_comp_gateway_http_in` bounds `x[218.18,258.79] y[672.80,697.60]` → centre `(238.49, 685.20)`. The `realization` `path_comp_gateway_to_iface_identity` starts at exactly `(238.49, 685.20)`: the container `reg_node_comp_gateway` spans `y[478,892.4]`, so the edge exits the left face's vertical centre — precisely where `at: 0.5` mounts the port. The port (zIndex 11) paints over the path (zIndex 5), so the connector appears to emanate from the port's left edge. The port is **unwired** (no path references `reg_port_comp_gateway_http_in` — verified in the sidecar). Net effect: the diagram reads as “ApiGateway realizes IIdentity *through the http port*”, which is false.
2. **F2 — an edge strikes through the container's header title (visual defect).** The `deploy` `path_artifact_jar_to_comp_auth` is the vertical line `x = 325.37, y[205.2, 567.6]`. It enters `reg_node_comp_gateway` at `y = 478` (top border) and runs to `comp_auth` at `y = 567.6`. The container's header glyphs — `glyph_stereo_comp_gateway` `x[262.49,356.26] y[502.0,518.8]` and `glyph_node_comp_gateway` `x[262.49,349.56] y[534.8,551.6]` — both contain `x = 325.37`, so the line crosses the `‹component›` and `ApiGateway` text.
3. **Vision self-correction (methodology caveat).** The PNG's arrowhead into `IIdentity` was read as an open arrow; the SVG proves `marker_triangle_hollow` (realization). Low-resolution hollow triangles resemble open arrows — vision review alone is not authoritative for marker discrimination.

###### Root cause

- **F1 (solver; a consequence of §0).** M18 §0 excludes un-targeted `MountConstraint` sub-regions of `ownTargets` from obstacle inflation (`collectObstaclesForPath`, `nonInflatedObstacleBounds`, `collectLabelObstacles`, `detectSegmentsOnBorder`). Consequence: a `Path` whose `start`/`end` target **is** the host `Region` is *not* repelled by an unused decorative port mounted on that host, and Pass-4's exit-point selection for the host face lands on the face centre — identical to the port's `at: 0.5` centre. No diagnostic covers path-vs-region overlap (`REGION_OVERLAP` is region-vs-region; `SEGMENT_ON_BORDER` is collinear-on-border), so the condition is silent.
- **F2 (solver + missing diagnostic).** A composite container's title is emitted as a top **header band** (the container's `glyph_stereo_*` / `glyph_node_*` are direct glyph children of the `layout: "free"` `ContainConstraint`; `wrapFreeGroupContainers` reserves the band and `positionContainedChildren` places it top-left). An edge from an outside node into a child of the container enters through the container's **top border**, i.e. straight across that band. There is no diagnostic for a `Path` crossing a **node** label glyph (`LABEL_OVERLAP` is scoped to edge-label anchors via `collectLabelObstacles`), so it is silent.
- **Both** are invisible to `npm test` / `test:golden`: the fixture is `warnings: []` and all 6 goldens stay byte-identical. **A green gate does not certify visual/semantic correctness of composite-container diagrams.**

###### Plan to fix

1. **Pass-4 soft endpoint avoidance (`packages/solver/pass4-routing.ts`) — fixes F1 + F2 generally.** Keep §0's exclusion for obstacle *inflation* (it protects the `<= 16px` collinear fast-path), but add a distinct **soft-avoidance** step when selecting a path endpoint on a host `Region`: nudge the endpoint `t` along the face away from (a) the footprint of any **un-targeted** `MountConstraint` on that host and (b) the host's own label-glyph bounding boxes. Prefer the nearest free `t` that clears the footprint by a small clearance token; fall back to the current centre when the face is fully occupied. This steers the connector off an unused port and off the header band without hard-inflating the host.
2. **Diagnostics safety net (`packages/solver/diagnostics.ts`).** Add `PATH_THROUGH_PORT` (a routed segment overlapping an un-targeted port mount on the path's own endpoint host) and `PATH_THROUGH_LABEL` (a routed segment crossing a node label-glyph bbox). New `LayoutWarningCode`s ⇒ apply the AGENTS.md sync checklist: `diagnostics.ts`, `skills/universal-diagram/SKILL.md` (Invariant 8 + Stage 2), `references/udsg-spec.md` §5, and **both** allowlists in `packages/renderer/__tests__/skill-recipes.test.ts`.
3. **Regression tests (`packages/solver/__tests__/`).** Reproduce both defects as raw scene graphs (the stress-container scene): assert the pre-fix behaviour is caught, then assert the fixed endpoint clears the port/label footprint with `warnings: []`. Re-confirm all 6 goldens byte-identical (fix routing, never weaken detectors or thresholds).
4. **Re-verify the fixture.** Re-render `examples/stress-container.*` and confirm the realization edge no longer originates from the unused `http` port and the `deploy` edge no longer crosses the ApiGateway title. Keep the stress fixtures untracked unless a milestone scopes them.

**Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (6 existing goldens byte-identical), with both defects reproduced (failing pre-fix) and cleared (passing post-fix); mark this iteration `status: DONE` with commit hash and gate counts.

##### Session 3 Iteration-2 — Composite-Container Visual Polish: Title Gap, Port Clearance & Bend Reduction | status: DONE

> **Iteration-2 complete — commit `3c7b0ac`.** All three findings fixed. Gate: `npm run build` + `npm run typecheck` clean; `npm test` **27 files / 261 tests** (`packages/solver/__tests__/path-through-port-label.test.ts` 5 → 6); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical.
> **D1:** the container's free `ContainConstraint` `gapToken` changed `space.md` → `space.xs`; the container title gap is now `4.0px`, matching leaf classifiers.
> **D2:** the `softFaceAvoidT` clearance changed `space.xs` → `space.sm`; the realization now clears the `http` port by `8.6px`.
> **D3:** a new `shiftStraightLane` helper in the collinear fast-path (gated by label boxes) re-selects the shared lane within the two faces' overlap; the deploy path is now a **0-bend** straight line at `x = 366.4` clearing both title glyphs (was 4 bends). Diagram total bends `5 → 1` (the remaining bend is the realization, already minimal).
> **Deviation (justified):** the lane shift is gated to **label-blocked** lanes only (region-blocked lanes still fall through to the A* channel router), so existing routing is preserved byte-for-byte — all 6 goldens stay byte-identical.

**Why:** a visual review of the untracked `examples/stress-container.*` fixture (post-Iteration-1) surfaced three cosmetic/bend issues: (D1) a composite container's title line spacing is looser than a leaf node's; (D2) the Iteration-1 soft-avoid leaves a connector only ~4.6px off a decorative port; (D3) the Iteration-1 label detour inflates the `deploy` path from 0 → 4 bends where a 0-bend lane exists. All three are general to composite containers / decorative mounts, not fixture-specific.

**Scope (`packages/compiler/macros/structure.macro.ts`, `packages/solver/pass4-routing.ts`, `packages/solver/__tests__/`, and `PLAN.md`).** No schema change and no new `LayoutWarningCode`, so no skill-doc / allowlist sync is required.

###### Findings

Measured on `examples/stress-container.*` (blueprint-light):

1. **D1 — container title gap.** The gap between a container's `‹stereotype›` and name glyphs is `16.0px` (`glyph_stereo_comp_gateway.y = 502.0` → `glyph_node_comp_gateway.y = 534.8`), whereas a leaf node's is `4.0px` (`glyph_stereo_comp_auth` → `glyph_node_comp_auth`). The container's `cst_contain_container_comp_gateway` is `layout: "free"` with `gapToken: "space.md"`; leaf nodes use `layout: "stack_v"` with `gapToken: "space.xs"`.
2. **D2 — decorative-port clearance.** The realization attaches at `y = 668.20`; the decorative `http` port spans `y[672.80, 697.60]` → a `4.60px` clearance. The Iteration-1 `softFaceAvoidT` clearance token is `space.xs` (4px) with a 1px scan step.
3. **D3 — bend count.** `path_artifact_jar_to_comp_auth` (deploy) routes `(325.4,205.2)→(325.4,492)→(359.6,492)→(359.6,551.6)→(325.4,551.6)→(325.4,567.6)` = **4 bends** (0 pre-Iteration-1) because the F2 label detour must return to the endpoint pinned at comp_auth's top-face centre (`x = 325.37`, inside the title's x-range). The realization (`path_comp_gateway_to_iface_identity`) is **1 bend** — already minimal (the exit/entry faces share no axis under the TB rank separation), so it is left as-is. A **0-bend lane exists**: auth.jar's bottom face `x[270.2,380.53]` ∩ comp_auth's top face `x[262.49,388.26]` = `[270.2,380.53]`, and any lane `x > 356.26` clears both title glyphs (right edges `356.26` / `349.56`) — e.g. `x ≈ 360` yields a straight vertical with 0 bends and no label crossing.

###### Root cause

- **D1 (macro).** A free container's title glyphs are laid out as a top header band by `wrapFreeGroupContainers` / `positionContainedChildren` (free branch), which stack glyph children using the **contain's `gapToken`**. `structure.macro.ts` emits `space.md` (16) for the container but `space.xs` (4) for leaf `stack_v` headers — an inconsistency.
- **D2 (solver).** The Iteration-1 `softFaceAvoidT` clearance is a fixed `space.xs` (4px); the scan lands ~4.6px past the port edge.
- **D3 (solver).** The collinear straight-line fast-path in `routeOrthogonalPath` only re-selects the shared lane when the two endpoints differ by ≤ `COLLINEAR_SNAP_THRESHOLD_PX`; when the straight lane is blocked by a label box it falls through to the A* channel router, which detours and returns to the fixed endpoint — adding elbows the geometry does not need.

###### Plan to fix

1. **D1 — container title gap (`packages/compiler/macros/structure.macro.ts`).** Emit the container's `ContainConstraint(layout: "free")` with `gapToken: "space.xs"` so the title line spacing matches leaf nodes. Verified: the gap becomes `4.0px` (the container also tightens ~12px, since the free gap also sets the header→children spacing). No goldens use structure containers; confirm the 6 goldens stay byte-identical.
2. **D2 — decorative-port clearance (`packages/solver/pass4-routing.ts`).** Raise the `softFaceAvoidT` clearance from `space.xs` to `space.sm` (8px) so a nudged endpoint clears a decorative port by ~8.6px. Re-confirm goldens (no golden has a decorative port coinciding with a face centre).
3. **D3 — label-aware lane shift (`packages/solver/pass4-routing.ts`).** In the collinear fast-path, when the candidate straight lane is blocked by a **label** box, shift the shared lane within the two faces' overlapping cross-axis range to the nearest coordinate that clears every blocking box, falling back to the current A* detour only when no clear lane exists. This turns the 4-bend deploy detour into a 0-bend straight line at `x ≈ 360` while keeping `warnings: []`. Guardrails: keep region (obstacle) avoidance unchanged; only label boxes participate in the lane shift; preserve the existing `<= 4px` snap semantics when no label blocks the lane.
4. **Regression tests (`packages/solver/__tests__/path-through-port-label.test.ts`).** Extend with: (a) the container title gap equals the leaf gap; (b) the decorative-port clearance is `>= space.sm`; (c) the deploy path in the container scene is 0-bend and crosses no label box with `warnings: []`. Re-confirm all 6 goldens byte-identical.
5. **Re-verify the fixture.** Re-render `examples/stress-container.*` and visually inspect the tightened container title, the wider port clearance, and the straightened deploy edge. Keep the stress fixtures untracked unless a milestone scopes them.

**Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (6 existing goldens byte-identical); the new assertions fail pre-fix and pass post-fix; mark this iteration `status: DONE` with commit hash and gate counts.

##### Session 3 Insight — The Engine Still Defaults to Unnecessary Bend Complexity | status: DONE

**Why:** while reviewing the untracked `examples/stress-package.*` fixture (M18 `structure` package output), a bend-count audit **verified that the solver still emits avoidable routing complexity** even where the geometry admits straight (0-bend) connectors. This is an engine-wide observation, not an M18 defect — **Milestone-18 is closed as successfully completed**.

###### Evidence (`examples/stress-package.*`, blueprint-light)

`stress-package` solves with **13 total bends**; several are provably unnecessary:

| path | bends | why it is avoidable |
|---|---|---|
| `path_pkg_web_to_pkg_core` | 2 | `pkg_web` left `y[56,567.6]` ∩ `pkg_core` right `y[395.6,963.6]` = `[395.6,567.6]`: a straight horizontal at any y in that band connects them, yet the endpoints sit 197px apart in y. |
| `path_pkg_core_to_pkg_data` | 2 | `pkg_core` bottom `x[69.6,578.6]` ∩ `pkg_data` top `x[337.2,548.8]` = `[337.2,548.8]`: endpoints are 119px apart in x. |
| `path_svc_api_to_iface_handler` | 2 | bottom→top faces overlap; endpoints off-centre. |
| `path_svc_auth_to_svc_token` | 2 | same. |
| `path_note_note_ns_to_pkg_core` | 1 | the note sits beside `pkg_core` (right), but its auto-port picks **bottom** instead of the host-facing **left** face. |

###### Root cause — two independent solver defaults

1. **The collinear fast-path gate is too strict.** `routeOrthogonalPath` aligns two opposing-cardinal endpoints to a shared lane only when their cross-coordinate gap is `<= COLLINEAR_SNAP_THRESHOLD_PX` (**16px**). When the attachment faces **overlap** but the endpoints are further apart, the route falls through to the A* channel router and emits a 2-bend Z instead of a straight line.
2. **The auto-port heuristic ignores face overlap.** `resolveEndpointPointAndPort` picks the face by the larger **centroid delta normalized by the node's own box size**. For a wide/short node (the note: 224.5×48.8) the normalized vertical delta dominates, so it exits **bottom** even though the host is directly lateral.

###### Demonstrated fix directions (prototyped, verified, reverted — no code changed)

- Relaxing the fast-path gate to align **whenever the faces' cross-ranges overlap** (scoped to `topological` fields so the `ring` macro's `connector.async` callouts keep wrapping the ring) reduced `stress-package` from **13 → 5 bends** (the four 2-bend paths above → 0) with `warnings: []` and **all 6 goldens byte-identical**.
- Making the auto-port prefer the **host-facing** face when the node's box overlaps the host on the perpendicular axis would straighten the note connector to 0 bends.

###### Conclusion / follow-up

The engine **still defaults to unnecessary bend complexity**: two general solver defaults (the 16px collinear gate and the box-normalized auto-port heuristic) systematically produce extra elbows where straight orthogonal routes exist. Because this is engine-wide (every macro / field mode) and touches golden routes, it warrants a **dedicated milestone** — see `## Milestone-21 — Orthogonal Route Quality` — rather than another M18 iteration.

#### 3. Golden & Skill Docs (`examples/`, `skills/universal-diagram/`, `docs/architecture-note.md`) [Session 4] | status: DONE

- New 7th golden `examples/class-model.{macro.json,udsg.json,svg,png}`: package containing two classes (with compartments) + one interface (`‹interface›`), inheritance (`triangle_hollow`), composition (`diamond`) with `fromMultiplicity`/`toMultiplicity`, and a `folded_corner` note — `warnings: []`, PNG visually inspected; add 7th block to `examples/__tests__/golden.test.ts` (all 6 existing goldens stay strictly byte-identical).
- Docs (keep all existing `skill-recipes.test.ts` regex assertions intact; bump all **5** skill doc headers to `` `v1.3.2` ``):
  - `skills/universal-diagram/references/macros-catalog.md`: document `"structure"` schema, all 11 kinds, all 10 relationships, `ports[]`, `notes[]`, and deterministic IDs (also add `"structure"` to the §5 intro exclusion list).
  - `skills/universal-diagram/references/udsg-recipes.md`: add `"structure"` to the intro list and add a `"structure"` macro recipe (verified `warnings: []` by `skill-recipes.test.ts`).
  - `skills/universal-diagram/SKILL.md`: add `"structure"` macro routing (`class` = default kind & routing alias for class/object/package/component/deployment/composite-structure diagrams) in Stage 1 / Stage 2 Step 1.
  - `skills/universal-diagram/references/udsg-spec.md` & `references/semantic-roles.md`: bump headers to `v1.3.2` (document §0's general contained-descendant `ownTargets` exclusion and multi-anchor extent accumulation in `udsg-spec.md`).
  - `docs/architecture-note.md` §5: note `(e.g., structure macro)` on the UML Classifiers, Notes & Frames row.

#### 4. Release Version Bump (`1.3.1` → `1.3.2`) & Standalone Re-bundle [Session 4] | status: DONE

- Bump `1.3.1` → `1.3.2` across root `package.json`, `package-lock.json` (workspace entries only — **do not** touch `tinyexec@^1.3.1`), all 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (`v1.3.1` → `v1.3.2` header assertion), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.3.1` assertions → `1.3.2`). Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` and syncs `skills/universal-diagram/`), run the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**7** goldens; first 6 byte-identical), and mark Milestone-18 + all status markers `DONE` in `PLAN.md` with commit hash(es) and exact test counts.

##### Session 4 Insight — The `class-model` Golden Also Captures Unnecessary Bend Complexity

**Why:** the committed 7th golden `examples/class-model.*` (blueprint-light) solves with `warnings: []` but still routes its connectors with avoidable elbows — the same engine-wide defaults (`## Milestone-21`) that the Session-3 `stress-package` Insight recorded, now visible in a **committed** fixture rather than an untracked stress probe.

###### Evidence (`examples/class-model.*`, blueprint-light — read-only probe of the committed macro)

| path | bends | why avoidable |
|---|---|---|
| `path_note_note_pkce_to_oauth_client` | **4** | The note bottom and the OAuthClient top both sit on `x = 259.16`, so a straight vertical is **0 bends**; the router instead detours `±6.25px` (`x = 265.41` out and back) around the decorative package tab `reg_pkg_tab_auth` (`x[221.05, 261.66]`, `y[204.4, 229.2]`), which merely straddles that lane. A clear straight lane exists anywhere in the face overlap `x[133.55, 384.78]` outside the tab (e.g. `x > 261.66`). |
| `path_rel_owns` (composition) | **2** | The OAuthClient bottom face `x[133.55, 384.78]` and the TokenStore top face `x[97.93, 341.42]` overlap on `x[133.55, 341.42]`; the endpoints (`x = 259.16` → `219.68`, `~39.5px` apart) could share any lane in that overlap → **0 bends**. |
| `path_rel_implements` (inheritance) | **1** | Exits the OAuthClient `right` face horizontally then drops vertically into the Authenticator `top`. The two `Region`s share no x/y range (OAuthClient `x[133.55, 384.78] y[248.8, 428.8]` vs Authenticator `x[512.78, 801.57] y[617.6, 736]`), so an orthogonal route needs `>= 1` bend — **already minimal** (not a 0-bend candidate). |

**Verification of the reported finding (executor):** of the three connectors in `class-model`, **two** (`path_note_note_pkce_to_oauth_client` and `path_rel_owns`) can reach **0 bends** along an existing face-overlap lane; the third (`path_rel_implements`) is genuinely minimal at **1 bend** because its endpoint `Region`s share no axis. Diagram total = **7 bends**, of which **6** belong to the two fixable paths.

###### Conclusion / follow-up

Two independent defaults produce the excess: the note callout detours around a decorative `MountConstraint` tab that merely brushes the straight lane, and the composition edge is a face-overlap case the `<= 16px` collinear fast-path does not align. Both are engine-wide and touch golden routes, so the fix belongs to `## Milestone-21 — Orthogonal Route Quality`, not another M18 iteration — and `examples/class-model.*` now supplies a **committed** regression fixture for it (the M21 acceptance target already covers "a connector whose two attachment faces overlap must not be routed as a multi-bend Z when a straight orthogonal lane is clear").

---

## Milestone-19 — `v1.3.3` `usecase` / `activity` / `state` Macros | status: DONE

**Commit:** `60a36b8` (Plan refinement) · `bb1e7ba` (§0) · `d7a9288` (§1) · `ec47361` (§2) · `53a2c14` (§3) · `2892708` (§3 collinear-snap fix) · `3279e3f` (Session 5: `§4` + `§5` — goldens, skill docs, `v1.3.2` → `v1.3.3` release)

> **Hardened (plan review).** The original single-pass plan assumed M19 needed **zero** `packages/solver/` changes. Tracing the live `v1.3.2` solver proves that is false: fork/join bars, nested-`Field` composite states, and the final-pseudostate bullseye each hit concrete general solver interactions that must be fixed in a new **`§0`** before any macro lands. The milestone is split into **5 sessions** (below) — one per macro plus a solver pre-work session and a release session — each leaving the repo green on `v1.3.2` except Session 5, which ships `v1.3.3`.

### Scope (`packages/solver/` (`pass2-fields.ts`, `diagnostics.ts`, `__tests__/`), `packages/renderer/icons.ts`, `packages/compiler/macros/{usecase,activity,state}.macro.ts`, compiler wiring (`macro-compiler.ts`, `index.ts`), MCP/CLI macro unions + `Supported macros:` error strings, `packages/compiler/__tests__/`, `skills/universal-diagram/` (all 5 docs), `packages/renderer/__tests__/skill-recipes.test.ts`, `docs/architecture-note.md`, `AGENTS.md`, `examples/` + `examples/__tests__/golden.test.ts`, `packages/opencode-plugin/`, workspace manifests + `package-lock.json`, `PLAN.md`)

### Pre-Verified Findings & Hardened Engineering Notes (executor must re-confirm each with read-only probes against the built `v1.3.2` packages before editing)

1. **Fork/join bars cannot use explicit pixel sizes (Invariant #1) — and the proposed composition is broken as written.**
   - **`solveTopologicalField` drops `derived` regions from Dagre** (`pass2-fields.ts:1031-1037, 1144-1162`): `intervalTargetIds.has(region.id)` skips `g.setNode(...)`, and `resolveDagreEndpoint` returns `undefined` when `g.hasNode(base)` is false. Every `Path` entering/leaving `reg_fork`/`reg_join` is therefore **omitted from `g.setEdge(...)`**, so upstream (`action`) and downstream (`branch`) nodes rank together (`y = fieldPad`).
   - **Missing flow-axis placement:** an `x`-only `IntervalConstraint` sets `box.x`/`box.width`/`box.height = thickness` (`pass2-fields.ts:340-358`) but leaves `box.y` at `fieldPad` unless a `y` constraint also positions it.
   - **The documented fallback does not exist:** `AlignConstraint.mode` is `"start" | "center" | "end"` only (`udsg.types.ts:357` — **no `"stretch"`**); in `solveTrackField` an `intervalTargetAxes` region is skipped from `nodeIds` (`pass2-fields.ts:1481, 1582`), and a `derived` region with no `ContainConstraint` measures `0px` in Pass 1 (`pass1-measure.ts:678-800`).
   - **`isUmlSequenceRoutedPath` misclassification** (`diagnostics.ts:533-534`): any `derived` resolved target marks a path as a UML sequence path, so a flow touching a `derived` `fork`/`join` bar is silently exempted from `SHORT_SEGMENT` and forced onto legacy UML label placement (`pass4-routing.ts:3166`).
   - **Additional spec gaps:** `join` spans **incoming** refs (not outgoing); in `direction: "LR" | "RL"` bars are **vertical** (`axis: "y"` interval + `x` thickness); and if branches emit `connector.sync` with explicit opposite `bottom`/`top` ports and `>= 48px` clearance, M15's `computeSharedTrunkGroups` (`pass4-routing.ts:3600+`) collapses them into one centered stem — fork/join connectors must **omit** `start.port`/`end.port` (or pin `t`) so Pass 4 spreads them across the bar.
2. **Nested-`Field` composite states silently drop cross-boundary Dagre edges.** When a `field_root` path connects a root node to a Region living in a nested `Field` (`parentRegionId`), `g.hasNode(nestedRegion)` is `false` in the parent field's Dagre graph, so `resolveDagreEndpoint` returns `undefined` and `g.setEdge` is never called (`pass2-fields.ts:1030-1052, 1144-1162`) — the composite state sits on Rank 0 beside its source. Needs a general ancestor-mapping fix in `§0`.
3. **Composite-state header via `AnchorConstraint` fails Pass-1 reservation AND `PATH_THROUGH_LABEL` avoidance.** `headerAnchorsByRegion` (`pass1-measure.ts:627-633`) only reserves a header band when the host `ContainConstraint` has a child **`Region`** — a composite state hosting a nested `Field` (no child Region) gets `headerBandHeight = 0`. And `collectRegionLabelGlyphBoxes` (`pass4-routing.ts:979-995`) only indexes `ContainConstraint` glyphs, so an anchored title is never protected from cross-boundary transitions. **Macro fix:** put the composite header/`entry`/`exit` glyphs inside a `ContainConstraint(stack_v)` on the state frame so `computeParentHeaderAllowance` (`pass2-fields.ts:3552-3578`) shifts the nested field below them and the label is registered.
4. **Final-pseudostate bullseye obstacle overhang.** A `shape: "circle"` outer containing a `12×12` inner circle with `paddingToken: "space.xs"` (`4px`) yields `diameter = (12 + 8) * √2 = 28.28px` (`pass1-measure.ts:266-269`), leaving an `8.14px` margin `> FLUSH_BORDER_EPS (1)` — so `collectOwnedDescendantRegionIds` (`pass4-routing.ts:954`) keeps the inner circle as an obstacle, and `routeOrthogonalPath`'s `10px` inflation pokes `~1.86px` outside the outer ring. **Macro fix:** `paddingToken: "space.sm"` (`8px`) + inner `10×10` → margin `> 13px` `> 10px`.
5. **Use-case actors, initial/final pseudostates, and rounded states need no new primitives:** transparent actor regions (icon + label `stack_v`), circle + contained filled circle (final), `cornerRadius` overrides (states), `triangle_hollow` (generalization, from M16), `person` icon (M16 §5). Confirmed against `pass1-measure.ts` / `svg-renderer.ts` (an invisible Region returns `null` markup at `svg-renderer.ts:348-351` while keeping its AABB connectable).
6. **Composite states reuse the documented nested `permeable` `Field` pattern** (`architecture-note.md` §5, "Nested Statecharts"); **orthogonal regions are explicitly deferred** (see `## UML Expansion — Post-Expansion Notes`), because `solveTrackField` sizes a track holding only a `stretch` region from a hardcoded `64px` (`pass2-fields.ts:1663-1675`) and would ignore the nested child `Field`'s measured height. Document the limitation in `macros-catalog.md` and `SKILL.md` (no silent gaps).
7. **Stale golden counts.** At M19 execution time there are **7** committed goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`); all 7 must stay byte-identical, and M19 adds 3 (`uml-usecase`, `uml-activity`, `uml-state`) for **10 total**.

### Execution Split (5 Sessions — Stop Conditions for Executor Agents)

Pick up the first session whose sections are still `status: TODO`. Every session must leave the repo green on `v1.3.2` (except Session 5, which ships `v1.3.3`) and stop cleanly:

1. **Session 1 — `§0` Solver & Asset Pre-Work:**
   - **Goal:** Re-run read-only probes confirming Findings 1–4, then implement the general `§0` fixes (`pass2-fields.ts` Dagre ranking for `IntervalConstraint` bridge nodes + nested-`Field` ancestor mapping in `resolveDagreEndpoint`; narrowed `isUmlSequenceRoutedPath` in `diagnostics.ts`), add the `cross` icon to `packages/renderer/icons.ts`, and add solver/icon unit tests. Verify all **7** existing goldens stay byte-identical.
   - **Stop here:** no macro files (`§1`–`§3`), no `examples/`, no skill docs (`§4`), no version bump (`§5`). Keep all versions at `v1.3.2`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (7-golden byte-parity), mark `§0` `DONE` with commit hash + gate counts, and stop.
2. **Session 2 — `usecase` Macro (`§1`):**
   - **Goal:** Implement `usecase.macro.ts` end-to-end; wire `"usecase"` into `MacroInput`, `isMacroInput`, `compileMacro`, `packages/compiler/index.ts`, the MCP unions (`create-diagram.ts`, `shared.ts`), and both `Supported macros:` error strings (`cli/udsg.ts`, `mcp-server/tools/shared.ts`); add `packages/compiler/__tests__/usecase.macro.test.ts`; visually inspect `/tmp/opencode/` smoke PNGs.
   - **Stop here:** no `activity` (`§2`) or `state` (`§3`) macros, no `examples/`/skill docs (`§4`), no version bump (`§5`).
   - **Exit gate:** full gate (7 existing goldens byte-identical), mark `§1` `DONE` with commit hash + gate counts, and stop.
3. **Session 3 — `activity` Macro (`§2`):**
   - **Goal:** Implement `activity.macro.ts` end-to-end; wire `"activity"` into `MacroInput`, `isMacroInput`, `compileMacro`, `packages/compiler/index.ts`, the MCP unions (`create-diagram.ts`, `shared.ts`), and both `Supported macros:` error strings (`cli/udsg.ts`, `mcp-server/tools/shared.ts`); add `packages/compiler/__tests__/activity.macro.test.ts`; visually inspect `/tmp/opencode/` smoke PNGs (incl. `partitions[]`, `fork`/`join`, `finalFlow`, `ref`).
   - **Stop here:** no `state` macro (`§3`), no `examples/`/skill docs (`§4`), no version bump (`§5`).
   - **Exit gate:** full gate (7 existing goldens byte-identical), mark `§2` `DONE` with commit hash + gate counts, and stop.
4. **Session 4 — `state` Macro (`§3`):**
   - **Goal:** Implement `state.macro.ts` end-to-end (simple/`initial`/`final`/`choice`/`history`/`composite`), wire it into all enumeration sites, add `packages/compiler/__tests__/state.macro.test.ts`, and visually inspect `/tmp/opencode/` PNGs (initial/final/choice, `entry`/`exit`/`do`, self-transition, composite nesting).
   - **Stop here:** no `examples/`/skill docs (`§4`), no version bump (`§5`).
   - **Exit gate:** full gate (7 existing goldens byte-identical), mark `§3` `DONE` with commit hash + gate counts, and stop.
5. **Session 5 — Goldens, Skill Docs & `v1.3.3` Release (`§4` + `§5`):**
   - **Goal:** Author and visually inspect `examples/uml-usecase.*`, `examples/uml-activity.*` (include a `ref` node → doubles as Interaction Overview), `examples/uml-state.*` (each `warnings: []`) + 3 golden test blocks (**10** goldens total; first 7 byte-identical); update all 5 skill docs + `docs/architecture-note.md` §5 + `AGENTS.md` §1/§2; bump `1.3.2` → `1.3.3` across all touchpoints (AGENTS.md §4 checklist) and rebuild `packages/opencode-plugin/`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (10 goldens; first 7 byte-identical), mark `§4`, `§5`, and Milestone-19 `DONE` with commit hash(es) and exact test counts.

### Implementation Plan

#### 0. General Solver & Asset Pre-Work (`packages/solver/pass2-fields.ts`, `packages/solver/diagnostics.ts`, `packages/renderer/icons.ts`, `packages/solver/__tests__/`) [Session 1] | status: DONE

> **Session 1 complete — commit `bb1e7ba`.** Findings 1–4 re-confirmed with read-only probes against the built `v1.3.2` `dist/` packages before editing; Findings 1 and 2 (and the Finding-1 `isUmlSequenceRoutedPath` misclassification) fixed generally in the solver, Finding 4 (bullseye overhang) re-measured, Finding 3 (composite header reservation) re-confirmed as a macro-side fix that lands with `§3`.
> **Gate:** `npm run build` + `npm run typecheck` clean; `npm test` **29 files / 273 tests** (baseline 27/262; +2 files — `packages/solver/__tests__/m19-bridge-nodes.test.ts` 8, `packages/renderer/__tests__/icons.test.ts` 3 — +11 tests); `npm run test:schema` **21 passed**; `npm run test:golden` **7 passed** — all **7** goldens byte-identical (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`).
> **Probe evidence:** a `derived` fork bar + `action -> bar -> {b1,b2}` scene previously placed `action`, `bar`, and both branches on the same rank (`y = fieldPad` in TB / `x = fieldPad` in LR); after the fix the bar ranks strictly between upstream and branches in both TB (horizontal bar, `h = thickness`) and LR (vertical bar, `w = thickness`) and spans the branch centers. A `field_root` path into a nested-`Field` child previously dropped its Dagre edge (composite sat on Rank 0 beside its source); after the fix the composite ranks after the source in TB + LR. A 30px connector into a non-lifeline `derived` bar now emits `SHORT_SEGMENT`, while the same 30px connector stays exempt when its endpoint list carries a `connector.lifeline` fallback (auth-sequence semantics). No macro/`examples/`/skill-doc/version touchpoints were modified — every version stays at `v1.3.2`.
> **Deviations (justified):** (1) bridge nodes are registered only for `derived` Regions with **exactly one** `IntervalConstraint` axis (a 2-D interval frame keeps its prior `fieldPad` fallback), minimizing topological-field blast radius; (2) the `solveTrackField` `thickness` fallback is applied in both the pure-distribute (`nodeSizes`) and track-partitioned (`dagSizes`) size maps, guarded to fire only when the measured extent is `0`; (3) `isUmlSequenceRoutedPath` now keys off lifeline presence in the path's ordered endpoint reference lists (not just the single resolved target), which is what keeps the `auth-sequence` self-call between two activation bars exempt.

- **Dagre ranking for `IntervalConstraint` bridge nodes (`solveTopologicalField`):** a `derived` region targeted by an `IntervalConstraint` must remain a Dagre node so `upstream -> bar -> branches` ranks cleanly. Register it with a thin size (`thickness` along the cross axis, `0` along the rank axis — `(0, thickness)` in `TB`/`BT`, `(thickness, 0)` in `LR`/`RL`), initialize its non-interval axis from Dagre's solved center, then let `evaluateFieldIntervals` overwrite the interval-owned axis (`[firstBranch, lastBranch]`) after `dagreLayout`. Confirm `resolveDagreEndpoint` keeps it reachable (no `g.hasNode` drop).
- **`IntervalConstraint` bridge nodes in `solveTrackField`:** include them in `nodeSizes` with the `thickness` fallback (not `0`) so a `DistributeConstraint`/track band referencing a bar has non-zero extent.
- **Nested-`Field` ancestor mapping (`solveTopologicalField` `resolveDagreEndpoint`):** when a target `Region`'s `fieldId` differs from the current field, walk `field.parentRegionId` upward (guarding cycles) until an ancestor `Region` that exists in the current field's Dagre graph (`g.hasNode(ancestorId)`) is found, and rank against it (mirroring `resolveDagreTarget`/`resolveGroupLeaf`). Pass 4 continues routing to the exact nested target across the `permeable` border.
- **Narrow `isUmlSequenceRoutedPath` (`diagnostics.ts:520-539`):** a `derived` resolved target must only imply a UML sequence path when the path or its other endpoint is a lifeline (`connector.lifeline` path/region) — not for arbitrary `derived` bars (fork/join, Gantt spans). Keep `examples/auth-sequence.*` (activation-bar targets) exempt.
- **`cross` icon (`packages/renderer/icons.ts`):** add a 24×24 geometric `cross` (`<line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/>`) for the Activity Flow-Final `✕`; note it in `references/semantic-roles.md` §4 (icon registry) in `§4`.
- **Tests (`packages/solver/__tests__/`):** fork/join bar ranks upstream before branches with the bar on the correct rank (TB + LR); a root→nested-`Field`-child path ranks the composite after its source; a flow touching a non-lifeline `derived` bar still emits `SHORT_SEGMENT` when short; determinism (`JSON.stringify`/`Buffer.compare`). Re-confirm all **7** goldens byte-identical.

#### 1. `usecase` Macro (`packages/compiler/macros/usecase.macro.ts`) [Session 2] | status: DONE

> **Session 2 complete — commit `d7a9288`.** `usecase.macro.ts` implemented end-to-end and wired into every macro enumeration site (`packages/compiler/macro-compiler.ts` `MacroInput`/`isMacroInput`/`compileMacro`/JSDoc, `packages/compiler/index.ts`, the MCP unions + descriptions in `packages/mcp-server/tools/create-diagram.ts` + `shared.ts`, and both `Supported macros:` error strings in `packages/cli/udsg.ts` + `packages/mcp-server/tools/shared.ts`). All versions stay at `v1.3.2` — no `activity` (`§2`) / `state` (`§3`) macros, no `examples/` goldens, no skill docs (`§4`), no version bump (`§5`).
> **Gate:** `npm run build` + `npm run typecheck` clean; `npm test` **30 files / 280 tests** (baseline 29/273; +1 file — `packages/compiler/__tests__/usecase.macro.test.ts` 7 tests); `npm run test:schema` **21 passed**; `npm run test:golden` **7 passed** — all **7** goldens byte-identical (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`).
> **Probe evidence:** `/tmp/opencode/` smoke renders (`uc-shop2` sketch-whiteboard `LR`, `uc-auth` blueprint-dark `TB`, `uc-shop`) visually inspected — actors render as a transparent `person` icon (`size: 28`) over a name `stack_v`, use cases as labelled `shape: "ellipse"` inside a dashed `zone.boundary` `reg_system` (`free` contain) with a `top`-anchored title, `association` solid `none`/`none`, `include`/`extend` dashed `arrow_open` with `‹include›`/`‹extend›` labels, `generalization` `triangle_hollow`, and right-side actors ranked to the right via `usecase -> actor`; every inspected config solves `warnings: []`.
> **Deviations (justified):** (1) `generalization` renders **solid** `triangle_hollow` (UML-correct, matching `structure`'s `inheritance` preset) rather than the shared dashed override, which is reserved for `include`/`extend`; (2) a local `KNOWN_ICON_KEYS` allowlist (mirroring `packages/renderer/icons.ts`) validates actor `icon`s in the macro layer, since `@udsg/compiler` intentionally does not depend on `@udsg/renderer`.

- **Input (`UseCaseMacroInput`):** `system?: string | { id?: string; label: string; semanticRole?: string; tokenOverrides?: Record<string, string | number> }` (optional boundary label); `direction?: "TB" | "LR" | "BT" | "RL"` (**default `"LR"`** — canonical actor-left/system-center/actor-right reading); `actors[]` (`id`, `label`, `icon?` default `person`, `side?: "left" | "right"` default `"left"`, `semanticRole?`, `maxLabelWidth?`, `tokenOverrides?`, `meta?`); `usecases[]` (`id`, `label`, `semanticRole?`, `maxLabelWidth?`, `tokenOverrides?`, `meta?`); `relationships[]` (`id?`, `from`/`to` over actors∪usecases, `kind: "association" | "include" | "extend" | "generalization"`, `label?`, `fromPort?`/`toPort?`, `curveType?`, `semanticRole?`, `tokenOverrides?`, `meta?`); plus `id?`, `themeId?`, `meta?`.
- **Layout:** root `topological` `field_root`; `system` → `zone.boundary` `reg_system` (`ContainConstraint(layout: "free")` around the ellipse use cases); actors → transparent `reg_actor_<id>` (`tokenOverrides: { fill: "none", stroke: "none" }`) holding a `stack_v` of `glyph_icon_<id>` (`person`, `tokenOverrides: { size: 28 }`) + `glyph_actor_<id>`; use cases → `shape: "ellipse"` `reg_uc_<id>` with a centered `glyph_uc_<id>`.
- **Relationships:** `association` solid `none`/`none`; `include` / `extend` / `generalization` use **`semanticRole: "connector.sync"` + `tokenOverrides: { strokeDash: "{primitives.border.dash.dashed}" }`** (never `connector.async` — avoids theme-blue tinting and M14's `routedPathSegmentObstacles` keep-out inside the `system` cluster) with `arrow_open` (`generalization` = solid `triangle_hollow`, from M16); `include` default label `"‹include›"` (`from` = base), `extend` default `"‹extend›"` (`from` = extension).
- **Secondary actors on the right:** when `actors[].side === "right"` and the relationship is an undirected `association` with no explicit `from`/`to` override, emit the `Path` as `usecase -> actor` so Dagre places the actor to the right of `system` (document the explicit `from: usecase, to: secondaryActor` form for directed edges).
- **Validation (`[UDSG UseCaseMacro]`):** valid `ENTITY_ID_REGEX`; duplicate actor/usecase/relationship ids; unknown `from`/`to`; `system` present with `usecases.length === 0` (reject — a boundary with no use cases is degenerate, and the intended `free` `ContainConstraint` would have an empty `childIds`, which the schema forbids (`minItems: 1`); a childless `free` contain is also filtered out of `freeContainers` in every solver mode, so `reg_system` would never be wrapped to its use cases); unknown `kind`; invalid `direction`/`side`; unknown `icon`.
- **Deterministic IDs:** `field_root`, `reg_system`, `reg_actor_<id>`, `glyph_icon_<id>`, `glyph_actor_<id>`, `reg_uc_<id>`, `glyph_uc_<id>`, `path_<relId>`, `glyph_rel_<relId>`, `cst_*`; `meta: { sourceMacro: "usecase", … }`.
- **Acceptance:** `warnings: []`; non-overlapping boxes; actor↔usecase edges connect; determinism; validation tests.

#### 2. `activity` Macro (`packages/compiler/macros/activity.macro.ts`) [Session 3] | status: DONE

> **Session 3 complete — commit `ec47361`.** `activity.macro.ts` implemented end-to-end and wired into every macro enumeration site (`packages/compiler/macro-compiler.ts` `MacroInput`/`isMacroInput`/`compileMacro`/JSDoc, `packages/compiler/index.ts`, the MCP unions + descriptions in `packages/mcp-server/tools/create-diagram.ts` + `shared.ts`, and both `Supported macros:` error strings in `packages/cli/udsg.ts` + `packages/mcp-server/tools/shared.ts`). All versions stay at `v1.3.2` — no `state` (`§3`) macro, no `examples/` goldens, no skill docs (`§4`), no version bump (`§5`).
> **Gate:** `npm run build` + `npm run typecheck` clean; `npm test` **31 files / 288 tests** (baseline 30/280; +1 file — `packages/compiler/__tests__/activity.macro.test.ts` 8 tests); `npm run test:schema` **21 passed**; `npm run test:golden` **7 passed** — all **7** goldens byte-identical (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`).
> **Probe evidence:** `/tmp/opencode/` smoke renders visually inspected (each `warnings: []`): `act-full` (blueprint-light, `TB`, all nine kinds — ink `initial`, rounded `action`s, labeled `decision`/unlabeled `merge` diamonds, thick horizontal `fork`/`join` bars, opaque `ref` frame with a cut-corner `ref` tab + `Confirm Payment` body, bullseye `final`, crossed `finalFlow`) and `npx udsg compile` round-trip; `act-partitions` (blueprint-dark `LR`, three `zone.lane` bands with nodes settling in their owning lanes); `act-columns` (`LR`, `column` grouping + ordered `DistributeConstraint`); `act-fork-lr` (sketch-whiteboard `LR`, **vertical** bars spanning three branches). TB bar measured `height ≈ 8` (`space.sm`) and `width > 8`; LR bar `width ≈ 8`, `height > 8`; both span their extreme branch centers within `0.1px`.
> **Deviations (justified):** (1) `initial` declares an explicit `20×20` circle — a childless `shape: "circle"` measures the parametric default `64px` diameter (`max(48, padding·4)`), so an intrinsic size is required for a compact pseudostate; (2) `action` labels stay optional per the input type — a label-less action emits a plain rounded rect with **no** `ContainConstraint` (avoids the schema `childIds` `minItems: 1` rejection) rather than a new unplanned hard validation failure; (3) labeled `decision`/`merge` diamonds use `space.sm` label padding while unlabeled ones use the 1:1 `{ width: 40, height: 40 }`; (4) a bar's `IntervalConstraint` refs are the first/last branch Regions in flow declaration order (a bar interval takes exactly two refs); (5) `partitionId` is **required** on every node when `partitions[]` is declared (mirroring `flowchart`'s `laneId` requirement); (6) the `ref` tab label glyph is `glyph_ref_tab_<id>`, a deterministic extension of the sequence macro's `glyph_frag_tab_<fid>`; (7) an opaque `ref` frame (`zone.frame`) placed inside a `zone.lane` partition trips the engine's **two-zone** `REGION_OVERLAP` rule (both roles start with `zone.`), so the `ref` and `partitions` smoke scenes are kept separate — an engine-level interaction, not a macro defect, left untouched per the §2 macro-only scope.
> **Post-review revision — commit `a7c1899` (visual fix, requested).** The Region-in-Region bullseye could not be tightened: a contained child Region is a **routing obstacle inflated by 10px** (`pass4-routing.ts`), so the ring had to keep a `>10px` margin, and the generic `circle` contain sizing (`×√2`) forced a `~37px` outer ring with a `~13px` gap. `final` is now a compact `22px` stop ring hosting a centered ink **`dot`** vector-icon Glyph (`12px`, not a routing obstacle) with a natural `~5px` gap. Added the `24×24` `dot` icon to `packages/renderer/icons.ts` + its `KNOWN_ICON_KEYS` mirror (the one renderer touchpoint, analogous to §0's `cross` icon); the `reg_final_inner_<id>` Region + `space.sm` contain are dropped from Finding 4's original remedy. Gate re-verified: `npm test` **31 files / 288 tests**, `test:schema` **21**, `test:golden` **7** (all 7 goldens byte-identical).
> **Follow-up — commit `f27b9f6` (visual fix, requested).** `finalFlow` was sized by a `space.xs` contain (`×√2`), landing at `~31px` — larger than `final`. It is now an explicit `22px` circle with a centered `cross` icon Glyph (`18px`, `~10.5px` visible) anchored `center`, matching the `final` dot; both terminal pseudostates render at the same compact size (the original `size: 14` + `space.xs` contain are removed).

- **Input (`ActivityMacroInput`):** `partitions[]` (optional lanes: `id`, `label`, `size?: number | "auto"`, `semanticRole?`, `tokenOverrides?`); `direction?` (**default `"LR"` when `partitions` is non-empty, else `"TB"`** — mirroring `flowchart.macro.ts:213`); `nodes[]` (`kind: "initial" | "action" | "decision" | "merge" | "fork" | "join" | "final" | "finalFlow" | "ref"`, `label?: string` — **optional for pseudostates/bars/unlabeled decisions**, `ref?` for `ref` frames, `partitionId?`, `column?` all-or-none, `semanticRole?`, `maxLabelWidth?`, `tokenOverrides?`, `meta?`); `flows[]` (`id?`, `from`/`to`, `label?`, `kind?: "sync" | "async"`, `fromPort?`/`toPort?`, `curveType?`, `semanticRole?`, `tokenOverrides?`, `meta?`); plus `id?`, `themeId?`, `meta?`.
- **Kinds:** `initial` = `shape: "circle"` filled ink (`tokenOverrides: { fill: "{primitives.color.neutral.900}", stroke: "{primitives.color.neutral.900}" }` — theme-safe on `blueprint-dark`); `final` = outer `shape: "circle"` + contained inner `shape: "circle"` (`paddingToken: "space.sm"`, inner `width/height: 10`, ink fill — see Finding 4); `finalFlow` = `shape: "circle"` containing a `vector_icon` `"cross"` (`paddingToken: "space.xs"`, `size: 14`); `action` = rounded rect (`cornerRadius: "{primitives.radius.lg}"`); `decision`/`merge` = `shape: "diamond"` (`{ width: 40, height: 40 }` when unlabeled so it stays 1:1, else intrinsic); `fork`/`join` = thin `derived` bar (Finding 1: `spanMode: "span"` interval across branch refs + `thickness` token; vertical in `LR`/`RL`); `ref` = container `reg_ref_<id>` (`zone.frame`, opaque `fill: "{primitives.color.neutral.0}"`) + top-left **`cut_corner`** tab (`cutRatio: 0.4`, `cutCorner: "bottom-right"`, text `"ref"`) with a centered `ref` body label — this is the **Interaction Overview** node.
- **`ref` frame wiring (mirror `sequence.macro.ts:1134-1148`, NOT `mount`/`folded_corner`):** `ContainConstraint(paddingToken: "space.xl")` around the centered body label (so it clears the `~21px` tab), `OffsetConstraint(delta: { dx: 0, dy: 0 })` + `EncloseConstraint(axis: "x")` on the tab so a wide tab widens a narrow frame; the tab `zIndex` sits above the frame.
- **Fork/join connector ports:** omit `start.port`/`end.port` (or pin `t`) on the bar's connectors so Pass 4's `[0.2, 0.8]` face spreading keeps them distinct — **never** explicit opposite `bottom`/`top` ports with `>= 48px` clearance, which M15 bus grouping would collapse into one stem (Finding 1).
- **Layout:** `topological`; with `partitions` → `track` mode + `zone.lane` bands (mirror flowchart lanes) and `column` grouping; flows orthogonal `arrow_filled`; guard labels anchored. Note the `solveTrackField` `edgeLabelExtra` gap expansion is `x`-only (`pass2-fields.ts:1508`), so `TB` partitioned diagrams with multi-line guards may need `space.xxl` and wrapped-label awareness.
- **Validation (`[UDSG ActivityMacro]`):** valid ids; duplicate node/flow ids; unknown `from`/`to`; `ref` required (and forbidden on other kinds); `column` all-or-none with `partitions`; invalid `kind`/`direction`; a bar must have `>= 1` incoming **and** outgoing flow (`join` spans incoming, `fork` spans outgoing).
- **Deterministic IDs:** `field_root`, `reg_<kind>_<id>`, `reg_lane_<partitionId>`, `glyph_lane_<partitionId>`, `glyph_<id>`, `path_<flowId>`, `glyph_edge_<flowId>`, `reg_ref_<id>`, `reg_ref_tab_<id>`, `cst_*`; `meta: { sourceMacro: "activity", … }`.
- **Acceptance:** `warnings: []`; bar spans branch refs and ranks correctly; `ref`-frame composition; `finalFlow` renders a crossed circle; determinism; validation tests.

#### 3. `state` Macro (`packages/compiler/macros/state.macro.ts`) [Session 4] | status: DONE

> **Session 4 complete — commit `53a2c14`.** `state.macro.ts` implemented end-to-end and wired into every macro enumeration site (`packages/compiler/macro-compiler.ts` `MacroInput`/`isMacroInput`/`compileMacro`/JSDoc, `packages/compiler/index.ts`, the MCP unions + descriptions in `packages/mcp-server/tools/create-diagram.ts` + `shared.ts`, and both `Supported macros:` error strings in `packages/cli/udsg.ts` + `packages/mcp-server/tools/shared.ts`). All versions stay at `v1.3.2` — no `examples/` goldens, no skill docs (`§4`), no version bump (`§5`).
> **Gate:** `npm run build` + `npm run typecheck` clean; `npm test` **32 files / 295 tests** (baseline 31/288; +1 file — `packages/compiler/__tests__/state.macro.test.ts` 7 tests); `npm run test:schema` **21 passed**; `npm run test:golden` **7 passed** — all **7** goldens byte-identical (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`).
> **Probe evidence:** `/tmp/opencode/` smoke renders visually inspected (each `warnings: []`): `state-full` (blueprint-light `TB`, initial + `Idle` rounded state with `entry / initialize` / `exit / teardown` / `do / poll` / `do / ping`, unlabeled choice diamond, `H` + `H*` history circles, `Processing` composite dashed `zone.boundary` with reserved header band above nested `Validate`/`Commit` children, right-face `timeout` self-loop, and a bullseye `final`) and `state-cross` (blueprint-dark `LR`, cross-hierarchy `dial` root→nested-child and `shutdown` nested-child→root alongside internal `ok`/`drop`). Verified `Path.fieldId` LCA resolution: same-composite transitions land in `field_state_network`, root↔nested transitions in `field_root`; self-transitions report `startPort`/`endPort` = `"right"` in the solved MCP `layout` telemetry.
> **Deviations (justified):** (1) `final` mirrors the §2 post-review revision — a compact `22px` ring hosting a centered ink `dot` icon `Glyph` (`glyph_final_dot_<id>`), so no `reg_final_inner_<id>` Region is emitted (the plan's ID list predates that revision; a contained child Region would be a `10px`-inflated routing obstacle forcing a wide ring); (2) `entry`/`exit`/`do` are accepted on `state` and `composite` only (actions on pseudostates reject with a `[UDSG StateMacro]` diagnostic — no silent gaps); (3) a `composite` with no children emits a childless header-only `zone.boundary` (no nested `field_state_<id>`), avoiding a degenerate empty embedded `Field`; (4) a labeled `choice` uses an intrinsic diamond + contained label (mirroring `activity`'s labeled decision) while an unlabeled `choice` keeps the 1:1 `{ 40, 40 }`.
> **Post-review revision — commit `2892708` (visual fix, requested).** Reviewing `examples/state-cross.*` exposed the `final` pseudostate drifting off the `online → stop` lane: the composite's nested children sit `14.8px` below the root rank centerline (reserved header band), so the two attachment faces fell inside the §1c `16px` collinear-snap threshold; the fast-path merged them to their **midpoint** (`y = 126.6`) and re-projected the arrow onto the circle's lower-left perimeter, while the ring center (`y = 119.2`) read as offset. Fixed **generally** in `packages/solver/pass4-routing.ts` by extending the existing M9 §1c diamond-tip guardrail to `circle` / `ellipse` "pointed cardinal" shapes (single attach point at `t = 0.5`), preferring the shape's center cross-axis coordinate when the opposite face is flat and covers it; the lane now reads `M 586.13 119.2 L 751.81 119.2` (leftmost point). Gate re-verified: `npm run build` + `npm run typecheck` clean; `npm test` **32 files / 295 tests**; `test:schema` **21**; `test:golden` **7** — all 7 goldens byte-identical (the general fix disturbs no existing output).

- **Input (`StateMacroInput`):** `direction?: "TB" | "LR" | "BT" | "RL"` (default `"TB"`); `nodes[]` (`kind: "state" | "initial" | "final" | "choice" | "history" | "composite"`, `label?: string` — optional for pseudostates, `entry?`/`exit?`/`do?` as `string | string[]`, `children?: StateNode[]` for composites (globally-unique ids), `deep?: boolean` for `history` (`H*`), `semanticRole?`, `maxLabelWidth?`, `tokenOverrides?`, `meta?`); `transitions[]` (`id?`, `from`/`to`, `label?`, `fromPort?`/`toPort?`, `curveType?`, `semanticRole?`, `tokenOverrides?`, `meta?`); plus `id?`, `themeId?`, `meta?`.
- **Rendering:** `state` = rounded rect (`cornerRadius: "{primitives.radius.lg}"`) with a **single** `ContainConstraint(stack_v, paddingToken: "space.md", gapToken: "space.xs")` holding `glyph_state_<id>` (centered) + `glyph_actions_<id>` (left-aligned `entry / …` / `exit / …` / `do / …` lines, `entity.secondary` typography) — **avoid M18's flush square `reg_comp_*` inside a rounded frame** (square child fills poke past rounded corners and double-paint seams); `initial`/`final` = as `activity` (Finding 5/4); `choice` = `shape: "diamond"` (`{ width: 40, height: 40 }`); `history` = compact `shape: "circle"` (`paddingToken: "space.xs"`) with an `"H"` (`"H*"` when `deep`) glyph at `glyph.label.edge` typography; `composite` = `zone.boundary` `reg_state_<id>` with a `ContainConstraint(stack_v)` header (`glyph_state_<id>`, so `computeParentHeaderAllowance` shifts the nested `Field` below it and `collectRegionLabelGlyphBoxes` protects it — Finding 3) + a nested `permeable` `topological` child `Field` (`parentRegionId: reg_state_<id>`) hosting the child states.
- **Transitions:** orthogonal `arrow_filled`; for `from === to` self-transitions default `fromPort: "right"` / `toPort: "right"` (so the rendered right-face loop at `pass4-routing.ts:2049-2069` matches the MCP `layout` `startPort`/`endPort` telemetry — the auto-port picks `bottom` when `dx = 0, dy = 0`). Cross-hierarchy transitions resolve their `Path.fieldId` to the **lowest common ancestor `Field`** of `from`/`to`.
- **Validation (`[UDSG StateMacro]`):** valid ids (globally unique across root + composites); duplicate ids; unknown `from`/`to`; invalid `kind`/`direction`; `deep` only on `history`; `children` only on `composite`.
- **Deferred (document explicitly):** orthogonal composite-state regions via a nested `track` field — **out of scope** for M19 (Finding 6); note the limitation in `references/macros-catalog.md` and `SKILL.md`.
- **Deterministic IDs:** `field_root`, `reg_state_<id>`, `glyph_state_<id>`, `glyph_actions_<id>`, `reg_init_<id>` / `reg_final_<id>` / `reg_final_inner_<id>` / `reg_choice_<id>` / `reg_hist_<id>`, `field_state_<id>`, `path_<transId>`, `glyph_edge_<transId>`, `cst_*`; `meta: { sourceMacro: "state", … }`.
- **Acceptance:** `warnings: []`; initial/final/choice/history visuals; composite nesting with header clearance; self-transition routing; determinism; validation tests.

#### 4. Goldens, Tests, Docs [Session 5] | status: DONE

> **Session 5 complete — commit `3279e3f`.** Authored and visually inspected 3 new goldens, each solving `warnings: []` and PNG-inspected: `examples/uml-usecase.*` (Customer `person` actor left / Payment Gateway `globe` actor right, dashed `zone.boundary` system frame with a `top` title, `shape: "ellipse"` use cases, and `association` / dashed `include` / `extend` / `generalization` relationships), `examples/uml-activity.*` (all nine kinds — ink `initial`, rounded `action`s, labelled `decision` / unlabeled `merge` diamonds, horizontal `fork` / `join` bars, an opaque `ref` frame with a cut-corner `ref` tab + `Confirm Payment` body → doubles as an **Interaction Overview**, bullseye `final`, crossed `finalFlow`), and `examples/uml-state.*` (initial + `Idle` state with `entry` / `exit` / `do` actions, unlabeled `choice`, `H` / `H*` history circles, a `Processing` composite `zone.boundary` with a reserved header band over nested `Validate` / `Commit` children, a right-face `timeout` self-loop, and a bullseye `final`). Added 3 golden test blocks (`examples/__tests__/golden.test.ts`) for **10** goldens total; the **7** pre-existing goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`) are byte-identical (`git status` shows no modifications). Updated all 5 skill docs to `v1.3.3`: `SKILL.md` (new *Behavioral & Interaction Models* Stage-1 bullet + Stage-2 Step-1 macro list + a Quick-Reference bullet), `references/macros-catalog.md` (new `§6` `usecase` / `§7` `activity` / `§8` `state` sections; atomic-compositions section renumbered `§6` → `§9` and its intro exclusion list extended with the 3 macros; orthogonal-regions deferral documented), `references/udsg-recipes.md` (intro macro list + Recipes 12–14, each `warnings: []`), `references/udsg-spec.md` (header bump), `references/semantic-roles.md` (header bump + `cross` / `dot` icons in the `§4` registry, count 31 → 33). Synced `docs/architecture-note.md` `§5` (3 new rows) and `AGENTS.md` `§1` / `§2` (macro lists + golden fixture lists). Extended `packages/renderer/__tests__/skill-recipes.test.ts` with `"macro": "usecase" | "activity" | "state"` recipe guardrails.
> **Gate:** `npm run build` + `npm run typecheck` clean; `npm test` **32 files / 298 tests** (baseline 32/295; +3 golden blocks); `npm run test:schema` **21 passed**; `npm run test:golden` **10 passed** — first **7** goldens byte-identical.

- **New goldens (each `warnings: []`, PNG visually inspected, new `examples/__tests__/golden.test.ts` blocks):** `examples/uml-usecase.{macro.json,udsg.json,svg,png}`; `examples/uml-activity.{...}` (include a `ref` node → doubles as Interaction Overview); `examples/uml-state.{...}`. All **7** pre-existing goldens must stay byte-identical.
- **Per-macro Vitest suites:** `packages/compiler/__tests__/{usecase,activity,state}.macro.test.ts` (kinds, flows/transitions, containment/header, warnings, determinism, validation errors) + `packages/renderer/__tests__/skill-recipes.test.ts` additions (`"macro": "usecase" | "activity" | "state"` assertions; version header → `v1.3.3`).
- **Skill docs (all 5, headers → `v1.3.3`):** `SKILL.md` (Stage 1 *Behavioral* bullets + Stage 2 Step 1 + Quick Reference for the 3 macros), `references/macros-catalog.md` (3 new macro sections + `"usecase" | "activity" | "state"` in the §9 intro exclusion list + the orthogonal-regions deferral note), `references/udsg-recipes.md` (intro macro list + `warnings: []` recipes), `references/udsg-spec.md` + `references/semantic-roles.md` (header bump + `cross` / `dot` icons in §4).
- **Docs drift sync:** `docs/architecture-note.md` §5 (add `usecase`/`activity`/`state` rows) and `AGENTS.md` §1/§2 macro lists.
- **AGENTS.md §4 macro-sync checklist (all touchpoints):** `packages/compiler/macro-compiler.ts` (`MacroInput`, `isMacroInput`, `compileMacro`, JSDoc), `packages/compiler/index.ts`, `packages/mcp-server/tools/create-diagram.ts` + `shared.ts` (macro unions + descriptions), and both `Supported macros:` error strings (`packages/cli/udsg.ts`, `packages/mcp-server/tools/shared.ts`).

#### 5. Release Version Bump (`1.3.2` → `1.3.3`) & Re-bundle [Session 5] | status: DONE

> **Session 5 complete — commit `3279e3f`.** Bumped `1.3.2` → `1.3.3` across every touchpoint: root `package.json`, `package-lock.json` (10 `"version": "1.3.2"` workspace entries only — root, `packages[""]`, and the 8 workspace packages; the `rolldown@~1.3.2` dependency entry left untouched), all 8 `packages/*/package.json` (incl. `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (version-header assertion → `v1.3.3`), and both `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` assertions (`pluginPkg.version` + `cliVersion`) → `1.3.3`. `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` re-bundled `packages/opencode-plugin/` (bundled `skills/universal-diagram/` re-copied at `v1.3.3`). `npm run test:golden` **10 passed** (first **7** byte-identical).

- Bump `1.3.2` → `1.3.3` across root `package.json`, `package-lock.json` (workspace entries only — root, `packages[""]`, and the 8 workspace package entries; do not disturb unrelated dependency entries), all 8 `packages/*/package.json` (incl. `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (version header → `v1.3.3`), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.3.2` assertions → `1.3.3`). Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` + syncs `skills/universal-diagram/`), run the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**10** goldens; first **7** byte-identical), and mark Milestone-19 + all `status:` markers `DONE` with commit hash(es) and exact test counts. Never weaken goldens to pass.

---

## Milestone-20 — `v1.3.4` `communication` / `timing` Macros & Interaction Overview Polish | status: DONE

**Commit:** `5070a08` (Plan refinement) · `36af6a2` (Session 1 `communication` macro) · `018c941` (Session 2 `timing` macro) · `bc6efa9` (Session 3 goldens, docs & `v1.3.4` release)

> **Hardened (plan review).** Read-only probes against the built `v1.3.3` packages disproved two naive assumptions in the original stub: (1) emitting one `orthogonal` `Path` per message in `communication` fails on bidirectional/multi-message pairs (`PATH_CROSSING` + `LABEL_OVERLAP` + inverted Dagre ranking + self-loop `PATH_COLLINEAR_OVERLAP`), whereas UML 2.5's **one link per unordered pair + stacked directional message labels** solves `warnings: []` with zero solver changes; (2) `timing`'s `x`/`y` track-and-interval grid trips `REGION_OVERLAP` if `x` tick spacers use `zone.lane`, collapses tick hairlines at `thickness: 0` or triggers `SEGMENT_ON_BORDER` at `thickness: 1`, triggers `SHORT_SEGMENT` on same-level consecutive states or `< 48px` level tracks, and clips pulse labels unless tick track widths cover spanned label widths. In addition, M19 already added `ref` to `examples/uml-activity.*` and `SKILL.md`, so §3 scopes a dedicated multi-`ref` **Interaction Overview** recipe + routing/catalog polish (2 new goldens total → 12). Split into **3 self-contained sessions** below.

### Scope (`packages/compiler/macros/{communication,timing}.macro.ts`, compiler wiring (`macro-compiler.ts`, `index.ts`), MCP/CLI macro unions + `Supported macros:` error strings, `packages/compiler/__tests__/`, `skills/universal-diagram/` (all 5 docs), `packages/renderer/__tests__/skill-recipes.test.ts`, `docs/architecture-note.md`, `AGENTS.md`, `examples/` + `examples/__tests__/golden.test.ts`, `packages/opencode-plugin/`, workspace manifests + `package-lock.json`, `PLAN.md`)

### Pre-Verified Findings & Hardened Engineering Notes (read-only probes against built `v1.3.3`; executor must re-confirm before editing)

1. **`communication` — why "one `orthogonal` path per message" breaks (and why one link per unordered pair fixes it with zero solver changes):**
   - **Probed failure (`Comm-1`):** Connecting `{User, Gateway, AuthSvc}` with separate `orthogonal` `Path`s for forward (`m1`, `m2`, `m6`) and reverse (`m4`, `m5`) messages plus a self-message (`m3`) produces **`PATH_CROSSING`** (`m1` × `m5`, `m2` × `m4`) and **`LABEL_OVERLAP`** (`glyph_m5` on `path_m5`). Root causes: (a) `computeMultiPortFaceSlots` (`pass4-routing.ts:833-839`) tie-breaks identical opposite-centroid pairs by `pathId` identically on both faces while A* turns opposite-direction routes at asymmetric x/y coordinates; (b) feeding reverse edges into Dagre (`solveTopologicalField`) creates 2-cycles that invert participant order (`User` placed bottom-right of `Gateway`); (c) multiple self-messages (`from === to`) share the single hardcoded right-face loop (`pass4-routing.ts:2074-2085`), tripping `PATH_COLLINEAR_OVERLAP`.
   - **Probed fix (`Comm-2` & `Comm-3`):** Group `messages[]` by canonical unordered participant pair `{u, v}` (oriented `from -> to` by first message appearance in `messages[]`, or `id -> id` for self-links) into **one `Path` per link**, stacking all messages on that link into one multi-line `glyph.label.edge` (`"→ 1: login()\n← 4: 200 OK"`, anchored at `t = 0.5`). Both the 3-node bidirectional+self-call scene (`Comm-2`) and a 4-node cyclic+star mesh (`Comm-3`) solve cleanly with **`warnings: []`**, `0`-bend links, and Dagre `edgeLabelByPath` automatically reserving `ranksep`/`nodesep` for the full multi-line stack height.
   - **Bundled font glyph check (`Inter` / `Geist` / `JetBrains Mono` / `Geist Mono`):** TTF `cmap` inspection confirms all 4 bundled fonts ship `→` (`U+2192`), `←` (`U+2190`), `↑` (`U+2191`), `↓` (`U+2193`), `▶` (`U+25B6`), `◀` (`U+25C0`), `‹`, `›`, `«`, `»` — safe under `loadSystemFonts: false`.
2. **`timing` — 6 verified `solveTrackField` + `IntervalConstraint` + diagnostics interactions:**
   - **Dual `zone.lane` `REGION_OVERLAP`:** `detectRegionOverlaps` (`diagnostics.ts:728`) exempts `zone.*` only when `isZone(a) !== isZone(b)`. If `x` tick spacers (`reg_tick_*`) also use `zone.lane`, every `(tick, level)` cell emits `REGION_OVERLAP`. **Fix:** `reg_tick_*` uses `semanticRole: "entity.secondary"` with `tokenOverrides: { fill: "none", stroke: "none" }` (and leave `cornerRadius` non-zero, e.g. inherited `radius.md`, so `isLaneLikeRegion` in `pass4-routing.ts:2632` stays `false` for `reg_tick_*`). Only `y` level lanes (`reg_ll_<llId>_<lvlIdx>`) use `zone.lane`.
   - **Stretch tick width & `1.5px` tick hairline rule (`SEGMENT_ON_BORDER` vs `<line>`):** `reg_tick_<tId>` with `alignInTrack: "stretch"` gets `box.width = band.size` (`>= 64px`, NOT `2px`), with its **center** `x` serving as the tick coordinate for `IntervalConstraint`s. Visible vertical dotted tick gridlines must be separate `derived` regions (`reg_tickline_<tId>`, `semanticRole: "zone.frame"`, `fill: "none"`, `strokeDash: "{primitives.border.dash.dotted}"`, `zIndex: 2`) using `x` `IntervalConstraint` (`spanMode: "center"`, `startRefId = endRefId = reg_tick_<tId>`, **`thickness: 1.5`**): `0` collapses to invisible, `1` puts edges at `center ± 0.5px <= BORDER_EPS (0.5)` and trips `SEGMENT_ON_BORDER` against every vertical `path_trans_*`, whereas `1.5` puts edges at `center ± 0.75px` (`> 0.5`, warning-free) while staying `<= HAIRLINE_RULE_MAX_PX (1.5)` so `svg-renderer.ts:446` emits a single `<line>`.
   - **Tick hairline & lifeline header `y` padding:** `reg_ll_<llId>_<lvlIdx>` tracks resolve to height `>= 53.2px` (`>= 64px` empty-track fallback; `53.2px` with `space.xs`-padded level label boxes). Using `paddingToken: "space.xl"` (`32px`) on `y` intervals spanning `[firstLane, lastLane]` pokes `5.4px` past outer lane borders (`32 > 53.2 / 2`), whereas `paddingToken: "space.lg"` (`24px`) keeps tick hairlines and lifeline header boxes cleanly inside `[firstLane.top, lastLane.bottom]` with `warnings: []`.
   - **Dedicated lifeline header + level label columns (no `xStartGutter` hack):** Emit `x` tracks `track_x_ll` (`index: 0`), `track_x_levels` (`index: 1`), then `track_t_<tickId>` (`index: 2..k+1`). Lifeline headers `reg_ll_hdr_<llId>` (`derived`, `entity.secondary`, sharp corners, `ContainConstraint` around `glyph_ll_<llId>`, `TrackConstraint(track_x_ll)`, and `y` `IntervalConstraint` across `[firstLane, lastLane]` with `thickness: "space.none"`, `paddingToken: "space.lg"`) keep `intervalLockedAxes = {"y"}` so `solveTrackField` still measures their Pass-1 `x` width and sizes `track_x_ll` automatically; level labels (`reg_lvl_<llId>_<lvlIdx>`, invisible `fill: "none", stroke: "none"`) sit in `(track_x_levels, track_ll_<llId>_<lvlIdx>)`. Distinct lifelines are separated by `DistributeConstraint(axis: "y", monotonic: true, gapToken: "space.md")` between `[lastLane(ll_i), firstLane(ll_{i+1})]`.
   - **`SHORT_SEGMENT` (`>= 48px`) on `path_trans_*`:** `detectShortSegments` (`diagnostics.ts:559`) flags any non-sequence `linear` polyline `< 48px`. Two rules keep it `warnings: []`: (1) enforce `size: 48` (or `52`) floor on every `track_ll_<llId>_<lvlIdx>` so adjacent-level vertical transitions are `>= 48px`; (2) **only** emit `path_trans_*` between consecutive states when `prev.to === next.from && prev.level !== next.level` (same-level consecutive states have `0px` vertical distance and would fire `SHORT_SEGMENT`!).
   - **Pulse label width (`derived` `reg_pulse_*`):** Because `derived` pulses measure `0px` in Pass 1, `solveTrackField` never widens `track_t_*` for pulse labels. Size `track_t_*` (`TrackDefinition.size`) to at least `max(64, maxRequiredTickSpan)` from estimated `states[].label` widths (distributed across `toIdx - fromIdx` ticks) so centered labels fit inside pulses without triggering `LABEL_OVERLAP` against neighboring pulses.
3. **Interaction Overview status (`§3`):** M19 already included `{ "id": "confirm", "kind": "ref", "ref": "Confirm Payment" }` in `examples/uml-activity.macro.json` and documented `ref` as the Interaction Overview node in `SKILL.md`, `macros-catalog.md`, `udsg-recipes.md` (§13), and `docs/architecture-note.md` (§5). Keep `examples/uml-activity.*` **byte-identical**; §3 adds a dedicated multi-`ref` **Interaction Overview** recipe to `udsg-recipes.md`, explicit `"interaction overview"` Stage-1/Stage-2 routing in `SKILL.md`, and a short Interaction Overview subsection under `activity` in `macros-catalog.md` (no separate `uml-interaction-overview` golden needed — M20 commits **2** new goldens: `uml-communication.*` and `uml-timing.*`, **12** total).
4. **Golden & `package-lock.json` baseline:** At M20 start there are **10** committed goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`, `uml-usecase`, `uml-activity`, `uml-state`); all **10** must remain **byte-identical**. In `package-lock.json`, `"node_modules/parseurl"` also has `"version": "1.3.3"` (line 2483) — bump workspace entries only!

### Execution Split (3 Sessions — Stop Conditions for Executor Agents)

Pick up the first session whose sections are still `status: TODO`. Every session must leave the repo green on `v1.3.3` (except Session 3, which ships `v1.3.4`) and stop cleanly:

1. **Session 1 — `communication` Macro (`§1`):**
   - **Goal:** Re-confirm Finding 1 (`Comm-2`/`Comm-3`) via read-only probes if needed, implement `packages/compiler/macros/communication.macro.ts`, wire `"communication"` into `macro-compiler.ts`, `packages/compiler/index.ts`, MCP unions/descriptions (`create-diagram.ts`, `shared.ts`), and both `Supported macros:` error strings (`cli/udsg.ts`, `mcp-server/tools/shared.ts`); add `packages/compiler/__tests__/communication.macro.test.ts`; render and visually inspect `/tmp/opencode/` PNGs (including bidirectional + multi-message + self-message + actor + `blueprint-dark`).
   - **Stop here:** no `timing` macro (`§2`), no `examples/` goldens (`§4`), no skill/arch docs (`§3`/`§4`), no version bump (`§5`). Keep all versions at `v1.3.3`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (10-golden byte-parity), mark `§1` `DONE` with commit hash + gate counts, and stop.
2. **Session 2 — `timing` Macro (`§2`):**
   - **Goal:** Implement `packages/compiler/macros/timing.macro.ts`, wire `"timing"` into `macro-compiler.ts`, `packages/compiler/index.ts`, MCP unions/descriptions, and both `Supported macros:` error strings; add `packages/compiler/__tests__/timing.macro.test.ts`; render and visually inspect `/tmp/opencode/` PNGs (multi-lifeline, multi-level, vertical tick hairlines, pulse labels, cross-lifeline messages, same-level adjacent states, `blueprint-dark`).
   - **Stop here:** no `examples/` goldens (`§4`), no skill/arch docs (`§3`/`§4`), no version bump (`§5`). Keep all versions at `v1.3.3`.
   - **Exit gate:** full gate (`10` existing goldens byte-identical), mark `§2` `DONE` with commit hash + gate counts, and stop.
3. **Session 3 — Goldens, Interaction Overview Recipe, Docs & `v1.3.4` Release (`§3` + `§4` + `§5`):**
   - **Goal:** Author and visually inspect `examples/uml-communication.{macro.json,udsg.json,svg,png}` and `examples/uml-timing.{macro.json,udsg.json,svg,png}` (each `warnings: []`) + 2 new blocks in `examples/__tests__/golden.test.ts` (**12** goldens total; first **10** byte-identical); update all 5 skill docs (incl. Recipes 15–17 for `communication`, `timing`, and multi-`ref` Interaction Overview) + `docs/architecture-note.md` §5 + `AGENTS.md` §1/§2/§4; update `skill-recipes.test.ts` (`"macro": "communication" | "timing"` + `v1.3.4`); bump `1.3.3` → `1.3.4` across all touchpoints (keeping `node_modules/parseurl@1.3.3` untouched); rebuild `packages/opencode-plugin/` and run the full gate.
   - **Exit gate:** full gate green (`12` goldens; first `10` byte-identical), mark `§3`–`§5` and Milestone-20 `DONE` with commit hash(es) and exact test counts.

### Implementation Plan

#### 1. `communication` Macro (`packages/compiler/macros/communication.macro.ts`) [Session 1] | status: DONE

> **Session 1 complete — commit `36af6a2`.** Re-confirmed Finding #1 via read-only probes against built `v1.3.3` `dist/` (`Comm-1` inverted Dagre ranking + self-loop `PATH_COLLINEAR_OVERLAP` vs. `Comm-2`/`Comm-3` grouped unordered-pair links solving cleanly with `warnings: []`). Implemented `packages/compiler/macros/communication.macro.ts` and wired `"communication"` into `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`, MCP unions/descriptions (`packages/mcp-server/tools/create-diagram.ts`, `shared.ts`), and both `Supported macros:` error strings (`packages/cli/udsg.ts`, `packages/mcp-server/tools/shared.ts`); added `packages/compiler/__tests__/communication.macro.test.ts` (6 tests) and visually inspected `/tmp/opencode/` PNGs (`blueprint-light` `LR` + `blueprint-dark` `TB`, actors, underlined objects, `‹stereotype›` + icon header rows, bidirectional `→`/`←` and `↓`/`↑` stacked labels, 3-message stack, and multi-message self-calls). Full gate: `npm run build` + `npm run typecheck` clean; `npm test` **33 files / 304 tests** (baseline 32/298); `npm run test:schema` **21 tests**; `npm run test:golden` **10 fixtures** (all 10 byte-identical). All versions stay `v1.3.3`; `timing` (`§2`), `examples/`, docs (`§3`/`§4`), and version bump (`§5`) deferred to Sessions 2–3.

- **Input (`CommunicationMacroInput`):**
  ```ts
  export type CommunicationDirection = "TB" | "LR" | "BT" | "RL";
  export type CommunicationParticipantKind = "object" | "rect" | "actor";
  export type CommunicationMessageKind = "sync" | "async" | "reply";

  export interface CommunicationParticipant {
    id: string;
    label: string;
    kind?: CommunicationParticipantKind; // default "object" ("rect" aliases "object")
    stereotype?: string;                 // optional ‹stereotype› line above name
    icon?: string;                       // defaults to "person" when kind === "actor"
    underline?: boolean;                 // default true for "object"/"rect", false for "actor"
    semanticRole?: string;               // default "entity.primary"
    maxLabelWidth?: number;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface CommunicationMessage {
    id?: string;
    from: string;
    to: string;
    label: string;
    /** Optional UML sequence expression override (e.g. "1a", "1.1", "2"); defaults to 1-based array index ("1", "2", ...). */
    seq?: string;
    guard?: string;                      // optional "[cond]" formatted as "<seq> <guard>: <label>"
    kind?: CommunicationMessageKind;     // default "sync"
    fromPort?: PathEndpoint["port"];
    toPort?: PathEndpoint["port"];
    curveType?: PathCurveType;           // default "orthogonal"
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface CommunicationMacroInput {
    macro: "communication";
    id?: string;
    themeId?: string;
    direction?: CommunicationDirection;  // default "LR"
    participants: CommunicationParticipant[];
    messages?: CommunicationMessage[];   // default []
    meta?: Record<string, unknown>;
  }
  ```
- **Participant rendering:**
  - `kind: "object"` (or `"rect"`): `reg_obj_<id>` (`shape: "rectangle"`, `cornerRadius: "{primitives.radius.none}"`), `ContainConstraint(stack_v, align: "center", paddingToken: "space.md", gapToken: "space.xs")` containing optional `glyph_stereo_<id>` (`‹...›`), optional `glyph_icon_<id>` (or `reg_header_row_<id>` `stack_h` `[icon, name]` when both `icon` and `stereotype` exist, mirroring `structure.macro.ts`), and `glyph_obj_<id>` (`decoration: underline !== false ? "underline" : "none"`).
  - `kind: "actor"`: transparent `reg_obj_<id>` (`tokenOverrides: { fill: "none", stroke: "none" }`) with `ContainConstraint(stack_v, align: "center", paddingToken: "space.xs", gapToken: "space.xs")` over `glyph_icon_<id>` (`icon ?? "person"`, `size: 28`) + `glyph_obj_<id>` (`decoration: underline === true ? "underline" : "none"`). Validate `icon` against `KNOWN_ICON_KEYS` (mirroring `usecase.macro.ts`).
- **Link grouping & message stacking (Finding 1):**
  - Root `topological` `field_root` (`direction: input.direction ?? "LR"`).
  - Group `messages[]` by canonical unordered pair key: `[a, b] = from <= to ? [from, to] : [to, from]` (`pairKey = "${a}__${b}"`).
  - Orient each link `path_link_<linkKey>` (`start -> end`) by the **first** message on that pair (`first.from -> first.to`, or `id -> id` for self-links) so Dagre sees a clean forward edge without 2-cycles from replies (`B -> A`).
  - Format each message line as `seqPart + guardPart + ": " + msg.label` (auto-bracket `guard` only if not already `[...]`).
  - **Markers & directional prefixes:**
    - If **all** messages on a non-self link travel in the same direction (`first.from -> first.to`): emit solid (`sync`) or dashed (`async`/`reply`) `connector.sync` with `endMarker: kind === "sync" ? "arrow_filled" : "arrow_open"` (and keep clean `"1: label"` text — geometric arrowheads match `LR`/`TB`/`BT`/`RL` and bends unambiguously).
    - If a link carries **bidirectional** messages (`from -> to` and `to -> from`): emit solid `connector.sync` (`startMarker: "none"`, `endMarker: "none"`) and prefix each stacked line by direction relative to the link's `start -> end` (`"→ "` when `msg.from === linkStart`, `"← "` when `msg.from === linkEnd`; in `TB`/`BT` use `"↓ "` / `"↑ "` when desired or consistent `"▶ "` / `"◀ "` — keep deterministic and document exact prefix).
    - For self-links (`from === to`): emit one `path_link_<id>_to_<id>` (`endMarker: "arrow_filled"` or `"none"`), stacking multiple self-messages into `glyph_link_<id>_to_<id>` (avoiding `PATH_COLLINEAR_OVERLAP`; note explicit `fromPort`/`toPort` if supplied, else auto right-face loop).
  - Anchor the single `glyph_link_<linkKey>` (`align: "left"` for multi-line stacks, `"center"` for single-line) onto `path_link_<linkKey>` at `position: 0.5`.
- **Deterministic IDs:** `field_root`, `reg_obj_<id>`, `reg_header_row_<id>`, `glyph_stereo_<id>`, `glyph_icon_<id>`, `glyph_obj_<id>`, `path_link_<linkKey>`, `glyph_link_<linkKey>`, `cst_*`; `meta: { sourceMacro: "communication", ... }`.
- **Validation (`[UDSG CommunicationMacro]`):** valid `ENTITY_ID_REGEX` for macro `id` and `participant.id`; `participants.length >= 1`; duplicate `participant.id`; unknown `from`/`to`; non-empty `label` on every message; valid `kind` / `direction` / `message.kind`; valid `icon` (`KNOWN_ICON_KEYS`); optional `seq` non-empty when provided; optional `message.id` valid + unique when provided.
- **Wiring & tests (`packages/compiler/__tests__/communication.macro.test.ts`):** actors + objects (`underline`), bidirectional request/reply links (zero `PATH_CROSSING` / `LABEL_OVERLAP`, `User` stays left of `Gateway` in `LR`), 3-message stack on one link, multiple self-messages on one participant (zero `PATH_COLLINEAR_OVERLAP`), `seq` override + decimal sub-numbering (`1`, `1.1`, `2`), `warnings: []`, byte-identical determinism, and all validation errors.

#### 2. `timing` Macro (`packages/compiler/macros/timing.macro.ts`) [Session 2] | status: DONE

> **Session 2 complete — commit `018c941`.** Re-confirmed Finding #2 via read-only probes against built `v1.3.3` `dist/` (confirming `reg_ll_hdr_*` uses `alignInTrack: "center"` on `track_x_ll` so `solveTrackField` measures Pass-1 header width and avoids stretching `y` across the canvas, and `levelLaneHeight = Math.max(48, Math.ceil(estPulsePx + 34))` preserves `>= 48px` vertical clearance for cross-lifeline messages even with custom `pulseThickness` such as `32px`). Implemented `packages/compiler/macros/timing.macro.ts` (bar-based waveform representation) and wired `"timing"` into `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`, MCP unions/descriptions (`packages/mcp-server/tools/create-diagram.ts`, `shared.ts`), and both `Supported macros:` error strings (`packages/cli/udsg.ts`, `packages/mcp-server/tools/shared.ts`); added `packages/compiler/__tests__/timing.macro.test.ts` (4 tests) and visually inspected `/tmp/opencode/` PNGs (`blueprint-light` + `blueprint-dark`, 3 lifelines, multi-level lanes, `1.5px` dotted tick `<line>` hairlines, centered pulse labels, same-level consecutive states, vertical transitions, and cross-lifeline sync/async messages; temp scripts/renders cleaned up). Full gate: `npm run build` + `npm run typecheck` clean; `npm test` **34 files / 308 tests** (baseline 33/304); `npm run test:schema` **21 tests**; `npm run test:golden` **10 fixtures** (all 10 byte-identical). All versions stay `v1.3.3`; `examples/`, docs (`§3`/`§4`), and version bump (`§5`) deferred to Session 3.

- **Input (`TimingMacroInput`):**
  ```ts
  export interface TimingStep {
    id: string;
    label: string;
  }

  export interface TimingState {
    /** Start tick id (must precede `to` in `timeSteps[]`). */
    from: string;
    /** End tick id (`toIdx > fromIdx`). */
    to: string;
    /** Must match an entry in owning lifeline's `levels[]`. */
    level: string;
    /** Optional state label rendered centered inside the pulse bar (defaults to omitted, or level if desired). */
    label?: string;
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface TimingLifeline {
    id: string;
    label: string;
    /** Ordered top-to-bottom state levels (at least 1 level). */
    levels: string[];
    /** Non-overlapping ordered time intervals (`prev.toIdx <= next.fromIdx`). */
    states: TimingState[];
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface TimingMessage {
    id?: string;
    fromLifeline: string;
    toLifeline: string;
    /** Tick id where the message departs `fromLifeline`. */
    atTime: string;
    /** Optional arrival tick id (defaults to `atTime`). */
    toTime?: string;
    label?: string;
    kind?: "sync" | "async";             // default "sync"
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface TimingMacroInput {
    macro: "timing";
    id?: string;
    themeId?: string;
    timeSteps: TimingStep[];             // >= 2 ticks
    lifelines: TimingLifeline[];         // >= 1 lifeline
    messages?: TimingMessage[];          // optional inter-lifeline stimuli
    /** Pulse bar thickness token or px (default "space.lg" = 24px). */
    pulseThickness?: string | number;
    meta?: Record<string, unknown>;
  }
  ```
- **Compilation (root `track` `field_timing`, Finding 2):**
  - **`x` tracks:** `track_x_ll` (`index: 0`, `size: "auto"` — lifeline headers), `track_x_levels` (`index: 1`, `size: "auto"` — level labels), followed by `track_t_<tickId>` (`index: 2 + i`, `size: tickStepWidth`). Compute `tickStepWidth = Math.max(64, maxRequiredPerTick)` from `states[].label` widths (distributed across `toIdx - fromIdx`) so centered pulse labels never overflow a 1-tick pulse into adjacent pulses (`LABEL_OVERLAP`).
  - **`y` tracks:** for each lifeline `ll` and level index `lvlIdx` (`0..levels.length - 1`, top-to-bottom), emit `track_ll_<llId>_<lvlIdx>` (`size: 48` floor so adjacent-level vertical transitions always span `>= 48px`, preventing `SHORT_SEGMENT`) + stretch `zone.lane` region `reg_ll_<llId>_<lvlIdx>` (`zIndex: 1`). Emit `DistributeConstraint(axis: "y", monotonic: true, gapToken: "space.md")` between `[reg_ll_<prev>_<lastLvl>, reg_ll_<next>_0]` so distinct lifelines have a crisp `16px` gap.
  - **Lifeline headers & level labels:**
    - `reg_ll_hdr_<llId>`: `derived` (`sourceOperatorId: "cst_iv_hdr_<llId>"`, `semanticRole: "entity.secondary"`, `cornerRadius: "{primitives.radius.none}"`, `zIndex: 5`) with `ContainConstraint(glyph_ll_<llId>)`, `TrackConstraint(track_x_ll)`, and `y` `IntervalConstraint` across `[reg_ll_<llId>_0, reg_ll_<llId>_{L-1}]` (`thickness: "space.none"`, `paddingToken: "space.lg"` — stays strictly within outer lane bounds while `track_x_ll` still measures Pass-1 width).
    - `reg_lvl_<llId>_<lvlIdx>`: invisible `parametric` `rectangle` (`fill: "none", stroke: "none"`, `zIndex: 5`) containing `glyph_lvl_<llId>_<lvlIdx>` (`paddingToken: "space.xs"`), pinned to `(track_x_levels, track_ll_<llId>_<lvlIdx>)`.
  - **Time ticks & vertical dotted tick gridlines:**
    - `reg_tick_<tId>`: invisible `entity.secondary` spacer (`fill: "none", stroke: "none"`, keep non-zero `cornerRadius` so `isLaneLikeRegion` stays `false`, `zIndex: 1`) with `TrackConstraint(track_t_<tId>, alignInTrack: "stretch")` + `glyph_tick_<tId>` anchored `position: "top"` (note `yStartGutter` automatically reserves top margin).
    - `reg_tickline_<tId>`: `derived` (`sourceOperatorId: "cst_iv_tickline_x_<tId>"`, `semanticRole: "zone.frame"`, `tokenOverrides: { fill: "none", strokeDash: "{primitives.border.dash.dotted}", strokeWidth: "{primitives.border.width.hairline}" }`, `zIndex: 2`) with `x` `IntervalConstraint` (`startRefId = endRefId = reg_tick_<tId>`, `spanMode: "center"`, **`thickness: 1.5`** — renders `<line>` while avoiding `SEGMENT_ON_BORDER`) and `y` `IntervalConstraint` spanning `[firstLevelLane, lastLevelLane]` (`thickness: "space.none"`, `paddingToken: "space.lg"`).
  - **State pulses & vertical transitions:**
    - `reg_pulse_<llId>_<n>`: `derived` (`sourceOperatorId: "cst_iv_pulse_<llId>_<n>"`, default `semanticRole: state.semanticRole ?? "entity.primary"`, `tokenOverrides: { cornerRadius: "{primitives.radius.sm}", ...state.tokenOverrides }`, `zIndex: 6`) with `x` `IntervalConstraint(startRefId: reg_tick_<from>, endRefId: reg_tick_<to>, thickness: input.pulseThickness ?? "space.lg")` and `y` `TrackConstraint(track_ll_<llId>_<lvlIdx>, alignInTrack: "center")`. Optional `state.label` emits `glyph_pulse_<llId>_<n>` anchored `position: "center"` (`zIndex: 12`).
    - Vertical transitions `path_trans_<llId>_<n>`: emitted **only** when `states[n]` and `states[n + 1]` satisfy `prev.to === next.from && prev.level !== next.level` (`curveType: "linear"`, `start: { targetIds: [prevPulse], port: "right" }`, `end: { targetIds: [nextPulse], port: "left" }`, `startMarker: "none"`, `endMarker: "none"`, `zIndex: 5`). (Same-level adjacent states emit no zero-length path!)
  - **Optional inter-lifeline `messages[]`:** resolve the active `reg_pulse` covering `atTime` on `fromLifeline` and `toTime ?? atTime` on `toLifeline` (compute exact normalized `t = (tickIdx - pulseFromIdx) / (pulseToIdx - pulseFromIdx)` clamped to `[0.05, 0.95]` or `0.5`), emit `linear` `Path` (`port: fromLifelineIdx < toLifelineIdx ? "bottom" -> "top" : "top" -> "bottom"`, `endMarker: "arrow_filled"`, `zIndex: 7`, dashed if `kind === "async"`), plus optional `glyph_msg_<msgId>` anchored at `position: 0.5`.
- **Deterministic IDs:** `field_timing`, `track_x_ll`, `track_x_levels`, `track_t_<tId>`, `track_ll_<llId>_<lvlIdx>`, `reg_ll_<llId>_<lvlIdx>`, `reg_ll_hdr_<llId>`, `glyph_ll_<llId>`, `reg_lvl_<llId>_<lvlIdx>`, `glyph_lvl_<llId>_<lvlIdx>`, `reg_tick_<tId>`, `glyph_tick_<tId>`, `reg_tickline_<tId>`, `reg_pulse_<llId>_<n>`, `glyph_pulse_<llId>_<n>`, `path_trans_<llId>_<n>`, `path_msg_<msgId>`, `glyph_msg_<msgId>`, `cst_*`; `meta: { sourceMacro: "timing", ... }`.
- **Validation (`[UDSG TimingMacro]`):** `ENTITY_ID_REGEX` for macro `id`, `timeSteps[].id`, `lifelines[].id`, `messages[].id`; `timeSteps.length >= 2`; unique tick IDs; `lifelines.length >= 1`; unique lifeline IDs; `levels.length >= 1` with unique non-empty level names per lifeline; `states`: valid `from`/`to` ticks with `fromIdx < toIdx`, valid `level` in owning lifeline, non-overlapping ordered states (`prev.toIdx <= next.fromIdx`); for `messages[]`: valid `fromLifeline !== toLifeline`, valid `atTime`/`toTime` (`toTimeIdx >= atTimeIdx`), and an active state covering `atTime` on `fromLifeline` and `toTime` on `toLifeline`.
- **Acceptance & tests (`packages/compiler/__tests__/timing.macro.test.ts`):** `warnings: []`, multi-lifeline + multi-level alignment, vertical transitions aligned to ticks (`x` equal), same-level adjacent states emit zero `SHORT_SEGMENT`, tick hairlines emit `<line>` without `SEGMENT_ON_BORDER`, pulse labels fit without `LABEL_OVERLAP`, optional cross-lifeline messages, byte-identical determinism, and validation errors. Document explicitly that waveform fidelity is **bar-based** (compact rounded/chamfered level bars + vertical linear transitions) — a continuous `step` polyline `curveType` remains deferred out of scope (`PLAN.md` Post-Expansion Notes).

#### 3. Interaction Overview Docs & Recipe (`skills/universal-diagram/`) [Session 3] | status: DONE

- M19 already included `{ "id": "confirm", "kind": "ref", "ref": "Confirm Payment" }` in `examples/uml-activity.macro.json` and documented `ref` as the Interaction Overview node (`SKILL.md`, `macros-catalog.md`, `udsg-recipes.md` §13, `docs/architecture-note.md` §5). Keep `examples/uml-activity.*` **byte-identical**.
- Add:
  - A dedicated **Interaction Overview** recipe (Recipe 17) in `skills/universal-diagram/references/udsg-recipes.md` demonstrating multi-`ref` orchestration (`initial` → `decision` → alternative `ref` frames → `merge` → `ref` → `final`, `warnings: []` verified by `skill-recipes.test.ts`).
  - Explicit `"interaction overview"` routing in `SKILL.md` Stage 1 (*Behavioral & Interaction Models*) and Stage 2 Step 1, plus a short Interaction Overview subsection/callout under `## 7. Built-In Macro: "activity"` in `references/macros-catalog.md`.

#### 4. Goldens, Tests & Documentation Sync (`examples/`, `packages/compiler/__tests__/`, `packages/renderer/__tests__/`, `skills/universal-diagram/`, `docs/architecture-note.md`, `AGENTS.md`) [Session 3] | status: DONE

- **New goldens (each `warnings: []`, PNG visually inspected, 2 new blocks in `examples/__tests__/golden.test.ts` → **12** goldens total; all **10** existing goldens stay strictly byte-identical):**
  - `examples/uml-communication.{macro.json,udsg.json,svg,png}` — actor + object rectangles (`decoration: "underline"`), bidirectional request/reply links (`→`/`←` stacked labels), decimal sub-numbering (`1`, `2`, `2.1`, `3`, `4`), self-message, `warnings: []`.
  - `examples/uml-timing.{macro.json,udsg.json,svg,png}` — 2+ lifelines with multiple levels, tick gridlines, labeled state pulses, vertical transitions, and a cross-lifeline message arrow, `warnings: []`.
- **Skill docs (bump all **5** headers `v1.3.3` → `v1.3.4`):**
  - `skills/universal-diagram/SKILL.md`: add `"communication"` and `"timing"` to Stage 1 (*Behavioral & Interaction Models* + `"interaction overview"` routing), Stage 2 Step 1 macro list, and Quick Reference behavioral bullet.
  - `skills/universal-diagram/references/macros-catalog.md`: add `## 9. Built-In Macro: "communication"`, `## 10. Built-In Macro: "timing"`, Interaction Overview note under `## 7` (`activity`), renumber `## 9. Atomic Scene Graph Compositions` → `## 11.` and add `"communication"` / `"timing"` to its intro exclusion list.
  - `skills/universal-diagram/references/udsg-recipes.md`: add `"communication"` and `"timing"` to the intro macro list, and add Recipes 15 (`communication`), 16 (`timing`), and 17 (Interaction Overview via `activity`), all verified `warnings: []` by `skill-recipes.test.ts`.
  - `skills/universal-diagram/references/udsg-spec.md` & `references/semantic-roles.md`: bump headers to `v1.3.4`.
- **Docs & test guardrail sync (`AGENTS.md` §4 checklist):**
  - `docs/architecture-note.md` §5: add rows for **UML Communication Diagrams (`communication` macro)** and **UML Timing Diagrams (`timing` macro)**.
  - `AGENTS.md` §1, §2, §4: add `communication` and `timing` to the macro lists and `uml-communication`, `uml-timing` to the immutable golden lists.
  - `packages/renderer/__tests__/skill-recipes.test.ts`: assert `"macro": "communication"` and `"macro": "timing"` recipes exist in `udsg-recipes.md`, and bump the version-header assertion `v1.3.3` → `v1.3.4`.

#### 5. Release Version Bump (`1.3.3` → `1.3.4`) & Standalone Re-bundle [Session 3] | status: DONE

- Bump `1.3.3` → `1.3.4` across root `package.json`, `package-lock.json` (**workspace entries only** — root, `packages[""]`, and the 8 workspace package entries; **do NOT** touch `node_modules/parseurl` which is also `"1.3.3"`), all 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (`v1.3.3` → `v1.3.4`), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.3.3` assertions → `1.3.4`). Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` and syncs `skills/universal-diagram/`), then run the full gate: `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens; first **10** byte-identical), and mark Milestone-20 + all `status:` markers `DONE` with commit hash(es) and exact test counts. Never weaken goldens to pass.

### Verification (Session 3 executor)

**Commit:** `bc6efa9` (Session 3: `uml-communication` / `uml-timing` goldens, skill/arch docs & `v1.3.4` release)

- **Delivered (`§4` goldens):** authored `examples/uml-communication.{macro.json,udsg.json,svg,png}` (actor + sharp underlined object rectangles with a `‹boundary›` + icon header row, bidirectional `→` / `←` stacked labels, decimal sub-numbering `1` / `2` / `2.1` / `3` / `4`, and a self-message) and `examples/uml-timing.{macro.json,udsg.json,svg,png}` (3 lifelines × multiple levels, `1.5px` dotted tick gridlines, labeled state pulses, vertical transitions, and cross-lifeline `sync` / `async` messages) — each solving `warnings: []` and visually inspected. Added both blocks to `examples/__tests__/golden.test.ts` (**12** goldens total); the first **10** committed goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`, `sequence-fragments.*`, `class-model.*`, `uml-usecase.*`, `uml-activity.*`, `uml-state.*`) stay **strictly byte-identical** (`git diff --stat -- examples/` empty for the first 10).
- **Delivered (`§3` + `§4` docs/tests):** all **5** `skills/universal-diagram/` headers bumped `v1.3.3` → `v1.3.4`; `SKILL.md` (description + Stage 1 *Behavioral & Interaction Models* with explicit `"interaction overview"` routing + Stage 2 Step 1 macro list + Quick Reference behavioral bullet), `references/macros-catalog.md` (new `## 9` `communication`, `## 10` `timing`, Interaction Overview callout under `## 7`, atomic compositions renumbered `## 9` → `## 11` with `"communication"` / `"timing"` added to its exclusion list), `references/udsg-recipes.md` (intro macro list + Recipes **15** `communication`, **16** `timing`, **17** Interaction Overview via multi-`ref` `activity` — all `warnings: []`), `docs/architecture-note.md` §5 (UML Communication + UML Timing rows), `AGENTS.md` §1/§2/§4 (`communication` / `timing` in the macro lists and `uml-communication` / `uml-timing` in the immutable-golden list), and `packages/renderer/__tests__/skill-recipes.test.ts` (`"macro": "communication"` / `"macro": "timing"` + Interaction Overview assertions; version header → `v1.3.4`).
- **Delivered (`§5` release):** bumped `1.3.3` → `1.3.4` across root `package.json`, `package-lock.json` (**workspace entries only** — `node_modules/parseurl@1.3.3` and the four `parseurl: "^1.3.3"` dependency constraints untouched), all **8** `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and both `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` assertions. `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` re-bundled `packages/opencode-plugin/` (`dist/*` + `skills/universal-diagram/` synced at `v1.3.4`).
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **34 files / 310 tests** (baseline 34/308; +2 golden blocks), `npm run test:schema` **21 tests**, `npm run test:golden` **12 fixtures** (first **10** byte-identical). No thresholds or warning checks were weakened.

---

## Milestone-21 — `v1.3.5` Orthogonal Route Quality (Bend Minimization, Mounted-Port Attachment & Border Clearance) | status: DONE

**Commit:** `e1e6a0d` (Plan refinement) · `bfb8a1a` (M21 §3/§5 guardrails) · `a0efb03` (`architecture-note.md` §6.4 sync scope) · `bffbb61` (Session 1: `§0` + `§1`) · `df1d7f0` (Session 1 doc-drift audit) · `85148f0` (Session 2: `§2`) · `d5a3003` (Session 2 doc-drift audit) · `21e5f57` (Session 3: `§3`) · `c4c7132` (Session 4: `§4`) · `13a7fe7` (Session 4 doc-drift audit) · `e9931d6` (Session 5: `§5`) · `b37fa89` (Session 6: `§6`) · `daa6257` (Session 7: `§7` golden reconciliation, docs sync & `v1.3.5` release)

**Origin:** the `##### Session 3 Insight — The Engine Still Defaults to Unnecessary Bend Complexity` (and `##### Session 4 Insight — The \`class-model\` Golden`) under Milestone-18.

**Why:** the solver systematically emits avoidable elbows where straight or lower-bend orthogonal routes exist (e.g., `stress-package` **13 → 5** bends, `class-model` **7 → 1** bends across `path_note_note_pkce_to_oauth_client` and `path_rel_owns`), attaches external mounted-port connectors onto the occluded inward face, and lets `48px` exit stubs land flush on unrelated `Region` borders (`SEGMENT_ON_BORDER`). Because these defaults span the universal orthogonal router (`pass4-routing.ts`) and can affect committed goldens, they are scoped as a dedicated routing milestone.

**Scope:** `packages/solver/pass4-routing.ts` (mount port bias, border-clear stubs/A*, face-overlap lane alignment, obstacle-aware straight-lane shift, analytic bend-aware auto-port & atomic shared-face re-homing, crossing-aware slot ordering), `packages/solver/__tests__/`, `skills/universal-diagram/` (`references/udsg-spec.md` solver-semantics sync + `v1.3.5` headers across all 5 docs), `docs/architecture-note.md` (§6 item 4 Pass-4 routing summary), `examples/` (only goldens explicitly approved after Session 1's 12-golden probe), `packages/opencode-plugin/`, workspace manifests + `package-lock.json`, and `PLAN.md`. *(Strictly connector/routing-level — **no Pass-2 node moves** and **no ad-hoc `diagnostics.ts` exemptions**.)*

### Confirmed Decisions (agreed in review — do not re-litigate)

1. **M21 vs. M22 boundary (routing vs. layout):** M21 stays **100% connector/routing-level** (`pass4-routing.ts`). **Port-label vs. host-header hygiene** (Finding 6A + Finding 9's silent `part`-label collisions, originally candidate Work Item 6) and **Finding 6's `path_rel_store` `35.6px` `SHORT_SEGMENT`** (caused by port overhang consuming Dagre `ranksep`) move to **Milestone-22**, alongside Finding 9's Pass-1/Pass-2 mounted-port footprint reservation (`REGION_OVERLAP`).
2. **Golden policy (12 committed goldens):** Replace the stale M18 `"6 goldens"` note with the current **12 committed goldens** (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`, `uml-usecase`, `uml-activity`, `uml-state`, `uml-communication`, `uml-timing`). Run a read-only **12-golden pre-verification probe** in Session 1 first; decide golden-by-golden in Session 7 which (if any, such as `examples/class-model.*`) are explicitly scoped for visually-inspected regeneration under `AGENTS.md` §4, keeping all others strictly byte-identical.
3. **Canonical solver test reconstruction:** The 8 untracked `examples/stress-*` files cited in Findings 1–9 are not present on disk in this workspace. Reconstruct **canonical, deterministic Vitest scenes** inside `packages/solver/__tests__/` reproducing every geometric condition from Findings 1–9 so all acceptance targets are reproducible in CI.
4. **Work Item 1 scope & obstacle shifting:** Apply face-overlap straight-lane alignment to **all non-`polar` fields** (`topological`, `cartesian`, `track` without `pathAxialCoords` locks — preserving `ring` callouts and `sequence` bars geometrically without domain/macro leaks). Support single- and **dual-endpoint** projection into the overlap, override auto `slotT` when a clear straight lane exists (preserving explicit `endpoint.t`), and generalize `shiftStraightLane` to scan clear of **region obstacles** (e.g., `reg_pkg_tab_auth` in `class-model`) as well as label boxes.
5. **Work Items 2–4 & crossing-aware slots:** Use a deterministic $O(1)$ **analytic face-pair bend estimator** (`0` = clear opposing face overlap, `1` = orthogonal L-quadrant match, `2+` = detour) for host-facing perpendicular-overlap and anisotropic/diagonal scoring; perform shared-face re-homing **atomically per auto/non-bus face group** (respecting explicit `endpoint.port` locks and M15 `computeSharedTrunkGroups`); and coordinate `computeMultiPortFaceSlots` ordering using resolved straight lanes so non-overlapping lateral edges stay on the clear outer side (preventing Finding 5 `PATH_CROSSING`).
6. **Work Item 5 (mounted-port attachment):** Fix `resolveMountPortBias` so the inward face (`oppositeCardinalPort(mount.position)`) is used **only** when the opposite target is strictly inside or a `ContainConstraint`/nested-`Field` descendant of `mount.parentRegionId` (preserving composite `part -> port` internal wiring); all external targets (including diagonal/lateral ones) attach on the outward `mount.position` face and route around `parentRegionId`.
7. **Work Item 7 (border-clear stubs & A*):** Guard **both** `computeSafeStubPoint` (back off whenever a stub lands within `BORDER_EPS` of any obstacle edge projected onto its span) **and** `runOrthogonalChannelAStar` candidate/segment selection so neither stubs nor intermediate A* segments run collinear with an unrelated `Region` border (`SEGMENT_ON_BORDER`).
8. **Execution split & release:** 7 stop-gated atomic sessions (`§0`+`§1`, `§2`, `§3`, `§4`, `§5`, `§6`, `§7`) shipping `v1.3.5` with `references/udsg-spec.md` + `docs/architecture-note.md` §6.4 solver-semantics sync and `packages/opencode-plugin/` re-bundle.

### Pre-Verified Findings (from M18/pre-M21 stress audits; executor re-confirms in Session 1 against built `v1.3.4` + all 12 goldens)

1. **Face-overlap lane gap (`stress-package.*` geometry).** Four paths whose attachment faces overlap (`> 16px` gap) route as 2-bend Zs; aligning them to the shared lane reduced **13 → 5 bends** (historically verified on 6 goldens; **must be re-probed across all 12 goldens** in `§0`). Geometric scope: non-`polar` fields without `pathAxialCoords` locks (keeps `ring` `connector.async` callouts unaffected).
2. **Bend-blind shared-face spreading + box-normalized auto-port (`stress-ecommerce-class.*` geometry).** Baseline auto-ports = **6** total bends; pinning `rel_composes.fromPort = "left"`, `rel_depends.fromPort = "right"`, `rel_realizes.toPort = "right"` (node positions identical, `warnings: []`) = **3** total. Causes: (a) three edges on `Order.bottom` spread `t = 0.2 / 0.5 / 0.8` when `Order`'s left/right faces give `composes`/`depends` 1-bend routes; (b) on a wide/short target (`PaymentGateway` `281×118`) with a diagonal source, `|dy| / height` dominates `resolveEndpointPointAndPort` and picks `top`, where `right` gives a 1-bend entry.
3. **Atomicity requirement (`stress-ecommerce-class.*` geometry).** Re-homing only `rel_composes` off the shared bottom face re-spreads the remaining peers, jumping the previously straight `path_rel_assoc` **0 → 2** (total 7). Shared-face re-assignment must evaluate and commit for the whole non-bus/auto face group atomically.
4. **Clean face-overlap lane case (`stress-oauth-object.*` geometry).** `path_rel_issued_a` and `path_rel_issued_r` route as 2-bend Zs although their attachment faces overlap (`[303.56, 377.08]` and `[167.78, 255.56]`, source inside, target default center outside). Snapping into the overlap yields **0 total bends** for the diagram with `warnings: []`.
5. **Purest work-item-1 case + crossing-aware alignment (`stress-backend-packages.*` geometry).** `api → application → domain` and `infrastructure → domain` (`6` baseline bends → `2` achievable: `api_app`/`app_domain` `→ 0`, `infra_domain` stays `2`). `path_dep_api_app` has *both* source (`526.43`) and target (`485.80`) inside the face overlap `[305.96, 771.64]` (`~40.6px` apart > `16px`). **Crossing-aware requirement:** aligning `app_domain` to `485.80` causes `infra_domain` to cross it (`PATH_CROSSING`) unless `infra_domain`'s target slot stays to its right (`end.t ≈ 0.95`).
6. **Mounted-port attachment (`stress-notification-components.*` geometry).**
   - **(6B — in M21 scope, Work Item 5):** `resolveMountPortBias` (`pass4-routing.ts:3378–3400`) uses `outward ? cst.position : oppositeCardinalPort(cst.position)`, forcing external connectors with diagonal/lateral targets onto the port's **inner** face (`path_rel_queue`, `path_rel_render`), running occluded behind the host body (`zIndex 5 < 10/11`) and triggering `PATH_THROUGH_LABEL`.
   - **(6A + `path_rel_store` `SHORT_SEGMENT` — moved to M22):** named ports centered at `at ≈ 0.5` overhang inward over host headers, and `path_rel_store` (`35.6px`) loses gap to port straddling in Dagre `ranksep` — both require Pass-1/Pass-2 layout changes (M22).
7. **All-edges dual-reprojection face-overlap case (`stress-k8s-deployment.*` geometry).** Baseline = **6** bends (**3/3** edges), achievable **0** (`warnings: []`): `path_rel_deploy` has *neither* default endpoint (`119.82`, `238.25`) inside the face overlap `[139.51, 194.79]`, proving Work Item 1 must be able to **re-project both endpoints** into the overlap.
8. **Stub/lane coincides with a region border (`stress-resilience-profile.*` geometry).** `path_rel_cb` (`CircuitBreaker` → `Class`) emits `SEGMENT_ON_BORDER` along `reg_node_meta_association`'s right border (`x = 397.42`) because the `48px` exit stub lands exactly on `445.42 - 48.0 = 397.42` (`computeSafeStubPoint` checks interior only, not `BORDER_EPS` edge coincidence). Minimal bends = `2` (already optimal; needs border-clear stub/A* lane, Work Item 7).
9. **Composite-structure (`stress-composite-drone.*` geometry) — moved to M22.** Labeled container port `REGION_OVERLAP` (~464px² / ~797px²), its downstream `PATH_THROUGH_LABEL`/`PATH_CROSSING` fallout, and `part`-host port-label collisions all belong to M22's Pass-1/Pass-2 mounted-port footprint reservation.

### Execution Split (7 Atomic Sessions — Stop Conditions for Executor Agents)

Implement Milestone-21 across **seven self-contained, single-mechanism sessions** (pick up the first session whose sections are still `status: TODO`). Sessions 1–6 must leave the repository green on `v1.3.4` with zero `examples/` golden edits; Session 7 resolves golden reconciliation, docs, and ships `v1.3.5`:

1. **Session 1 — 12-Golden Pre-Verification Probe & Mounted-Port Outward Bias (`§0`, `§1`):**
   - **Goal:** Run read-only probes across all **12 committed goldens** against built `v1.3.4` (`§0`), then fix `resolveMountPortBias` inward-only-for-descendants (`Work Item 5`) + canonical unit tests (`§1`).
   - **Stop here:** Do NOT implement border-clear stubs/A* (`§2`), face-overlap lanes (`§3`–`§4`), auto-port/re-homing (`§5`–`§6`), golden regeneration, docs, or `v1.3.5` (`§7`). Keep all versions at `v1.3.4`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (12-golden byte-parity), mark `§0` and `§1` `status: DONE` in `PLAN.md` with commit hash + probe table + gate counts, and stop.
2. **Session 2 — Border-Clear Exit Stubs & A\* Channels (`§2`):**
   - **Goal:** Guard `computeSafeStubPoint` and `runOrthogonalChannelAStar` against `BORDER_EPS` obstacle-edge coincidence (`Work Item 7`), plus canonical `48.0px`-gap `SEGMENT_ON_BORDER` tests (`§2`).
   - **Stop here:** Do NOT implement `§3`–`§7`. Keep all versions at `v1.3.4`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (12-golden byte-parity; or log any unexpected shift), mark `§2` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
3. **Session 3 — Non-`polar` Face-Overlap Straight Lanes & Obstacle Shifting (`§3`):**
   - **Goal:** Widen the collinear fast-path beyond `16px` for non-`polar` fields without axial locks, support dual-endpoint re-projection, generalize `shiftStraightLane` over both labels and `inflatedObstacles` regions (`Work Item 1`), plus canonical tests (`stress-package`, `stress-oauth-object`, `stress-k8s-deployment`, `class-model` obstacle-shift, `polar` `ring` guard) (`§3`).
   - **Stop here:** Do NOT implement crossing-aware slot re-ordering (`§4`), auto-port/re-homing (`§5`–`§6`), golden regeneration, docs, or `v1.3.5` (`§7`). Keep all versions at `v1.3.4`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema` (plus `npm run test:golden` diff check logged for Session 7 without regenerating `examples/`), mark `§3` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
4. **Session 4 — Crossing-Aware Shared-Face Slot Ordering (`§4`):**
   - **Goal:** Coordinate `computeMultiPortFaceSlots` with resolved straight lanes so non-overlapping lateral fan-ins stay on the clear outer side (preventing `PATH_CROSSING` when sibling paths snap straight, `Finding 5`), **and resolve the `§3` fallout**: `§3`'s any-overlap widening introduced one `PATH_CROSSING` in the `uml-usecase` shared `browse.left` face (`path_customer_to_browse` straightens across `path_checkout_to_browse`'s detour), leaving `usecase.macro.test.ts` / `skill-recipes.test.ts` red. `§4` must restore both to `warnings: []`, plus canonical `stress-backend-packages` (`6 → 2`, `warnings: []`) and shared-face crossing tests (`§4`).
   - **Stop here:** Do NOT implement `§5`–`§7`. Keep all versions at `v1.3.4`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema` (plus `npm run test:golden` diff check logged for Session 7) — `npm test` must be **green except any still-open golden diffs** (the two `§3` crossing tests included), mark `§4` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
5. **Session 5 — Analytic Bend-Aware Auto-Port & Perpendicular Host-Facing Preference (`§5`):**
   - **Goal:** Implement the deterministic $O(1)$ analytic face-pair bend estimator in `resolveEndpointPointAndPort` (`Work Items 2 & 4`), plus canonical tests (wide/short `folded_corner` perpendicular note exit, anisotropic diagonal `PaymentGateway`, explicit/axial/polar/mount precedence checks) (`§5`).
   - **Stop here:** Do NOT implement atomic shared-face re-homing (`§6`), golden regeneration, docs, or `v1.3.5` (`§7`). Keep all versions at `v1.3.4`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema` (plus `npm run test:golden` diff check logged for Session 7), mark `§5` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
6. **Session 6 — Atomic Shared-Face Group Re-Homing (`§6`):**
   - **Goal:** Evaluate and atomically re-home multi-edge `"auto"` faces in `computeMultiPortFaceSlots` after M15 bus-group exclusion (`Work Item 3`), protecting straight siblings, plus canonical tests (`stress-ecommerce-class` `6 → 3` + atomicity regression + combined `class-model`-style check) (`§6`).
   - **Stop here:** Do NOT regenerate committed `examples/` goldens, edit `skills/universal-diagram/` docs, or bump to `v1.3.5` (`§7`). Keep all versions at `v1.3.4`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema` (plus `npm run test:golden` diff check logged for Session 7), mark `§6` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
7. **Session 7 — Golden Reconciliation, Skill/Arch Docs Sync & `v1.3.5` Release (`§7`):**
   - **Goal:** Apply the golden strategy decided from Session 1's 12-golden probe and Session 2–6 diff reports (`Work Item 8` — regenerating and visually inspecting PNGs **only** for explicitly approved goldens such as `examples/class-model.*`, keeping all others byte-identical; `§6` added no new golden diffs, so the `§5` route set is the final pre-`§7` set); **sync the solver-semantics docs deliberately left stale by the `§5`/`§6` stop conditions** — `skills/universal-diagram/references/udsg-spec.md` (*Auto-port selection & route cost* + `t` slot spreading) and `SKILL.md` (*Solver gotchas*) to the `§5` bend-aware auto-port and `§6` atomic multi-edge vertical shared-face re-homing (with its `≥ 2` eligible-edge scope), plus `docs/architecture-note.md` §6 item 4 (*Port & Axial Precedence*, lines 153 & 156) — updating the `packages/renderer/__tests__/skill-recipes.test.ts` doc-string assertions that pin the corrected lines; bump all 5 skill doc headers to `v1.3.5`; bump `1.3.4` → `v1.3.5` across all `AGENTS.md` §4 touchpoints and rebuild `packages/opencode-plugin/`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens green), mark `§7` and Milestone-21 `status: DONE` with commit hash(es) and exact gate counts.

### Implementation Plan

#### 0. 12-Golden Pre-Verification Probe (`dist/` read-only) [Session 1] | status: DONE

**Commit:** `bffbb61`

- Write a read-only `/tmp/opencode/` probe against built `v1.3.4` packages checking all **12 committed goldens** (`examples/*.macro.json` / `live-test.udsg.json`) for: (a) baseline bends and `warnings: []`, (b) mounted-port bias (`§1`) / `BORDER_EPS` stub proximity (`§2`), (c) opposing faces overlapping `> 16px` or region-blocked straight lanes (`§3`–`§4`), and (d) anisotropic/perpendicular auto-port (`§5`) or multi-edge face-group sensitivity (`§6`). Record the 12-golden sensitivity table directly under `§0` when Session 1 completes.

**Delivered:** `/tmp/opencode/m21-probe.mjs` — a read-only probe importing the built `packages/*/dist/` (`v1.3.4`), compiling each golden macro (`compileDiagramInput`) / validating `examples/live-test.udsg.json`, solving with `blueprint-light`, and recording per-path bends, `warnings[]`, path-targeted mounted endpoints (mount position vs. resolved port, host-descendant test, through-body intersection), `BORDER_EPS` (`0.5px`) segment/border coincidences, opposing-face overlaps `> COLLINEAR_SNAP_THRESHOLD_PX` (`16px`) with straight-lane blockers (`10px` inflation), anisotropic auto-ports, and multi-edge auto face groups. Snapshots: `/tmp/opencode/m21-probe-before.json` (pre-`§1`) and `/tmp/opencode/m21-probe-after.json`.

**Baseline sensitivity table (built `v1.3.4`, pre-`§1`; all 12 solve `warnings: []`):**

| golden | paths | bends | `warnings` | `§1` mounted endpoints | `§2` border-coincident segments | `§3`–`§4` face-overlap `>16px` (region-blocked) | `§5` anisotropic auto-ports | `§6` multi-edge auto faces |
| :--- | ---: | ---: | :--- | :--- | ---: | :--- | ---: | :--- |
| `auth-sequence` | 6 | 4 | `[]` | 0 | 0 | 0 (0) | 0 | 0 |
| `live-test` | 4 | 2 | `[]` | 0 | 0 | 0 (0) | 2 | 0 |
| `self-improving-loop` | 7 | 4 | `[]` | 0 | 0 | 1 (0) | 10 | 1 |
| `mlops-delivery-loop` | 9 | 11 | `[]` | 0 | 0 | 0 (0) | 14 | 1 |
| `org-chart` | 9 | 16 | `[]` | 0 | 0 | 6 (2) | 0 | 0 |
| `sequence-fragments` | 9 | 0 | `[]` | 0 | 0 | 0 (0) | 0 | 2 |
| `class-model` | 3 | 7 | `[]` | 0 | 0 | 2 (2) | 1 | 0 |
| `uml-usecase` | 6 | 10 | `[]` | 0 | 0 | 2 (1) | 6 | 4 |
| `uml-activity` | 15 | 16 | `[]` | 0 | 0 | 6 (4) | 12 | 2 |
| `uml-state` | 8 | 5 | `[]` | 0 | 0 | 1 (1) | 1 | 0 |
| `uml-communication` | 3 | 2 | `[]` | 0 | 0 | 0 (0) | 0 | 0 |
| `uml-timing` | 11 | 0 | `[]` | 0 | 0 | 0 (0) | 0 | 0 |
| **total** | **90** | **77** | **all `[]`** | **0** | **0** | **18 (10)** | **46** | **10** |

**Baseline bend inventory (per path, non-zero `bends`):** `auth-sequence` `msg_m2_self_validate:2, msg_m3_self_done:2` · `live-test` `auth_to_redis:1, gateway_to_auth:1` · `self-improving-loop` `guardrail_to_execute:2, guardrail_to_validate:2` · `mlops-delivery-loop` `review_to_deploy:4, review_to_eval:3, security_to_deploy:4` · `org-chart` eight 2-bend fan-ins (`ceo_to_vp_design/eng`, `vp_design_to_ds_lead/ux_lead`, `vp_eng_to_data_lead/platform_lead`, `vp_prod_to_ent_pm/growth_pm`) = **16** · `sequence-fragments` all `0` · `class-model` `note_note_pkce_to_oauth_client:4, rel_implements:1, rel_owns:2` · `uml-usecase` `browse_to_pay:2, checkout_to_browse:2, checkout_to_pay:2, customer_to_browse:2, customer_to_checkout:2` · `uml-activity` `check_to_ship:2, delivered_to_done:2, fork1_to_invoice:2, fork1_to_notify:2, invoice_to_join1:2, notify_to_join1:2` plus four 1-bend chains = **16** · `uml-state` `check_to_processing:2, idle_to_idle:2, check_to_resume:1` = **5** · `uml-communication` `link_auth_to_auth:2` · `uml-timing` all `0`.

**Re-confirmed findings:**
1. **`§1` golden exposure is zero:** no committed golden targets a mounted port with a `Path` (`class-model`'s single `mount` is the decorative `reg_pkg_tab_auth` package tab). The `§1` change is therefore golden-neutral — the probe is byte-identical before/after (`0` golden deltas; `npm run test:golden` **12/12**).
2. **`§2` exposure is zero in goldens:** no routed segment lands within `BORDER_EPS` (`0.5px`) of an unrelated `Region` border (matches the `warnings: []` results). Finding 8 remains reproducible only in the reconstructed `stress-resilience-profile` geometry.
3. **`§3`–`§4` exposure is broad:** **18/90** connectors are 2+-bend opposing-face routes whose face cross-intervals overlap `>16px`; **10** have a region-blocked mid-lane (`org-chart` 2, `class-model` 2, `uml-usecase` 1, `uml-activity` 4, `uml-state` 1) — i.e. Sessions 3–4 will shift committed golden routes (`class-model`'s two noted connectors and the `org-chart`/`uml-*` fan-ins are the sensitive set to diff in Session 7).
4. **`§5` exposure is broad but low-risk:** **46** auto-port endpoints sit on anisotropic (`aspect ≥ 1.5` or `≤ 1/1.5`) boxes with a diagonal opposite target (macro labels/stereotype boxes included); the analytic bend estimator must preserve every current port choice that is already minimal.
5. **`§6` exposure:** **10** multi-edge auto face groups (`self-improving-loop` 1, `mlops-delivery-loop` 1, `sequence-fragments` 2 lifeline stems, `uml-usecase` 4, `uml-activity` 2 fork/join) — `sequence-fragments` groups are lifeline-stem paths, not orthogonal fan-outs.

**Finding 6B reproduction (before → after `§1`):** canonical scene = a `220×120` host with a centered `stack_v` title and a right-mounted `12×12` port at `at: 0.5`, plus two external targets diagonal above-left (`dx −60, dy −150`) and below-right (`dx +30, dy +190`). Pre-`§1`: both connectors resolve `endPort: "left"` (the occluded inward face) and intersect the host interior (`throughHostBody: true`, `PATH_COLLINEAR_OVERLAP` + `SEGMENT_ON_BORDER reg_host`). Post-`§1`: both resolve `endPort: "right"` (outward face) with `throughHostBody: false`. The canonical Vitest reconstruction lives in `packages/solver/__tests__/mounted-port-routing.test.ts` (`§1`).

#### 1. Mounted-Port Outward Bias (`packages/solver/pass4-routing.ts`, `packages/solver/__tests__/`) [Session 1] | status: DONE

**Commit:** `bffbb61` (implementation + tests) · `df1d7f0` (doc-drift audit)

- **Outward attachment for external mounted-port targets (`Work Item 5`):**
  - Update `resolveMountPortBias` (`pass4-routing.ts:3378–3400`) to check whether the opposite endpoint target is strictly inside or a `ContainConstraint`/nested-`Field` descendant of `mount.parentRegionId`.
  - Return `oppositeCardinalPort(cst.position)` **only** for such internal descendants (preserving composite `part -> port` internal wiring); for all external targets—including diagonal/lateral targets outside the outward half-plane—always return `cst.position` (the outward face) so connectors never enter or run occluded behind `parentRegionId`.
  - Verify `collectObstaclesForPath` keeps `mount.parentRegionId` in the obstacle set for external mounted-port connectors so A* routes cleanly around the host body.
- **Session 1 tests (`packages/solver/__tests__/mounted-port-routing.test.ts`):**
  - Canonical external diagonal/lateral mounted-port scenes (reproducing Finding 6B `queue`/`render`): assert outward `mount.position` attachment, zero through-body occlusion, `PATH_THROUGH_LABEL` empty, and `warnings: []`.
  - Canonical internal `part -> port` descendant scene: assert inward face attachment still works cleanly (`warnings: []`).

**Delivered:**
- `resolveMountPortBias(sceneGraph, regionId, oppositeTargetId, pass3Regions)` replaces the outward-half-plane test with `isInternalMountTarget(...)` (new helper): a target is internal when its solved bounds sit strictly inside the host `Region` (`0.5px` inset tolerance) **or** when it is reachable from the host via `ContainConstraint` parent edges (any layout, including `free` wraps) / a nested embedded `Field` `parentRegionId` chain. Internal → `oppositeCardinalPort(mount.position)` (unchanged composite `part -> port` wiring); every external target → `mount.position` (outward face), regardless of the target's half-plane or diagonality. Both bias call sites now pass the opposite **target ID** (the end bias previously passed the resolved `startAttach.point`, which is why a port-to-port or external-lateral hint could flip inward).
- `collectObstaclesForPath` now computes an `externalMountHostIds` set (mounted endpoint whose opposite target is **not** internal) and force-keeps `mount.parentRegionId` as an opaque obstacle **before** the `strict`/`permeable` child-`Field`, `free`-wrapper, and endpoint-inside exclusions. External connectors therefore route around the host body even when the host is a composite `free` container (the `stress-notification-components` geometry) — while internal `part -> port` connectors keep the permeable-host behaviour.
- `packages/solver/__tests__/mounted-port-routing.test.ts` — 6 canonical tests: (a) two external diagonal targets above/below a right-mounted port attach `right` (outward), endpoint on the outer face, zero through-body occlusion, `PATH_THROUGH_LABEL` empty, `warnings: []`; (b) mirrored `left`-mounted lateral variant; (c) composite `free`-wrapper host (`NotificationService` + two parts) stays opaque — connector clears the host bounds with `warnings: []`; (d) repeated-solve byte determinism; (e) contained `part -> port` keeps `endPort: "left"` (inward), 0-bend straight internal run `≥ 48px`, `warnings: []`; (f) part in a nested embedded `Field` keeps inward attachment, `warnings: []`.
- **Pre-fix failure verification:** with `pass4-routing.ts` stashed to its `v1.3.4` state the new external tests fail (`expected 'left' to be 'right'` ×2, `expected 'left' to be 'right'` for the composite host) while the internal tests pass; after the fix all **6/6** pass.
- **Verification gate:** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **35 files / 316 tests** (baseline 34 / 310; +1 file, +6 tests) · `npm run test:schema` **21 tests** · `npm run test:golden` **12 fixtures** (all byte-identical — `git diff --stat -- examples/` empty). All versions stay `v1.3.4`; no `examples/` edits. A follow-up doc-drift audit clarified the mounted-port `auto`-port rule in `SKILL.md`, `references/udsg-recipes.md`, `references/udsg-spec.md`, and `docs/architecture-note.md` §4 (outward for external targets, inward only for internal descendants). The broader `§7` solver-semantics sync (face-overlap lanes, crossing-aware slots, bend-aware auto-port, border-clear stubs) remains pending.
- **Deviation (justified):** the probe shows every golden whose external mounted-port route must wrap the host body also lands a lane exactly on the host border (`SEGMENT_ON_BORDER`) under the current non-inflated raw host bounds, which is `§2` (`Work Item 7`, border-clear stubs/A*) — **not** in this session. The canonical `§1` scenes therefore use target placements that reach the outward face without hugging the host border, and the exit-stub/border work is left untouched for `§2`.

#### 2. Border-Clear Exit Stubs & A* Channels (`packages/solver/pass4-routing.ts`, `packages/solver/__tests__/`) [Session 2] | status: DONE

**Commit:** `85148f0` (implementation + tests)

- **Border-clear exit stubs & A* channels (`Work Item 7`):**
  - Update `computeSafeStubPoint` (`pass4-routing.ts:1172–1193`): in addition to strict interior checks, reject any candidate stub point that lies within `BORDER_EPS` (`0.5px` + tolerance) of any obstacle box's perpendicular edge when its cross-axis coordinate falls within that obstacle's span (padded by `BORDER_EPS`), triggering the existing `len -= 4` backoff (and clamping safely so `4px` minimum stub fallback also avoids exact border coincidence when room exists).
  - Guard `runOrthogonalChannelAStar` candidate coordinate generation and segment checks against emitting intermediate segments collinear with any obstacle border within `BORDER_EPS` (`SEGMENT_ON_BORDER`).
- **Session 2 tests (`packages/solver/__tests__/border-clear-routing.test.ts`):**
  - Canonical `48.0px`-gap obstacle scene (reproducing Finding 8 `stress-resilience-profile`): assert stub/A* clears the intermediate border with zero `SEGMENT_ON_BORDER` and `warnings: []`.
  - Verify A* intermediate channels also stay clear of unrelated region borders when `allowSoftInflation` fallback triggers.

**Delivered:**
- `computeSafeStubPoint` (`pass4-routing.ts:1303`) now rejects a candidate that lands within `ROUTE_BORDER_EPS` (`0.5px + 1e-6`) of a `Region` border **perpendicular** to the stub direction whose cross-axis coordinate falls within the obstacle span (padded by the same eps) — the post-stub run would otherwise turn and travel flush along that border. The backoff loop now covers the `4px` minimum (`len >= 4`). A `borderObstacles` scope keeps synthetic routed-segment keep-outs and label glyph boxes from gating the guard.
- `runOrthogonalChannelAStar` (`pass4-routing.ts:1421`) nudges any obstacle-edge grid candidate that coincides with a `Region` border off the border by `BORDER_EPS + 1px`, and rejects any intermediate segment collinear (`> 1e-3px` overlap) with a `Region` border. Both the stub and channel guards receive a **region-only** border set threaded from `runPass4Routing` (`regionObstacles`), mirroring `diagnostics.ts` `SEGMENT_ON_BORDER` — the first draft keyed off the full obstacle list and shifted the committed `mlops-delivery-loop` satellite-callout lane (`y 1031.34 → 1040.34`) along a synthetic `routedPathSegmentObstacles` keep-out; scoping to real `Region` borders restored byte-parity.
- `packages/solver/__tests__/border-clear-routing.test.ts` — **6 canonical tests**: (a) `48.0px`-gap Finding 8 scene asserts the stub backs off (`44px`) so the post-stub vertical run clears `reg_meta`'s right border, zero `SEGMENT_ON_BORDER`, `warnings: []`, minimal `2` bends; (b) a `±perturb` sweep (including the exact `48px` coincidence) never hugs the border; (c) deterministic byte-identical re-solve; (d) `allowSoftInflation` boxed-gap scene threads the `15px` escape gap clean (`warnings: []`); (e) exit-aligned gap detours (`4` bends) instead of running flush along the gap border; (f) re-solve determinism.
- **Pre-fix failure verification:** with `pass4-routing.ts` stashed to its `v1.3.4` state, tests (a)/(b) fail (`runsAlongBorder` true / `SEGMENT_ON_BORDER`) and the exit-aligned gap (e) collapses to a straight border-hugging run (`SEGMENT_ON_BORDER path_out,reg_wall_rtop`), confirming genuine regressions; after the fix all **6/6** pass.
- **Verification gate:** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **36 files / 322 tests** (baseline 35 / 316; +1 file, +6 tests) · `npm run test:schema` **21 tests** · `npm run test:golden` **12 fixtures** (all byte-identical — `git diff --stat -- examples/` empty). All versions stay `v1.3.4`; no `examples/` edits. A follow-up doc-drift audit synced the border-clear exit-stub / A* channel behaviour into `docs/architecture-note.md` §6 item 4 (*Routing Order, Obstacles & Polyline Hygiene*) and `references/udsg-spec.md` (*Auto-port selection & route cost*), corrected the stale `16px` exit/entry-stub figure to `48px` (`MIN_ORTHOGONAL_CLEARANCE_PX`), and renamed the internal `coordOnRawObstacleBorder` helper to `coordOnObstacleBorder` (its argument is the region-only border set). The remaining `§7` solver-semantics sync (non-`polar` face-overlap lanes, crossing-aware slots, bend-aware auto-port, atomic shared-face re-homing) stays pending.

#### 3. Non-`polar` Face-Overlap Straight Lanes & Obstacle Shifting (`packages/solver/pass4-routing.ts`, `packages/solver/__tests__/`) [Session 3] | status: DONE

**Commit:** `21e5f57` (implementation + tests)

- **Non-`polar` face-overlap straight-lane alignment (`Work Item 1`):**
  - In `routeOrthogonalPath`, widen the opposing-cardinal straight-lane fast-path beyond `COLLINEAR_SNAP_THRESHOLD_PX` (`16px`) for **all non-`polar` fields** without `pathAxialCoords` locks whenever the two attachment faces' cross-axis intervals overlap (`overlapLo <= overlapHi`).
  - Support re-projecting one or **both** endpoints (`alignedStart`, `alignedEnd`) into `[overlapLo, overlapHi]` (overriding auto `slotT`, while strictly honoring explicit `endpoint.t` and the pointed-face `diamond`/`circle`/`ellipse` vertex guardrails when the flat opposite face covers the vertex).
- **Obstacle-aware `shiftStraightLane` (`Work Item 1`):**
  - Trigger `shiftStraightLane` directly whenever `!clear` on `inflatedObstacles` (replacing the `if (laneBlockedByLabel(...))` gate in `pass4-routing.ts:2298, 2419` — `inflatedObstacles` already includes `labelBoxes`).
  - Generalize `shiftStraightLane` to scan `[overlapLo, overlapHi]` clear of **both** blocking label boxes **and** blocking `inflatedObstacles` regions (e.g., `reg_pkg_tab_auth` in `class-model`), and reject any candidate within `BORDER_EPS` of raw/`nonInflatedObstacleBounds` edges (preventing `SEGMENT_ON_BORDER`), choosing the nearest clear coordinate (preferring overlap midpoint / clamped endpoint average) and falling back to A* only when no clear straight lane exists.
- **Session 3 tests (`packages/solver/__tests__/face-overlap-lanes.test.ts`):**
  - Non-`polar` face-overlap `> 16px` chain/package scene (reproducing `stress-package` multi-Z elimination) + `polar` `ring` `connector.async` regression check (unaffected).
  - Target-outside face-overlap scene (reproducing `stress-oauth-object` `4 → 0`) and dual-outside both-endpoints-reprojected scene (reproducing `stress-k8s-deployment` `6 → 0`).
  - Region-obstacle-shifted straight lane past a border-mounted tab (reproducing `class-model`'s note + composition `0`-bend lanes), plus a `nonInflatedObstacleBounds` `BORDER_EPS` regression check ensuring shifted straight lanes never trigger `SEGMENT_ON_BORDER`.

**Delivered:**
- `routeOrthogonalPath` now enters the opposing-cardinal fast-path for **any** overlapping face pair in a non-`polar` field without a Pass-2 axial lock (`widenHorizontalLane` / `widenVerticalLane`), not just endpoints whose cross gap is `<= 16px`. An explicit `endpoint.t` pins its own cross coordinate (only the un-pinned endpoint is re-projected; both-pinned requires exact alignment), and the `diamond`/`circle`/`ellipse` vertex guardrail is skipped when either endpoint is pinned so it never clobbers an explicit `t`.
- `shiftStraightLane` gained a `borderObstacles` argument and now runs whenever the default straight lane is `!clear` on `inflatedObstacles` (labels are already merged into `obstacles` by the caller, so the separate `labelObstacleBounds` param / `laneBlockedByLabel` gate was removed). Each candidate lane is rejected if it intersects an inflated obstacle **or** runs collinear with a raw `Region` / `nonInflatedObstacleBounds` border within `ROUTE_BORDER_EPS` (`SEGMENT_ON_BORDER`); the A* channel router is the fallback when no clear lane exists.
- `packages/solver/__tests__/face-overlap-lanes.test.ts` — **7 canonical tests**: (a) `>16px` package-chain multi-Z elimination (two `2 → 0` lanes, `warnings: []`); (b) `polar` `ring` `connector.async` satellite callouts stay multi-bend (`>= 2`) with arc ring connectors untouched (`warnings: []`); (c) target-outside re-projection (`s1` centre inside / `t1` centre outside the overlap, 2 paths `0` bends); (d) dual-outside re-projection (neither centre inside the overlap, 3 paths `0` bends); (e) border-mounted-tab obstacle shift (`note → node` lane shifted clear of the raw tab, composition `0` bends, no `SEGMENT_ON_BORDER`); (f) `nonInflatedObstacleBounds` `BORDER_EPS` safety (mounted port + blocker, shifted `0`-bend lane clear of the raw host); (g) byte-identical re-solve.
- **Existing test updates (behaviour changes, not weakened):** `geometry-routing-determinism.test.ts` (two blocker cases) and `label-avoidance-diagnostics.test.ts` (one blocked vertical-label case) encoded the *old* label-only gate — a region-blocked straight lane now re-selects a clear 0-bend lane (or measures label clearance against the path's own shifted stroke) instead of detouring through A*. Assertions were tightened to require the 0-bend shifted lane / exact clearance and `warnings: []`.
- **Verification gate:** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **37 files / 329 tests** (baseline 36 / 322; +1 file, +7 tests) — **6 failed** (4 committed-golden route diffs + 2 `§3`→`§4` `PATH_CROSSING` fallout, see below) · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **12 fixtures, 4 diffs** (8 byte-identical). All versions stay `v1.3.4`; no `examples/`, `skills/universal-diagram/`, or `docs/architecture-note.md` edits.
- **Committed-golden route diffs (Session 7 reconciliation; `examples/` untouched):**

  | golden | bends before → after | changed paths (`before → after`) |
  | :--- | :--- | :--- |
  | `class-model` | 7 → 1 | `path_note_note_pkce_to_oauth_client` 4 → 0 (tab-shifted lane), `path_rel_owns` 2 → 0 |
  | `uml-usecase` | 10 → 2 | `path_browse_to_pay` 2 → 0, `path_checkout_to_pay` 2 → 0, `path_customer_to_browse` 2 → 0, `path_customer_to_checkout` 2 → 0 |
  | `uml-activity` | 16 → 4 | `path_check_to_ship`, `path_delivered_to_done`, `path_fork1_to_invoice`, `path_fork1_to_notify`, `path_invoice_to_join1`, `path_notify_to_join1` (each 2 → 0) |
  | `uml-state` | 5 → 3 | `path_check_to_processing` 2 → 0 |

  **Byte-identical (unaffected, 8):** `auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `uml-communication`, `uml-timing`. (`org-chart`'s six `>16px` fan-ins stay `2` bends because their overlap lanes are region-blocked by `reg_tier_leads` / `reg_tier_directors`; `self-improving-loop` is `polar` and excluded.)
- **Non-golden `§3`→`§4` fallout (Session 4 resolves):** `packages/compiler/__tests__/usecase.macro.test.ts` and `packages/renderer/__tests__/skill-recipes.test.ts` now report one `PATH_CROSSING` between `path_checkout_to_browse` and `path_customer_to_browse` — both attach to `browse`'s shared `left` face, so straightening `path_customer_to_browse` (7.35px overlap) crosses `path_checkout_to_browse`'s region-blocked detour. This is exactly the `§4` *Crossing-Aware Shared-Face Slot Ordering* target (`PLAN.md` §4: "preventing new `PATH_CROSSING` warnings"); `§3` deliberately does not implement crossing-aware ordering. The two tests were **not** modified or weakened.

#### 4. Crossing-Aware Shared-Face Slot Ordering (`packages/solver/pass4-routing.ts`, `packages/solver/__tests__/`) [Session 4] | status: DONE

**Commit:** `c4c7132` (implementation + tests)

- **Crossing-aware slot ordering (`Finding 5` + `§3` fallout):**
  - Coordinate `computeMultiPortFaceSlots` and the `§3` face-overlap lane alignment so that when multiple paths share a target face, slot ordering uses each path's **resolved straight-lane coordinate** (when aligned) rather than the raw box centroid, keeping non-overlapping lateral edges on the clear outer side and **preventing every new `PATH_CROSSING` warning introduced by `§3`**.
  - **`§3` fallout this session MUST resolve (see `§3` *Delivered*):** `§3` widened the opposing-cardinal fast-path to *any* face overlap, so a connector on a shared face can now snap straight while a sibling on the same face detours around a region obstacle, crossing it. The canonical instance is the `uml-usecase` macro: `path_customer_to_browse` (7.35px overlap with `browse.left`) straightens and crosses `path_checkout_to_browse`'s region-blocked detour (both attach to `browse`'s shared `left` face). `§4` must reorder/re-home those shared-face slots (or otherwise keep the aligned lane clear) so the pair is `PATH_CROSSING`-free again.
  - Preserve `§3`'s 0-bend alignments where they are already crossing-free (e.g. `class-model`'s note + composition lanes), explicit `endpoint.port` / `endpoint.t` locks, and M15 `computeSharedTrunkGroups` bus groups.
- **Session 4 tests (`packages/solver/__tests__/crossing-aware-slots.test.ts`):**
  - Canonical crossing-aware fan-in scene (reproducing `stress-backend-packages` `6 → 2` with zero `PATH_CROSSING` and `warnings: []`).
  - Canonical shared-face crossing scene reproducing the `§3` `uml-usecase` pair (`path_checkout_to_browse` detour vs. a straightened `path_customer_to_browse` on the shared `browse.left` face): assert zero `PATH_CROSSING` and `warnings: []`.
- **Exit gate (must be green, not just "logged"):** `packages/compiler/__tests__/usecase.macro.test.ts` and `packages/renderer/__tests__/skill-recipes.test.ts` — which `§3` left red with one `PATH_CROSSING` each — must return to `warnings: []`, alongside `npm run build && npm run typecheck && npm test && npm run test:schema` (plus the `npm run test:golden` diff check logged for Session 7).

**Delivered:**
- `computeMultiPortFaceSlots` (`pass4-routing.ts:814`) now sorts every shared-face `[0.2, 0.8]` group by a **resolved straight-lane cross coordinate** (`FaceSlotCandidate.sortCrossCoord`, replacing `oppositeCrossCoord`) instead of the raw opposite-endpoint box centroid. New helper `computeAlignedLaneCrossCoord` returns the clamped midpoint of the two attachment faces' cross-axis overlap for an eligible opposing cardinal pair (non-`polar` field, no Pass-2 axial lock, opposing faces overlapping, both `Region`s present), and `undefined` otherwise. This orders a non-overlapping lateral fan-in against where an aligned sibling *actually lands* (its §3 lane), so a lateral fan-in whose raw centroid ranks it left of an aligned lane can no longer be pushed to the far side of that lane (`Finding 5`).
- `routeOrthogonalPath` / `shiftStraightLane` gained a `crossingObstacles` parameter (thin `ROUTE_BORDER_EPS` keep-outs around every already-routed connector segment, built via `routedPathSegmentObstacles`). The §3 straight-lane fast-path now rejects an aligned lane that intersects a routed sibling (`!crossingObstacles.some(segmentIntersectsBoxInterior)`), and `shiftStraightLane` never re-selects a crossing lane; when every lane in the overlap crosses, the router falls through to the A* channel router (which re-selects a clear lane or detours). This is the **crossing-aware widening** that resolves the `§3` `uml-usecase` fallout: `path_customer_to_browse` declines the straight lane (its only clear-in-`inflatedObstacles` lane crosses `path_checkout_to_browse`'s detour) and detours around it instead.
- `packages/solver/__tests__/crossing-aware-slots.test.ts` — **4 canonical tests**: (a) `stress-backend-packages` fan-in (`api → application → domain` + lateral `infrastructure → domain`): `api→app`/`app→domain` collapse to 0-bend vertical lanes, the lateral fan-in stays a clean 2-bend Z, total **6 → 2**, zero `PATH_CROSSING`, `warnings: []`; (b) crossing-aware shared-face ordering: three connectors on `domain.top` (`app → domain` and `infra → domain` align straight; lateral `extra → domain` is a 2-bend Z) with the lateral leg terminating to the left of the long aligned `infra` lane (clear outer side), zero `PATH_CROSSING`, `warnings: []`; (c) the `uml-usecase` `browse.left` pair: both `path_checkout_to_browse` and `path_customer_to_browse` attach `left`, stay multi-bend, and never cross, `warnings: []`; (d) byte-identical re-solve determinism for both canonical scenes.
- **Pre-fix failure verification:** with `pass4-routing.ts` stashed to its `21e5f57` state, tests (b) and (c) fail (test (b) `PATH_CROSSING` between the lateral fan-in and the aligned `infra` lane; test (c) the `§3` `PATH_CROSSING` between `path_checkout_to_browse` and `path_customer_to_browse`), confirming genuine regressions; after the fix all **4/4** pass and both red `§3` fallout tests (`usecase.macro.test.ts`, `skill-recipes.test.ts`) return to `warnings: []`.
- **Verification gate:** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **38 files / 333 tests** (baseline 37 / 329; +1 file, +4 tests) — **4 failed** (the 4 committed-golden route diffs below; the two `§3`-left-red `PATH_CROSSING` tests are green again) · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **12 fixtures, 4 diffs** (8 byte-identical — `git diff --stat -- examples/` empty). All versions stay `v1.3.4`; no `examples/`, `skills/universal-diagram/`, or `docs/architecture-note.md` edits.
- **Golden-neutrality:** the slot-ordering change is a no-op on all 12 goldens (verified per-golden route parity with the sort key toggled), and the crossing-check only fires where a §3-aligned lane crosses an already-routed sibling — which never happens in the committed goldens (all solve `warnings: []`). The `§4` committed-golden route set is therefore **identical to `§3`'s** except `uml-usecase` (whose shared `browse.left` pair is now crossing-free).
- **Committed-golden route diffs (Session 7 reconciliation; `examples/` untouched):**

  | golden | bends committed → `§4` | changed paths (`§4`) |
  | :--- | :--- | :--- |
  | `class-model` | 7 → 1 | `path_note_note_pkce_to_oauth_client` 4 → 0 (tab-shifted lane), `path_rel_owns` 2 → 0 |
  | `uml-usecase` | 10 → 4 | `path_browse_to_pay` 2 → 0, `path_checkout_to_pay` 2 → 0, `path_customer_to_checkout` 2 → 0; `path_checkout_to_browse` stays 2 and `path_customer_to_browse` stays 2 (declines the `§3` straight lane to stay `PATH_CROSSING`-free) |
  | `uml-activity` | 16 → 4 | `path_check_to_ship`, `path_delivered_to_done`, `path_fork1_to_invoice`, `path_fork1_to_notify`, `path_invoice_to_join1`, `path_notify_to_join1` (each 2 → 0) |
  | `uml-state` | 5 → 3 | `path_check_to_processing` 2 → 0 |

  **Byte-identical (unaffected, 8):** `auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `uml-communication`, `uml-timing`.
- **`§3` → `§4` delta:** only `uml-usecase`'s `path_customer_to_browse` changes (2 → 0 under `§3` alone, back to 2 under `§4`'s crossing-aware decline); the other three goldens' routes are unchanged from `§3`. Both former-red tests are green; no new `LayoutWarningCode`, no `diagnostics.ts` exemptions, and no test weakened.
- **Doc-drift audit (`13a7fe7`):** the §3 session deliberately left the solver-semantics docs unsynced pending the §4 crossing fallout, so §4 syncs both touchpoints: `docs/architecture-note.md` §6 item 4 — *Port & Axial Precedence* (shared-face `[0.2, 0.8]` slots now sorted by each path's **resolved straight-lane cross coordinate**, not the raw opposite cross-axis coordinate) and *Routing Order, Obstacles & Polyline Hygiene* (non-`polar` face-overlap straight-lane alignment beyond the `16px` collinear threshold, dual-endpoint re-projection, obstacle/border-aware `shiftStraightLane`, `polar`/axial-lock exclusions, diamond-tip preservation, and the crossing-aware rejection of a lane that would cross an already-routed sibling) — and `skills/universal-diagram/references/udsg-spec.md` (`t` slot spreading ordering; *Auto-port selection & route cost* widened from the `16px` collinear snap to the any-face-overlap straight-lane alignment + crossing-aware decline). No version bump (all headers stay `v1.3.4`); the comprehensive `§7` solver-semantics sync (analytic bend-aware auto-port, atomic shared-face re-homing, inward-only-for-descendants `mount` bias, border-clear stubs/A*) and the `v1.3.5` bump remain pending.


#### 5. Analytic Bend-Aware Auto-Port & Perpendicular Host-Facing Preference (`packages/solver/pass4-routing.ts`, `packages/solver/__tests__/`) [Session 5] | status: DONE

**Commit:** `e9931d6` (implementation + tests)

- **Analytic bend-aware auto-port (`Work Items 2 & 4`):**
  - Replace the pure `|dx|/w` vs. `|dy|/h` tie-breaker in `resolveEndpointPointAndPort` with a deterministic $O(1)$ **analytic face-pair bend estimator** (`0` when opposing cardinal faces share a clear cross-axis overlap, `1` when orthogonal faces aim into each other's half-planes, `2+` otherwise), preferring the host-facing port when boxes overlap perpendicularly (fixing wide/short `folded_corner` notes) and selecting lower-bend lateral/vertical entries on anisotropic targets (e.g., wide/short `PaymentGateway`).
  - Ensure the estimator evaluates candidate target faces against an already-locked opposite port (e.g., explicit `fromPort: "right"` on `class-model`'s `path_rel_implements` targeting a below-right disjoint-`y` `Authenticator` must score `right → top` (`1` bend) strictly better than `right → left` (`2` bends), preventing 1→2 bend regressions).
  - Preserve explicit `endpoint.port`, `overridePort`, Pass-2 `axial` locks, polar `arc` outward-tangent selection, and `resolveMountPortBias` precedence.
- **Session 5 tests (`packages/solver/__tests__/bend-aware-autoport.test.ts`):**
  - Wide/short `folded_corner` note perpendicular host-facing exit (`0` bends) and wide/short diagonal anisotropic target (`PaymentGateway`-style `1`-bend entry).
  - Explicit-opposite-port regression check (`fromPort: "right"` into a wide/short below-right disjoint-`y` target stays `right → top` at `1` bend, matching `class-model` `path_rel_implements`), plus precedence checks for explicit `endpoint.port`, Pass-2 `axial`, `polar` `arc`, and `MountConstraint` bias.

**Delivered:**
- **Read-only probes (`/tmp/opencode/`):** `m21-s5-probe.mjs` / `m21-s5-probe2.mjs` (reproduce Finding 2b diagonal `PaymentGateway`, the wide/short `folded_corner` note exit, and `class-model` `path_rel_implements`), `m21-s5-probe3.mjs` (note/`PaymentGateway` sweeps + explicit-port minimal-bend table), `m21-s5-probe4.mjs` (the `§4` scenes), `m21-s5-probe5.mjs` (mounted-port scene), `m21-s5-probe6.mjs` (polar-arc + axial-lock precedence scenes), `m21-s5-goldens.mjs` (12-golden bends). Pre-`§5` reproduced: the wide/short note exited `bottom` (`1` bend) instead of the host-facing `right` (`0`); a wide/short `281×118` diagonal target picked `bottom→top` (`2` bends) where `right→top`/`bottom→left` are `1`; `class-model`'s `path_rel_implements` was already `right→top` at `1` bend (a regression to guard).
- **`resolveEndpointPointAndPort` (`packages/solver/pass4-routing.ts`):** new `CardinalFace` helpers (`faceNormal`, `faceIsHorizontal`, `faceCrossInterval`, `crossIntervalsOverlap`, `orthogonalLMatch`, `estimateFacePairBends`, `minBendsAgainstFreeOpposite`) implement the analytic face-pair estimator, and `selectAutoPort` replaces the `normX`/`normY` tie-breaker in the pure-`auto` branch. It scores the four candidate faces (against the opposite endpoint's **already-locked** port when known, else the opposite box's best face), prefers the lowest bend count, and retains the pre-`§5` `normX`/`normY` heuristic as the **equal-bend tie-breaker** (falling back to it verbatim when no opposite box is available, e.g. a routed-Path opposite endpoint). Precedence is untouched: explicit `endpoint.port` → `overridePort` (mount bias / polar arc / slot) → Pass-2 `axial` are all evaluated before the auto branch.
- **Opposite-endpoint context threading:** the main routing end-resolution now passes `{ port: startAttach.port, bounds: startRegion.bounds }` (and the start passes the end box), and `computeSharedTrunkGroups` mirrors it. `computeMultiPortFaceSlots` deliberately keeps its pre-`§5` resolution (its legacy face grouping is what feeds the `[0.2, 0.8]` slots, and the slot port is passed as `overridePort`, so shared-face groups stay byte-identical — preserving `§1`/`§4`); only **singleton** faces (the `§5` acceptance cases) reach the estimator. Shared-face re-homing remains `§6`.
- **`packages/solver/__tests__/bend-aware-autoport.test.ts` — 8 canonical tests:** (a) wide/short `360×48` `folded_corner` note with a lateral `y`-overlapping host exits host-facing `right→left` at `0` bends; (b) wide/short `281×118` anisotropic diagonal target enters in a single bend (pre-`§5` `2`); (c) explicit-opposite-port guard — `fromPort: "right"` into a wide/short below-right disjoint-`y` target stays `right→top` at `1` bend; precedence checks for (d) explicit `endpoint.port` (`bottom` lock beats the estimator), (e) Pass-2 `axial` lock (`track`-field path attaches lateral faces at the locked `y`), (f) polar `arc` outward-tangent selection (`arc_1` stays `right→right` where a center-to-center estimator would pick `bottom`), and (g) `MountConstraint` outward bias (right-mounted port forces `right` for both external diagonal targets); (h) byte-identical re-solve across all six scenes.
- **Pre-fix failure verification:** with `pass4-routing.ts` stashed to its `§4` state, the note test resolves `bottom` (`1` bend, not `0`) and the diagonal-target test resolves `2` bends (not `1`), confirming genuine regressions; after the fix all **8/8** pass.
- **Verification gate:** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **39 files / 341 tests** (baseline 38 / 333; +1 file, +8 tests) — **4 failed** (the 4 committed-golden route diffs below; `§1`/`§4` canonical tests stay green) · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **12 fixtures, 4 diffs** (8 byte-identical — `git diff --stat -- examples/` empty). All versions stay `v1.3.4`; no `examples/`, `skills/universal-diagram/`, or `docs/architecture-note.md` edits.
- **Committed-golden route diffs (Session 7 reconciliation; `examples/` untouched):**

  | golden | bends committed → `§5` | changed paths (`§5`) |
  | :--- | :--- | :--- |
  | `class-model` | 7 → 1 | `path_note_note_pkce_to_oauth_client` 4 → 0 (tab-shifted lane), `path_rel_owns` 2 → 0 (unchanged from `§3`/`§4`) |
  | `uml-usecase` | 10 → 4 | `path_browse_to_pay` 2 → 0, `path_checkout_to_pay` 2 → 0, `path_customer_to_checkout` 2 → 0; `path_checkout_to_browse` / `path_customer_to_browse` stay `2` (unchanged from `§4`) |
  | `uml-activity` | 16 → **3** | six paths 2 → 0 (as `§3`/`§4`) **plus** `path_backorder_to_merge_stock` 1 → 0 (**new in `§5`**, analytic auto-port straightens it) |
  | `uml-state` | 5 → 3 | `path_check_to_processing` 2 → 0 (unchanged from `§3`/`§4`) |

  **Byte-identical (unaffected, 8):** `auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `uml-communication`, `uml-timing`. **`§4` → `§5` delta:** only `uml-activity` `path_backorder_to_merge_stock` (1 → 0); the other three goldens' routes are byte-identical to `§4`.
- **Deviation (justified):** the opposite-endpoint context is intentionally **not** threaded into `computeMultiPortFaceSlots` (see above). Threading it there regressed `§1` (`mounted-port-routing` port slots collapsed, emitting `PATH_COLLINEAR_OVERLAP`) and `§4` (shared `browse.left` / `domain.top` faces re-homed). Keeping the legacy grouping preserves every already-minimal shared-face choice while the estimator still fixes the singleton `§5` acceptance cases; the shared-face re-homing is scoped to `§6` (`Work Item 3`).

#### 6. Atomic Shared-Face Group Re-Homing (`packages/solver/pass4-routing.ts`, `packages/solver/__tests__/`) [Session 6] | status: DONE

**Commit:** `b37fa89` (implementation + tests)

- **Atomic shared-face group re-homing (`Work Item 3`):**
  - Before `[0.2, 0.8]` face-slot assignment in `computeMultiPortFaceSlots` (and **after** M15 `computeSharedTrunkGroups` excludes bus groups), evaluate multi-edge `"auto"` faces as a whole group. When re-homing eligible edges onto adjacent lateral/vertical faces reduces total estimated bends across the group without introducing `PATH_CROSSING` or breaking straight siblings, commit the re-assignment **atomically** for the entire group (preserving Finding 3's straight sibling).
- **Session 6 tests (`packages/solver/__tests__/shared-face-atomicity.test.ts`):**
  - Multi-edge shared-face atomic re-homing (reproducing `stress-ecommerce-class` `6 → 3` + Finding 3 atomicity keeping the straight sibling at `0` bends) and M15 shared-trunk bus exclusion check.

**Delivered:**
- `FaceSlotCandidate` was enriched with the host/opposite `Region` bounds + resolved ports (`hostBounds`, `oppositeRegionId`, `oppositeBounds`, `oppositePort`, `oppositeExplicit`, `explicitLock`), and a new atomic pass `applyAtomicSharedFaceRehoming` runs immediately after the base `[0.2, 0.8]` spread in `computeMultiPortFaceSlots`. For each eligible multi-edge `"auto"` face group it scores every member's current face against the two adjacent faces with the `§5` analytic estimator (`estimateFacePairBends` against the opposite endpoint's already-resolved port, `minBendsAgainstFreeOpposite` when it is `center`), and — when **≥ 2** members strictly improve on an adjacent face — commits the whole eligible set at once (re-spread only among the re-homed members). The members that stay keep their **base `t`** so a straight sibling is never re-spread/broken (`Finding 3`).
- Guards: explicit `endpoint.port` locks (`explicitLock`) and M15 bus paths (`excludedPathIds`) are never re-homed; an outward half-plane guard rejects a re-home whose target lies on the opposite side of the host (the wrap-around `PATH_CROSSING` case); `sharedFaceRehomeIntroducesCrossing` rejects a whole-group commit whose re-homed exit stubs would cross a straight sibling's lane; and a re-homed member never joins a face that already carries an existing group (which would re-spread it).
- `packages/solver/__tests__/shared-face-atomicity.test.ts` — **5 canonical tests**: (a) multi-edge `Order.bottom` group (`stress-ecommerce-class` geometry) re-homes `a`/`c` atomically onto `Order.left` (**6 → 2** bends, straight sibling stays `bottom`/`0`, `warnings: []`) while the explicit-`bottom`-pinned baseline reproduces the legacy 6-bend spread; (b) `Finding 3` atomicity — the straight sibling keeps its single 2-point `bottom` lane (0 bends) and a partial single-edge re-home leaves the group at 4 bends (the whole-group commit is what recovers 6 → 2); (c) an explicit `endpoint.port` lock is preserved while its auto siblings re-home; (d) a M15 shared-trunk bus group is untouched (stems stay unified) while a separate multi-edge auto face re-homes; (e) byte-identical re-solve determinism.
- **Verification gate:** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **40 files / 346 tests** — **4 failed** (the 4 committed-golden route diffs below; baseline 39 / 341) · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **12 fixtures, 4 diffs** (8 byte-identical — `git diff --stat -- examples/` empty). All versions stay `v1.3.4`; no `examples/`, `skills/universal-diagram/`, or `docs/architecture-note.md` edits.
- **Committed-golden route diffs (Session 7 reconciliation; `examples/` untouched):** the §6 re-homing is a **no-op on all 12 goldens** (each golden solves `warnings: []`, and no committed golden carries a `top`/`bottom` shared face with `≥ 2` eligible edges) — the 4 diffs are the **unchanged `§3`–`§5` set**: `class-model` `7 → 1`, `uml-usecase` `10 → 4`, `uml-activity` `16 → 3`, `uml-state` `5 → 3`; the other **8** are byte-identical. Per-golden bends re-measured against the built `dist/`: `auth-sequence` 4, `live-test` 2, `self-improving-loop` 4, `mlops-delivery-loop` 11, `org-chart` 16, `sequence-fragments` 0, `uml-communication` 2, `uml-timing` 0.
- **Deviation (justified):**
  - **Scope = vertical (`top`/`bottom`) faces with `≥ 2` eligible edges.** Re-homing *lateral* shared faces (or single-edge faces) directly regressed the `§1` mounted-port slots (`mounted-port-routing`: end-slot `t` shift emitted `PATH_COLLINEAR_OVERLAP`) and the `§4` `browse.left` / `domain.top` fan-ins (`crossing-aware-slots`: `p_infra_dom` re-homed from 2 to 1 bend, breaking the §4 lock) — the exact failure the `§5` deviation note (`PLAN.md` §5) predicted for threading opposite-context into `computeMultiPortFaceSlots`. Restricting §6 to the multi-edge vertical case leaves `§1`/`§4`/`§5` byte-identical while still re-homing the canonical `stress-ecommerce-class` `Order.bottom` group. No `diagnostics.ts` exemptions and no test weakened.
  - **Canonical figure is `6 → 2`, not `6 → 3`.** Finding 2's `6 → 3` is the *combined* `§5` + `§6` figure against the pre-`§5` build (the third reduction was `rel_realizes`'s `PaymentGateway` `2 → 1`, already landed by `§5`). On the frozen `v1.3.4` build the multi-edge `Order.bottom` group itself recovers `6 → 2` (two eligible 3-bend edges → 1 bend each, straight sibling unchanged) with `warnings: []`; the `6 → 3` decomposition is reproduced by the baseline-pinned (`6`) vs atomic (`2`) assertions plus the `§5` auto-port tests.

#### 7. Golden Reconciliation, Skill/Arch Docs Sync & Release Version Bump (`1.3.4` → `1.3.5`) (`examples/`, `skills/universal-diagram/`, `docs/architecture-note.md`, `packages/opencode-plugin/`) [Session 7] | status: DONE

**Commit:** `daa6257` (goldens + docs sync + `v1.3.5` release)

- **Golden reconciliation (`Work Item 8`):**
  - Review the Session 1–6 12-golden diff report; regenerate and visually inspect PNGs **only** for explicitly approved goldens (e.g., `examples/class-model.*` if confirmed by the probe), keeping every other committed golden strictly byte-identical.
  - Reconcile the cumulative `§3`→`§6` route set (each session left `examples/` byte-untouched): `class-model` `7 → 1`, `uml-usecase` `10 → 4`, `uml-state` `5 → 3` (identical across `§3`–`§6`), and `uml-activity` `16 → 4` (`§3`/`§4`) → **`3`** (`§5`; the `§5`-only delta is `path_backorder_to_merge_stock` `1 → 0`, straightened by the analytic auto-port). **`§6` is golden-neutral** (it re-homes only multi-edge vertical `auto` faces with `≥ 2` eligible edges, none of which occur in the goldens — all 12 re-measured `warnings: []`) so the **8** byte-identical goldens and this **4**-diff set are the final pre-`§7` set. `§7` must confirm the final routes against this set before any approved regeneration.
- **Skill & architecture docs (`skills/universal-diagram/`, `docs/architecture-note.md`):**
  - Update `references/udsg-spec.md` to document face-overlap straight-lane alignment (non-`polar` scope, dual-endpoint projection, obstacle-aware lane shift), crossing-aware slot ordering, analytic bend-aware auto-port selection, **`§6` atomic multi-edge shared-face (`top`/`bottom`) re-homing** (with its scope: only vertical face groups carrying `≥ 2` eligible `auto` edges; lateral `left`/`right` faces and single-edge faces keep the `§4`/`§5` slot behaviour), outward mounted-port bias for external targets, and border-clear stubs/A*.
  - **Deferred from `§5`–`§6` — solver-semantics anchors deliberately left stale by the `§5`/`§6` stop conditions** (both forbade editing `skills/universal-diagram/` / `docs/architecture-note.md`; `§6` kept the **code + `PLAN.md` markers** consistent and committed the `§6` implementation, but intentionally did **not** touch the docs). `§7` owns the full sync. Exact stale anchors to correct:
    - `references/udsg-spec.md` *Auto-port selection & route cost* — replace the documented `|dx| / max(16, width)` vs `|dy| / max(16, height)` tie-breaker with the `§5` analytic **face-pair bend estimator** (`0` = clear opposing face overlap / `1` = orthogonal L-quadrant match / `2` = detour), scored against the opposite endpoint's **already-resolved** port and preferring the host-facing face on perpendicular box overlap; note the legacy `normX`/`normY` heuristic survives only as the **equal-bend tie-breaker** (and as the verbatim fallback when no opposite box is available, e.g. a routed-Path opposite endpoint).
    - `references/udsg-spec.md` *`t` (normalized `0..1` along the target face edge)* — extend the `[0.2, 0.8]` slot-spreading sentence to note that a multi-edge `auto` **vertical** face group is then re-homed atomically onto its adjacent lateral faces when that strictly reduces the group's estimated bends (`§6`), preserving a straight sibling (the members that stay keep their base `t`; explicit `endpoint.port` locks and M15 bus groups are never re-homed).
    - `SKILL.md` *Solver gotchas* — the line "auto-port cost = Manhattan distance + 24px per bend with 10px border clearance" conflates face selection with routing cost: auto-port **face selection** is now the `§5` bend-aware estimator, while `Manhattan + 24px/bend + 10px clearance` describes the H/V channel A* **routing** cost.
    - `docs/architecture-note.md` §6 item 4 *Port & Axial Precedence* — replace "auto-port cost selection" with the `§5` analytic bend-aware face selection (candidate faces scored against the opposite port; host-facing preference on perpendicular overlap; lower-bend lateral/vertical entries on anisotropic diagonal targets) **and** add the `§6` atomic non-`bus`/`auto` re-homing (multi-edge `top`/`bottom` face groups with `≥ 2` eligible edges, committed as a whole, straight sibling preserved, explicit `endpoint.port` locks / bus groups excluded), preserving the explicit `endpoint.port` → `overridePort` → Pass-2 `axial` precedence.
    - `packages/renderer/__tests__/skill-recipes.test.ts` — update the doc-string assertions that pin the corrected lines (the `SKILL.md` `/Manhattan distance \+ 24px per bend/` and `/10px border clearance/` assertions; the `udsg-spec.md` `/Manhattan distance \+ a 24px penalty per direction change/` **routing**-cost assertion stays), then re-bundle `packages/opencode-plugin/` (`npm run build`) so `dist/mcp-server.js`, `dist/cli.js`, and the bundled `skills/universal-diagram/` stay byte-identical.
  - Update `docs/architecture-note.md` §6 item 4 (*Pass 4 — Obstacle-Aware Routing & Anchor Placement*, lines 153 & 156): sync *Port & Axial Precedence* (analytic face-pair bend estimator, atomic non-bus shared-face re-homing, straight-lane-ordered `[0.2, 0.8]` slots, inward-only-for-descendants `mount` bias) and *Routing Order, Obstacles & Polyline Hygiene* (`BORDER_EPS` stub/A* border clearance, non-`polar` face-overlap straight-lane alignment + obstacle-aware `shiftStraightLane`, and pointed `diamond`/`circle`/`ellipse` cardinal center preservation).
  - Bump all **5** skill doc headers (`SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, `references/udsg-recipes.md`, `references/semantic-roles.md`) from `v1.3.4` → `v1.3.5`.
- **Release bump (`1.3.4` → `1.3.5`) & re-bundle (`AGENTS.md` §4 checklist):**
  - Bump root `package.json`, `package-lock.json` (workspace entries only), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (`v1.3.4` → `v1.3.5`), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (`1.3.4` → `1.3.5`), keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
  - Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/`), run the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens), and mark `§7` and Milestone-21 `DONE` with commit hash(es) and exact counts.

**Delivered:**

- **Golden reconciliation (`Work Item 8`):** the read-only 12-golden diff report (built `dist/`) re-confirmed the final pre-`§7` route set — exactly **4** committed goldens differ and **8** are byte-identical (all 12 solve `warnings: []`). Only the **4 approved** goldens were regenerated (`npx udsg render examples/<name>.udsg.json` → `<name>.svg` / `<name>.png`) and the PNGs visually inspected (clean minimal-bend routes, no crossings): the `.udsg.json` sidecars are **unchanged** (the `compileDiagramInput` deep-equality assertions passed throughout), so only the 8 derived `.svg` / `.png` artifacts changed and the other 8 goldens stay strictly byte-identical.
- **Final route set (committed → `§7`):**

  | golden | bends committed → `§7` | changed paths (`§7`) |
  | :--- | :--- | :--- |
  | `class-model` | 7 → 1 | `path_note_note_pkce_to_oauth_client` 4 → 0 (tab-shifted lane), `path_rel_owns` 2 → 0; `path_rel_implements` stays 1 (minimal for current positions) |
  | `uml-usecase` | 10 → 4 | `path_browse_to_pay` 2 → 0, `path_checkout_to_pay` 2 → 0, `path_customer_to_checkout` 2 → 0; `path_checkout_to_browse` / `path_customer_to_browse` stay 2 (crossing-free `§4` decline) |
  | `uml-activity` | 16 → 3 | `path_check_to_ship`, `path_delivered_to_done`, `path_fork1_to_invoice`, `path_fork1_to_notify`, `path_invoice_to_join1`, `path_notify_to_join1` (2 → 0, `§3`/`§4`) **plus** `path_backorder_to_merge_stock` 1 → 0 (`§5` analytic auto-port); `path_check_to_backorder` / `path_delivered_to_aborted` / `path_ship_to_merge_stock` stay 1 |
  | `uml-state` | 5 → 3 | `path_check_to_processing` 2 → 0; `path_check_to_resume` 1 and `path_idle_to_idle` 2 remain |

  **Byte-identical (unaffected, 8):** `auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `uml-communication`, `uml-timing`.
- **Skill & architecture docs sync (clears the `§5`/`§6` deferred anchors):**
  - `references/udsg-spec.md` *Auto-port selection & route cost* — replaced the `|dx| / max(16, width)` vs `|dy| / max(16, height)` tie-breaker with the `§5` analytic **face-pair bend estimator** (`0` = clear opposing overlap, `1` = orthogonal L-quadrant match, `2+` = detour) scored against the opposite endpoint's **already-resolved** port (host-facing preference on perpendicular overlap, lower-bend lateral/vertical entries on anisotropic diagonal targets); documented that the legacy `normX`/`normY` heuristic survives only as the **equal-bend tie-breaker** / no-opposite-box fallback, and separated **face selection** from the H/V channel A* **routing cost** (`Manhattan + 24px/bend + 10px clearance`).
  - `references/udsg-spec.md` *`t` (normalized `0..1` along the target face edge)* — documented the `§6` **atomic multi-edge vertical (`top`/`bottom`) shared-face re-homing** (`≥ 2` eligible `auto` edges; lateral/single-edge faces keep the `[0.2, 0.8]` behaviour; explicit `endpoint.port` locks and M15 shared-trunk bus groups excluded; straight sibling preserved via base-`t` retention).
  - `SKILL.md` *Solver gotchas* — split auto-port **face selection** (`§5` lowest-bend estimator scored against the opposite endpoint's resolved port) from the A* **routing cost** (`Manhattan + 24px/bend + 10px clearance`).
  - `docs/architecture-note.md` §6 item 4 — *Port & Axial Precedence* now carries the `§5` analytic face-pair bend estimator + `§6` atomic non-`bus`/`auto` vertical shared-face re-homing + straight-lane-ordered `[0.2, 0.8]` slots + inward-only-for-descendants `mount` bias (`§1`); *Routing Order, Obstacles & Polyline Hygiene* kept in sync (border-clear `BORDER_EPS` stubs/A* (`§2`), non-`polar` face-overlap straight-lane alignment + obstacle-aware `shiftStraightLane` (`§3`), pointed-shape cardinal center preservation).
  - `packages/renderer/__tests__/skill-recipes.test.ts` — updated the doc-string assertions that pinned the corrected lines (added the `SKILL.md` face-selection / routing-cost split and the `udsg-spec.md` estimator assertion; kept the `udsg-spec.md` `Manhattan distance + a 24px penalty per direction change` **routing-cost** assertion).
- **Release bump (`1.3.4` → `1.3.5`):** bumped root `package.json`, `package-lock.json` (**workspace entries only** — root, `packages[""]`, and the 8 workspace package entries; the `@rolldown/binding-*` / `rolldown` `1.3.4` dependency entries untouched), all **8** `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), and both `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` assertions; bumped all **5** `skills/universal-diagram/` headers `v1.3.4` → `v1.3.5`. `UniversalDiagramSceneGraph.version` stays `"1.0.0"`.
- **Verification gate:** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **40 files / 346 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (the **4** regenerated + visually inspected goldens and the **8** byte-identical). `npm run build` re-bundled `packages/opencode-plugin/` (`dist/mcp-server.js`, `dist/cli.js`, `fonts/`, `skills/universal-diagram/` at `v1.3.5`) so `plugin-bundle.test.ts` stays green.
- **Deviations (justified):** (1) `§7` is golden/doc/version reconciliation only — **no** solver routing, 4-pass mechanics, or `diagnostics.ts` exemption changes (`§6` was the last code session). (2) Only the **4** approved goldens' derived `.svg` / `.png` were regenerated; their `.udsg.json` sidecars stayed byte-identical (the compiled scene graph is upstream of Pass 4) and no other golden was touched. (3) No test/assertion/threshold was weakened — the two doc-string assertion blocks were corrected to pin the new face-selection wording while retaining the routing-cost assertions.

**Acceptance:** the universal solver produces minimal-bend, clean orthogonal routes across all diagram families — (a) a non-`polar` connector whose two attachment faces overlap is aligned to a straight clear lane (re-projecting one or both endpoints, shifting clear of labels and region obstacles) rather than routed as a multi-bend Z, in a crossing-aware manner (`PATH_CROSSING`-free); (b) a multi-edge `auto` face re-homes **atomically** onto an adjacent face when that reduces the group's total bends without introducing a `PATH_CROSSING` (preserving straight siblings); (c) a `port: "auto"` endpoint selects the **lowest-bend** face via the `§5` analytic estimator — a wide/short perpendicular-overlap target exits host-facing (`0` bends), a wide/short anisotropic diagonal target enters in `1` bend, and an already-locked opposite port scores `right → top` (`1`) over `right → left` (`2`) — with explicit `endpoint.port` → `overridePort` (mount / polar-arc / slot) → Pass-2 `axial` precedence preserved; (d) a connector targeting/sourcing a mounted port attaches at the port's **outward** face for external targets (preserving inward attachment for internal descendants) and never runs occluded behind the host body (`PATH_THROUGH_LABEL`-free); and (e) no stub or A* routing lane coincides with an unrelated `Region` border (`SEGMENT_ON_BORDER`-free) — verified against the canonical reconstructed solver tests and all **12** committed goldens (byte-identical except any explicitly scoped, visually-inspected regeneration); full gate green; marked `DONE` with commit hash and exact counts.

---

## Milestone-22 — `v1.3.6` Mounted-Port Footprint Reservation & Spacing (`MountConstraint` Pass-1/Pass-2 Geometry) | status: DONE

**Commit:** `d4f943d` (Plan refinement) · `ef28d77` (Session 1: `§1`) · `f58b07c` (Session 1 doc-drift audit) · `1a94b2d` (Session 2: `§2`) · `0bbbaf2` (Session 2 doc-drift audit) · `72f687d` (Session 3: `§3`) · `0d809b2` (Session 3 doc-drift audit) · `4a11212` (Session 4: `§4`) · `6963c89` (Session 4 doc-drift audit) · `fc5eef2` (Session 5: `§5` + `v1.3.6` release) · `1266572` (Session 5 doc-drift audit) · `afa9a25` (carried-over M21 `uml-activity` lane fix)

**Origin:** `M21 Confirmed Decision #1` (`PLAN.md` line 1970) and M21 Findings 6, 6A, and 9 — Pass-1/Pass-2 layout-level `MountConstraint` geometry explicitly transferred out of M21 so M21 stayed 100% connector/routing-level.

**Why:** `evaluateFieldMounts` (`packages/solver/pass2-fields.ts`) currently straddles every mounted `Region` (`cx = parentEdge`) **after** Pass-1 containment sizing, Dagre ranking, and `wrapFreeGroupContainers` have finalized host and peer boxes. That causes four layout-level failures on `MountConstraint` ports (especially wide labeled ports):
1. **Dagre `ranksep`/`nodesep` overhang loss (`SHORT_SEGMENT`, Finding 6):** `solveTopologicalField` excludes `mountedEntityIds` from Dagre and sizes hosts from `pass1.regions` alone, so outward port overhang consumes Dagre rank separation (`TemplateEngine.store_out → TemplateDB` = `35.6px < 48px`; even bare `12×12` `LR` ports = `42px < 48px`).
2. **Inward overhang colliding with host headers (Findings 6A & 9):** Centered `left`/`right` named ports extend half their width inward over the host's own contained header/name glyphs (`class`/`component`/`node`/`part` hosts)—currently **silent** (`LABEL_OVERLAP` checks only Path-anchored glyphs).
3. **Container port vs. internal `part` & child port overlap (`REGION_OVERLAP`, Finding 9):** `wrapFreeGroupContainers` wraps `free` containers around `childIds` without reserving parent inward port overhang or child outward port overhang (`flight_controller.motor_out` overlaps interior `pid_loop` / `sensor_fusion.pose_out`).
4. **Same-edge multi-port overlap (`REGION_OVERLAP`):** Multiple labeled ports mounted on the same host edge with close `at` fractions overlap unless host edge length (or spacing) reserves their combined span.

**Scope:** `packages/solver/pass1-measure.ts`, `packages/solver/pass2-fields.ts`, `packages/solver/diagnostics.ts` / `packages/solver/pass4-routing.ts` (if §5 extends `LABEL_OVERLAP`), `packages/solver/__tests__/`, `skills/universal-diagram/` (`references/udsg-spec.md` + `v1.3.6` headers), `docs/architecture-note.md` §6, `packages/opencode-plugin/`, workspace manifests + `package-lock.json`, and `PLAN.md`. *(Strictly Pass-1/Pass-2 `MountConstraint` footprint & spacing — **no node-alignment moves** (`→ M23`) and **no domain/ID conditionals**.)*

### Pre-Verified Findings (probed via `/tmp/opencode/m22-probe.mjs` against built `v1.3.5` packages; executor re-confirms before editing)

1. **Golden & recipe safety (0 golden churn expected):** Across all **12 committed goldens**, only `examples/class-model.*` uses `MountConstraint` (`reg_pkg_tab_auth` on `reg_node_auth.top@0.5`, `40.61×24.8`, `inward = 12.4px` vs `hostPad = 32px`). Across all **19 JSON blocks** in `references/udsg-recipes.md`, only Recipe 10 (`reg_component`, max `inward = 16.23px` vs `hostPad = 24px`) and Recipe 13 (`reg_pkg_tab_auth`, `inward = 12.4px <= 32px`) use `MountConstraint`. Using `space.xs` (`4px`) inward clearance (`12.4 + 4 = 16.4 <= 32`; `16.23 + 4 = 20.23 <= 24`; `component` `12×6` tabs `6 + 4 = 10 <= 16`) leaves all 12 goldens and all 19 recipes **byte-identical**.
2. **Finding 6 reproduced:** `TemplateEngine.store_out` (`bottom`, `81.38×24.8`) → `TemplateDB` (`TB`) measures `35.6px` (`48 - 24.8/2`, `SHORT_SEGMENT`); bare `12×12` port (`LR`) `ApiGateway.out → AuthService` measures `42px` (`48 - 12/2`, `SHORT_SEGMENT`).
3. **Finding 6A reproduced (silent):** `NotificationSvc` (`component`, `hostPad = 16`) with `events_in` (`78.18×24.8`, `inward = 39.09`) and `events_out` (`89.54×24.8`, `inward = 44.76`) at `at: 0.5` overlaps both `glyph_stereo_notifier` (`ox = 7.3–12.97px`) and `glyph_node_notifier` (`ox = 19.09–24.76px`); `short_part` (`part`) with `pose_out` (`inward = 36.61`) overlaps `glyph_node_short_part` (`16.61 × 16.8px`). Zero `LABEL_OVERLAP` warnings fire today.
4. **Finding 9 reproduced:** `flight_controller` (`component` container, `motor_out` `85.46×24.8` right port) containing `sensor_fusion` (`pose_out`) + `pid_loop` emits `REGION_OVERLAP` (`~299.67px²` against `reg_node_pid_loop`).
5. **Same-edge multi-port overlap reproduced:** `bus_node` (`height = 69.6px`) with two right-edge labeled ports (`at: 0.4`, `at: 0.6`) emits `REGION_OVERLAP` (`~974.15px²`).

### Execution Split (5 Atomic Sessions — Stop Conditions for Executor Agents)

Implement Milestone-22 across **five self-contained, single-mechanism sessions** (pick up the first session whose sections are still `status: TODO`). Sessions 1–4 leave all versions at `v1.3.5` and all 12 goldens byte-identical; Session 5 finalizes diagnostics/docs and ships `v1.3.6`:

1. **Session 1 — Per-Side Inward Port Clearance & Host-Header Hygiene (`§1`):**
   - **Goal:** Reserve per-side inward mount intrusion (`extraLeft`, `extraRight`, `extraTop`, `extraBottom`) in Pass 1 (`pass1-measure.ts`) and shift `ContainConstraint` (`stack_v`/`stack_h`/`grid`) `inner` boxes per-side in Pass 2 (`pass2-fields.ts`), plus canonical Finding 6A unit tests.
   - **Stop here:** Do NOT modify `wrapFreeGroupContainers`, same-edge multi-mount sizing, Dagre overhang, diagnostics, docs, or version (`§2`–`§5`). Keep `v1.3.5`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical), mark `§1` `DONE`, and stop.
2. **Session 2 — `free`-Container Mount Wrapping (`§2`):**
   - **Goal:** Update `wrapFreeGroupContainers` (`pass2-fields.ts`) to expand child boxes by child outward mount overhangs and expand container edges per-side by parent inward mount overhangs, plus canonical Finding 9 unit tests.
   - **Stop here:** Do NOT modify same-edge multi-mount sizing (`§3`), Dagre overhang (`§4`), diagnostics, docs, or version (`§5`). Keep `v1.3.5`.
   - **Exit gate:** full gate (**12** goldens byte-identical), mark `§2` `DONE`, and stop.
3. **Session 3 — Same-Edge Multi-Mount Span & Spacing (`§3`):**
   - **Goal:** Reserve minimum host edge length (in `pass1-measure.ts` and honored in `wrapFreeGroupContainers`) when `>= 2` `MountConstraint`s share `(parentRegionId, position)`, plus deterministic coincident-`at` handling and canonical multi-port unit tests.
   - **Stop here:** Do NOT modify Dagre overhang (`§4`), diagnostics, docs, or version (`§5`). Keep `v1.3.5`.
   - **Exit gate:** full gate (**12** goldens byte-identical), mark `§3` `DONE`, and stop.
4. **Session 4 — Dagre Outward-Overhang Extent Padding (`§4`):**
   - **Goal:** Reserve per-side outward mount overhangs on Dagre nodes (including `free` containers) in `solveTopologicalField` (`pass2-fields.ts`) with exact center compensation so `ranksep`/`nodesep` preserves `>= 48px` inter-port clearance, plus canonical Finding 6 (`TB` labeled + `LR` bare) unit tests.
   - **Stop here:** Do NOT modify diagnostics, docs, or version (`§5`). Keep `v1.3.5`.
   - **Exit gate:** full gate (**12** goldens byte-identical), mark `§4` `DONE`, and stop.
5. **Session 5 — Diagnostic Policy, Docs Sync & `v1.3.6` Release (`§5`):**
   - **Goal:** Finalize the `LABEL_OVERLAP` port-glyph vs. host-glyph policy (add only if probe-verified clean across all 12 goldens + 19 recipes, syncing `AGENTS.md` §4 touchpoints if changed), sync `references/udsg-spec.md` + `docs/architecture-note.md` §6 (Pass-1/Pass-2 mount footprint semantics), bump `1.3.5` → `1.3.6` across all manifests/tests/skill headers, rebuild `packages/opencode-plugin/`, and verify full gate.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical), mark `§5` and Milestone-22 `DONE` with commit hash(es) and exact counts.

### Implementation Plan

#### 1. Per-Side Inward Port Clearance (`packages/solver/pass1-measure.ts`, `packages/solver/pass2-fields.ts`, `packages/solver/__tests__/`) [Session 1] | status: DONE

**Commit:** `ef28d77` (implementation + tests) · `f58b07c` (doc-drift audit)

**Delivered:** `runPass1Measure` (`packages/solver/pass1-measure.ts`) now indexes `MountConstraint`s by `parentRegionId`, measures each mounted `Region` first (cycle-guarded via `visiting`/`getChildDimensions`), and reserves per-face inward intrusion on the host: `extra{Left,Right,Top,Bottom} = max(0, maxInwardOnFace + space.xs - declaredPad)` (with `"left" = mountW/2 + dx`, `"right" = mountW/2 - dx`, `"top" = mountH/2 + dy`, `"bottom" = mountH/2 - dy`, clamped `>= 0`), growing the host by `extraLeft + extraRight` / `extraTop + extraBottom` and storing `mountInsets?: { left, right, top, bottom }` on `MeasuredRegion` only when non-zero. `positionContainedChildren` (`packages/solver/pass2-fields.ts`) shifts the `stack_v`/`stack_h`/`grid` `rawInner` box per-side by `mountInsets` (`x += left`, `y += top`, `width -= left + right`, `height -= top + bottom`, floored at `0`) so host header/name content stays put while the host expands outward just enough to clear wide named ports. No changes to `wrapFreeGroupContainers`, same-edge multi-mount sizing, Dagre overhang, diagnostics, docs, or version (`v1.3.5` retained).

**Probe:** `/tmp/opencode/m22-s1-probe.mjs` (read-only, against built `v1.3.5` `packages/*/dist/`) re-confirms Finding 6A (0 `LABEL_OVERLAP` warnings; `NotificationSvc` `events_in`/`events_out` and `short_part` `pose_out` port glyphs overlap the host header glyphs by `7.3–24.76px`) and verifies `space.xs` (`4px`) clearance is golden/recipe-neutral: **0** growth-causing mounts across all **12** goldens and all **19** skill recipes (`class-model` `reg_pkg_tab_auth` `12.4 + 4 <= 32`; Recipe 10 max `16.23 + 4 <= 24`; Recipe 13 `12.4 + 4 <= 32`; `component` `12×6` decorative tabs `6 + 4 <= 16`). Post-fix, the Finding 6A port regions and their label glyphs no longer overlap any host header glyph.

**Tests (`packages/solver/__tests__/mount-footprint-layout.test.ts`, 5 tests):** Finding 6A (`component` centered wide `left`/`right` labeled ports + `part` right port) — zero port-region/port-glyph overlap with host header glyphs (2 tests, **failing pre-fix**), Finding 6A determinism, committed `class-model` golden (`reg_pkg_tab_auth` + `reg_node_auth` exact bounds) unchanged, and `component` decorative `12×6` tabs never growing their host.

**Gate (`v1.3.5`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **41 files / 351 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅. A follow-up doc-drift audit synced the `§1` semantics into `docs/architecture-note.md` §6 (Pass-1 per-side `mountInsets` footprint reservation + Pass-2 inner-box shift), `skills/universal-diagram/references/udsg-spec.md` §9 (`MountConstraint` *host header hygiene*), `SKILL.md`, and `references/udsg-recipes.md` §8 (all headers stay `v1.3.5`). The broader `§5` mount-footprint docs sweep (`free`-container wrapping, same-edge multi-mount span, Dagre outward-overhang padding) and the `v1.3.6` version bump remain pending.

- **Pass 1 (`pass1-measure.ts`):** For each `Region` with `MountConstraint`s (`cst.parentRegionId === region.id`), measure each mounted `Region`'s `(width, height)` first (cycle-guarded) and compute the inward overhang on each face (accounting for `cst.offset`: e.g. `"left"` inward intrusion = `mountW / 2 + dx`, `"right"` = `mountW / 2 - dx`, `"top"` = `mountH / 2 + dy`, `"bottom"` = `mountH / 2 - dy`, clamped `>= 0`). Compute `extraPad = max(0, maxInwardOnFace + spaceXs - declaredPad)` per face (`left/right/top/bottom`), store `mountInsets?: { left, right, top, bottom }` on `MeasuredRegion`, and grow `Region` width/height by `extraLeft + extraRight` / `extraTop + extraBottom` without bloating perpendicular sides.
- **Pass 2 (`pass2-fields.ts` `positionContainedChildren`):** Shrink `rawInner` per-side by `mountInsets` (`x += extraLeft`, `y += extraTop`, `width -= extraLeft + extraRight`, `height -= extraTop + extraBottom`) so `stack_v`/`stack_h`/`grid` headers clear wide `left`/`right` named ports while `class-model` (`12.4 + 4 <= 32`) and `component` `12×6` tabs (`6 + 4 <= 16`) stay byte-identical.
- **Tests (`packages/solver/__tests__/mount-footprint-layout.test.ts`):** Finding 6A scenes (`component` with centered wide `left`/`right` ports + `part` with right port) — zero port-glyph/region overlap with host header glyphs; `class-model` and `component` decorative tabs unchanged.

#### 2. `free`-Container Mount Wrapping (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/`) [Session 2] | status: DONE

**Commit:** `1a94b2d` (implementation + tests) · `0bbbaf2` (doc-drift audit)

**Delivered:** `wrapFreeGroupContainers` (`packages/solver/pass2-fields.ts`) now takes the `sceneGraph`, indexes `MountConstraint`s by host, and folds each member Region's **outward** port overhang (`left = w/2 - dx`, `right = w/2 + dx`, `top = h/2 - dy`, `bottom = h/2 + dy`, clamped `>= 0`) into the wrapper bounds so child ports stay enclosed. The `free` container's four edges then expand individually by `pad + mountInsets` (`= max(pad, parentMountInwardOnFace + space.xs)`, reusing Pass-1's per-side `mountInsets`) so a border port's inward intrusion clears the interior members and their ports. Child boxes keep their true geometry — only the wrapper grows; `evaluateFieldMounts` / `evaluateFieldEncloses` still run afterward unchanged. No changes to same-edge multi-mount sizing (`§3`), Dagre overhang (`§4`), diagnostics, docs, or version (`v1.3.5` retained).

**Probe:** `/tmp/opencode/m22-s2-probe.mjs` (read-only, against built `v1.3.5` `packages/*/dist/`) re-confirms Finding 9 pre-fix (`REGION_OVERLAP:reg_node_pid_loop,reg_port_flight_controller_motor_out`, `~299.68px²`, `motor_out` inward `42.73` vs container `mountInsets.right = 22.73`); post-fix the warning clears, `motor_out` clears `pid_loop` by `4px`, and all **12** goldens + **19** skill recipes stay at `0` warnings.

**Tests (`packages/solver/__tests__/mount-footprint-layout.test.ts`, +3 tests, 8 total in file):** Finding 9 (`flight_controller` + `motor_out` + `sensor_fusion.pose_out` + `pid_loop`) — `warnings: []` and zero `REGION_OVERLAP` for `containerPort ↔ part` and `containerPort ↔ partPort` (2 tests, **failing pre-fix**), the container expanding on the mounted face so the border port and child port stay enclosed, and byte-identical determinism across re-solves.

**Gate (`v1.3.5`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **41 files / 354 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅. A follow-up doc-drift audit refreshed the in-code mount-footprint documentation (`MeasuredRegion.mountInsets` JSDoc + the Pass-1 reservation comment now name **both** Pass-2 consumers: the `stack_v`/`stack_h`/`grid` inner-box shift and the `free`-container per-edge expansion) after confirming all version headers stay `v1.3.5`, the vendored `packages/opencode-plugin/skills/universal-diagram/` docs are byte-identical to canonical, and the 12 goldens + 19 recipes remain `warnings: []` (no external user-facing docs changed — that mount-footprint sweep belongs to `§5`). Same-edge multi-mount span (`§3`), Dagre outward-overhang padding (`§4`), the `§5` diagnostics/docs sweep, and the `v1.3.6` version bump remain pending.

- **`wrapFreeGroupContainers` (`pass2-fields.ts`):** When computing child bounds `[minX, maxX, minY, maxY]` inside a `free` container, expand each child region's box by its **own** outward mount overhangs (using the child's `MountConstraint`s) so child ports are enclosed inside the container. Then expand the container's four edges individually by `max(pad, parentMountInwardOnFace + spaceXs)` (`left/right/top/bottom`) so container border ports never collide with interior `part`s or child ports (`REGION_OVERLAP`-free). Re-evaluate `evaluateFieldMounts` and `evaluateFieldEncloses` afterward as today.
- **Tests (`mount-footprint-layout.test.ts`):** Finding 9 (`flight_controller` + `motor_out` + `sensor_fusion.pose_out` + `pid_loop`) — `warnings: []`, zero `REGION_OVERLAP` (`containerPort ↔ part` and `containerPort ↔ partPort`), deterministic byte-identical re-solves.

#### 3. Same-Edge Multi-Mount Span & Spacing (`packages/solver/pass1-measure.ts`, `packages/solver/pass2-fields.ts`, `packages/solver/__tests__/`) [Session 3] | status: DONE

**Commit:** `72f687d` (implementation + tests) · `0d809b2` (doc-drift audit)

**Delivered:** `runPass1Measure` (`packages/solver/pass1-measure.ts`) now groups each host's `MountConstraint`s by `position` and, when `>= 2` share a face, computes the minimum host edge length that keeps sibling ports `REGION_OVERLAP`-free (`computeMinMountFaceLength`): distinct `at` fractions must satisfy `L >= (span_i/2 + span_j/2 + clearance - Δoffset) / |Δat|` per adjacent pair plus end margins (`(spaceXs + span/2 ± offset) / at`), while each coincident/nearly-equal cluster (`MOUNT_AT_EPS = 1e-6`) reserves only its combined span `sum(span) + (n-1)·clearance + 2·spaceXs`. The floor is stored on `MeasuredRegion` as `minMountHeight` (`left`/`right` faces) / `minMountWidth` (`top`/`bottom` faces) and folded into the host `width`/`height`. `evaluateFieldMounts` and `repositionContainedParentMounts` (`pass2-fields.ts`) deterministically spread coincident clusters via `resolveSameEdgeMountAts` (symmetrically about the cluster mean, clamped to the face), and `wrapFreeGroupContainers` re-applies the `minMountWidth`/`minMountHeight` floor after recomputing a `free` container's box. No changes to Dagre overhang (`§4`), diagnostics, docs, or version (`v1.3.5` retained).

**Probe:** `/tmp/opencode/m22-s3-probe.mjs` + `/tmp/opencode/m22-s3-candidates.mjs` (read-only, against built `v1.3.5` `packages/*/dist/`) re-confirm the Finding 5 overlap pre-fix (`reg_port_bus_node_p_a ↔ reg_port_bus_node_p_b` `~353.16px²` at `at: 0.4/0.6`; exact `at: 0.5/0.5` stacks at `~805.01px²` + `PATH_COLLINEAR_OVERLAP`). Post-fix both scenes solve `warnings: []` with zero `REGION_OVERLAP`: the distinct-`at` host grows `69.6 → 144px` (`(12.4 + 12.4 + 4) / 0.2`), the coincident-`at` host stays `69.6px` while its ports spread to `y = 40 / 68.8`, and the `free` container floor grows it `138.4 → 288px` (`(12.4 + 12.4 + 4) / 0.1`) with both border ports clear. The committed `component` decorative `12×6` tabs (`at: 0.22, 0.40`) keep their exact geometry (`host 125.77×69.6`, tabs at `y = 44.31 / 56.84`). All **12** goldens and **19** recipes stay at `0` warnings.

**Justified deviation:** the adjacent-pair clearance uses `space.xs` (`4px`) rather than the plan's literal `space.sm` (`8px`). At `space.sm` the `component` decorative tabs (`at: 0.22/0.40`, `6px` tall) would demand a `(3 + 3 + 8) / 0.18 = 77.78px` host edge and grow **every** `component` host carrying decorative tabs, contradicting the §1 golden guard ("`component` decorative `12×6` tabs never grow their host") and the §3 stop condition ("without breaking `reg_comp_tab_*`"). Their actual `6.53px` gap already clears `space.xs`, so the `4px` clearance keeps the tabs byte-identical while still separating every overlapping port pair.

**Tests (`packages/solver/__tests__/mount-footprint-layout.test.ts`, +5 tests, 13 total in file):** dual distinct-`at` ports (`0.4`/`0.6`) `REGION_OVERLAP`-free with the host grown to `144px`; coincident-`at` ports (`0.5`/`0.5`) deterministically spread with the host unchanged; same-edge multi-port determinism across re-solves; `free` container multi-port (`0.45`/`0.55`) honoring the `288px` floor with ports straddling the border and the interior member enclosed; `component` decorative `12×6` tab byte-parity (exact host/tab bounds, host size unchanged vs. tabs-off, byte-identical re-solve).

**Gate (`v1.3.5`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **41 files / 359 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅. A follow-up doc-drift audit scoped the Pass-1 `mountInsets` comment ("perpendicular faces are never bloated") to the §1 inward reserve — the §3 same-edge span floor is the separate mechanism that extends a face's *length* — and refreshed the `repositionContainedParentMounts` JSDoc for its §3 coincident-`at` spreading; it re-confirmed all **5** skill doc headers stay `v1.3.5`, the vendored `packages/opencode-plugin/skills/universal-diagram/` docs are byte-identical to canonical, and the **12** goldens + **19** recipes remain `warnings: []` (no external user-facing docs change — the `§5` mount-footprint sweep covers `free`-container wrapping, same-edge multi-mount span, and Dagre outward-overhang padding). The `§4` Dagre outward-overhang padding (residual `SHORT_SEGMENT` on port-attached edges), the `§5` diagnostics/docs sweep, and the `v1.3.6` version bump remain pending.

- **Pass 1 (`pass1-measure.ts`) + `wrapFreeGroupContainers` floor (`pass2-fields.ts`):** When a host has `>= 2` `MountConstraint`s sharing `(parentRegionId, position)` with distinct `at` values, reserve minimum host edge length along that face (`>= max over adjacent pairs (span_i/2 + span_j/2 + clearance) / |at_j - at_i|` plus end margins `span_end/2 + spaceXs`) and carry `minMountWidth` / `minMountHeight` on `MeasuredRegion` so both regular hosts and `free` containers respect the floor without breaking `reg_comp_tab_*` (`at: 0.22, 0.40`, `6px` tall). If two mounts share identical/nearly-equal `at` on the same `(parentRegionId, position)`, deterministically space/resolve them so sibling ports on the same border stay `REGION_OVERLAP`-free.
- **Tests (`mount-footprint-layout.test.ts`):** Same-edge dual labeled ports (`at: 0.4, 0.6`), coincident-`at` multi-ports on one edge, and `component` decorative `12×6` tabs unchanged — `warnings: []`, zero `REGION_OVERLAP`, deterministic re-solves.

#### 4. Dagre Outward-Overhang Extent Padding (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/`) [Session 4] | status: DONE

**Commit:** `4a11212` (implementation + tests) · `6963c89` (doc-drift audit)

**Delivered:** `solveTopologicalField` (`packages/solver/pass2-fields.ts`) now indexes every `MountConstraint` by host and computes each Dagre node's per-side **outward** port overhang via the existing `outwardMountOverhang` helper (the mirror of Pass-1's inward reserve and §2's free-wrapper fold). Every regular Dagre node is registered with `width: dagreW + outLeft + outRight`, `height: measured.height + outTop + outBottom`, and each `free`-container cluster carries its outward overhang on its declared Dagre node size (nominal for layout — Dagre derives a compound cluster's footprint from its child nodes). When initializing `regionBounds` from the solved Dagre center, the measured body is shifted back by `(outLeft - outRight) / 2` on `x` and `(outTop - outBottom) / 2` on `y` so the host border — and therefore each straddling port — stays exactly where `evaluateFieldMounts` pins it while `ranksep`/`nodesep` keeps a full `>= 48px` clear lane. No changes to diagnostics, docs, or version (`v1.3.5` retained).

**Probe:** `/tmp/opencode/m22-probe.mjs` + `/tmp/opencode/m22-s4-probe3.mjs` (read-only, against built `v1.3.5` `packages/*/dist/`) re-confirm Finding 6 pre-fix (`TemplateEngine.store_out → TemplateDB` `TB` = `35.6px`; bare `12×12` `ApiGateway.out → AuthService` `LR` = `42px`; both `SHORT_SEGMENT`) and post-fix (`48px` labeled `TB`, `48px` bare `LR`, `48px` on both opposing `bottom`+`top` connectors, `152.94px` on the `free`-container border port) with `warnings: []` and byte-identical re-solves. All **12** goldens and **19** skill recipes stay `warnings: []` and byte-identical.

**Tests (`packages/solver/__tests__/mount-footprint-layout.test.ts`, +5 tests, 18 total in file):** Finding 6 `TB` labeled `bottom` port (`path_rel_store` `48px`, `SHORT_SEGMENT`-free, port straddle + `>= 48px` outward gap preserved), Finding 6 `LR` bare `12×12` `right` port (`path_rel_call` `48px`, `SHORT_SEGMENT`-free), opposing `bottom` + `top` labeled ports (`path_rel_in` / `path_rel_out` both `48px`, host straddle preserved on both faces), `free`-container outward border port (`path_r_0 >= 48px`, `SHORT_SEGMENT`-free, port straddle + external-node clearance preserved), and byte-identical determinism across re-solves for all four scenes (3 tests **failing pre-fix**: `TB`, `LR`, and opposing).

**Gate (`v1.3.5`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **41 files / 364 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅. A follow-up doc-drift audit refreshed the in-code mount-footprint documentation (`outwardMountOverhang` JSDoc now names **both** Pass-2 consumers: the §2 `free`-wrapper fold and the §4 Dagre `setNode` extent reserve) and corrected the §4 `free`-container comment and test header (Dagre derives a compound cluster's footprint from its child nodes, so the declared cluster size is nominal for layout — verified by forcing a `999×999` cluster size with zero geometry change) after confirming all **5** skill doc headers stay `v1.3.5`, the vendored `packages/opencode-plugin/skills/universal-diagram/` docs are byte-identical to canonical, and the **12** goldens + **19** recipes remain `warnings: []` (no external user-facing docs change — the `§5` mount-footprint sweep covers `free`-container wrapping, same-edge multi-mount span, and Dagre outward-overhang padding). The `§5` diagnostics/docs sweep and the `v1.3.6` version bump remain pending.

- **`solveTopologicalField` (`pass2-fields.ts`):** For every Dagre node (`!nonFreeContainedRegionIds && !mountedEntityIds`, plus `freeGroupIds` via `extraGroupPad` / per-cluster overhang), compute outward overhang per side `(outLeft, outRight, outTop, outBottom)` from `MountConstraint`s targeting that node.
- Pass `width: dagreW + outLeft + outRight`, `height: measured.height + outTop + outBottom` to `g.setNode(...)`, and when initializing `regionBounds` from `dagreNode`, shift by `(outLeft - outRight) / 2` on `x` and `(outTop - outBottom) / 2` on `y` so the node body stays positioned with full outward overhang clearance inside its `ranksep`/`nodesep` gap (`>= 48px` between opposing ports).
- Handle `free` containers whose border carries outward mounts so `nodesep`/`ranksep` / cluster-to-external-node edges also preserve `>= 48px` clearance (`TemplateEngine.store_out → TemplateDB` and `ApiGateway.out → AuthService`).
- **Tests (`mount-footprint-layout.test.ts`):** Finding 6 `TB` labeled port (`path_rel_store >= 48px`, `SHORT_SEGMENT`-free) and `LR` bare `12×12` port (`path_rel_call >= 48px`, `SHORT_SEGMENT`-free), plus dual opposing ports (`bottom` + `top`), deterministic re-solves.

#### 5. Diagnostic Policy, Docs Sync & `v1.3.6` Release (`skills/universal-diagram/`, `docs/architecture-note.md`, `packages/opencode-plugin/`) [Session 5] | status: DONE

**Commit:** `fc5eef2` (implementation + docs sync + `v1.3.6` release)

**Delivered (diagnostics):** added `detectMountedPortGlyphOverlaps` (`packages/solver/diagnostics.ts`, exported via `@udsg/solver` and wired into `detectPostLayoutWarnings`): a mounted port's contained label `Glyph` overlapping a **non-descendant** contained/anchored label `Glyph` of its host `Region` now raises `LABEL_OVERLAP` — converting the previously-**silent** Finding 6A footprint regression into a detected one (the existing detector only inspected Path-anchored labels). Scoped exactly as planned (port contained glyphs vs. host contained/anchored glyphs, excluding glyphs the port owns); it is **non-redundant** (neither `REGION_OVERLAP`, which exempts the mount straddle, nor the anchored-label `LABEL_OVERLAP` path covers glyph-vs-glyph host/port collisions).

**Probe (`/tmp/opencode/m22-s5-probe.mjs`, read-only, against built `v1.3.6` `packages/*/dist/`):** the real `detectMountedPortGlyphOverlaps` returns **0** hits across all **12** committed goldens and all **19** skill recipes (**5** mounts total: `class-model` 1, Recipe 10 3, Recipe 13 1) — every scene stays `warnings: []`. The check **is** clean and adds value (it fires on a forced overlap: dragging `glyph_node_notifier` onto `glyph_port_notifier_events_out` yields `LABEL_OVERLAP`), so it was **included** with the `AGENTS.md` §4 `LABEL_OVERLAP` doc sync (the code itself is unchanged, so both `skill-recipes.test.ts` allowlists stay as-is; a new doc-assertion test locks the mounted-port semantics).

**Delivered (docs sync):** `docs/architecture-note.md` §6 — Pass 1 now documents the same-edge multi-mount span floor (`minMountWidth` / `minMountHeight`), Pass 2 documents the `free`-container per-edge expansion + Dagre outward-overhang extent padding + center compensation, and §7 `LABEL_OVERLAP` names the mounted-port/host-glyph case. `skills/universal-diagram/references/udsg-spec.md` §9 `mount` gains *Same-edge span floor* and *Outward footprint & Dagre spacing* bullets (and the *Host header hygiene* bullet names the new `LABEL_OVERLAP`); §5's `LABEL_OVERLAP` row names the mounted-port case. `SKILL.md` Invariant 8 + the *Border-mounted ports & tabs* bullet updated. All **5** skill doc headers bumped `v1.3.5` → `v1.3.6`; the vendored `packages/opencode-plugin/skills/universal-diagram/` copies are byte-identical to canonical.

**Delivered (release bump `1.3.5` → `1.3.6`):** root `package.json`, `package-lock.json` (**workspace entries only** — root + `packages[""]` + the 8 workspace packages; no dependency entries touched), all **8** `packages/*/package.json` (incl. `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), the `skill-recipes.test.ts` version-header assertion, and both `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` assertions (`pluginPkg.version` + `cliVersion`). `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` re-bundled `packages/opencode-plugin/` (`dist/mcp-server.js`, `dist/cli.js`, `fonts/`, `skills/universal-diagram/` at `v1.3.6`).

**Tests:** `packages/solver/__tests__/mount-footprint-layout.test.ts` +3 tests (clean solves emit no mounted-port `LABEL_OVERLAP`; a forced host-glyph/port-glyph overlap fires it; determinism + no-mount short-circuit); `packages/renderer/__tests__/skill-recipes.test.ts` +1 doc-assertion test.

**Gate (`v1.3.6`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **41 files / 368 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (`git status examples/` clean — all **12** goldens byte-identical).

**Doc-drift audit (`1266572`):** refreshed the comments/docs invalidated by §5 — `detectPostLayoutWarnings`' JSDoc now notes it also emits the mounted-port/host-glyph `LABEL_OVERLAP` (not only Pass-4 anchored-label collisions); the `mount-footprint-layout.test.ts` §1 header's "the detector only checks Path-anchored labels" is now past-tense (noting §5 added the scoped check); `docs/architecture-note.md` §7 drops the plan-internal "Finding 6A" label from the durable spec wording; and `references/udsg-recipes.md` §8's `mount` description now covers the same-edge span floor and the outward/Dagre spacing (it was §1 inward-only). Full gate re-ran green (`41/368`, `1/21`, `1/12`; all 12 goldens byte-identical; vendored `packages/opencode-plugin/skills/universal-diagram/` byte-identical to canonical).

**Acceptance:** (a) a labeled mounted port's footprint never overlaps an interior `part`, a sibling port on the same edge (`REGION_OVERLAP`-free), or its host's header glyphs (`class`/`component`/`node`/`part` hosts); (b) outward port straddling in Dagre preserves `>= 48px` clearance (`SHORT_SEGMENT`-free on Finding 6 `TB` labeled and `LR` bare ports); (c) determinism preserved (`JSON.stringify` / `Buffer.compare`) and all **12 committed goldens** remain strictly byte-identical; full gate green; marked `DONE` with commit hash and exact counts.

### Post-Completion Defect Capture — `uml-activity` `path_delivered_to_done` Off-Center Entry (M21 regression; ships in `v1.3.6`) | status: DONE

**Commit:** `afa9a25` (solver fix + tests + docs + `uml-activity` regeneration)

> **Captured after M22 `DONE`.** `v1.3.6` also absorbs uncaptured visual defects introduced by earlier versions; this one originates in **Milestone-21**, so no M22 session owned it and clause (c) above (byte-identical goldens) is scoped to the `§1`–`§5` work only — this carried-over fix is an explicit, user-approved golden-regeneration exception. The version stays `v1.3.6` (no bump).

**Finding (read-only audit, against built `v1.3.6`):**
- **Last commit touching `examples/uml-activity.*`:** `daa6257` (M21 §7 golden reconciliation, `v1.3.5`) — it regenerated only the derived `.svg` / `.png`; the `.udsg.json` sidecar is unchanged since M19 (`3279e3f`).
- **The circle never moved:** `reg_final_done` is `cx=168.37`, `cy=977`, `r=11` in M19, M21 and M22 (top vertex `(168.37, 966)`).
- **The connector drifted:** M21's Pass-4 face-overlap straight-lane alignment (`§3`/`§4`) re-routed `path_delivered_to_done` from a 2-bend elbow ending at the circle's top vertex — `M 203.37 892.8 L 203.37 929.4 L 168.37 929.4 L 168.37 966` — to a 0-bend straight vertical at `x = 177.37` — `M 177.37 885.04 L 177.37 970.71` — which enters the circle's **upper-right, `9px` right of center**. (Its sibling `path_delivered_to_aborted` kept its 1-bend elbow and still lands on its circle's top vertex.)
- **Root cause (`packages/solver/pass4-routing.ts`, vertical straight-lane branch ~L3159–3273):** both endpoints are pointed shapes (`diamond` bottom tip + `circle` top tangent), so `startIsPointed === endIsPointed` and the "keep the pointed vertex" guardrail (which requires exactly one pointed side) is skipped; the fallback `preferredX = midpoint(203.37, 168.37) = 185.87` is then clamped into the two shapes' `2px`-inset bbox overlap `[159.37, 177.37]` → `177.37` (the circle's right-edge inset). The `docs/architecture-note.md` §6 wording "the midpoint is kept when two pointed shapes meet" therefore does not hold once the midpoint is clamped.
- **Known-but-unnoticed:** M21 §7's own record (this file, L2249) lists `path_delivered_to_done` as an intentional `2 → 0` bend change, so the route change was accepted — but the resulting off-center entry slipped past its visual inspection.

**Delivered (`afa9a25`):**
- `packages/solver/pass4-routing.ts` — in the non-`polar` face-overlap straight-lane alignment (both axes), when **both** endpoints present a pointed cardinal face and neither endpoint is `t`-fixed and no Pass-2 axial lock applies, the lane now aims at a cardinal tip — the target (`end`) tip when it lies inside the faces' overlap, else the source (`start`) tip — using the `Region` **center** (the pointed shape's true cardinal point), *not* the pre-projected `startPt` / `endPt`. (Mid-implementation the endpoints were used first and mis-fired on `uml-usecase`, whose `startPt` is pre-projected off-center; the `Region` center is the correct tip.) The single-pointed/flat-face guardrail and explicit-`port` / `axial`-lock precedence are unchanged.
- `packages/solver/__tests__/face-overlap-lanes.test.ts` — +**4** canonical tests (§5): diamond→circle with only the target tip in the overlap → the lane enters the circle's top vertex (`0` bends); twin diamonds with neither tip in the overlap → the lane stays inside the overlap (no out-of-overlap snap); diamond→rectangle single-pointed guardrail still keeps the diamond tip; byte-identical re-solves.
- Regenerated + visually inspected `examples/uml-activity.*`: `path_delivered_to_done` now `M 168.37 882.36 L 168.37 966` (enters `reg_final_done`'s top vertex, `0` bends) and its `[yes]` label moved with it — the **only** golden change; the `.udsg.json` sidecars are unchanged; the other **11** goldens are byte-identical; all **19** recipes stay `warnings: []`.
- Docs synced: `docs/architecture-note.md` §6 (two pointed shapes aim at a cardinal tip), `references/udsg-spec.md` (face-overlap straight-lane tip aiming), `SKILL.md` (*Solver gotchas*), plus a `skill-recipes.test.ts` doc assertion. Version stays `v1.3.6` (no bump).

**Gate (`v1.3.6`, only `uml-activity` regenerated):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **41 files / 372 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (`git status examples/` shows only `uml-activity.{svg,png}` — the other 11 goldens byte-identical; vendored `packages/opencode-plugin/skills/universal-diagram/` byte-identical to canonical).

**Acceptance (met):** (a) `path_delivered_to_done` now enters `reg_final_done` at its top vertex `(168.37, 966)` (`0` bends, `warnings: []`); (b) the single-pointed/flat guardrail cases (`class-model`, `uml-state`) keep their exact routes (both byte-identical); (c) byte-deterministic re-solves and the full gate is green with the regenerated `uml-activity` visually inspected; (d) recorded with commit hash `afa9a25` and exact counts.

---

## Milestone-23 — `v1.3.7` Alignment-Aware Topological Positioning (Layout-Level Bend Minimization) | status: DONE

**Commit:** `7b7c8b3` (Plan refinement) · `789e890` (Session 1: `§1`) · `1f9d86c` (Session 2: `§2`) · `0dcb36e` (Session 2 doc-drift audit) · `ec36bc5` (Session 3: `§3`) · `cf40cb0` (Session 3 doc-drift audit) · `66a2ae3` (Session 4: `§4`) · `27c4f81` (Session 4 doc-drift audit) · `fc3fba4` (Session 5: `§5` + `v1.3.7` release)

**Origin:** `##### Session 3 Insight` & `##### Session 4 Insight` under Milestone-18, plus the M21/M22 boundary (`M21 Confirmed Decision #1`): M21 (`pass4-routing.ts`) never moves nodes, and M22 (`v1.3.6`) handles `MountConstraint` footprint reservations without changing node alignment. Eliminating residual layout-induced disconnections and honoring declarative alignment in `topological` diagrams requires **Pass-2 positioning** (`solveTopologicalField`).

**Why:**
1. **`AlignConstraint` is currently a silent no-op in `topological` fields:** `evaluateFieldAlignments` (`packages/solver/pass2-fields.ts:577`) runs in `solveTrackField` (`:2326`) and `solveCartesianField` (`:2567`), but **not** in `solveTopologicalField` (`:1074`). Agents following `SKILL.md` Invariant 7/9 (`patch_diagram` with `AlignConstraint`) get zero effect in `flowchart`/`structure`/`usecase`/`activity`/`state`/`communication`. Moreover, `patch-engine.ts:492` (`case "align"`) validates `entId in regions` without verifying that aligned regions share a `fieldId`.
2. **Post-Dagre `1 ↔ 1` chains can still decouple onto disjoint faces:** Even though Dagre's Brandes–Köpf pass aligns most simple `1 ↔ 1` pairs, M22's asymmetric `(outLeft - outRight) / 2` body compensation (`solveTopologicalField:1515`), `free` container expansions, or multi-branch skews can still leave a `1 ↔ 1` pair with disjoint cross-axis intervals (`crossOverlap <= 0`), forcing Pass 4 into `1–2` bend Z-routes.

**Scope:** `packages/solver/pass2-fields.ts` (`solveTopologicalField` `AlignConstraint` support + guarded disjoint-face `1 ↔ 1` cross-rank straightening), `packages/compiler/patch-engine.ts` (same-`fieldId` `AlignConstraint` validation), `packages/solver/__tests__/`, `packages/compiler/__tests__/`, `skills/universal-diagram/` (`references/udsg-spec.md` + `v1.3.7` headers across all 5 docs), `docs/architecture-note.md` §6, `examples/` (only if explicitly approved after probe), `packages/opencode-plugin/`, workspace manifests + `package-lock.json`, and `PLAN.md`. *(Strictly solver + integrity — **zero compiler macro edits**.)*

### Confirmed Decisions (agreed in review — do not re-litigate)

1. **Explicit `AlignConstraint` in `topological` fields = authoritative snap:** Match `track` / `cartesian` semantics — always snap `entityIds[1..n]` to `entityIds[0]` (honoring `intervalLockedAxes`, skipping `nonFreeContainedRegionIds` / `mountedEntityIds`), recursively translating contained children/nested wrappers when a `freeGroupId` wrapper moves, and letting `REGION_OVERLAP` warn naturally if a user/agent forces an overlapping placement (never silently drop an explicit `AlignConstraint`).
2. **Automatic `1 ↔ 1` straightening = disjoint-face auto:** Post-Dagre cross-rank straightening triggers **only** on eligible `1 ↔ 1` cross-rank edges whose attachment faces are **disjoint** (`crossOverlap <= 0`, forcing `> 0` bends in Pass 4), and only when shifting keeps `>= nodesep` clearance (including M22 `outwardMountOverhang` + `enclose` tabs) and respects `free`-container boundaries. Already-overlapping faces (`bends === 0`) stay untouched.
3. **Perpendicular `fromPort` side branches = keep 1-bend L-route:** Never auto-align rank-axis rows (`axis: "y"` in `TB`) for perpendicular port locks (`examples/class-model.*` `OAuthClient[right] -> Authenticator`, `uml-activity` `check[right] -> backorder`, `uml-state` `check[right] -> resume`); those `1`-bend L-routes are idiomatic branching unless an explicit `AlignConstraint` requests row alignment.
4. **Macro scope = solver-only:** No `packages/compiler/macros/` edits in M23.
5. **Golden policy (pre-M24 freeze) = allow scoped visual updates:** The `v1.3.6` probe confirms **0** disjoint `1 ↔ 1` chains across all 12 goldens, so all 12 are expected to stay byte-identical under Decisions 2 & 3; however, if a probe uncovers a justified layout improvement before M24 freezes the reference corpus, visually-inspected `.svg`/`.png` regeneration of explicitly scoped fixtures is permitted.

### Pre-Verified Findings (probed via `/tmp/opencode/m23-probe*.mjs` against built `v1.3.6` packages; executor re-confirms before editing)

1. **12-Golden `v1.3.6` baseline (`disjoint1to1 = 0` across all 12):**
   - Five goldens use `mode: "topological"` (`class-model` 1 field / 1 bend, `uml-activity` 1 field / 3 bends, `uml-communication` 1 field / 2-bend self-loop, `uml-state` 2 fields / 3 bends, `uml-usecase` 1 field / 4 bends); the other seven use `track` or `polar`.
   - Zero goldens contain `AlignConstraint`s (`aligns = 0`) and zero goldens have a disjoint-face `1 ↔ 1` edge (`disjoint1to1 = 0`). Every residual `1`-bend topological edge is a `1 → N` fork, `N → 1` merge, or perpendicular `fromPort: "right"` branch.
2. **Finding A — `AlignConstraint` silent no-op in `topological`:** `reg_a -> {reg_b, reg_c}` (`120×50` each) with `AlignConstraint { entityIds: ["reg_a", "reg_b"], axis: "x", mode: "center" }` solves `reg_a.centerX = 176` vs. `reg_b.centerX = 260` (`84px` offset ignored; `warnings: []`).
3. **Finding A2 — `patch-engine.ts` allows cross-`fieldId` `AlignConstraint`:** `applySceneGraphPatch` currently accepts an `AlignConstraint` referencing regions in `field_root` and a nested `field_sub` without raising `ReferentialIntegrityError` (unlike `MountConstraint` which enforces same-`fieldId`).
4. **Finding B — Disjoint-face `1 ↔ 1` chain from M22 asymmetric mount compensation:** A `1 ↔ 1` pair `u -> v` (`60×48` bodies) with opposing wide mounted ports (`left` `160×24` at `dx: -40` on `u`, `right` `160×24` at `dx: +40` on `v`) solves with `u = [152..240]` and `v = [32..120]` (`-32px` gap, `bends = 1`) because Dagre aligns the inflated centers (`x = 136`) and `(outLeft - outRight) / 2` shifts `u` right and `v` left. Without `offset`, opposing `>= 160×24` ports on compact `space.xxl`-padded `48×48` nodes exhibit the same separation.

### Execution Split (5 Atomic Sessions — Stop Conditions for Executor Agents)

Implement Milestone-23 across **five self-contained, single-mechanism sessions** (pick up the first session whose sections are still `status: TODO`). Sessions 1–4 leave all versions at `v1.3.6` with zero `examples/` golden edits; Session 5 reconciles goldens, syncs docs, and ships `v1.3.7`:

1. **Session 1 — Same-`fieldId` `AlignConstraint` Integrity (`§1`):**
   - **Goal:** Enforce same-`fieldId` consistency on `AlignConstraint` in `packages/compiler/patch-engine.ts` (`case "align"`), plus positive/negative unit tests in `packages/compiler/__tests__/patch-engine.test.ts`.
   - **Stop here:** Do NOT modify `packages/solver/` (`§2`–`§4`), `examples/`, docs, or version (`§5`). Keep all versions at `v1.3.6`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical), mark `§1` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
2. **Session 2 — Leaf `AlignConstraint` in `solveTopologicalField` (`§2` — Pass A):**
   - **Goal:** Wire authoritative `AlignConstraint` evaluation into `solveTopologicalField` (`packages/solver/pass2-fields.ts`) **before** `wrapFreeGroupContainers` for non-`freeGroupId` targets (skipping `freeGroupIds`, `nonFreeContainedRegionIds`, `mountedEntityIds`, and regions outside `field.id`; honoring `intervalLockedAxes`), so leaf nodes, `MountConstraint` hosts, and children inside `free` containers snap cleanly before wrapper/mount/enclose passes, plus unit tests in `packages/solver/__tests__/topological-alignment.test.ts`.
   - **Stop here:** Do NOT implement `freeGroupId` wrapper translation (`§3`), automatic `1 ↔ 1` chain straightening (`§4`), golden regeneration, docs, or `v1.3.7` (`§5`). Keep all versions at `v1.3.6`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical), mark `§2` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
3. **Session 3 — `free`-Container Wrapper `AlignConstraint` & Recursive Translation (`§3` — Pass B):**
   - **Goal:** Evaluate `AlignConstraint`s touching `freeGroupIds` **after** `wrapFreeGroupContainers` and **before** `evaluateFieldMounts` / `evaluateFieldEncloses` in `solveTopologicalField` (`packages/solver/pass2-fields.ts`), recursively translating contained child `Region`s, nested `free` wrappers, and contained `Glyph`s in `field.id` by `(dx, dy)` (respecting `intervalLockedAxes`), plus unit tests in `packages/solver/__tests__/topological-alignment.test.ts`.
   - **Stop here:** Do NOT implement automatic `1 ↔ 1` chain straightening (`§4`), golden regeneration, docs, or `v1.3.7` (`§5`). Keep all versions at `v1.3.6`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical), mark `§3` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
4. **Session 4 — Guarded Disjoint-Face `1 ↔ 1` Cross-Rank Straightening (`§4`):**
   - **Goal:** Implement `straightenTopologicalChains` in `solveTopologicalField` Pass A (`packages/solver/pass2-fields.ts`) for eligible disjoint-face `1 ↔ 1` cross-rank edges, guarded by M22 `outwardMountOverhang`-inclusive peer clearance (`>= baseNodeSep`) and `free`-container boundaries, plus canonical solver tests in `packages/solver/__tests__/topological-alignment.test.ts`.
   - **Stop here:** Do NOT regenerate `examples/`, edit `skills/universal-diagram/` / `docs/architecture-note.md`, or bump to `v1.3.7` (`§5`). Keep all versions at `v1.3.6`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (12-golden parity or log any scoped diff for `§5`), mark `§4` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.
5. **Session 5 — Golden Reconciliation, Docs Sync & `v1.3.7` Release (`§5`):**
   - **Goal:** Re-verify all **12** goldens (keeping all 12 byte-identical, or regenerating + visually inspecting PNGs only for any explicitly approved diff); sync `skills/universal-diagram/references/udsg-spec.md` (§4.B.7 `AlignConstraint`) and `docs/architecture-note.md` (§6 item 2 Pass 2); bump all **5** skill doc headers + all `AGENTS.md` §4 release touchpoints `1.3.6` → `1.3.7`; rebuild `packages/opencode-plugin/`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens green), mark `§5` and Milestone-23 `status: DONE` with commit hash(es) and exact gate counts.

### Implementation Plan

#### 1. Same-`fieldId` `AlignConstraint` Integrity (`packages/compiler/patch-engine.ts`, `packages/compiler/__tests__/patch-engine.test.ts`) [Session 1] | status: DONE

**Commit:** `789e890` (implementation + tests)

**Probe:** `/tmp/opencode/m23-probe-align-fieldid.mjs` (read-only, against built `v1.3.6` `packages/*/dist/`) re-confirms **Finding A2** — `applySceneGraphPatch` accepts an `AlignConstraint` referencing `reg_a` in `field_root` and `reg_b` in a nested `field_sub` (`validateReferentialIntegrity(...).valid === true`), whereas the contrast `MountConstraint` already rejects the same cross-`fieldId` pairing with `ReferentialIntegrityError`.

**Delivered:** `case "align"` in `assertReferentialIntegrity` (`packages/compiler/patch-engine.ts`) now derives `expectedFieldId = regions[constraint.entityIds[0]]?.fieldId` and emits an actionable `ReferentialIntegrityError` (`location: "${loc}/entityIds/${entIdx}"`) for any subsequent `entityIds[i]` whose `fieldId !== expectedFieldId`, mirroring the `MountConstraint` fieldId check. A dangling anchor (`entityIds[0]` not in `entities.regions`) leaves `expectedFieldId` undefined so the existing dangling/non-Region diagnostics carry the constraint alone. No solver, macro, golden, docs, or version changes (all versions stay `v1.3.6`).

**Tests (`packages/compiler/__tests__/patch-engine.test.ts`, +1 test, 11 total in the `patch-engine` suite):** same-`fieldId` `AlignConstraint` accepted in a `topological` field and inside a nested `Field`; cross-`fieldId` `AlignConstraint` throws `ReferentialIntegrityError` (reproducing Finding A2 pre-fix); a direct-validator assertion of the exact `location` (`/operators/constraints/0/entityIds/1`) and the fieldId-mismatch `reason`.

**Gate (`v1.3.6`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **41 files / 373 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (`git status examples/` clean — all **12** goldens byte-identical).

- **Same-`fieldId` check (`packages/compiler/patch-engine.ts` `case "align"`):** Mirror `MountConstraint` field validation — derive `expectedFieldId = regions[constraint.entityIds[0]]?.fieldId` and emit an actionable `ReferentialIntegrityError` (`location: "${loc}/entityIds/${entIdx}"`, `reason: ...`) for any subsequent `entityIds[i]` in `regions` whose `fieldId !== expectedFieldId`.
- **Tests (`packages/compiler/__tests__/patch-engine.test.ts`):** Extend the `AlignConstraint` test block (or add a dedicated test) verifying same-`fieldId` `AlignConstraint`s in `topological` and nested `Field`s pass, while cross-`fieldId` `AlignConstraint`s throw `ReferentialIntegrityError` (reproducing Finding A2 pre-fix).

#### 2. Leaf `AlignConstraint` in `solveTopologicalField` (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/topological-alignment.test.ts`) [Session 2] | status: DONE

**Commit:** `1f9d86c` (implementation + tests)

**Probe:** `/tmp/opencode/m23-s2-probe.mjs` (read-only, against built `v1.3.6` `packages/*/dist/`) re-confirms **Finding A** — `reg_a -> {reg_b, reg_c}` (`120×50` each) with `AlignConstraint { entityIds: ["reg_a","reg_b"], axis: "x", mode: "center" }` in a `topological` `TB` field solves `reg_a.centerX = 176` vs. `reg_b.centerX = 260` (**84px** offset silently ignored, `warnings: []`). The contrast paths already honor it: the same scene in a `cartesian` field aligns (`Δ = 0px`) and in a `track` field aligns (`Δ = 0px`) — both surfacing `REGION_OVERLAP` from the authoritative snap.

**Delivered:** `solveTopologicalField` now collects `fieldRegionIdSet` (`new Set(fieldRegions.map(r => r.id))`) and partitions field `AlignConstraint`s (`entityIds` resolving within `field.id`), then runs `evaluateFieldAlignments` **after** `evaluateFieldIntervals` & `evaluateFieldOffsets` and **before** `wrapFreeGroupContainers`, with `skipRegionIds = new Set([...nonFreeContainedRegionIds, ...mountedEntityIds, ...freeGroupIds, ...outOfFieldIds])`. Pass A handles only aligns whose entities contain **no** `freeGroupId` (wrapper translation deferred to `§3` Pass B), honors `intervalLockedAxes`, and lets `wrapFreeGroupContainers` / `evaluateFieldMounts` / `evaluateFieldEncloses` adapt wrappers, ports, and tabs afterward. No domain/ID-matching hacks; solver stays pure, synchronous, and byte-deterministic (no input mutation). No macro, `patch-engine.ts`, golden, docs, or version changes (all versions stay `v1.3.6`).

**Tests (`packages/solver/__tests__/topological-alignment.test.ts`, new file, 12 tests):** Finding A `reg_a -> {reg_b, reg_c}` across `topological` `TB`/`LR` × `center`/`start`/`end` (asserts the mode-specific snap and that `reg_b` genuinely moved vs. the no-align solve); authoritative snap surfaces `REGION_OVERLAP` when `reg_b` collapses onto `reg_c`; `MountConstraint` host alignment (mounted ports stay on their aligned host's edge, `SHORT_SEGMENT`-free, `warnings: []`); child inside a `free` `zone.boundary` container re-wraps cleanly (`REGION_OVERLAP`-free, wrapper left edge shifts); `intervalLockedAxes` guard (interval-derived `bar` x-span unchanged); `nonFreeContainedRegionIds` guard (contained children not movable); byte-identical determinism across re-solves.

**Gate (`v1.3.6`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **42 files / 385 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (`git status examples/` clean — all **12** goldens byte-identical).

**Drift audit (post-§2, commit `0dcb36e`):** Verified versions (all `v1.3.6`), macro & `LayoutWarningCode` enumerations, `udsg.schema.json`, MCP/CLI surfaces, `.claude-plugin/plugin.json`, `opencode.json`, `README.md`, and the `examples/` goldens are all consistent with the built `dist/`; the plugin bundle re-builds byte-identically. Refreshed two stale `pass2-fields.ts` docstrings (`evaluateFieldAlignments` + the Pass-2 entry summary) that under-described `topological` `AlignConstraint` support. The `§5`-scoped doc sync (`skills/universal-diagram/references/udsg-spec.md` §4.B.7, `docs/architecture-note.md` §6 item 2, and the `v1.3.7` headers) remains intentionally deferred to Session 5.

- **Pass A `AlignConstraint` evaluation (`solveTopologicalField` — after `evaluateFieldIntervals` & `evaluateFieldOffsets`, before `wrapFreeGroupContainers`):**
  - Collect `fieldRegionIdSet` (`new Set(fieldRegions.map(r => r.id))`) and partition field `AlignConstraint`s (`entityIds` resolving within `field.id`):
    - Pass A handles `AlignConstraint`s whose resolved movable entities contain **no** `freeGroupIds` (leaving `freeGroupId` wrappers for `§3` Pass B).
    - Pass `skipRegionIds = new Set([...nonFreeContainedRegionIds, ...mountedEntityIds, ...freeGroupIds, ...outOfFieldIds])` into `evaluateFieldAlignments` so leaf nodes, `bridgeNodeInfo` bars (when not interval-locked), and children inside `free` containers snap authoritatively to `entityIds[0]` (honoring `intervalLockedAxes`), while `wrapFreeGroupContainers`, `evaluateFieldMounts`, and `evaluateFieldEncloses` afterward adapt wrappers, ports, and tabs automatically.
- **Tests (`packages/solver/__tests__/topological-alignment.test.ts`):**
  - Finding A (`reg_a -> {reg_b, reg_c}` with `AlignConstraint` on `["reg_a", "reg_b"]`) in `topological` `TB` and `LR` modes across `"center"`, `"start"`, and `"end"` modes.
  - `MountConstraint` host alignment: mounted port tracks the aligned host (`SHORT_SEGMENT`-free, `warnings: []`).
  - Child inside a `free` container (`zone.boundary` / `package`): aligning the child updates the `wrapFreeGroupContainers` wrapper bounds cleanly (`REGION_OVERLAP`-free).
  - Authoritative snap (overlapping placement still snaps and surfaces `REGION_OVERLAP`) + `intervalLockedAxes` + `nonFreeContainedRegionIds` guards + byte-identical determinism.

#### 3. `free`-Container Wrapper `AlignConstraint` & Recursive Translation (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/topological-alignment.test.ts`) [Session 3] | status: DONE

**Commit:** `ec36bc5` (implementation + tests)

**Probe:** `/tmp/opencode/m23-s3-probe.mjs` + `/tmp/opencode/m23-s3-probe3.mjs` (read-only, against built `v1.3.6` `packages/*/dist/`) confirm the `freeGroupId` wrapper align was a **silent no-op pre-§3** (Pass A explicitly filtered `freeGroupIds` out of `passAAligns` and added them to `skipRegionIds`):
- Two `free` wrappers (TB, `x` center): `pkg_a.centerX = 216` vs. `pkg_b.centerX = 128` (**88px** ignored, `warnings: []`).
- Nested `free` container + child `MountConstraint` port (TB, `x` center): `pkg_a.centerX = 225` vs. `pkg_b.centerX = 131` (**94px** ignored).
- Mixed `[leaf, pkg]`: `pkg.centerX = 304` vs. `leaf.centerX = 92` (**212px**; wrapper unmoved).
- Mixed `[pkg, leaf]`: `leaf.centerX = 92` vs. `pkg.centerX = 304` (**212px**; leaf unmoved).

Post-§3 (same probes): wrappers snap (`pkg_a.centerX == pkg_b.centerX`; LR `y` case `centerY == centerY`), and the moved wrapper's whole subtree — nested `free` wrapper `inner_b`, its child `ib1`, the direct child `b1`, and the child-mounted `port_b1` — shifts by the **same** `(dx, dy)` (`94px` TB `x`; `32px` LR `y`), `warnings: []`; mixed `[leaf, pkg]`/`[pkg, leaf]` both align (`warnings: []`).

**Delivered:** `solveTopologicalField` now evaluates **Pass B** — the remaining `fieldAligns` whose `entityIds` touch a `freeGroupId` — **after** `wrapFreeGroupContainers` and **before** `evaluateFieldMounts` / `evaluateFieldEncloses`. It snapshots each wrapper's pre-align `(x, y)`, runs `evaluateFieldAlignments(passBAligns, regionBounds, intervalLockedAxes, passBSkipIds)` with `passBSkipIds = {…nonFreeContainedRegionIds, …mountedEntityIds, …outOfFieldIds}` (freeGroupIds **not** skipped), then for every wrapper whose `(x, y)` changed recursively translates its contained `Region`/`Glyph` subtree by `(dx, dy)` (walking `ContainConstraint.childIds` over any parent in `field.id` across nested `free` wrappers, cycle-guarded). A nested wrapper that moved by its **own** align is skipped in the outer walk so its descendants are never double-shifted. Because `evaluateFieldMounts` / `evaluateFieldEncloses` (and later `positionContainedChildren` / `placeNestedFieldsTopDown`) run afterward, ports mounted on the wrapper or its translated children and `package` `EncloseConstraint` tabs follow automatically. Pure, synchronous, byte-deterministic, zero input mutation; no domain/ID-matching hacks. No macro, `patch-engine.ts`, golden, docs, or version changes (all versions stay `v1.3.6`).

**Tests (`packages/solver/__tests__/topological-alignment.test.ts`, +7 tests, 19 total in the file):** two `free` wrappers × `TB`/`x` and `LR`/`y` (wrapper + nested wrapper + nested child + direct child + child `MountConstraint` port all shift by the wrapper's delta, anchor untouched, `warnings: []`); mixed `[leaf, pkg]` (wrapper + descendants move) and `[pkg, leaf]` (only the leaf moves); `intervalLockedAxes` guard (interval-owned `x` on a `free` wrapper is never overwritten); `nonFreeContainedRegionIds` / `mountedEntityIds` still skipped in a mixed Pass-B align (contained child stays centered, port re-pins on its translated host); cycle-safe byte-identical determinism across repeated solves.

**Gate (`v1.3.6`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **42 files / 392 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (`git status examples/` clean — all **12** goldens byte-identical).

**Drift audit (post-§3, commit `cf40cb0`):** Verified versions (all `v1.3.6`), macro & `LayoutWarningCode` enumerations, `udsg.schema.json`, MCP/CLI surfaces, `.claude-plugin/plugin.json`, `opencode.json`, and the `examples/` goldens are all consistent with the built `dist/`; the plugin bundle re-builds byte-identically. Refreshed the stale `evaluateFieldAlignments` docstring (`packages/solver/pass2-fields.ts`) that still described a single invocation and omitted `skipRegionIds` and the Pass A + Pass B split. The `§5`-scoped doc sync (`skills/universal-diagram/references/udsg-spec.md` §4.B.7, `docs/architecture-note.md` §6 item 2, and the `v1.3.7` headers) remains intentionally deferred to Session 5.

- **Pass B `AlignConstraint` evaluation (`solveTopologicalField` — after `wrapFreeGroupContainers`, before `evaluateFieldMounts` & `evaluateFieldEncloses`):**
  - Evaluate any remaining field `AlignConstraint` touching a `freeGroupId` wrapper (now that `wrapFreeGroupContainers` has materialized true wrapper bounds).
  - Snapshot each `freeGroupId` member's pre-align `(x, y)`, run alignment (`skipRegionIds` excluding `nonFreeContainedRegionIds` and `mountedEntityIds`, honoring `intervalLockedAxes` and skipping `freeGroupIds` only if locked), and for any `freeGroupId` that moved by `(dx, dy)`, recursively translate all its contained child `Region`s (walking `ContainConstraint.childIds` across nested `free` wrappers) and contained `Glyph`s in `field.id` by `(dx, dy)` (cycle-guarded).
  - Because `evaluateFieldMounts` and `evaluateFieldEncloses` run immediately after Pass B, ports mounted on either the `free` wrapper or its translated children—and `package` `EncloseConstraint` tabs—automatically follow the shifted wrapper.
- **Tests (`packages/solver/__tests__/topological-alignment.test.ts`):**
  - Aligning two `free` `package` wrappers (`axis: "x"` and `axis: "y"`, including nested `free` containers and child `MountConstraint` ports): wrapper and all descendants translate rigidly (`REGION_OVERLAP`-free, `warnings: []`).
  - Mixed `AlignConstraint` anchoring a leaf `Region` to a `free` wrapper (and vice versa): both align cleanly, ports/tabs track, deterministic re-solves.

#### 4. Guarded Disjoint-Face `1 ↔ 1` Cross-Rank Straightening (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/topological-alignment.test.ts`) [Session 4] | status: DONE

**Commit:** `66a2ae3` (implementation + tests)

**Probe:** `/tmp/opencode/m23-s4-probe.mjs` (read-only, against built `v1.3.6` `packages/*/dist/`) re-confirms **Finding B** — a `1 ↔ 1` pair `u -> v` (`60×48` bodies) with opposing wide mounted ports (`left` `160×24` at `dx: -40` on `u`, `right` `160×24` at `dx: +40` on `v`) solves disjoint: `u = [152..240]`, `v = [32..120]` (`crossOverlap = -32px`, `bends = 1`, `warnings: []`) because Dagre aligns the inflated centers and `(outLeft − outRight)/2` shifts `u` right and `v` left. The **12-golden `v1.3.6` baseline** is `disjoint1to1 = 0` across all 12 fixtures; the five `topological` goldens record `class-model` 1 field / 1 bend, `uml-activity` 1 field / 3 bends, `uml-communication` 1 field / 2-bend self-loop, `uml-state` 2 fields / 3 bends, `uml-usecase` 1 field / 4 bends (matching the Pre-Verified Findings). Post-`§4`, the same Finding B scene straightens to `u = [152..240]`, `v = [152..240]` (`crossOverlap = 88px`, `bends = 0`, `warnings: []`), and all 12 goldens remain `disjoint1to1 = 0` with unchanged bend counts.

**Delivered:** `solveTopologicalField` now invokes `straightenTopologicalChains(...)` (`packages/solver/pass2-fields.ts`) **after** the Pass-A `AlignConstraint` snap and **before** `wrapFreeGroupContainers`. The helper defines `rankAxis` (`"x"` for `LR`/`RL`, `"y"` for `TB`/`BT`) and `crossAxis` (the perpendicular), builds an eligible `1 ↔ 1` edge set from `fieldPaths` (excluding self-loops, explicit non-`auto` `start.port`/`end.port` locks, explicit `start.t`/`end.t`, `waypoints`, and mounted-port-targeted edges; resolving endpoints through `mountParentOf`), computes per-endpoint out/in degrees over that set, and snaps each eligible target `v`'s center onto its source `u`'s center along `crossAxis` (bounded by `K = 4` deterministic ID-sorted passes so multi-hop `u -> v -> w` chains propagate). Eligibility requires both endpoints in `field.id`, top-level Dagre nodes (not `freeGroupIds` / `nonFreeContainedRegionIds` / `mountedEntityIds` / `bridgeNodeIds`), not `intervalLockedAxes`-locked on `crossAxis`, sharing the same `free` container parent (or both top-level), `v` unbound by an explicit `AlignConstraint` on `crossAxis`, strictly separated rank intervals (`<= 0`), and disjoint cross-axis intervals (`<= 0`). A shift is rejected unless `v`'s overhang-expanded footprint (`regionBounds[v]` + `outwardMountOverhang(v)`) keeps `>= baseNodeSep` (`48px`) cross-axis clearance from every same-rank peer expanded by its own `outwardMountOverhang(p)`. Pure, synchronous, byte-deterministic, zero input mutation; no domain/ID-matching hacks. No macro, `patch-engine.ts`, `diagnostics.ts`, golden, docs, or version changes (all versions stay `v1.3.6`).

**Tests (`packages/solver/__tests__/topological-alignment.test.ts`, +10 tests, 29 total in the file):** Finding B (`TB`/`LR`) straightens opposing asymmetric `MountConstraint` overhangs to overlapping centers and `bends === 0` (`warnings: []`); multi-hop `u -> v -> w` chain (adversarial id order) propagates over multiple passes (all three centers aligned, `0` bends); blocked-peer guard — a same-rank peer within `< baseNodeSep` rejects the shift (`REGION_OVERLAP`-free, `SHORT_SEGMENT`-free; control without the peer straightens); perpendicular `fromPort: "right"` side branch stays a `1`-bend L-route (Decision #3) while the auto control collapses to `0`; already-overlapping faces stay untouched (`bends === 0`); mounted-port-targeted edge never drags host cards; explicit `AlignConstraint`-locked target is never overridden; `free`-container cross-boundary edge stays untouched; byte-identical determinism across repeated solves.

**Gate (`v1.3.6`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **42 files / 402 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (`git status examples/` clean — all **12** goldens byte-identical, zero unexpected diffs).

**Drift audit (post-§4, commit `27c4f81`):** Verified versions (all `v1.3.6`), macro & `LayoutWarningCode` enumerations, `udsg.schema.json`, MCP/CLI surfaces, `.claude-plugin/plugin.json`, `opencode.json`, `README.md`, `AGENTS.md`, and the `examples/` goldens are all consistent with the built `dist/` (no `1.3.7` references anywhere; plugin bundle re-builds byte-identically). Refreshed three stale `packages/solver/pass2-fields.ts` docstrings that under-described `§4`: `outwardMountOverhang` said "Two Pass-2 consumers" though `straightenTopologicalChains` is now a third; the `straightenTopologicalChains` docstring described its port-lock filter as "perpendicular" though it excludes every non-`auto` port; and the Pass-2 entry summary omitted `topological` `AlignConstraint` + `§4` chain straightening. Comment-only; no behavior change. The `§5`-scoped doc sync (`skills/universal-diagram/references/udsg-spec.md` §4.B.7, `docs/architecture-note.md` §6 item 2, and the `v1.3.7` headers) remains intentionally deferred to Session 5.

- **Helper `straightenTopologicalChains(...)` invoked in Pass A (after `§2` `AlignConstraint`s, before `wrapFreeGroupContainers`):**
  - Define `rankAxis` (`"x"` for `LR`/`RL`, `"y"` for `TB`/`BT`) and `crossAxis` (`"x"` for `TB`/`BT`, `"y"` for `LR`/`RL`).
  - **Eligible edge filter (`outDeg(u) === 1 && inDeg(v) === 1`):**
    - Count degrees across `fieldPaths` excluding self-loops (`u === v`), so self-loops never inflate degree counts (zero domain/ID-matching hacks per `AGENTS.md` §1.3). Also exclude paths with explicit perpendicular/locked `start.port`/`end.port`, explicit `start.t`/`end.t`, or `waypoints?.length > 0`.
    - Require both resolved endpoints (`u`, `v` via `resolveDagreTarget`, skipping mounted-port-targeted edges where `u`/`v` is a `mountedEntityId` so `pu@0.9 -> pv@0.1` doesn't unexpectedly drag entire host cards) to live in `field.id`, not be `freeGroupIds`, `nonFreeContainedRegionIds`, `bridgeNodeInfo`, or `intervalLockedAxes`-locked on `crossAxis`, and **share the same `freeContainer` parent** (or both be top-level).
    - Require `u` and `v` to be separated along `rankAxis` (strictly distinct rank intervals: `boxOverlap(u, v, rankAxis) <= 0`) and **disjoint on `crossAxis`** (`boxOverlap(u, v, crossAxis) <= 0` — Decision #2).
    - Skip any edge with an explicit perpendicular `start.port` / `end.port` lock (Decision #3) or an explicit `AlignConstraint` already locking `v` on `crossAxis`.
  - **Shift & M22-inclusive clearance guard:**
    - Compute target shift aligning `v`'s center onto `u`'s center along `crossAxis` (bounded by `K = 4` deterministic passes over ID-sorted edges so multi-hop chains `u -> v -> w` propagate cleanly).
    - Check candidate `v` footprint — `regionBounds[v]` expanded by `outwardMountOverhang(v)` (`overhangByRegion`) — against every peer `p` in `fieldRegions` (excluding `nonFreeContainedRegionIds`, `mountedEntityIds`, `freeGroupIds`, and `v` itself) expanded by `outwardMountOverhang(p)`: if `p` overlaps `v`'s shifted `rankAxis` span (within `space.xs`), require `crossAxis` gap `>= baseNodeSep` (`48px`); reject the shift if any peer clearance fails.
- **Tests (`packages/solver/__tests__/topological-alignment.test.ts`):**
  - Finding B (opposing asymmetric `MountConstraint` overhangs decoupling `u -> v` into `1` bend): straightened to overlapping centers and `0` bends (`warnings: []`).
  - Blocked peer guard: when a same-rank peer (or its outward mounted port) sits within `< nodesep`, the shift is safely rejected (`REGION_OVERLAP`-free, `SHORT_SEGMENT`-free).
  - Perpendicular `fromPort: "right"` side branch (`Decision #3`): stays a `1`-bend L-route (not row-collapsed).
  - Already-overlapping faces (`bends === 0`) and `free`-container cross-boundary edges: remain untouched.
  - Determinism across repeated solves.

#### 5. Golden Reconciliation, Docs Sync & `v1.3.7` Release (`skills/universal-diagram/`, `docs/architecture-note.md`, `packages/opencode-plugin/`) [Session 5] | status: DONE

**Commit:** `fc3fba4` (docs sync + `v1.3.7` release)

**Delivered:** Re-verified all **12** goldens `12/12` byte-parity (`git status examples/` clean — **zero** diff; no regeneration and no PNG inspection required). Synced the `§5`-scoped docs: `skills/universal-diagram/references/udsg-spec.md` §4.B.7 (`AlignConstraint` now evaluates across `topological` / `track` / `cartesian` fields — authoritative `entityIds[0]` snap, Pass A before / Pass B after `wrapFreeGroupContainers` with recursive `free`-wrapper descendant translation, same-`fieldId` integrity requirement — plus the guarded disjoint-face `1 ↔ 1` cross-rank straightening); `docs/architecture-note.md` §6 item 2 (Pass 2 — `solveTopologicalField` post-Dagre `AlignConstraint` evaluation + `straightenTopologicalChains` with M22 `outwardMountOverhang`-inclusive `>= 48px` peer clearance and `K = 4` deterministic passes); `SKILL.md` Invariant 9 now notes `AlignConstraint` is authoritative in `topological` fields too (Invariant 7 was already mode-agnostic, so left unchanged). Bumped `1.3.6` → `1.3.7` across every `AGENTS.md` §4 touchpoint — root `package.json`, `package-lock.json` (root + `""` + the 8 `packages/*` workspace entries only; zero dependency/`"libc"` churn), all **8** `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (header-alignment test name + assertion), and both `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` assertions — and all **5** `skills/universal-diagram/` headers → `v1.3.7`. `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` re-bundled `packages/opencode-plugin/` (`dist/*` + `skills/universal-diagram/` mirrors synced at `v1.3.7`); no solver/compiler/renderer behavior changes, no new macros or `LayoutWarningCode`s.

**Gate (`v1.3.7`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **42 files / 402 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (`git status examples/` clean — all **12** goldens byte-identical).

- **Golden verification:** Run the 12-golden check; confirm expected `12/12` byte-parity (or regenerate + visually inspect PNGs only for any explicitly approved diff).
- **Docs sync (`AGENTS.md` §4):**
  - `skills/universal-diagram/references/udsg-spec.md` §4.B.7 (`AlignConstraint`): document that `AlignConstraint` now evaluates across `topological`, `track`, and `cartesian` fields (authoritative snap, recursive `free`-container descendant translation, same-`fieldId` requirement), plus guarded disjoint-face `1 ↔ 1` cross-rank straightening.
  - `docs/architecture-note.md` §6 item 2 (`Pass 2`): document `solveTopologicalField` post-Dagre `AlignConstraint` evaluation (Pass A before / Pass B after `wrapFreeGroupContainers`) and guarded disjoint-face `1 ↔ 1` cross-rank straightening.
  - Bump all **5** `skills/universal-diagram/` headers `v1.3.6` → `v1.3.7`.
- **Release bump (`1.3.6` → `1.3.7`) & re-bundle:**
  - Bump root `package.json`, `package-lock.json` (workspace entries only), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`).
  - Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens green), mark `§5` and Milestone-23 `status: DONE` with commit hash(es) and exact counts.

**Acceptance:** (a) explicit `AlignConstraint` works authoritatively and deterministically in `topological` fields (including `free` containers and `MountConstraint` hosts) with same-`fieldId` integrity validation; (b) eligible disjoint-face `1 ↔ 1` cross-rank pairs straighten cleanly to `0` bends (`warnings: []`) without breaking M22 outward mount overhangs, peer `nodesep` clearance, `free` containers, or perpendicular `fromPort` L-routes; (c) explicit `endpoint.port` hard-lock contract preserved; (d) byte-identical determinism across repeated runs, 12-golden policy reconciled, full gate green (`v1.3.7`), and marked `DONE`. **Shipped `v1.3.7`** — release commit `fc3fba4`; all **12** goldens byte-identical (`git status examples/` clean, zero diff), gate `npm test` **42 files / 402 tests** + `test:schema` **21** + `test:golden` **12**.

---

## Milestone-24 — `v1.3.8` External Usage Quality & Discoverability (Reproducible Optimal Use, Shipped Knowledge & Objective Measurement) | status: PLAN

> **Stub.** Reserved but intentionally thin — its exact scope, shipped references, and measurement rubric depend on the layout `## Milestone-23` produces (M23 may still move nodes/goldens, which would churn shipped reference images and any measured baseline). Extend against the built `v1.3.7` packages **after M23 lands** before implementing. **Framing:** this milestone treats *“correct and optimal use of the engine”* as a **first-class external contract**, not internal art. It owns the *external-facing quality surface* — the distributed skill artifact, the MCP/CLI contract, and an objective measurement harness — and does **not** change the 4-pass solver or any layout/routing pass. Its knowledge base is explicitly **open-ended**: today's known gaps are a *seed*, not the scope.

**Origin:** the 2026-12-13 external-usability review that followed the M21 §7 golden reconciliation and the `uml-usecase` fixture fix (`f71fe40`). That fix relied on three judgment calls — add `"toPort": "top"` to separate a `generalization` from a collinear `include`; add a `customer → express_checkout` association to stabilise the Dagre LR ranking; replace a semantically-invalid `browse → pay` generalization with a real is-a — **all reachable only because they were made from inside this repository.** Those three are one *instance* of a general gap, not its definition: the same class of tacit knowledge decides quality across *every* diagram family, and only a fraction of it is known today.

**Why (generic):** an out-of-repo user/agent is bounded by what the **shipped artifact** teaches plus what the **machine feedback** reports — and both under-specify “optimal”:
- **Knowledge gap.** The skill ships primitives, schemas, and `warnings[]` remedies, but not the *quality heuristics* (when/why to steer; how to recognise and resolve **non-warning** defects) or *modelling-validity* rules. Recipes show literal values without the rationale, so they do not transfer to novel diagrams.
- **Feedback gap.** `warnings[]` catches *correctness*, not *quality*: entire defect classes pass with `warnings: []`. `buildLayoutSummary` reports AABBs/ports/bends only.
- **Reference gap.** `packages/opencode-plugin/build.mjs` ships only `skills/universal-diagram/` + `fonts/`; the `examples/` goldens, canonical test scenes, and every `PLAN.md` finding stay in-repo, so no “what good looks like” corpus reaches users.
- **No measurement.** There is currently no way to score whether an external agent reproduces the internal quality bar, or to *discover* the next improvement — so the gap is neither visible nor systematically closeable.

The `uml-usecase`/`toPort` episode appears below only as **illustrative evidence** that the gap is real and reaches even a first-party, sourced fixture.

**Scope (candidate):** the external-facing quality surface — `skills/universal-diagram/` (a **generic, extensible** quality/usage knowledge base — *not* a single-topic playbook — plus `SKILL.md` checklist hooks, rationale annotations, and headers), `packages/opencode-plugin/build.mjs` + a shipped reference corpus, an **objective, harness-agnostic, non-gating** measurement harness (rubric + methodology), `examples/` (only if new reference fixtures are authored), and `PLAN.md`. **Deferred to `M25`:** objective quality *telemetry* in `buildLayoutSummary` / `diagnostics.ts` (collinear pass-through, near-parallel bundles, arrow-entry-at-vertex, …) — the machine-feedback half of the feedback gap, but it touches `diagnostics.ts`/telemetry, carries false-positive risk, and can churn goldens.

**Pre-Verified Findings (surface inventory + illustrative evidence; re-confirm against built `v1.3.7`):**

1. **Shipped surface (verified).** `packages/opencode-plugin/build.mjs` copies only `packages/renderer/fonts/` and `skills/universal-diagram/`; `find skills/universal-diagram -type f` = `SKILL.md`, `references/{macros-catalog,semantic-roles,udsg-recipes,udsg-spec}.md`, `scripts/validate-and-render.sh` — **no examples, gallery, or golden**.
2. **Telemetry carries no quality signal.** `buildLayoutSummary` returns `{ regions, glyphs, paths: { startPort, endPort, bendCount } }` only — no collinearity, clipping, or arrow-placement information.
3. **Illustrative evidence — three quality defects escaped `warnings[]`** on the `uml-usecase` case: a collinear pass-through (the `generalization` and `include` laid on one `y` through `Checkout`), the Dagre ranking instability, and the semantically-invalid generalization — all with `warnings: []`. **This is one observed instance of a defect set that is a priori open-ended across diagram families and modelling concerns; it must not bound the work.**
4. **Tacit-knowledge concentration.** The M21 §7 `toPort` / ranking / modelling-validity decisions exist only in `examples/uml-usecase.*` and committed tests, none of which ship; a differently-shaped use-case request gets no transferable rule.

**Candidate work items (generic; deliberately extensible):**
1. **Generic, extensible quality/usage knowledge base** (e.g. `references/quality-playbook.md`): an *open-ended, class-indexed* body of “how to reach the quality bar” — **defect-class → declarative remedy**, **modelling-validity rules**, and **workflow guidance** — spanning **all** diagram families and both *quality* and *model-correctness* dimensions (not merely port steering). Seeded with the known entries; structured so the measurement harness (item 4) can add more. The `toPort`/collinear/ranking/validity case is **entry #1, not the topic**.
2. **Rationale capture (transfer, not literals).** Recipes/checklists state *why* a choice is made, so the knowledge generalises to differently-shaped diagrams.
3. **Shipped reference corpus (“what good looks like”).** A curated set of copy-ready macro JSON + target images shipped with the skill, with an index and per-entry “what to look for” notes; bundle parity enforced by `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`.
4. **Objective measurement — reproduction eval + rubric (non-gating).** Serves two purposes: (i) *score* whether an out-of-repo agent reproduces the internal quality bar, and (ii) *discover* the next known-unknown improvements and feed item 1. Harness-agnostic; observational, **never** a `npm test` gate (LLM nondeterminism would violate the repo's byte-determinism ethos).
5. **(Deferred → M25)** machine-feedback telemetry in `buildLayoutSummary` / `diagnostics.ts`.

**Session sketch (to confirm after M23):**
1. `§1` Generic quality/usage knowledge base + `SKILL.md` checklist hooks (docs-only, golden-neutral; skill-recipes + bundle parity).
2. `§2` Rationale annotations across the recipes (docs-only).
3. `§3` Shipped reference corpus + bundle wiring (new assets; image-reviewed).
4. `§4` Reproduction-eval rubric + methodology (non-gating).
5. `§5` `v1.3.7 → v1.3.8` release + re-bundle + bookkeeping.

**Blocking decisions (settle before implementing):**
1. **Sequencing:** the reference corpus/eval must target a **frozen** layout — run M24 after M23, or defer corpus/eval generation to a final session on the frozen `v1.3.7` state.
2. **Determinism:** the reproduction eval is observational only; every gating suite stays deterministic and byte-identical.
3. **Harness coupling:** ship a harness-agnostic rubric + methodology; the fresh-agent run itself is an external/manual step.
4. **Open-ended scope management:** bound the knowledge capture without capping it — drive the backlog from eval-discovered gaps and ship the knowledge base incrementally, so M24 delivers a *growing* surface rather than a closed list.
5. **Telemetry scope:** objective quality hints are **out** of M24 (→ M25).

**Acceptance (to refine after M23):** (a) an out-of-repo agent, given *only* the distributed skill + MCP tools, reproduces the internal quality bar across a **representative spread of diagram families/requests** — not merely `warnings: []`, but the non-warning quality rubric — without repo access; (b) the engine's quality/usage knowledge is **shipped and extensible** (a documented, class-indexed knowledge base + reference corpus), not tacit; (c) reproducibility is **objectively measurable** via a documented, harness-agnostic, **non-gating** harness that also surfaces new improvements; (d) determinism preserved across all gating suites; full gate green; marked `DONE` with commit hash and exact counts.

---

## UML Expansion — Probe Reproduction Notes

- M16/M17 findings were produced by two read-only scripts (`/tmp/opencode/udsg-probe1.mjs`, `/tmp/opencode/udsg-probe2.mjs`; sandbox temp may not persist across sessions — recreate from the scene descriptions in each milestone's **Pre-Verified Findings**).
- Probe technique: import `packages/*/dist/index.js` directly under `node` (workspace `node_modules/@udsg/*` symlinks resolve), build raw scene graphs, call `solveSceneGraph(scene, new DesignTokenResolver(theme))` + `renderSvg`, print `warnings` + solved bounds/path points. Re-run the equivalent scenes against the built prior milestone before implementing each section.

## UML Expansion — Post-Expansion Notes

- **Deferred / optional (explicitly out of scope):** continuous `step` waveform `curveType`; object/action pins beyond basic `mount` ports; orthogonal composite-state regions (stretch in M19); `cuboid`/3-D deployment nodes; profile-specific tooling beyond `structure` kinds.
- **Test-count expectations:** each milestone adds schema + renderer + solver + compiler suites; final gate must record exact counts (per repo convention: `npm test`, `npm run test:schema`, `npm run test:golden`).
- **Golden count after expansion:** **7** existing at M19 start (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments` (M17), `class-model` (M18)) + M19 (3: `uml-usecase`, `uml-activity`, `uml-state`) + M20 (2–3) new fixtures; the 7 existing fixtures are never regenerated (byte-identical).
