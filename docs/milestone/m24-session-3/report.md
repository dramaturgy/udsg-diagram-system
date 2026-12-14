# M24 — Session 3 Report — Shipped Reference Corpus & Bundle Enforcement (`§3`)

> **Milestone:** M24 — `v1.4.0` External Usage Quality & Discoverability.
> **Session:** `S3` (`PLAN.md` §Execution Split item 3). **Versions held at `v1.3.7`** (release is `S6`).
> **Scope delivered:** a byte-reproducible reference corpus under `skills/universal-diagram/references/corpus/` + an unstamped index, a `build.mjs` corpus integrity probe, and two gating tests (bundle byte-parity over the corpus + an out-of-tree `create_diagram → layout → patch_diagram` workflow). **Zero** engine changes, **zero** `examples/` edits.
> **Definition of done (Decision 13):** *assembled + mechanically valid + visually reviewed (**pending `S4` rubric validation**)*.

---

## 1. Startup Context (read, in order)

- `AGENTS.md` — §4 guardrails + §5 verification gate, and §1 item 5 (**External-User Contract First**: shipped docs carry no repo paths, solver symbols, probe ids, or milestone/process labels).
- `PLAN.md` + `docs/architecture-note.md`.
- `docs/milestone/m24-session-planning/plan.md` — Confirmed Decisions #6 (corpus form), #10 (bundle reality), #2 (observational/non-gating), #9 (versions stay `v1.3.7`), #13 (two-window corpus validation); Pre-Verified Findings §5 (corpus sizing); Execution Split → S3 stop conditions; Corpus Lifecycle.
- `docs/milestone/m24-session-1/report.md` §10 (External-User-Contract standard) and `docs/milestone/m24-session-2/report.md` §9 (per-recipe split + byte-parity loop).

## 2. Baseline & Final Gate

| Gate | S3 baseline (post-S2) | After S3 |
| :--- | :--- | :--- |
| `npm run build` | pass | pass |
| `npm run typecheck` | pass | pass |
| `npm test` | **42 files / 408 tests** | **42 files / 411 tests** |
| `npm run test:schema` | **21 tests** | **21 tests** |
| `npm run test:golden` | **12 fixtures** | **12 fixtures** |
| `git status examples/` | clean | **clean** |

All **12 goldens byte-identical**. `packages/renderer/__tests__/skill-recipes.test.ts` grew **14 → 16 tests** (+2 corpus). `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` grew **4 → 5 tests** (+1 out-of-tree workflow). `npm run build` ran **before** `npm test` (bundled skill copy byte-identical). **Corpus byte-parity green** (14/14).

## 3. Probes Run (read-only, against the frozen built `dist/`, before/while editing)

Per `AGENTS.md` §3.3, corpus generation was driven entirely by the frozen `dist/` (no source edits). Probe scripts under `/tmp/opencode/`:

| Probe | Purpose | Result |
| :--- | :--- | :--- |
| `m24s3-gen.mjs` | Compile/validate/solve/render every candidate entry against `packages/*/dist` | **14/14 `warnings: []`**; wrote `.udsg.json` + `.svg` |
| `m24s3-verify.mjs` | Re-read each shipped `.udsg.json`, `solveSceneGraph` + `renderSvg`, compare to shipped `.svg` | **14/14 byte-identical**; rendered review PNGs |
| `m24s3-radar.mjs` | Iterate the non-macro radar scene (grid + label anchoring) to a warning-free composition | converged on a 4-axis radar (`F7`) |
| `m24s3-bend.mjs` | Fix a deterministic macro input for the out-of-tree workflow assertion | swimlane macro → `path_order_to_validate=1`, `path_validate_to_ship=0`, `path_ship_to_notify=1` |

Golden-derived entries were verified **byte-identical** to the reviewed goldens (`cmp` on both `.udsg.json` and `.svg` for all 9), so the frozen `v1.3.7` layout is preserved exactly (Decision 1).

## 4. Delivered

### A — `skills/universal-diagram/references/corpus/` (NEW; 14 entries × `.udsg.json` + `.svg` + index)

Every entry: `UniversalDiagramSceneGraph.version === "1.0.0"`, schema-valid + referentially integral, `warnings: []`, and `renderSvg(solveSceneGraph(<slug>.udsg.json, resolver))` **byte-equal** to the shipped `<slug>.svg` against the frozen `v1.3.7` dist. **No PNGs shipped.**

| Entry | Family | Kind | Source (read-only) | SVG bytes |
| :--- | :--- | :--- | :--- | ---: |
| `swimlane` | `F1` | macro | `flowchart` macro (`lanes[]` → `track`) | 4069 |
| `flowchart` | `F1` | macro | `flowchart` macro (`topological`) | 3932 |
| `auth-sequence` | `F2` | golden | `examples/auth-sequence.udsg.json` (snapshot) | 4556 |
| `sequence-fragments` | `F2` | golden | `examples/sequence-fragments.udsg.json` | 8686 |
| `class-model` | `F3` | golden | `examples/class-model.udsg.json` | 7496 |
| `component-model` | `F3` | macro | `structure` macro (`component`) | 3916 |
| `uml-usecase` | `F4` | golden | `examples/uml-usecase.udsg.json` | 6185 |
| `uml-activity` | `F4` | golden | `examples/uml-activity.udsg.json` | 10077 |
| `uml-state` | `F4` | golden | `examples/uml-state.udsg.json` | 7761 |
| `uml-communication` | `F5` | golden | `examples/uml-communication.udsg.json` | 4437 |
| `uml-timing` | `F5` | golden | `examples/uml-timing.udsg.json` | 14352 |
| `org-chart` | `F6` | golden | `examples/org-chart.udsg.json` | 8448 |
| `ring` | `F7` | macro | `ring` macro | 4897 |
| `radar` | `F7` | scene | raw `polar` field (authored; no recipe existed) | 3152 |

**NEW `references/corpus/README.md`** — the **unstamped** index (no version header, no repo paths / solver symbols / probe ids / process labels): a purpose statement, a per-entry table (entry → `F1`–`F9` family → one-line description → the macro/recipe it derives from), a **family coverage** list, and a pointer to `references/recipes/` for the remaining non-macro domains.

### B — `packages/opencode-plugin/build.mjs` (ONE integrity probe)

Step 7 now asserts `references/corpus/README.md` exists under the copied skill dir after the recursive `cpSync`, throwing `[opencode-plugin-udsg] Missing bundled reference corpus after copy: …` otherwise (mirrors the existing font / `SKILL.md` probes). **No copy-wiring change** — the recursive `cpSync` already bundles `references/corpus/` (Decision 10).

### C — `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`

- **Corpus byte-parity loop** (in the asset-validation test, modelled on the `references/recipes/*.md` loop): a directory-driven loop over every `references/corpus/**` file, asserting `Buffer.compare(bundled, canonical) === 0`. **Expansion-friendly** — a new corpus file auto-checks without editing the list.
- **NEW out-of-tree workflow `it`:** spawns the extracted `dist/mcp-server.js` from an isolated `/tmp` workdir, runs `create_diagram` on a **fixed swimlane macro input**, reads the `layout` telemetry + `warnings[]`, then `patch_diagram`s a geometry-neutral `tokenOverrides` edit — asserting `warnings: []` **and** a deterministic `bendCount` map (`path_order_to_validate=1`, `path_validate_to_ship=0`, `path_ship_to_notify=1`) both **before and after** the patch.

### D — `packages/renderer/__tests__/skill-recipes.test.ts`

- **Corpus reproducibility block** (`reproduces every reference-corpus scene graph byte-for-byte with zero warnings`): for every `references/corpus/<slug>.udsg.json` — `assertValidSceneGraph` + `assertReferentialIntegrity` + `version === "1.0.0"` → `solveSceneGraph` → assert `warnings: []` → assert `renderSvg(solved) === shipped <slug>.svg`. Guards a **coverage floor** (`>= 10` entries).
- **Corpus-index test** (`ships an unstamped corpus index that resolves the playbook's worked examples`): asserts the index is **unstamped** (no `` `v…` `` header), links **every** shipped entry, and names the **hard coverage floor** (`swimlane`, `flowchart`, `radar`, `ring`, `class-model`, `component-model`, `uml-state`).
- **All existing assertions intact** — nothing deleted or weakened.

## 5. Coverage Matrix — the 9 `quality-playbook.md` corpus pointers

`references/quality-playbook.md` points to `references/corpus/` with **9 descriptive pointers**; every one resolves to a shipped entry (asserted indirectly by the index test + the reproducibility block):

| # | Playbook cell | Pointer text | Resolving entry/entries |
| :--- | :--- | :--- | :--- |
| 1 | `F1·C1` | *"the swimlane (`track`) vs. flowchart (`topological`) pair"* | `swimlane` + `flowchart` |
| 2 | `F1·C1` | *"the swimlane and radar examples"* | `swimlane` + `radar` |
| 3 | `F1·C2` | *"the structure/class example"* | `class-model` |
| 4 | `F1·C3` | *"the flowchart example"* | `flowchart` |
| 5 | `F1·C3` | *"the swimlane example"* | `swimlane` |
| 6 | `F1·C8` | *"the swimlane example"* | `swimlane` |
| 7 | `F3·C4` | *"the class / component example"* | `component-model` (+ `class-model`) |
| 8 | `F4·C1` | *"the state machine example"* | `uml-state` |
| 9 | `F7·C1` | *"the radar / ring example"* | `radar` + `ring` |

**Hard coverage floor (all present):** swimlane (`track`) ✓ · flowchart (`topological`) ✓ · radar ✓ · ring/polar ✓ · `structure` class ✓ · class/component ✓ · state machine ✓.

### Visual floor (Decision 13) — per-entry visual verdict

Render-for-review PNGs (NOT shipped) live under `docs/milestone/m24-session-3/visual-review/<slug>.png`; each was inspected:

| Entry | Verdict | Note |
| :--- | :--- | :--- |
| `swimlane` | ✓ composition | Two flush lanes, `column`-ordered steps, clean cross-lane handoff |
| `flowchart` | ✓ composition | Diamond branch, yes/no fan-out, no label collisions |
| `auth-sequence` | ✓ composition | Identical to reviewed golden |
| `sequence-fragments` | ✓ composition | Identical to reviewed golden (`alt`/`opt`/`ref`) |
| `class-model` | ✓ composition | Identical to reviewed golden (compartments + note + package) |
| `component-model` | ✓ composition | Component tabs, dependency arrows, node |
| `uml-usecase` | ✓ composition | Identical to reviewed golden |
| `uml-activity` | ✓ composition | Identical to reviewed golden |
| `uml-state` | ✓ composition | Identical to reviewed golden (composite + self-transition) |
| `uml-communication` | ✓ composition | Identical to reviewed golden |
| `uml-timing` | ✓ composition | Identical to reviewed golden |
| `org-chart` | ✓ composition | Identical to reviewed golden |
| `ring` | ✓ composition | Numbered ring + satellite callout |
| `radar` | ✓ composition | Center hub, 4 spokes, `boundary_driven` data polygon, 4 axis labels clear of the polygon |

No `✗` verdicts; nothing re-parameterized, nothing deferred to a "corpus v2" round.

## 6. Deviations (justified)

1. **Corpus size = 14 entries** (plan Pre-Verified Findings §5 proposed "~10"). Within the session's "~10–14" target; includes the full clean-golden spine (9) + 5 non-macro/authored kinds. `sequence-fragments` retained (it is a named sensible source and adds the combined-fragments mechanism). `matrix`/`pyramid`/`venn`/`sankey` (`F8`) were **not** included — the task lists them as optional; `F1`–`F7` are spanned and the floor is met. The index points to `references/recipes/` for the rest.
2. **`component-model` added as a distinct entry.** The floor requires *"a `structure` class example **AND** a class/component example"*; `class-model` (golden) is the class example and `component-model` (authored `structure`/`component`) is the class/component example, so pointer #7 resolves unambiguously.
3. **`radar` authored fresh (raw `polar`), not recipe-derived.** No radar recipe exists under `references/recipes/`; the scene was composed from the documented raw-`polar` composition (`angular`/`radial` `track`s + a `boundary_driven` data polygon + a center hub) with anchored axis labels. It is warning-free and byte-reproducible.
4. **One extra gating test beyond the literal instruction.** In addition to the required reproducibility block, `skill-recipes.test.ts` gained a small **index/coverage-floor** test (unstamped + every entry linked + the 7 required kinds named). This enforces the session's HARD COVERAGE FLOOR and is purely additive (no existing assertion touched).
5. **Golden-derived corpus entries are byte-identical snapshots of the goldens.** Decision 6 permits derived snapshots namespaced under the skill tree; `examples/` was **read only** (`git status examples/` clean). Being identical is the strongest possible guarantee of the frozen `v1.3.7` baseline.

No other deviations. Nothing was cut for time.

## 7. Doc-Drift Audit

- **Versions:** every skill doc + `SKILL.md` remain `` `v1.3.7` `` (version-header test green); the new `corpus/README.md` is **intentionally unstamped**; `UniversalDiagramSceneGraph.version` stays `"1.0.0"` on every corpus sidecar; `package.json` / workspaces / plugin / `CLI_VERSION` / `MCP_SERVER_VERSION` untouched.
- **Warning codes / macros / constraints / field modes / shapes / markers / themes:** unchanged; both hardcoded warning-code allowlists in `skill-recipes.test.ts` untouched; no `diagnostics.ts` / macro / schema edits.
- **Frozen-scope files:** `SKILL.md`, `udsg-spec.md`, `macros-catalog.md`, `quality-playbook.md`, `udsg-recipes.md`, and `references/recipes/*` were **not** edited (S1/S2 scope). The only new skill-tree file is `references/corpus/README.md` (+ the 28 corpus artifacts).
- **`examples/`:** zero edits (`git status examples/` clean); all 12 goldens byte-identical.
- **Sync-touchpoints:** only the two intended test files + `build.mjs` changed under `packages/*`; `AGENTS.md` / `docs/architecture-note.md` intentionally untouched (hoisting is `S6`).
- **Bundled skill copy:** `npm run build` ran before `npm test`; `plugin-bundle.test.ts` byte-parity green for the index + all 28 corpus artifacts.

### External-User-Contract check (`AGENTS.md` §1 item 5)

`references/corpus/` is **distributed** — an out-of-repo user sees only `skills/universal-diagram/` + the MCP tools. Verified:

| Rule | Status |
| :--- | :--- |
| No release version (`v1.3.7` / `v1.4.0`) in `corpus/README.md` | ✅ none (unstamped; asserted in the index test) |
| No repo paths (`packages/`, `docs/`, `examples/`) | ✅ none |
| No solver symbols (`Dagre`, `wrapFreeGroup*`, `solveTopological*`, `evaluateField*`) | ✅ none |
| No probe ids (`P1`–`P7`) / process labels (`S3`/`S5`/`M25`/battery/"follow-up round") | ✅ none |
| No PNGs shipped (bundle stays lean) | ✅ `.udsg.json` + `.svg` only |

The 9 golden-derived artifacts are byte-identical to goldens that are themselves out-of-repo-invisible, so no in-repo context leaks through them.

## 8. Files Changed

- **+** `skills/universal-diagram/references/corpus/` (14 `.udsg.json` + 14 `.svg` + `README.md`; 29 files)
- **M** `packages/opencode-plugin/build.mjs` (corpus integrity probe)
- **M** `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (corpus byte-parity loop + out-of-tree workflow `it`)
- **M** `packages/renderer/__tests__/skill-recipes.test.ts` (corpus reproducibility block + index/coverage-floor test)
- **+** `docs/milestone/m24-session-3/report.md` + `docs/milestone/m24-session-3/visual-review/*.png` (14 review PNGs, NOT shipped)
- **M** `PLAN.md` (session status)

## 9. Stop Conditions Honored

No `SKILL.md` / `udsg-spec.md` / `macros-catalog.md` / `quality-playbook.md` / `udsg-recipes.md` / `references/recipes/*` edits (S1/S2 scope) — except the NEW `references/corpus/README.md`. No eval-suite design (`S4`), no battery (`S5`), no version bump (`S6`). Zero `packages/solver|compiler|renderer`(runtime)`|mcp-server` edits; zero `examples/` golden edits (read only). All versions stay `v1.3.7`; `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` ran before `npm test`.

**Session `DONE` = assembled + mechanically valid + visually reviewed (pending `S4` rubric validation).**
