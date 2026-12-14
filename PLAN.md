# UDSG Implementation Roadmap & Milestone Tracker

> **Where to Read Further (Mandatory Startup Context):**
> - **Architecture, Solver Passes, Primitives & Warning Policy:** [`docs/architecture-note.md`](docs/architecture-note.md) — **read unconditionally at the start of every session** alongside this file (`AGENTS.md` §3).
> - **Engine Guardrails, Sync Checklists & Verification Gate:** [`AGENTS.md`](AGENTS.md)
> - **Full Milestone & Session History:** [`docs/milestone/`](docs/milestone/) — zero-padded legacy folders (`m01/`–`m22/`) and per-session folders (`m{NN}-session-planning/`, `m{NN}-session-{S}/`) from `M23` onward. Only read legacy archives on demand.

---

## Current Baseline

- **Latest Release:** `v1.3.7` (commit `fc3fba4`) · **Scene Graph Schema Version:** `"1.0.0"`
- **Verification Gate (`v1.3.7`):** `npm test` **42 files / 402 tests** · `npm run test:schema` **21 tests** · `npm run test:golden` **12 fixtures** (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`, `uml-usecase`, `uml-activity`, `uml-state`, `uml-communication`, `uml-timing`).
- **Workflow (`AGENTS.md` §3):** Planning sessions write full specs/probes to `docs/milestone/m{NN}-session-planning/plan.md` and record **Confirmed Decisions + flexible Execution Split + Stop Conditions** here. Implementation sessions write full probe/`Delivered`/deviation/gate logs to `docs/milestone/m{NN}-session-{S}/report.md` and update session status here. On milestone `DONE`, hoist enduring invariants to `docs/architecture-note.md` and collapse the milestone into the index below.

---

## Completed Milestone Index

| Milestone | Release | Summary | Key Commit(s) | Archive |
| :--- | :--- | :--- | :--- | :--- |
| **M01** | `v1.0.0` | Schema & Token Validation (`@udsg/schema`, `@udsg/tokens`, `Ajv2020`, `DesignTokenResolver`) | `3cbea37` | [`m01/`](docs/milestone/m01/README.md) |
| **M02** | `v1.0.0` | Macro Compiler (`flowchart`, `sequence`), RFC 6902 patch engine & referential integrity | `6fd4188` | [`m02/`](docs/milestone/m02/README.md) |
| **M03** | `v1.0.0` | 4-Pass Deterministic Layout Solver (`pass1`–`pass4`, Dagre, `polygon-clipping`, channel A*) | `2fbf441` | [`m03/`](docs/milestone/m03/README.md) |
| **M04** | `v1.0.0` | Theme Catalog (4 themes), bundled OFL fonts & deterministic SVG/PNG renderer | `d6a7a54` | [`m04/`](docs/milestone/m04/README.md) |
| **M05** | `v1.0.0` | Standalone `udsg` CLI (`compile`, `patch`, `render`, `validate`) & skill shell script | `4ed0974` | [`m05/`](docs/milestone/m05/README.md) |
| **M06** | `v1.0.0` | Stdio MCP Server (`create_diagram`, `patch_diagram`, `switch_theme`, `inspect_tokens`) & harness configs | `4b60734` | [`m06/`](docs/milestone/m06/README.md) |
| **M07** | `v1.0.0` | Distributable `opencode-plugin-udsg` (`esbuild` standalone bundles, V2+V1 entry, `/tmp` isolation tests) | — | [`m07/`](docs/milestone/m07/README.md) |
| **M08** | `v1.1.0` | `udsg-recipes.md`, `shape: "circle"`, `zone.lane` flush swimlanes, `Glyph.rotation`, compact `polar`, multi-port `[0.2, 0.8]` | — | [`m08/`](docs/milestone/m08/README.md) |
| **M09** | `v1.1.1` | Diamond vertex port pinning, explicit `port` locks, `16px` snap, tight `polar` bounds, header clearance, `trapezoid` | — | [`m09/`](docs/milestone/m09/README.md) |
| **M10** | `v1.2.0` | Declarative `AlignConstraint`, swimlane `column`, label/hairline avoidance, `warnings[]` & MCP `layout` telemetry | — | [`m10/`](docs/milestone/m10/README.md) |
| **M11** | `v1.2.1` | `PATH_CROSSING` post-layout diagnostic & skill remediation guidance | — | [`m11/`](docs/milestone/m11/README.md) |
| **M12** | `v1.2.2` | Collaborative Co-Design Workflow & per-turn MCP tool budget in `SKILL.md` | — | [`m12/`](docs/milestone/m12/README.md) |
| **M13** | `v1.2.3` | Vertical edge-label lateral clearance, `0.5px` label/segment collision tolerance & `48px` `SHORT_SEGMENT` guardrail | — | [`m13/`](docs/milestone/m13/README.md) |
| **M14** | `v1.2.4` | Co-circular polar arcs, `equal-gap` angular distribution, `REGION_OVERLAP` diagnostic & `ring` macro | `28470c7` … `ac39e7e` | [`m14/`](docs/milestone/m14/README.md) |
| **M15** | `v1.2.5` | Shared-trunk orthogonal bus routing, `HierarchyConstraint` & `tree` macro | `932140a` … `0b6892f` | [`m15/`](docs/milestone/m15/README.md) |
| **M16** | `v1.3.0` | UML Expansion Overview (`M16`–`M20`) + Tier-2 primitives (`*_hollow`, `MountConstraint`, `IntervalConstraint` spans, `folded_corner`, `underline`, `person`, `zone.frame`) | `563d86d` … `9cc1873` | [`m16/`](docs/milestone/m16/README.md) |
| **M17** | `v1.3.1` | `sequence` Combined Fragments (`alt`/`opt`/`loop`/`par`/`ref`), hairline `<line>` rules & `cut_corner` tabs | `777f342` … `81b641c` | [`m17/`](docs/milestone/m17/README.md) |
| **M18** | `v1.3.2` | `structure` umbrella macro (Class/Object/Profile/Package/Component/Deployment/Composite) & container/routing hardening | `2db837c` … `d919db4` | [`m18/`](docs/milestone/m18/README.md) |
| **M19** | `v1.3.3` | Behavioral `usecase`, `activity`, and `state` macros + composite-state header & nested-`Field` Dagre bridges | `60a36b8` … `3279e3f` | [`m19/`](docs/milestone/m19/README.md) |
| **M20** | `v1.3.4` | `communication` & `timing` macros + Interaction Overview polish | `5070a08` … `bc6efa9` | [`m20/`](docs/milestone/m20/README.md) |
| **M21** | `v1.3.5` | Pass-4 orthogonal route quality (face-overlap lanes, bend-aware auto-port, atomic re-homing, mount port bias, border-clear stubs/A*) | `e1e6a0d` … `daa6257` | [`m21/`](docs/milestone/m21/README.md) |
| **M22** | `v1.3.6` | Pass-1/Pass-2 `MountConstraint` footprint reservation, `free`-container wrapping, Dagre overhang padding & mounted-port `LABEL_OVERLAP` | `d4f943d` … `afa9a25` | [`m22/`](docs/milestone/m22/README.md) |
| **M23** | `v1.3.7` | Same-`fieldId` `AlignConstraint` integrity, Pass A/B `topological` `AlignConstraint`, & guarded `1 ↔ 1` chain straightening | `7b7c8b3` … `fc3fba4` | [`m23-session-planning/`](docs/milestone/m23-session-planning/plan.md) · [`m23-session-5/`](docs/milestone/m23-session-5/report.md) |

---

## Active & Planned Milestones

### Milestone-24 — `v1.4.0` External Usage Quality & Discoverability (Reproducible Optimal Use, Shipped Knowledge & Objective Measurement) | status: PLAN

**Plan:** [`docs/milestone/m24-session-planning/plan.md`](docs/milestone/m24-session-planning/plan.md) (full findings, probes, External Discoverability Audit, Execution Split).

> Owns the **external-facing quality surface** — distributed skill artifact, shipped references/corpus, and a non-gating measurement harness — treating *“correct and optimal use”* as a first-class external contract. **Zero** solver/diagnostic/telemetry/`examples/` changes. Knowledge base is **open-ended** (`P1`–`P7` traps are a seed).

**Confirmed Decisions (agreed in review — do not re-litigate):**
1. **Frozen `v1.3.7` baseline.** Capture corpus/eval against the frozen dist; a future M25 engine change **must re-baseline**.
2. **Eval stays observational (non-gating); parity tests are gating + deterministic.** The rubric never gates; `npm test` / `test:schema` / `test:golden` stay deterministic.
3. **Ship a harness-agnostic rubric/methodology (`references/clean-room-eval.md`); keep the runnable harness + captured runs repo-only** (`m24-session-4/` design, `m24-session-5/` captures). Prompt suite = a coverage-driven **tiered battery** (Tier 1 family spine + Tier 2 mechanism/trap + Tier 3 quality-bar + discoverability probes), with `P1`–`P7` retained as a regression anchor; interface = 4 MCP tools + `SKILL.md` only.
4. **Open-ended two-axis `Family × Concern` playbook (`references/quality-playbook.md`, `F1`–`F9` × `C1`–`C9`) + a closed 1:1 parity check.** Parity tests enforce the enumerable *schema surface* (10 macros / 10 constraints / 4 field modes / 9 shapes / 9 markers / 10 warning codes / 4 themes); the battery fills the `F·C` grid.
5. **No solver/diagnostic/telemetry changes in M24** (deferred → M25); discovered engine defects are documented here, fixed in M25.
6. **Corpus = canonical `.udsg.json` + `.svg` under the skill tree (no PNGs)**, byte-reproducible on `v1.3.7`; **must not** modify `examples/` goldens.
7. **Six single-mechanism sessions** (S1–S6); the eval workstream splits into suite design (S4) + battery execution (S5).
8. **Recipe rationale pass covers all 17 recipes** in `references/udsg-recipes.md`.
9. **Release target `v1.4.0` (minor)**; `UniversalDiagramSceneGraph.version` stays `"1.0.0"`; all `AGENTS.md` §4 touchpoints sync.
10. **Bundle reality:** `build.mjs` recursively copies the whole skill tree (new assets auto-bundle); M24 adds only a corpus **integrity probe** + `plugin-bundle.test.ts` byte-parity — **zero** `packages/opencode-plugin/src/` changes.
11. **Holistic, coverage-driven capture.** M24 runs a **prioritized slice** of the battery (Tier 1 + highest-value Tier 2/3 + the `P1`–`P7` anchor) in S5; unfilled `F·C` cells are recorded as an explicit **follow-up round**, never a silent hole.
12. **S1 owns a full, free rewrite of `SKILL.md`** (restructure / reorder / merge / re-word; additive-only is *not* the mandate). The pinned `skill-recipes.test.ts` SKILL.md assertions are **re-derived in lockstep** (re-pointed, never deleted) so coverage is preserved/strengthened — see the *SKILL.md Rewrite Contract* in the plan.
13. **Corpus quality = two-window validation (seeded, not final-at-S3).** `S3` assembles the corpus + a mandatory **visual floor** (render-for-review PNGs + a per-entry visual-verdict table); **`S4`'s first rubric application scores the corpus**; **`S6` promotes only rubric-passing entries**. `S3` `DONE` = *assembled + mechanically valid + visually reviewed (pending rubric validation)*. Unresolved entries → explicit **"corpus v2" follow-up round** (mirrors Decision 11).

**Execution Split + Stop Conditions (6 sessions; per-session `status` inline — S1 first):**
1. **S1 — Knowledge base, gap closure & `SKILL.md` full rewrite (`§1`):** author `references/quality-playbook.md` (two-axis `F1`–`F9` × `C1`–`C9`, seeded from `P1`–`P7`); close `distribute`-in-`topological` no-op + `topological` evaluation-order (offset/align/wrap) gaps in `udsg-spec.md`; add `structure` port-width idiom to `macros-catalog.md`; **fully rewrite `SKILL.md`** (per the Rewrite Contract; re-derive `skill-recipes.test.ts` SKILL.md assertions in lockstep) + `REGION_OVERLAP` align-remedy; extend `skill-recipes.test.ts` doc-coverage. **Stop:** no recipes/corpus/eval/version. **Gate:** build + typecheck + `npm test` + `test:schema` + `test:golden` (12 goldens byte-identical). **status: DONE** — commits `62713b7` + `a9fe546` (§5 external-user cleanup) + `f410eae` (SKILL.md full consolidation) + `fee81e3` (warning catalog lifted out of the invariants) + `482d3dc` (reviewer invariant reorder) + `5660731` (strength labels, bounded cleanup loop, anti-patterns) + `9d327ef` (Family→macro table, frequency-ordered warnings, call example) + `bf31601` (reference map ordered most-used-first) + `fb059d7` (Stage-0 triage clarified; −16.9% tokens) · report: [`m24-session-1/report.md`](docs/milestone/m24-session-1/report.md) (gate 42 files/406 tests · schema 21 · golden 12).
2. **S2 — Transferable recipe rationales (`§2`):** add *why* to all 17 recipes (split into `references/recipes/*.md` with `udsg-recipes.md` kept as a stamped index — Additional Scope); keep every `json` block `warnings: []`. **Stop:** no spec/playbook/corpus/eval/version. **Gate:** as above. **status: DONE** — commits `1c83f86` (rationales) + `5076883` (Additional Scope: per-recipe split) · report: [`m24-session-2/report.md`](docs/milestone/m24-session-2/report.md) (gate 42 files/**408** tests · schema 21 · golden 12).
3. **S3 — Shipped reference corpus & bundle enforcement (`§3`):** add `references/corpus/` + index (byte-reproducible) + a mandatory **visual floor** (render-for-review PNGs — not shipped — + a per-entry visual-verdict table); add corpus integrity probe to `build.mjs`; extend `plugin-bundle.test.ts` asset parity + out-of-tree `create_diagram`→`layout`→`patch_diagram` assertion. **Stop:** no eval/version. **Gate:** as above + corpus byte-parity. **Definition of done:** assembled + mechanically valid + visually reviewed (**pending `S4` rubric validation**). **status: DONE** — commit `aa63981` · report: [`m24-session-3/report.md`](docs/milestone/m24-session-3/report.md) (gate 42 files/**411** tests · schema 21 · golden 12; corpus 14/14 byte-parity).
4. **S4 — Clean-room suite design, harness & rubric (`§4`):** ship `references/clean-room-eval.md` (rubric + `F·C` coverage matrix + tiered battery + scoring dims) **and apply the rubric's first scoring to the `S3` corpus** (below-bar entries re-parameterized — engine output is frozen — or recorded as findings; **corpus scorecard**: record the **F8 quantitative/set** family as a `corpus v2` item and prioritize the authored `radar` entry); **plus the gating 1:1 skill↔schema parity test** (Decision 4 / Acceptance (b): enumerate 10 macros / 10 constraints / 4 field modes / 9 shapes / 9 markers / 10 warning codes / 4 themes from the schema source of truth and assert each is referenced across the shipped docs); repo-only staging/verification harness under `m24-session-4/`. **No battery run.** **Observational — do NOT wire into `npm test`.** **Stop:** no version bump. **Gate:** as above.
5. **S5 — Stress-test battery execution, baseline & playbook fill (`§5`):** run the prioritized slice against frozen `v1.3.7` via the S4 harness; captures + `insight-v1.4.0.md` under `m24-session-5/stress-test-v1.4.0/`; append `F·C`-keyed entries to the playbook; record unfilled cells as backlog. **Observational — do NOT wire into `npm test`.** **Stop:** no version bump. **Gate:** as above (battery reported separately).
6. **S6 — `v1.4.0` release, docs hoist & collapse (`§6`):** bump all §4 touchpoints `1.3.7`→`1.4.0` (root/`package-lock` workspace entries/8 packages/`.claude-plugin`/`CLI_VERSION`/`MCP_SERVER_VERSION`/both test assertions/**5 stamped skill doc headers** — `SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, `references/udsg-recipes.md`, `references/semantic-roles.md`; **`references/quality-playbook.md`, `references/clean-room-eval.md`, `references/recipes/*.md`, and `references/corpus/**` (incl. its `README.md`) stay unstamped — never add a header to them**); rebuild plugin; hoist external-contract invariants to `architecture-note.md`/`AGENTS.md`; **reconcile the S2 Additional-Scope drift (F1–F3, F5)** — (F1) the §2 record above is already reconciled (`5076883`, 408 tests) → verify; (F2) note in `m24-session-planning/plan.md` that recipes now live in `references/recipes/*` + a stamped index; (F3) fix `SKILL.md` §7 Reference Map (`udsg-recipes.md` = the *index* of copy-ready recipes, add a `references/recipes/` line) with the guardrails-test reference-map assertions updated in lockstep; (F5) stamp only the 5 stamped docs (as above); **corpus promotion gate** — ship only `references/corpus/` entries with a recorded `S4` rubric pass, unresolved → explicit **"corpus v2" follow-up round**; collapse M24 into the **Completed Milestone Index** + update Current Baseline. **Gate:** full, 12 goldens byte-identical; mark M24 `DONE`.

**Acceptance Target:** An out-of-repo agent has an open-ended two-axis (`Family × Concern`) playbook filled from a coverage-driven clean-room battery, a shipped canonical corpus **validated against the rubric** (below-bar entries → an explicit `corpus v2` follow-up round), and a harness-agnostic non-gating reproduction rubric, with gating parity tests enforcing 1:1 skill↔schema coverage and an out-of-tree MCP workflow, all 17 recipes rationale-annotated and `warnings: []`, unfilled `F·C` cells recorded as an explicit follow-up round, zero engine/`examples/` changes, and full gate green at `v1.4.0`.

### Backlog (`M25`+)

- **Milestone-25 (`v1.4.x` Candidate — "Pit of Success" Telemetry, Silent No-Op Elimination & Macro Ergonomics):** Eliminate silent constraint no-ops and fragile blind spots via engine feedback (`buildLayoutSummary` / `diagnostics.ts` surfacing unsupported-field constraint warnings/hints, collinear pass-throughs, near-parallel bundles, arrow-entry-at-vertex hints), and expose missing macro-level ergonomics (such as `structure` port width/size options) so external agents don't burn patches on internal scene-graph workarounds — deferred from M24 (`v1.4.0`) to avoid false-positive risk and golden churn during external-quality stabilization.
