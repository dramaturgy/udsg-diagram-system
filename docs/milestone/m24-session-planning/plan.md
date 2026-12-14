# Milestone-24 — `v1.4.0` External Usage Quality & Discoverability (Reproducible Optimal Use, Shipped Knowledge & Objective Measurement) | status: DONE

> **Workflow:** Planning session. Full findings/probes live here; `PLAN.md` carries only the compact summary, **Confirmed Decisions**, and **Execution Split + Stop Conditions**. Implementation sessions write full probe/`Delivered`/deviation/gate logs to `docs/milestone/m24-session-{S}/report.md` and update session status in `PLAN.md`.

**Origin & Why:**
Out-of-repo agents only see `skills/universal-diagram/` + bundled `fonts/` + MCP `warnings[]` + `layout` AABBs/ports/bends. Quality defects that pass with `warnings: []` (collinear pass-throughs, Dagre ranking instabilities, semantically-invalid edges observed in `f71fe40`) and non-transferable recipe literals currently depend on **tacit in-repo knowledge**: there is no shipped *"what good looks like"* reference corpus and no objective reproduction score. The `v1.3.7` external stress-test (`docs/milestone/m23-session-5/stress-test-v1.3.7/insight-v1.3.7.md`) then surfaced documented-but-undiscovered external-agent traps. M24 owns the **external-facing quality surface** (distributed skill artifact, shipped references, non-gating measurement harness) and treats *"correct and optimal use of the engine"* as a first-class external contract — **without** touching the 4-pass solver, routing, or diagnostics.

**Scope:** `skills/universal-diagram/` (`SKILL.md`, `references/{udsg-spec,macros-catalog,udsg-recipes}.md`, new `references/quality-playbook.md`, new `references/clean-room-eval.md`, new `references/corpus/`), `packages/opencode-plugin/build.mjs` (integrity probe only) + `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`, `packages/renderer/__tests__/skill-recipes.test.ts`, release-touchpoint manifests (`package.json`, `package-lock.json`, 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `CLI_VERSION`, `MCP_SERVER_VERSION`), `docs/architecture-note.md`, `AGENTS.md` (§4 if cross-cutting), and `PLAN.md`. **Strictly zero** `packages/solver/`, `packages/compiler/`, `packages/renderer/` (runtime), or `packages/mcp-server/` behavior edits. **Zero** `examples/` golden edits.

---

## Confirmed Decisions (agreed in review — do not re-litigate)

1. **Target the frozen `v1.3.7` layout before capturing the reference corpus / eval baseline (BD1).** M24 touches no solver/diagnostic/telemetry code (Decision 5), so every corpus artifact and eval baseline captured now stays valid. **Dependency to record:** a future M25 solver/routing/diagnostic change **must re-baseline** the corpus + eval (the plan must state this so M25 does not silently invalidate the frozen reference).
2. **Reproduction eval stays observational only; parity tests stay gating (BD2).** The clean-room run (fresh agent, free-form turns) is non-deterministic → **never gates**. `npm test` / `test:schema` / `test:golden` remain strictly deterministic. The **skill↔schema parity tests** (Decision 4) *are* gating and deterministic — they exercise fixed macro inputs through the MCP server. The plan must name this split explicitly so nobody "gates the rubric".
3. **Ship a harness-agnostic clean-room rubric + methodology; keep the runnable harness + captured runs repo-only (BD3).** The *rubric/methodology* ships as `skills/universal-diagram/references/clean-room-eval.md` (external agents see only it). The *runnable harness* + captured runs live repo-only under `docs/milestone/m24-session-4/` (design) + `docs/milestone/m24-session-5/` (execution captures). Fixed prompt suite = a **coverage-driven tiered battery** (Tier 1 family spine + Tier 2 mechanism/trap + Tier 3 quality-bar + discoverability probes), with the M23 `P1`–`P7` prompts retained as a **regression anchor**.
4. **Bound knowledge capture via eval-discovered backlog growth rather than a closed list (BD4), reconciled with a closed parity check.** `references/quality-playbook.md` is **class-indexed and open-ended** on a **two-axis `Family × Concern` taxonomy** (`F1`–`F9` × `C1`–`C9`, below); `P1`–`P7` seed only a few cells and the battery fills the rest (`S5`), one entry per eval-discovered trap. The **parity tests enforce the enumerable *closed* surface 1:1** (10 macros / 10 constraints / 4 field modes / 9 region shapes / 9 markers / 10 warning codes / 4 themes) across the shipped docs. Closure applies to the *schema surface*; openness applies to the *playbook*.
5. **Keep solver / diagnostic / telemetry changes out of M24 (BD5).** Eval-discovered *engine* defects are **documented** (playbook entries) in M24 and **fixed in M25** (silent no-op elimination, macro ergonomics, `buildLayoutSummary`/`diagnostics.ts` feedback).
6. **Reference corpus = canonical scene graphs + SVG under the skill tree (no PNGs).** `skills/universal-diagram/references/corpus/<family>.udsg.json` + `<family>.svg` (+ a `README.md` index), each verified `warnings: []` and byte-reproducible against the frozen `v1.3.7` dist. PNGs omitted to keep the plugin bundle lean (fonts already dominate). Corpus artifacts are **derived snapshots** re-rendered from the frozen dist and namespaced under the skill tree — they must **not** modify `examples/` golden fixtures (golden immutability, `AGENTS.md` §4).
7. **Six single-mechanism implementation sessions** (S1–S6 below); the eval workstream splits into suite **design** (`S4`) and **execution** (`S5`).
8. **Recipe rationale pass covers all 17 recipes** in `references/udsg-recipes.md` (transferable *why*, not just literals).
9. **Release target `v1.4.0` (minor).** `UniversalDiagramSceneGraph.version` stays `"1.0.0"` (additive: new shipped docs/corpus + new gating tests, no schema change). All `AGENTS.md` §4 release touchpoints sync together.
10. **Bundle mechanism reality:** `packages/opencode-plugin/build.mjs` **recursively** `cpSync`s the whole `skills/universal-diagram/` tree → any new skill asset is bundled **automatically** (no per-file `build.mjs` wiring required). Therefore M24 adds only a *corpus integrity probe* to `build.mjs` (mirroring the existing font/skill probes) and enforces byte-parity in `plugin-bundle.test.ts`'s asset list. **Zero** `packages/opencode-plugin/src/` changes.
11. **Holistic, coverage-driven knowledge capture.** The playbook taxonomy is **Family × Concern** (`F1`–`F9` × `C1`–`C9`) rather than mechanism-only, and the clean-room suite is a **tiered battery** mapping probes to `F·C` cells. M24 runs a **prioritized slice** in `S5` (Tier 1 family spine + highest-value Tier 2/3 + the `P1`–`P7` regression anchor) and records the unfilled `F·C` grid as an explicit **follow-up round** — never a silent hole.
12. **`S1` owns a full, free rewrite of `SKILL.md` (not additive-only).** Restructuring headings, reordering, merging, consolidating, and re-wording are in-scope and **not** a scope deviation, subject to the **SKILL.md Rewrite Contract** below. The pinned `skill-recipes.test.ts` SKILL.md assertions are **re-derived in lockstep** (re-pointed, never deleted) so invariant/coverage substance is preserved or strengthened.
13. **Corpus quality = two-window validation (seeded, not final-at-S3).** The shipped corpus is a **seeded** artifact: `S3` assembles it + a mandatory **visual floor** (render-for-review PNGs + a per-entry visual-verdict table); **`S4`'s first rubric application scores the corpus** (below-bar entries re-parameterized — engine output is frozen — or recorded as findings); **`S6` promotes only rubric-passing entries**. `S3` `DONE` = *assembled + mechanically valid + visually reviewed (pending rubric validation)*, never "final quality". Unresolved entries → explicit **"corpus v2" follow-up round** (mirrors Decision 11).

---

## Pre-Verified Findings (read-only probes; executor re-confirms before editing)

### 1. Shipped `v1.3.7` external surface (enumerated from built packages)

| Surface | Members | Count |
| :--- | :--- | :--- |
| Macros | `flowchart, sequence, ring, tree, structure, usecase, activity, state, communication, timing` | 10 |
| Constraints | `contain, track, anchor, interval, offset, distribute, align, hierarchy, mount, enclose` | 10 |
| Field modes | `cartesian, polar, track, topological` | 4 |
| Region shapes | `rectangle, circle, ellipse, diamond, hexagon, cylinder, trapezoid, folded_corner, cut_corner` (+ `boundary_driven` / `derived` modes) | 9 (+2) |
| Markers | `none, arrow_open, arrow_filled, triangle_hollow, diamond, diamond_hollow, circle, circle_hollow, bar` | 9 |
| Warning codes | `LABEL_OVERLAP, LABEL_ON_HAIRLINE, WAYPOINT_STALE, SEGMENT_ON_BORDER, PATH_COLLINEAR_OVERLAP, PATH_CROSSING, PATH_THROUGH_LABEL, PATH_THROUGH_PORT, SHORT_SEGMENT, REGION_OVERLAP` | 10 |
| Themes | `blueprint-light, blueprint-dark, monochrome-print, sketch-whiteboard` | 4 |

- Shipped knowledge today: `SKILL.md` (128 lines) + `references/{macros-catalog.md (701), semantic-roles.md (91), udsg-recipes.md (1069), udsg-spec.md (327)}` + `scripts/validate-and-render.sh`. **No** `quality-playbook.md`, **no** corpus, **no** eval rubric.
- MCP tools: `create_diagram`, `patch_diagram`, `switch_theme`, `inspect_tokens`. Telemetry: `layout` (`regions`/`glyphs` AABBs + `paths` `startPort`/`endPort`/`bendCount`), `warnings[]`, `entityCounts`/`entityIds`, `canvasBounds`.
- Bundle: `plugin-bundle.test.ts` enumerates a **fixed** `relSkillAsset` list + byte-parity; it does **not** assert exhaustiveness, so a new skill file auto-bundled by the recursive copy keeps the suite green even before the asset list is extended.

### 2. Seed-trap mechanisms re-confirmed in-repo (against `packages/solver/pass2-fields.ts`)

- **`DistributeConstraint` is a silent no-op in `topological`.** `distributes.filter((c): c is DistributeConstraint => …)` appears only in `solveTrackField` (`:2213`), `solveCartesianField` (`:2882`), `solvePolarField` (`:3300`); `solveTopologicalField` (`:1300`) never dissects/distributes. (Matches `P1.3` + `P2` insight.)
- **`topological` evaluation order hazard.** In `solveTopologicalField`: `evaluateFieldOffsets` (`:1769`) → Pass A `evaluateFieldAlignments` (`:1806`) → `straightenTopologicalChains` (`:1851`) → `wrapFreeGroupContainers` (`:1874`) → Pass B `evaluateFieldAlignments` (`:1895`) → `evaluateFieldMounts` (`:1982`) → `evaluateFieldEncloses` (`:1990`). So `offset` deltas resolve against a **transient** reference position (pre-align, pre-wrap) — the `P1.4` / `P2.3` fragility. (`track` / `cartesian`: `evaluateFieldAlignments` at `:2750` / `:2991`; `polar` does not evaluate align.)

### 3. Documentation-gap probes (read-only `grep`)

- **Gap A — `distribute`/`topological` no-op undocumented:** `udsg-spec.md` §4.B.6 documents only the angular `spacingMode`; no field-mode applicability statement. `SKILL.md` flags the *polar* radial-alignment limitation only.
- **Gap B — offset ordering undocumented:** `udsg-spec.md` §4.B.4 states "evaluation order (intervals → offsets → hierarchy → align)" but **omits** `wrapFreeGroupContainers` (and Pass-A/B `align` split) — the exact mechanism that makes `offset` deltas fragile (`P1.4`, `P2.3`).
- **Gap C — `structure` port width undocumented:** `StructurePort` is `{ id, label?, position, at?, semanticRole? }` only (no width/size). `macros-catalog.md` §5 has no port-width note; a labeled port sizes to its text, so hitting a target width required an external `patch_diagram` writing `definition.width` (`P3.4`).
- **Gap D — `REGION_OVERLAP` remedy omits align-induced overlap:** `SKILL.md` Invariant 8 + `udsg-spec.md` §5 remedy text do not mention that an explicit `AlignConstraint` can *cause* the overlap (with collateral routing warnings), nor the offset/narrower-scope resolution (`P1.5`, `P6.2`).

### 4. Gate baseline (recorded `v1.3.7`)

- `npm test` **42 files / 402 tests** · `npm run test:schema` **21 tests** · `npm run test:golden` **12 fixtures** (all byte-identical). `skill-recipes.test.ts` verified green this session (**1 file / 8 tests**). `examples/` is clean; all 12 goldens byte-identical.
- Frozen baseline commit: `fc3fba4`.

### 5. Corpus / recipe sizing

- `udsg-recipes.md`: **17** `##` recipes / **19** ```` ```json ```` blocks (all asserted `warnings: []` under `skill-recipes.test.ts`).
- Proposed corpus entries (~10): macro-derived (`auth-sequence`, `org-chart`/`tree`, `class-model`/`structure`, `uml-usecase`, `uml-activity`, `uml-state`, `uml-communication`, `uml-timing`, `sequence-fragments`) + non-macro recipes (`ring`/polar, venn, sankey, radar, pyramid, matrix, swimlane). Exact list finalized in S3 against the frozen dist.

---

## External Discoverability Audit (what an out-of-repo agent gains vs. what stays in-repo)

**Ships (external-facing):**
- `references/quality-playbook.md` — two-axis `Family × Concern` (`F1`–`F9` × `C1`–`C9`) trap KB (S1; filled from the battery in S5).
- `references/clean-room-eval.md` — harness-agnostic rubric + methodology + `F·C` coverage matrix + tiered battery + scoring dims (S4 design; S5 execution).
- `references/corpus/` — canonical `.udsg.json` + `.svg` reference artifacts + index (S3).
- Rationale-annotated `references/udsg-recipes.md` (S2).
- `udsg-spec.md` field-mode applicability matrix + explicit evaluation order; `macros-catalog.md` structure port-width idiom; `SKILL.md` **fully rewritten** — restructured invariants/workflow, playbook + new-reference pointers, gap-closure remedies (S1; assertions re-derived).

**Stays in-repo (never shipped):**
- Runnable clean-room harness + captured runs + scoring logs (`docs/milestone/m24-session-4/` design, `docs/milestone/m24-session-5/stress-test-v1.4.0/` captures).

**Deliberately NOT fixed in M24 (documented as known blind spots → M25):**
- `buildLayoutSummary` / `diagnostics.ts` do not surface unsupported-field/no-op constraint hints, collinear pass-throughs, near-parallel bundles, or arrow-entry-at-vertex. M24 records these as playbook entries; M25 owns engine feedback.

**Parity guarantee:** gating tests assert every macro / constraint / field mode / shape / marker / warning code / theme is referenced across the shipped docs 1:1, so no closed-surface concept can silently vanish from the distributed artifact.

---

## Playbook Taxonomy (two axes) & Coverage-Driven Battery

`quality-playbook.md` is indexed on **Family × Concern**; the clean-room battery fills the grid. Each entry is keyed `F*·C*` with **Symptom → Cause (solver mechanism) → Fix (declarative) → Source (probe id) → Corpus pointer**.

### Axis 1 — Diagram family (`family/*`)

| Key | Family | Built-in macro / composition |
| :--- | :--- | :--- |
| `F1` | Flow & swimlanes | `flowchart` (topological + `lanes[]`) |
| `F2` | Temporal interactions | `sequence` (+ `fragments[]`) |
| `F3` | Structural classifiers | `structure` (class / interface / enum / object / package / component / deployment / profile / composite) |
| `F4` | Behavioral | `usecase`, `activity` (+ Interaction Overview), `state` |
| `F5` | Interaction | `communication`, `timing` |
| `F6` | Hierarchies | `tree` (org charts, decision trees) |
| `F7` | Cyclic / polar | `ring`, radar, radial mindmap |
| `F8` | Quantitative / set | venn, sankey, matrix, pyramid |
| `F9` | Raw atomic compositions | no-macro primitives + the 2 operators |

### Axis 2 — Cross-cutting concern (`concern/*`)

| Key | Concern | Seed content |
| :--- | :--- | :--- |
| `C1` | Constraint semantics & per-mode applicability | silent no-ops (`distribute` in `topological`; `align` not in `polar`); per-constraint × per-mode matrix |
| `C2` | Evaluation order & interaction | offset/align/wrap transient-reference hazard; interval-locked axes; Pass-A/B ordering |
| `C3` | Routing & the 10 warnings | per-code remedy + collateral chains (align → `REGION_OVERLAP` → `PATH_COLLINEAR_OVERLAP`) |
| `C4` | Macro ergonomics & selection | which macro; `structure` port-width idiom; `column`; fragment rules |
| `C5` | Theming & tokens | `semanticRole` choice, `tokenOverrides`, `switch_theme`, `inspect_tokens` |
| `C6` | Patch & iteration discipline | sidecar RFC 6902 shapes, batching, integrity-error recovery |
| `C7` | Scale, density & text | dense graphs, label wrapping/clipping, `maxWidth`, rotated headers |
| `C8` | Quality bar & visual composition | warnings-free defects (collinear pass-throughs, ranking instability, arrow-at-vertex) → ties to `corpus/` |
| `C9` | Discoverability / closed-surface | selecting the right primitive/constraint/shape; 1:1 parity surface |

**Seed state:** `P1`–`P7` populate only `F1·C1/C2/C3`, `F3·C4`, `F4·C1` (≈6 of 81 cells) — visibly sparse by design; the battery fills the rest.

### Coverage-driven battery (tiered, bounded)

1. **Tier 1 — Family spine (≈14):** one canonical build per built-in macro (10) + one per non-macro domain (venn, radar, sankey, matrix, pyramid, swimlane).
2. **Tier 2 — Mechanism/trap matrix (≈8–10):** constraint × applicable-mode probes (incl. missing `cartesian`/`polar`/`hierarchy`/`interval`/`anchor` semantics) + interaction probes (multi-turn refinement, sidecar patch, integrity-error recovery) + theme/token probes.
3. **Tier 3 — Quality-bar, warnings-free (≈4–6):** collinear pass-throughs, ranking instability, arrow-entry-at-vertex, label clipping.
4. **Discoverability probes (≈3):** vague real-user asks testing macro/shape/constraint selection.
5. **Regression anchor:** re-run the fixed `P1`–`P7` prompts (cheap) after the `S1`–`S2` doc changes.
6. **Verification discipline unchanged:** re-solve every executor artifact in-repo against the frozen `v1.3.7` dist (M23's method) — the verification side is scriptable even though the agent runs are manual.

**Bounded in M24 (Decision 11):** `S5` runs Tier 1 + highest-value Tier 2/3 + the `P1`–`P7` anchor; unfilled `F·C` cells are recorded as an explicit **follow-up round**.

---

## Corpus Lifecycle (Quality Validation)

The shipped corpus is the external *"what good looks like"* reference, so it is gated for **quality**, not only determinism (Decision 13). The windows:

1. **`S3` — assemble + visual floor.** Land the entries under the mechanical gate (`warnings: []` + byte-reproducibility) **and** render one PNG per entry **for review only** (PNGs never shipped), recording a per-entry **visual-verdict table** (`✓ composition` / `✗ issue + note`) in the report. A `✗` is re-parameterized now or recorded as a below-bar finding.
2. **`S4` — objective rubric score.** The rubric's **first application is to the `S3` corpus**: produce a corpus scorecard; below-bar entries are re-parameterized (preferred) or recorded as findings/M25 backlog.
3. **`S6` — promotion gate.** An entry ships only with a recorded `S4` rubric pass; unresolved entries → explicit **"corpus v2" follow-up round** (Decision 11 pattern).

**Bounded by the engine:** M24 changes no solver/routing, so a below-bar entry is fixed by **choosing a better scene/parameters**, never by engine changes; if a family's best output is still mediocre, that is an **M25 finding**, not an M24 failure.

---

## SKILL.md Rewrite Contract (full-rewrite authorization)

M24 treats `SKILL.md` as a **rewritable** central artifact, not an append-only file (Decision 12). `S1` owns the rewrite; later sessions (`S3`/`S4`) only materialize the reference files that `S1`'s rewrite points to. The rewrite is an explicit gated deliverable, so it cannot be blocked by the additive-only framing nor accidentally weaken the guardrail tests.

**Authorization.** The rewrite may restructure headings, reorder, merge, consolidate, and re-word freely, and **should improve token efficiency** (SKILL.md is always in agent context). Additive/surgical-only edits are **not** the mandate; a full rewrite is **not** a scope deviation.

**Must survive by substance (rephraseable / reorderable):**
- The **9 core invariants**: zero spatial math; token-only styling; sidecar (`.udsg.json`) preservation; strict MCP/repo hygiene + 2 / up-to-3-call budget; no unsolicited titles/footers; `shape: 'circle'` badges; prefer `port` over `waypoints`; inspect `layout`/`warnings[]` (never read `.svg`); straighten `bendCount >= 2` via align/ports.
- All **10** warning codes + remedies; the co-design workflow (Stages 0–3); the semantic-role defaults table; shapes/markers/ports/frames/UML notes; solver gotchas; the pre-delivery checklist.

**May change freely:** heading structure, ordering, prose, consolidation, and length (target: equal or better token efficiency).

**Must update in lockstep (re-derive, never delete) — `AGENTS.md` §4 "Never Weaken Tests":**
- `packages/renderer/__tests__/skill-recipes.test.ts`: the *token-efficiency & visual guardrails* test (~40 assertions), the version-header alignment test, and the Tier-2-primitives / M22-mount doc tests (their SKILL.md subsets) — **re-pointed to the new tokens** so coverage is preserved or strengthened.
- The two hardcoded warning-code allowlists in `skill-recipes.test.ts` stay synced.
- `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` bundled-`SKILL.md` byte-parity: run `npm run build` before `npm test`.
- Keep the version header (`v1.3.7`; bumped in `S6`).

**Deliverable edges:** `S1` rewrites `SKILL.md` *and* re-derives the assertions in the same session (gate green), including forward pointers to the new references (`quality-playbook.md`; `corpus/` and `clean-room-eval.md` materialized in `S3`/`S4`). No later session edits `SKILL.md`.

---

## Execution Split (6 Atomic Sessions — Stop Conditions for Executor Agents)

Pick up the first session whose sections are still `status: TODO`. **Sessions S1–S5 keep all versions at `v1.3.7`, add zero `examples/` golden edits, and change zero solver/compiler/renderer/MCP runtime code.** S6 syncs docs, hoists invariants, and ships `v1.4.0`.

1. **Session 1 — Skill Knowledge Base, Constraint-Semantics Gap Closure & `SKILL.md` Full Rewrite (`quality-playbook.md` + spec/catalog + `SKILL.md` rewrite):**
   - **Goal:** Author `skills/universal-diagram/references/quality-playbook.md` (two-axis `Family × Concern` — `F1`–`F9` × `C1`–`C9` — seeded from `P1`–`P7` with `Symptom → Cause → Fix → Source`). Close **Gaps A/B** in `references/udsg-spec.md` (§4.B: field-mode applicability matrix + explicit `topological` evaluation order incl. `wrapFreeGroupContainers` and Pass-A/B `align`, with the transient-reference warning) and **Gap C** in `references/macros-catalog.md` (§5 `structure`: no macro-level port width + `definition.width` patch idiom). **Fully rewrite `SKILL.md`** (Decision 12 + *SKILL.md Rewrite Contract*): restructure/consolidate freely while preserving the 9 core invariants + all 10 warning codes + workflow/roles/gotchas/checklist by substance, absorb the gap closures (offset/align ordering gotcha; align-induced `REGION_OVERLAP` remedy — **Gap D**), add forward pointers to the new references (playbook; `corpus/` + `clean-room-eval.md` materialized in `S3`/`S4`), and **re-derive the pinned `skill-recipes.test.ts` SKILL.md assertions in lockstep** (never delete). Extend `packages/renderer/__tests__/skill-recipes.test.ts` with doc-coverage assertions (playbook exists + axis headers + seed markers; spec applicability matrix; catalog port-width idiom). Register the new doc in the version-header alignment test and the `plugin-bundle.test.ts` asset list.
   - **Stop here:** Do NOT annotate recipes (`S2`), ship a corpus (`S3`), design the eval suite (`S4`), run the battery (`S5`), or bump the version (`S6`). Keep all versions at `v1.3.7`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical), mark `§1` `status: DONE` in `PLAN.md` with commit hash + gate counts, and stop.

2. **Session 2 — Transferable Recipe Rationales (`references/udsg-recipes.md`):**
   - **Goal:** Add a transferable **why** (the governing solver rule / failure it avoids) to **all 17** recipes — not just the literals — while keeping every ```` ```json ```` block compiling/solving/rendering `warnings: []` under `skill-recipes.test.ts`. Extend `skill-recipes.test.ts` with a lightweight rationale-present assertion (e.g. a per-recipe rationale marker).
   - **S6 note (reconciled):** the recipes were delivered **split** — one file per recipe under `references/recipes/*.md` (17 files, unstamped), with `references/udsg-recipes.md` retained as the stamped **index** that links to them. This supersedes the "in `references/udsg-recipes.md`" phrasing above; the split is recorded in `m24-session-2/report.md` §9. `SKILL.md` §7 now names `references/udsg-recipes.md` as the index and adds a `references/recipes/` entry (drift `F3`).
   - **Stop here:** No spec/catalog/playbook edits (`S1`), corpus (`S3`), eval design (`S4`), battery (`S5`), or version bump (`S6`). Keep all versions at `v1.3.7`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical), mark `§2` `status: DONE`, and stop.

3. **Session 3 — Shipped Reference Corpus & Bundle Enforcement (`references/corpus/` + `build.mjs` probe + `plugin-bundle.test.ts`):**
   - **Goal:** Add `skills/universal-diagram/references/corpus/` — curated canonical `<family>.udsg.json` + `<family>.svg` (+ `README.md` index), each `warnings: []` and **byte-reproducible** by re-solving from the frozen `v1.3.7` dist (do **not** modify `examples/`). Add a corpus **integrity probe** to `packages/opencode-plugin/build.mjs` (mirroring the existing font/skill probes). Extend `plugin-bundle.test.ts`'s byte-parity asset list with the corpus files, and add an **out-of-tree MCP workflow parity assertion** (`create_diagram` → read `layout` telemetry → `patch_diagram`, asserting `warnings: []` / `bendCount` on a fixed input). Add a mandatory **visual floor** (Decision 13): render one PNG per corpus entry **for review only** (into `docs/milestone/m24-session-3/`, NOT shipped) and record a per-entry **visual-verdict table** in the report (`✓ composition` / `✗ issue + note`); a `✗` is re-parameterized now or recorded as a below-bar finding for the `S4` rubric scorecard.
   - **Stop here:** No eval suite design/battery (`S4`/`S5`) or version bump (`S6`). Keep all versions at `v1.3.7`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical; corpus byte-parity green), mark `§3` `status: DONE` as *assembled + mechanically valid + visually reviewed (**pending `S4` rubric validation**)*, and stop.

4. **Session 4 — Clean-Room Suite Design, Harness & Rubric (`clean-room-eval.md` shipped; harness repo-only):**
   - **Goal:** Ship `skills/universal-diagram/references/clean-room-eval.md` — a **harness-agnostic** rubric + methodology + the two-axis **`F1`–`F9` × `C1`–`C9` coverage matrix** + the **fixed tiered battery** (Tier 1/2/3 + discoverability probes + the `P1`–`P7` regression anchor; interface = the 4 MCP tools + `SKILL.md` only) + objective scoring dims (turns-to-clean-baseline, `patch_diagram` count, blind-spot count → backlog). **Then apply the rubric's first scoring to the `S3` corpus (Decision 13)** — produce a corpus scorecard (**record the `F8` quantitative/set family as a `corpus v2` item; prioritize the authored `radar` entry**); below-bar entries are re-parameterized (preferred; engine output is frozen) or recorded as findings/M25 backlog. **Also add the gating 1:1 skill↔schema parity test (Decision 4 / Acceptance (b)):** enumerate the closed surface (10 macros / 10 constraints / 4 field modes / 9 region shapes / 9 markers / 10 warning codes / 4 themes) programmatically from `packages/schema/udsg.types.ts` + `packages/solver/diagnostics.ts` and assert every member is referenced across the shipped docs (so it cannot drift). Formalize the runnable isolated `/tmp` staging + in-repo verification harness (built `packages/opencode-plugin/` bundle ONLY, zero repo access) under `docs/milestone/m24-session-4/` with a `report.md`. Register `clean-room-eval.md` doc-coverage + external-contract ban-list + `plugin-bundle.test.ts` asset entry; do **not** add it to the version-alignment test (it is intentionally unstamped). **No battery execution in this session.**
   - **Stop here:** Do NOT run the battery (`S5`), fill `quality-playbook.md` from it (`S5`), or bump the version (`S6`). Keep all versions at `v1.3.7`. Non-gating — do not wire into `npm test`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical), mark `§4` `status: DONE`, and stop.

5. **Session 5 — Stress-Test Battery Execution, Baseline & Playbook Fill (`stress-test-v1.4.0/`, `quality-playbook.md`):**
   - **Goal:** Run the **prioritized slice** (Tier 1 family spine + highest-value Tier 2/3 + the `P1`–`P7` regression anchor) against the frozen `v1.3.7` dist via the `S4` harness. Capture per-probe artifacts (`.udsg.json` / `.svg` / `.png`), verbatim `Pn-session-log-excerpt.md`, and in-repo re-verification under `docs/milestone/m24-session-5/stress-test-v1.4.0/` with an `insight-v1.4.0.md` (M23's method). Append `F·C`-keyed entries to `references/quality-playbook.md`; record unfilled cells as the follow-up-round backlog. Extend `skill-recipes.test.ts` playbook-coverage assertions with the filled entries.
   - **Stop here:** Do NOT bump the version (`S6`). Keep all versions at `v1.3.7`. Non-gating — do not wire into `npm test`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical) with the battery **reported separately** (rubric score + backlog), mark `§5` `status: DONE`, and stop.

6. **Session 6 — `v1.4.0` Release, Docs Hoist & Milestone Collapse:**
   - **Goal:** Bump `1.3.7` → `1.4.0` across **every** `AGENTS.md` §4 touchpoint — root `package.json`, `package-lock.json` (workspace entries only; zero dependency/`"libc"` churn), all **8** `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (version-header assertions), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` — plus the **5 stamped** `skills/universal-diagram/` doc headers (`SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, `references/udsg-recipes.md`, `references/semantic-roles.md`) → `v1.4.0`; **`references/quality-playbook.md`, `references/clean-room-eval.md`, `references/recipes/*.md`, and `references/corpus/**` (incl. its `README.md`) are intentionally unstamped — never add a header to them** (supersedes the original planning note that listed `quality-playbook.md` + `clean-room-eval.md` as stamped) (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`). Rebuild `packages/opencode-plugin/`. Hoist the enduring external-contract invariants to `docs/architecture-note.md` (new external-contract/shipped-knowledge section) and `AGENTS.md` §4 if cross-cutting. **Reconcile the S2 Additional-Scope drift (F1–F3, F5):** (F1) the `PLAN.md` §2 record is already reconciled by the planning session (`5076883`, 408 tests) — verify it survived; (F2) note in this planning spec that recipes now live in `references/recipes/*` + a stamped index; (F3) fix `SKILL.md` §7 Reference Map (`udsg-recipes.md` = the *index* of copy-ready recipes, add a `references/recipes/` line) with the guardrails-test reference-map assertions updated in lockstep; (F5) stamp only the 5 stamped docs (as above). **Corpus promotion gate (Decision 13):** ship only `references/corpus/` entries with a recorded `S4` rubric pass — cite `docs/milestone/m24-session-4/corpus-scorecard.md`'s per-entry column, not a restatement; unresolved entries → explicit **"corpus v2" follow-up round**. **S4 follow-up note:** the gating 1:1 skill↔schema parity test is **intentionally M25-coupled** (a schema-surface addition updates the shipped docs *and* its counts together). **S5 follow-up note:** fix the repo-only S4 harness (`docs/milestone/m24-session-4/harness/probes.mjs`) malformed `structure`-ports scripted input, and widen `prioritizedSlice()` to include the authored Tier-2 mechanism probes; also scope the Acceptance-(a) wording to *mechanism-verified + artifact-reproducible (a blind external-agent reproduction remains a follow-up)*. Collapse M24 into the **Completed Milestone Index** and update the **Current Baseline** in `PLAN.md`; mark M24 `DONE`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens byte-identical) — mark `§6` **and** Milestone-24 `status: DONE` with commit hash(es) and exact gate counts.

## Session Records

| Session | Scope | Commit(s) | Record |
| :--- | :--- | :--- | :--- |
| **Session 1** | Knowledge base, constraint-semantics gap closure & `SKILL.md` full rewrite (`§1`) | `62713b7` `a9fe546` `f410eae` `fee81e3` `482d3dc` `5660731` `9d327ef` `bf31601` `fb059d7` | [`m24-session-1/`](../m24-session-1/report.md) |
| **Session 2** | Transferable recipe rationales (`§2`) | `1c83f86` `5076883` | [`m24-session-2/`](../m24-session-2/report.md) |
| **Session 3** | Shipped reference corpus & bundle enforcement (`§3`) | `aa63981` | [`m24-session-3/`](../m24-session-3/report.md) |
| **Session 4** | Clean-room suite design, harness & rubric (`§4`) | `79a3d7a` `b7f78ca` | [`m24-session-4/`](../m24-session-4/report.md) |
| **Session 5** | Stress-test battery execution, baseline & playbook fill (`§5`) | `46b7b02` | [`m24-session-5/`](../m24-session-5/report.md) · [`stress-test-v1.4.0/`](../m24-session-5/stress-test-v1.4.0/insight-v1.4.0.md) |
| **Session 6** | `v1.4.0` release, docs hoist & milestone collapse (`§6`) | `__RELEASE_COMMIT__` | [`m24-session-6/`](../m24-session-6/report.md) |

**Acceptance:** (a) an out-of-repo agent using only the distributed skill + MCP tools has an **open-ended, two-axis (`Family × Concern`) quality playbook filled from a coverage-driven clean-room battery**, a shipped canonical reference corpus **validated against the rubric** (below-bar entries → an explicit `corpus v2` follow-up round), and a harness-agnostic non-gating reproduction rubric/methodology, with all known `v1.3.7` external traps documented and the unfilled `F·C` grid recorded as an explicit follow-up round (scoped: the captures are **mechanism-verified + artifact-reproducible** against the frozen dist — a *blind* external-agent reproduction run remains a follow-up); (b) gating parity tests enforce 1:1 skill↔schema coverage (10 macros / 10 constraints / 4 field modes / 9 shapes / 9 markers / 10 warning codes / 4 themes) and exercise an out-of-tree `create_diagram` → `layout` → `patch_diagram` workflow; (c) all 17 recipes carry transferable rationales and still solve `warnings: []`; (d) the reference corpus is byte-reproducible against the frozen baseline, bundled in the plugin, and **validated against the rubric** (below-bar entries recorded as a `corpus v2` follow-up round); (e) **zero** solver/diagnostic/telemetry/`examples/` changes, all **12** goldens byte-identical, full gate green, `v1.4.0` shipped and M24 marked `DONE`.
