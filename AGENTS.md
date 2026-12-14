# Universal Diagram Scene Graph (UDSG) — Engine Development Guide

You are operating inside the **UDSG** repository—a domain-agnostic, token-driven diagramming engine designed for deterministic AI generation and lossless iterative editing.

> **Scope of This Repository:** This repo is strictly for **developing and maintaining the UDSG engine** (`packages/*`, `skills/*`, `examples/*`). End-user diagram authoring instructions live in `skills/universal-diagram/SKILL.md` (the distributed skill artifact); any diagrams generated inside this repo are solely for golden demos (`examples/`) or engine testing/probes.

---

## 1. Core Engine Invariants

1. **Declarative Layout & Pure Determinism:** Never hardcode raw `(x, y)` coordinates, pixel sizes, or manual SVG paths in macros or fixtures—express layouts via Macros (`flowchart`, `sequence`, `ring`, `tree`, `structure`, `usecase`, `activity`, `state`, `communication`, `timing`) or `SpatialConstraint`s (`contain`, `track`, `anchor`, `interval`, `offset`, `distribute`, `align`, `hierarchy`, `mount`, `enclose`). The 4-pass solver (`packages/solver/`) must stay pure, synchronous, and byte-deterministic (`1e-2` coordinate rounding, `-0` normalized to `0`, zero input mutation).
2. **Token-Driven Styling Only:** Resolve visual styles through `DesignTokenResolver` + `semanticRole` (`entity.primary` = neutral surface card; `entity.accent` = theme highlight color). Reserve `tokenOverrides` for explicit entity-level overrides.
3. **No Domain Leakage in Core:** Domain-specific abstractions belong exclusively in `packages/compiler/macros/`. Never add diagram-type or ID-matching hacks inside `packages/solver/` or `packages/renderer/`.
4. **Sidecar & Additive Schema Contract:** Every example/test render (`<name>.svg` / `<name>.png`) keeps its companion `<name>.udsg.json` (`UniversalDiagramSceneGraph.version` stays `"1.0.0"` for additive schema changes) and patches losslessly via RFC 6902 (`packages/compiler/patch-engine.ts`).
5. **External-User Contract First:** Out-of-repo users and agents have **zero access** to `packages/*`, `examples/`, or `docs/`—their entire product surface is `packages/opencode-plugin/` (`skills/universal-diagram/`, MCP `create_diagram` / `patch_diagram` / `switch_theme` / `inspect_tokens` + `layout`/`warnings[]`, and `udsg` CLI). Treat any undocumented constraint interaction, silent no-op, or internal-only workaround as an engine/skill defect, never something external callers are expected to guess.

---

## 2. Repository Map

- `PLAN.md` — Thin engineering roadmap, current baseline, completed milestone index (`M01`–`M23`+), and active milestone splits/stop conditions.
- `docs/architecture-note.md` — Canonical specification for the 4 atomic primitives, 2 relational operators, 4-pass solver invariants, and post-layout diagnostics.
- `docs/milestone/` — Zero-padded per-milestone folders (`m01/`–`m22/` legacy archives; `m{NN}-session-planning/` and `m{NN}-session-{S}/` from `M23` onward) holding full planning specs, probes, execution reports, and stress-test artifacts.
- `packages/schema/` (`@udsg/schema`) — `udsg.types.ts`, `udsg.schema.json`, and `Ajv2020` `validator.ts`.
- `packages/tokens/` (`@udsg/tokens`) — `token-resolver.ts`, `theme-catalog.ts`, `token.schema.json`, and 4 built-in themes (`blueprint-light`, `blueprint-dark`, `monochrome-print`, `sketch-whiteboard`).
- `packages/compiler/` (`@udsg/compiler`) — `macro-compiler.ts`, `patch-engine.ts`, and domain macros (`flowchart`, `sequence`, `ring`, `tree`, `structure`, `usecase`, `activity`, `state`, `communication`, `timing`).
- `packages/solver/` (`@udsg/solver`) — Pure 4-pass layout engine (`pass1-measure.ts`, `pass2-fields.ts`, `pass3-booleans.ts`, `pass4-routing.ts`, `geometry.ts`, `solver.ts`) and post-layout health diagnostics (`diagnostics.ts`).
- `packages/renderer/` (`@udsg/renderer`) — Deterministic `svg-renderer.ts`, `@resvg/resvg-js` `png-renderer.ts`, `icons.ts`, bundled OFL static fonts (`fonts/`), and `__tests__/skill-recipes.test.ts`.
- `packages/cli/` (`@udsg/cli`) — Standalone `udsg` CLI (`compile`, `patch`, `render`, `validate`).
- `packages/mcp-server/` (`@udsg/mcp-server`) — Local stdio MCP server (`create_diagram`, `patch_diagram`, `switch_theme`, `inspect_tokens`).
- `packages/opencode-plugin/` (`opencode-plugin-udsg`) — Self-contained distributable OpenCode V2/V1 plugin (`src/index.ts`, `build.mjs`) bundling `dist/mcp-server.js`, `dist/cli.js`, `fonts/`, and `skills/universal-diagram/`.
- `skills/universal-diagram/` — Canonical distributable agent skill. Stamped docs: `SKILL.md` + `references/{macros-catalog,semantic-roles,udsg-recipes,udsg-spec}.md`. Unstamped shipped knowledge: `references/{quality-playbook,clean-room-eval}.md`, `references/corpus/` (canonical `.udsg.json` + `.svg` + index), and `references/recipes/*.md` (one file per recipe, linked from the `udsg-recipes.md` index). Plus `scripts/validate-and-render.sh`. See `docs/architecture-note.md` §9 for the external-user contract.
- `examples/` — Golden demo fixtures (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`, `uml-usecase`, `uml-activity`, `uml-state`, `uml-communication`, `uml-timing`) and `__tests__/golden.test.ts`.
- Root configs — `package.json`, `tsconfig.json`, `tsconfig.base.json`, `tsconfig.test.json`, `vitest.config.mts`, `opencode.json`, `.claude-plugin/plugin.json`.

---

## 3. Milestone Workflow (`PLAN.md` & `docs/milestone/`)

1. **Startup Context (Mandatory):** At the start of every engineering session, read **`PLAN.md`** AND **`docs/architecture-note.md`** unconditionally. When executing an active milestone (`M24`+), also read its `docs/milestone/m{NN}-session-planning/plan.md` and any prior `docs/milestone/m{NN}-session-{S}/report.md` files. Only open legacy archives (`docs/milestone/m01/`–`m22/` and completed `m23-session-*`) on demand when investigating historical context.
2. **Planning Sessions (`docs/milestone/m{NN}-session-planning/`):** Record full pre-verified findings, probes, and detailed per-section implementation specs in `docs/milestone/m{NN}-session-planning/plan.md` (alongside any planning artifacts in that folder). Include an **External Discoverability Audit** noting what an out-of-repo agent (seeing only `skills/universal-diagram/` + MCP telemetry) needs to know or what skill/telemetry updates ship with the milestone. In `PLAN.md`, keep only the compact milestone summary, **Confirmed Decisions**, and a flexible **Execution Split + Stop Conditions** checklist (sized to the milestone's needs) linking to the planning folder.
3. **Pre-Verification Probes (Solver / Routing / Macro Work):** Before modifying layout, routing, or macro behavior, run read-only probes against the built `dist/` packages to confirm golden safety, edge cases, and assumptions.
4. **Implementation Sessions (`docs/milestone/m{NN}-session-{S}/`):** Follow the current split's stop conditions in `PLAN.md`. Record probes, `Delivered` summary, justified deviations, doc-drift audit, and exact verification gate counts (`npm test`, `test:schema`, `test:golden`) in `docs/milestone/m{NN}-session-{S}/report.md` (preserving plan/execution insight, alongside any session artifacts), and mark that session `DONE` with its commit hash and report link in `PLAN.md`.
5. **Milestone Completion Bookkeeping:** When a milestone's final session finishes (`DONE`):
   - Hoist any new enduring architectural invariants, solver pass rules, or warning semantics into `docs/architecture-note.md` (and update `AGENTS.md` §4 if cross-cutting checklists changed).
   - Collapse the finished milestone block in `PLAN.md` into a single row in the **Completed Milestone Index** linking to its `docs/milestone/` folders, and update the **Current Baseline** in `PLAN.md`.

---

## 4. Mandatory Engineering Guardrails & Sync Checklists

### Golden Fixture & Test Integrity
- **Golden Fixture Immutability (`examples/`):** Never regenerate existing golden fixtures (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`, `sequence-fragments.*`, `class-model.*`, `uml-usecase.*`, `uml-activity.*`, `uml-state.*`, `uml-communication.*`, `uml-timing.*`) to make failing tests pass—fix the compiler/solver regression instead. Only add or regenerate goldens when explicitly scoped by a milestone **or** an intentional user-requested renderer/asset change (e.g., SVG `@font-face` embedding, font upgrades, or theme changes) where the output diff is expected, verified, and visually inspected in `.png` (keeping `examples/__tests__/golden.test.ts` and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` aligned).
- **Never Weaken Tests:** Do not relax thresholds, assertions, or warning checks to hide regressions.
- **External-Path Test Coverage:** For user-facing features or fixes, include at least one test exercising the natural external workflow (macro `compile` or MCP `create_diagram` + `patch_diagram` driven by `layout`/`warnings[]` telemetry), not solely raw hand-authored scene graphs tuned to solver internals.

### Diagnostic Discipline
- **No Ad-Hoc Detector Exemptions (`packages/solver/diagnostics.ts`):** When a macro or layout change triggers a `LayoutWarningCode` (`LABEL_OVERLAP`, `LABEL_ON_HAIRLINE`, `WAYPOINT_STALE`, `SEGMENT_ON_BORDER`, `PATH_COLLINEAR_OVERLAP`, `PATH_CROSSING`, `PATH_THROUGH_LABEL`, `PATH_THROUGH_PORT`, `SHORT_SEGMENT`, `REGION_OVERLAP`), fix the macro or routing rather than adding exemptions to detectors (unless geometrically fundamental and explicitly scoped).

### Cross-Cutting Sync Checklists
- **Schema Changes (`packages/schema/`):**
  - Mirror `udsg.types.ts` $\leftrightarrow$ `udsg.schema.json` 1:1 (`allOf` inheriting `#/$defs/BaseEntityProps` with `"unevaluatedProperties": false`; `oneOf` branches with `"additionalProperties": false`).
  - Update `assertReferentialIntegrity` in `packages/compiler/patch-engine.ts` for any new references.
  - Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"` for additive changes and verify via `npm run test:schema`.
- **New or Changed `LayoutWarningCode`:**
  - Sync `packages/solver/diagnostics.ts`, `skills/universal-diagram/SKILL.md` (§ *Layout Warnings & Remedies* table & Stage 2), `skills/universal-diagram/references/udsg-spec.md` (§5 warning table), `docs/architecture-note.md` (§7 active `LayoutWarningCode` list), `AGENTS.md` (§4 *Diagnostic Discipline*), and **both** hardcoded warning-code allowlists in `packages/renderer/__tests__/skill-recipes.test.ts`.
- **New or Changed Macro (`packages/compiler/macros/`):**
  - Implement in `packages/compiler/macros/<name>.macro.ts` and wire into `MacroInput`, `isMacroInput`, `compileMacro` (`packages/compiler/macro-compiler.ts`), and `packages/compiler/index.ts`.
  - Update every macro enumeration that lists the built-in macros: the MCP server macro unions (`packages/mcp-server/tools/create-diagram.ts`, `packages/mcp-server/tools/shared.ts`), the CLI/MCP `Supported macros:` error strings (`packages/cli/udsg.ts`, `packages/mcp-server/tools/shared.ts`), and `AGENTS.md`.
  - Document in `skills/universal-diagram/` (`SKILL.md`, `references/macros-catalog.md`, `references/recipes/*.md`) and add the corresponding annotation to the `docs/architecture-note.md` §5 diagram-family table. Every ```` ```json ```` block in `references/recipes/*.md` (and the stamped `references/udsg-recipes.md` index) must compile/validate/solve with `warnings: []` under `skill-recipes.test.ts`.
- **Behavioral / Constraint / Macro Ergonomic Changes:**
  - Whenever solver evaluation order, constraint interactions, `Field.mode` no-ops (e.g., `distribute` in `topological`, `align` in `polar`), or macro ergonomics change—even without a new macro or `LayoutWarningCode`—audit and sync `skills/universal-diagram/` (`SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, `references/recipes/*.md`, and the `references/quality-playbook.md` / `references/corpus/` pointers) so external users are never surprised by undocumented defaults.
- **Skill External-Contract Surface (`skills/universal-diagram/`):**
  - The shipped surface is described in `docs/architecture-note.md` §9. Adding a closed-surface member (macro / constraint / field mode / shape / marker / warning code / theme) must update the shipped docs **and** the gating 1:1 skill↔schema parity test in `packages/renderer/__tests__/skill-recipes.test.ts` (counts 10/10/4/9/9/10/4) — the check is deliberately surface-coupled.
  - Only the **5 stamped** docs carry a `vX.Y.Z` header (`SKILL.md` + `references/{macros-catalog,semantic-roles,udsg-recipes,udsg-spec}.md`). `references/{quality-playbook,clean-room-eval}.md`, `references/corpus/**`, and `references/recipes/*.md` are **intentionally unstamped** — never add a version header to them.
- **Skill & Plugin Asset Sync:**
  - After **any** edit under `packages/*` or `skills/universal-diagram/`, run `npm run build` **before** `npm test` so `packages/opencode-plugin/` (`dist/mcp-server.js`, `dist/cli.js`, `fonts/`, `skills/universal-diagram/`) stays byte-identical to canonical sources and passes `plugin-bundle.test.ts`.
- **Release Version Bump (`vX.Y.Z`):**
  - Sync all touchpoints together (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`):
    1. Root `package.json` and workspace entries **only** in `package-lock.json` (never disturb unrelated dependencies).
    2. All 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`).
    3. `.claude-plugin/plugin.json`.
    4. `CLI_VERSION` (`packages/cli/udsg.ts`) and `MCP_SERVER_VERSION` (`packages/mcp-server/index.ts`).
    5. Version headers in the **5 stamped** skill docs: `skills/universal-diagram/SKILL.md` + `references/{macros-catalog,semantic-roles,udsg-recipes,udsg-spec}.md`. **Never** stamp `references/quality-playbook.md`, `references/clean-room-eval.md`, `references/recipes/*.md`, or `references/corpus/**` (their freedom from release/internal identifiers is asserted by a test).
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
