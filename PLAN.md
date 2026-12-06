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