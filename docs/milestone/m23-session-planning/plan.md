# Milestone-23 — `v1.3.7` Alignment-Aware Topological Positioning (Layout-Level Bend Minimization) | status: DONE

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

### Session Records

| Session | Scope | Commit(s) | Record |
| :--- | :--- | :--- | :--- |
| **Session 1** | Same-`fieldId` `AlignConstraint` integrity (`§1`) | `789e890` | [`m23-session-1/`](../m23-session-1/report.md) |
| **Session 2** | Leaf `AlignConstraint` in `solveTopologicalField` (`§2` — Pass A) | `1f9d86c` · `0dcb36e` | [`m23-session-2/`](../m23-session-2/report.md) |
| **Session 3** | `free`-container wrapper `AlignConstraint` & recursive translation (`§3` — Pass B) | `ec36bc5` · `cf40cb0` | [`m23-session-3/`](../m23-session-3/report.md) |
| **Session 4** | Guarded disjoint-face `1 ↔ 1` cross-rank straightening (`§4`) | `66a2ae3` · `27c4f81` | [`m23-session-4/`](../m23-session-4/report.md) |
| **Session 5** | Golden reconciliation, docs sync, `v1.3.7` release & stress-test (`§5`) | `fc3fba4` | [`m23-session-5/`](../m23-session-5/report.md) · [`stress-test-v1.3.7/`](../m23-session-5/stress-test-v1.3.7/insight-v1.3.7.md) |

**Acceptance:** (a) explicit `AlignConstraint` works authoritatively and deterministically in `topological` fields (including `free` containers and `MountConstraint` hosts) with same-`fieldId` integrity validation; (b) eligible disjoint-face `1 ↔ 1` cross-rank pairs straighten cleanly to `0` bends (`warnings: []`) without breaking M22 outward mount overhangs, peer `nodesep` clearance, `free` containers, or perpendicular `fromPort` L-routes; (c) explicit `endpoint.port` hard-lock contract preserved; (d) byte-identical determinism across repeated runs, 12-golden policy reconciled, full gate green (`v1.3.7`), and marked `DONE`. **Shipped `v1.3.7`** — release commit `fc3fba4`; all **12** goldens byte-identical (`git status examples/` clean, zero diff), gate `npm test` **42 files / 402 tests** + `test:schema` **21** + `test:golden` **12**.
