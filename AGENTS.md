# Universal Diagram Scene Graph (UDSG) — Engine Development Guide

You are operating inside the **UDSG** repository—a domain-agnostic, token-driven diagramming engine designed for deterministic AI generation and lossless iterative editing.

> **Scope of This Repository:** This repo is strictly for **developing and maintaining the UDSG engine** (`packages/*`, `skills/*`, `examples/*`). End-user diagram authoring instructions live in `skills/universal-diagram/SKILL.md` (the distributed skill artifact); any diagrams generated inside this repo are solely for golden demos (`examples/`) or engine testing/probes.

---

## 1. Core Engine Invariants

1. **Declarative Layout & Pure Determinism:** Never hardcode raw `(x, y)` coordinates, pixel sizes, or manual SVG paths in macros or fixtures—express layouts via Macros (`flowchart`, `sequence`, `ring`, `tree`, `structure`, `usecase`, `activity`, `state`, `communication`, `timing`) or `SpatialConstraint`s (`contain`, `track`, `anchor`, `interval`, `offset`, `distribute`, `align`, `hierarchy`, `mount`, `enclose`). The 4-pass solver (`packages/solver/`) must stay pure, synchronous, and byte-deterministic (`1e-2` coordinate rounding, `-0` normalized to `0`, zero input mutation).
2. **Token-Driven Styling Only:** Resolve visual styles through `DesignTokenResolver` + `semanticRole` (`entity.primary` = neutral surface card; `entity.accent` = theme highlight color). Reserve `tokenOverrides` for explicit entity-level overrides.
3. **No Domain Leakage in Core:** Domain-specific abstractions belong exclusively in `packages/compiler/macros/`. Never add diagram-type or ID-matching hacks inside `packages/solver/` or `packages/renderer/`.
4. **Sidecar & Additive Schema Contract:** Every example/test render (`<name>.svg` / `<name>.png`) keeps its companion `<name>.udsg.json` (`UniversalDiagramSceneGraph.version` stays `"1.0.0"` for additive schema changes) and patches losslessly via RFC 6902 (`packages/compiler/patch-engine.ts`).

---

## 2. Repository Map

- `PLAN.md` — Engineering roadmap, completed milestones (`DONE`), verified invariants, and active milestone plans.
- `docs/architecture-note.md` — Canonical specification for the 4 atomic primitives, 2 relational operators, and 4-pass solver.
- `docs/stress-test/` — External stress-test insights per shipped version with probe artifacts + session-log excerpts.
- `packages/schema/` (`@udsg/schema`) — `udsg.types.ts`, `udsg.schema.json`, and `Ajv2020` `validator.ts`.
- `packages/tokens/` (`@udsg/tokens`) — `token-resolver.ts`, `theme-catalog.ts`, `token.schema.json`, and 4 built-in themes (`blueprint-light`, `blueprint-dark`, `monochrome-print`, `sketch-whiteboard`).
- `packages/compiler/` (`@udsg/compiler`) — `macro-compiler.ts`, `patch-engine.ts`, and domain macros (`flowchart`, `sequence`, `ring`, `tree`, `structure`, `usecase`, `activity`, `state`, `communication`, `timing`).
- `packages/solver/` (`@udsg/solver`) — Pure 4-pass layout engine (`pass1-measure.ts`, `pass2-fields.ts`, `pass3-booleans.ts`, `pass4-routing.ts`, `geometry.ts`, `solver.ts`) and post-layout health diagnostics (`diagnostics.ts`).
- `packages/renderer/` (`@udsg/renderer`) — Deterministic `svg-renderer.ts`, `@resvg/resvg-js` `png-renderer.ts`, `icons.ts`, bundled OFL static fonts (`fonts/`), and `__tests__/skill-recipes.test.ts`.
- `packages/cli/` (`@udsg/cli`) — Standalone `udsg` CLI (`compile`, `patch`, `render`, `validate`).
- `packages/mcp-server/` (`@udsg/mcp-server`) — Local stdio MCP server (`create_diagram`, `patch_diagram`, `switch_theme`, `inspect_tokens`).
- `packages/opencode-plugin/` (`opencode-plugin-udsg`) — Self-contained distributable OpenCode V2/V1 plugin (`src/index.ts`, `build.mjs`) bundling `dist/mcp-server.js`, `dist/cli.js`, `fonts/`, and `skills/universal-diagram/`.
- `skills/universal-diagram/` — Canonical agent skill (`SKILL.md`, `references/{macros-catalog,semantic-roles,udsg-recipes,udsg-spec}.md`, `scripts/validate-and-render.sh`).
- `examples/` — Golden demo fixtures (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`, `uml-usecase`, `uml-activity`, `uml-state`, `uml-communication`, `uml-timing`) and `__tests__/golden.test.ts`.
- Root configs — `package.json`, `tsconfig.json`, `tsconfig.base.json`, `tsconfig.test.json`, `vitest.config.mts`, `opencode.json`, `.claude-plugin/plugin.json`.

---

## 3. Milestone Workflow (`PLAN.md`)

1. **Read `PLAN.md` First:** Review prior milestone decisions, confirmed guardrails, and any active implementation plan before editing engine code.
2. **Pre-Verification Probes (Solver / Routing / Macro Work):** Before modifying layout, routing, or macro behavior, run read-only probes against the built `dist/` packages to confirm golden safety, edge cases, and assumptions.
3. **Completion Bookkeeping:** When a milestone finishes, update `PLAN.md` with `DONE` status markers, commit hash(es), exact verification gate counts (`npm test`, `test:schema`, `test:golden`), and any justified deviations from the plan.

---

## 4. Mandatory Engineering Guardrails & Sync Checklists

### Golden Fixture & Test Integrity
- **Golden Fixture Immutability (`examples/`):** Never regenerate existing golden fixtures (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`, `sequence-fragments.*`, `class-model.*`, `uml-usecase.*`, `uml-activity.*`, `uml-state.*`, `uml-communication.*`, `uml-timing.*`) to make failing tests pass—fix the compiler/solver regression instead. Only add or regenerate goldens when explicitly scoped by a milestone **or** an intentional user-requested renderer/asset change (e.g., SVG `@font-face` embedding, font upgrades, or theme changes) where the output diff is expected, verified, and visually inspected in `.png` (keeping `examples/__tests__/golden.test.ts` and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` aligned).
- **Never Weaken Tests:** Do not relax thresholds, assertions, or warning checks to hide regressions.

### Diagnostic Discipline
- **No Ad-Hoc Detector Exemptions (`packages/solver/diagnostics.ts`):** When a macro or layout change triggers a `LayoutWarningCode` (`LABEL_OVERLAP`, `LABEL_ON_HAIRLINE`, `WAYPOINT_STALE`, `SEGMENT_ON_BORDER`, `PATH_COLLINEAR_OVERLAP`, `PATH_CROSSING`, `PATH_THROUGH_LABEL`, `PATH_THROUGH_PORT`, `SHORT_SEGMENT`, `REGION_OVERLAP`), fix the macro or routing rather than adding exemptions to detectors (unless geometrically fundamental and explicitly scoped).

### Cross-Cutting Sync Checklists
- **Schema Changes (`packages/schema/`):**
  - Mirror `udsg.types.ts` $\leftrightarrow$ `udsg.schema.json` 1:1 (`allOf` inheriting `#/$defs/BaseEntityProps` with `"unevaluatedProperties": false`; `oneOf` branches with `"additionalProperties": false`).
  - Update `assertReferentialIntegrity` in `packages/compiler/patch-engine.ts` for any new references.
  - Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"` for additive changes and verify via `npm run test:schema`.
- **New or Changed `LayoutWarningCode`:**
  - Sync `packages/solver/diagnostics.ts`, `skills/universal-diagram/SKILL.md` (Invariant 8 & Stage 2), `skills/universal-diagram/references/udsg-spec.md` (§5 warning table), `docs/architecture-note.md` (§7 active `LayoutWarningCode` list), `AGENTS.md` (§4 *Diagnostic Discipline*), and **both** hardcoded warning-code allowlists in `packages/renderer/__tests__/skill-recipes.test.ts`.
- **New or Changed Macro (`packages/compiler/macros/`):**
  - Implement in `packages/compiler/macros/<name>.macro.ts` and wire into `MacroInput`, `isMacroInput`, `compileMacro` (`packages/compiler/macro-compiler.ts`), and `packages/compiler/index.ts`.
  - Update every macro enumeration that lists the built-in macros: the MCP server macro unions (`packages/mcp-server/tools/create-diagram.ts`, `packages/mcp-server/tools/shared.ts`), the CLI/MCP `Supported macros:` error strings (`packages/cli/udsg.ts`, `packages/mcp-server/tools/shared.ts`), and `AGENTS.md`.
  - Document in `skills/universal-diagram/` (`SKILL.md`, `references/macros-catalog.md`, `references/udsg-recipes.md`) and add the corresponding annotation to the `docs/architecture-note.md` §5 diagram-family table. Every ```` ```json ```` block in `udsg-recipes.md` must compile/validate/solve with `warnings: []` under `skill-recipes.test.ts`.
- **Skill & Plugin Asset Sync:**
  - After **any** edit under `packages/*` or `skills/universal-diagram/`, run `npm run build` **before** `npm test` so `packages/opencode-plugin/` (`dist/mcp-server.js`, `dist/cli.js`, `fonts/`, `skills/universal-diagram/`) stays byte-identical to canonical sources and passes `plugin-bundle.test.ts`.
- **Release Version Bump (`vX.Y.Z`):**
  - Sync all touchpoints together (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`):
    1. Root `package.json` and workspace entries **only** in `package-lock.json` (never disturb unrelated dependencies).
    2. All 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`).
    3. `.claude-plugin/plugin.json`.
    4. `CLI_VERSION` (`packages/cli/udsg.ts`) and `MCP_SERVER_VERSION` (`packages/mcp-server/index.ts`).
    5. Version headers in `skills/universal-diagram/SKILL.md` and all 4 `skills/universal-diagram/references/*.md`.
    6. Version assertions in `packages/renderer/__tests__/skill-recipes.test.ts` and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`.

---

## 5. Runtime, Packaging & Verification Standards

- **Native Node ESM:** All `@udsg/*` packages use `"type": "module"`. Always use explicit `.js` relative import specifiers and `with { type: "json" }` JSON import attributes so `tsc -b` outputs in `dist/` execute directly under Node.js.
- **Stdio MCP Hygiene:** `packages/mcp-server/` must keep `stdout` strictly reserved for JSON-RPC 2.0 framing; route all warnings, logs, and diagnostics to `stderr`.
- **Bundled Fonts & `esbuild` Standalone Bundle Contract:** `packages/renderer/` sets `loadSystemFonts: false` and resolves static OFL `.ttf` fonts from `packages/renderer/fonts/` (mirrored to `packages/opencode-plugin/fonts/`). In `packages/opencode-plugin/build.mjs`, pure-JS dependencies are bundled inline into `dist/index.js`, `dist/mcp-server.js`, and `dist/cli.js`—keep large asset packages tree-shaken/selective, or if any package is marked `external` in `build.mjs`, also declare it in `packages/opencode-plugin/package.json` `dependencies` so out-of-tree installs pass `plugin-bundle.test.ts`.
- **Cross-Platform `npm install` & Lockfile Hygiene:** When installing new npm packages in a single-OS sandbox, preserve cross-platform `@resvg/resvg-js` native bindings (`darwin-arm64`, `linux-arm64-gnu`, etc.) in `node_modules` and inspect `package-lock.json` to avoid unintended `"libc"` or OS-specific churn (stage pure-JS installs separately when needed).
- **Building Demos / Engine Smoke Tests:** Use `npx udsg compile|patch|render|validate` (or the local `udsg` MCP tools `create_diagram` / `patch_diagram` / `switch_theme`) when testing or generating golden demos in `examples/`, verifying `warnings: []` and inspecting rendered `.png` outputs visually.
- **Full Verification Gate:** Always run the complete gate before finishing engine changes:

  ```bash
  npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden
  ```
