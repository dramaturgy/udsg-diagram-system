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

> **Stub (ready for `m24-session-planning`).** Extend and finalize against the built `v1.3.7` packages before implementing. **Framing:** treats *“correct and optimal use of the engine”* as a **first-class external contract**, owning the *external-facing quality surface* — the distributed skill artifact, shipped references, and an objective non-gating measurement harness — without modifying the 4-pass solver or layout/routing passes. Its knowledge base is explicitly **open-ended**: today's known gaps are a *seed*, not the scope.

- **Origin & Why:** Out-of-repo agents only see `skills/universal-diagram/` + `fonts/` + MCP `warnings[]` + `layout` AABBs/ports/bends. Quality defects that pass with `warnings: []` (e.g., collinear pass-throughs, Dagre ranking instabilities, semantically-invalid edges observed in the `uml-usecase` fix `f71fe40`) and non-transferable recipe literals currently rely on tacit in-repo knowledge, with no shipped “what good looks like” reference corpus or objective reproduction score. Further seeded by the `v1.3.7` external stress-test (`docs/milestone/m23-session-5/stress-test-v1.3.7/insight-v1.3.7.md`), which exposed undocumented external-agent traps (`DistributeConstraint` silent no-op in `topological`, `OffsetConstraint` pre-align/pre-wrap ordering, `AlignConstraint` `entityIds[0]` inversion, and missing `structure` port-width ergonomics).
- **Candidate Scope:**
  1. Generic, extensible, class-indexed quality/usage knowledge base (`skills/universal-diagram/references/quality-playbook.md` + `SKILL.md` checklist hooks), plus closing documented constraint-ordering/no-op gaps in `references/udsg-spec.md` and `references/macros-catalog.md`.
  2. Rationale annotations across recipes (transferable *why*, not just literals).
  3. Shipped reference corpus bundled in `packages/opencode-plugin/build.mjs` (enforced via `plugin-bundle.test.ts`).
  4. **Clean-room external-agent verification & rubric (non-gating):** Formalize the isolated `/tmp` clean-room harness (using **only** the built `packages/opencode-plugin/` MCP server + `skills/universal-diagram/`, zero repo access) alongside an objective, harness-agnostic reproduction-eval rubric & methodology to measure patch/turn efficiency and surface blind spots.
  5. **Automated skill-to-schema parity tests:** Extend `skill-recipes.test.ts` and `plugin-bundle.test.ts` to enforce 1:1 coverage of schema macros/constraints/shapes/warning codes in shipped skill docs and exercise out-of-tree plugin MCP workflows (`create_diagram` → `layout` telemetry → `patch_diagram`).
  6. *(Deferred → M25)* Eliminating silent constraint no-ops, macro ergonomics, and machine-feedback quality telemetry in `buildLayoutSummary` / `diagnostics.ts`.
- **Blocking Decisions (settle in `m24-session-planning`):**
  1. Target the frozen `v1.3.7` layout before capturing the reference corpus/eval baseline.
  2. Keep the reproduction eval observational only (`npm test` / `test:golden` stay strictly deterministic).
  3. Ship a harness-agnostic clean-room rubric + methodology (fresh-agent runs stay isolated from `packages/*`, `examples/`, and `docs/`).
  4. Bound knowledge capture via eval-discovered backlog growth rather than a closed list.
  5. Keep solver/diagnostic/telemetry changes out of M24 (deferred to M25).
- **Acceptance Target:** An out-of-repo agent using only the distributed skill + MCP tools reproduces the internal quality bar across representative diagram families without repo access, backed by an extensible shipped knowledge base/corpus, stronger automated skill-contract tests, and an objective non-gating clean-room rubric, with all gating suites deterministic and green.

### Backlog (`M25`+)

- **Milestone-25 (`v1.4.x` Candidate — "Pit of Success" Telemetry, Silent No-Op Elimination & Macro Ergonomics):** Eliminate silent constraint no-ops and fragile blind spots via engine feedback (`buildLayoutSummary` / `diagnostics.ts` surfacing unsupported-field constraint warnings/hints, collinear pass-throughs, near-parallel bundles, arrow-entry-at-vertex hints), and expose missing macro-level ergonomics (such as `structure` port width/size options) so external agents don't burn patches on internal scene-graph workarounds — deferred from M24 (`v1.4.0`) to avoid false-positive risk and golden churn during external-quality stabilization.
