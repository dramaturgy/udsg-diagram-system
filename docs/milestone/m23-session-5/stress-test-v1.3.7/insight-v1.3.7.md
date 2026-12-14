# External Stress-Test Insights — `v1.3.7` (out-of-repo executor runs)

> **Purpose.** Exercise the **shipped** `v1.3.7` artifact (OpenCode/Claude plugin + `universal-diagram` skill + `udsg` MCP tools) from an **external project with no repo access**, using a fixed prompt suite, and record each probe's observed behaviour plus the resulting engine/doc insight. Insights feed **Milestone-24** (external usage quality & discoverability). Probes are logged chronologically; **each new run appends a new subsection.** Verification is always done **in-repo** by re-solving the executor's artifact against the built `dist/` — never by trusting the executor's report verbatim. Each probe's compiled artifacts (`<Pn>-*.{udsg.json,svg,png}`) and its verbatim `Pn-session-log-excerpt.md` live in `diagrams/`.

**Probe log** (status is per-probe; pending probes are placeholders until run):

| Probe | Scene / ask | Status | Discriminating signal | Insights |
| :--- | :--- | :--- | :--- | :--- |
| **P1** | `flowchart` (TB) `N1 → {N2, N3}`; align `N2`→`N1` on `x`-center | ✅ run | centers snapped; induced `REGION_OVERLAP`; `DistributeConstraint` no-op | §P1 (1–5) |
| **P2** | `free`-container wrapper align + subtree translation (`structure` packages) | ✅ run | rigid subtree `dx`; port pinned; offset-delta drift; order-sensitive anchor | §P2 (1–5) |
| **P3** | `structure` two components + opposing wide ports | ✅ run | `bendCount == 0` **but §4 not exercised** (port-targeted edge; overlapping faces) — validates M22's 48px lane | §P3 (1–5) |
| **P4** | `flowchart` decision `right`-locked branch | ✅ run | `right→top` stays `1` bend; explicit-port contract honored; §4 not reached (outDeg=2 + explicit lock) | §P4 (1–5) |
| **P5** | Same-`fieldId` integrity rejection (cross-field `AlignConstraint`) | ✅ run | patch **rejected** (`ReferentialIntegrityError`, atomic) — M23 §1 hit exactly | §P5 (1–5) |
| **P6** | Authoritative snap surfaces `REGION_OVERLAP` (same-rank siblings) | ✅ run | identical `centerX` **and** `REGION_OVERLAP` (+ downstream `PATH_COLLINEAR_OVERLAP`, bends 0→2) | §P6 (1–5) |
| **P7** | Dense multi-branch order-fulfillment `flowchart` (track/swimlanes, 16 edges, 2 rework loops) | ✅ run | `warnings: []`, max `2` bends; topological baseline mis-ranked the entry node; cross-lane `SEGMENT_ON_BORDER` resolved | §P7 (1–5) |
| P8–P10 | *(suite stopped at P7 — not run)* | — | — | — |

## §P1 — Topological `AlignConstraint` on a fork (`flowchart` `N1 → {N2, N3}`) — verified 2026-12-13

**Prompt intent:** in a `topological` `flowchart` (TB), align `N2` to `N1` on `x`-center via an explicit `AlignConstraint`; expect `N1.centerX == N2.centerX` and `warnings: []`.

**Executor report (gist):** *"the solver correctly snapped the centers but flagged `REGION_OVERLAP` between `N2` and `N3` (Dagre centers `N1` over the sibling pair, so `N2` landed on top of `N3`); the added offset resolved it. A `DistributeConstraint` was tried first but is a no-op in `topological` fields, so it was removed."*

**Artifact:** `docs/milestone/m23-session-5/stress-test-v1.3.7/diagrams/P1-flowchart.{udsg.json,svg,png}` — `udsg validate` ✅ (1 field / 3 regions / 2 paths / 3 glyphs); final constraints = `align(N1, N2, x, center)` + `offset(N3 = N2 + dx:26)`.

**Re-verified in-repo** (read-only probe `/tmp/opencode/p1-check.mjs` against built `v1.3.7` `dist/`, three-way solve):

| State | `N1.centerX` | `N2.centerX` | `N3.x` | `warnings` |
| :--- | :--- | :--- | :--- | :--- |
| baseline (no align / no offset) | 127.03 | 184.50 | 32 | `[]` |
| align only | 127.03 | **127.03** | 32 | `REGION_OVERLAP[reg_N2, reg_N3]` |
| final (align + offset) | 127.03 | **127.03** | 181.10 | `[]` |

**Insights:**
1. **M23 §2 confirmed end-to-end in an external project.** The explicit `AlignConstraint` snapped (`N1.centerX == N2.centerX == 127.03`) with both connectors `0`-bend; on `v1.3.6` the same scene left `N2.centerX = 184.50` (the documented silent no-op).
2. **Authoritative snap → induced `REGION_OVERLAP` is correct, not a defect.** Dropping the offset reproduces `REGION_OVERLAP[reg_N2, reg_N3]` (~9.5px), exactly the M23 §2 "never silently drop an explicit align" decision. **Coverage note:** Dagre centers `N1` over the `N2`/`N3` pair, so aligning `N2` to `N1` *must* collide with `N3` (this is the **P6** case) — the probe therefore lands on the authoritative-snap path, not a clean §2-only snap. A rank-separated **chain** (`N1 → N2 → N3`) is the shape that would isolate §2 (recorded for coverage awareness; the prompt is intentionally fixed).
3. **`DistributeConstraint` is a silent no-op in `topological` fields (doc gap).** Verified in `packages/solver/pass2-fields.ts`: distributes are filtered/evaluated only in `solveTrackField` / `solveCartesianField` / `solvePolarField`, never `solveTopologicalField`. The skill docs flag the *polar* limitation ("no radial alignment") but say nothing about `topological` + `distribute`, so an external agent burned a patch discovering it. → **M24 knowledge-base entry.**
4. **`OffsetConstraint` is evaluated *before* the Pass-A `AlignConstraint` in `solveTopologicalField` (undocumented ordering).** `evaluateFieldOffsets` (L1769) precedes the align (L1805), so `offset(N3 = N2 + 26)` resolved against `N2`'s **pre-align** Dagre position (`155.10`) → `N3.x = 181.10`; then `N2` moved to `97.63`, leaving a `24.68px` gap. Clean and deterministic here, but the `dx` is implicitly tuned to Dagre's pre-align placement — a fragile pattern the docs don't warn about. → **M24 knowledge-base + `udsg-spec.md` §4.B.6/§4.B.7 candidate.**
5. **`REGION_OVERLAP` remedy text does not cover align-induced overlap.** `SKILL.md` Invariant 8's remedy ("widen container padding/gaps, reduce card widths/labels, or switch to a `ring` / polar layout") doesn't mention that an explicit `AlignConstraint` can *cause* the overlap, nor the offset / narrower-scope resolution. → **M24 knowledge-base entry.**

**Disposition:** no engine change indicated (behaviour is correct and matches the M23 §2 contract). Candidate doc/knowledge-base additions recorded for M24 (insights 3–5). The prompt is intentionally fixed (stress-test input); its outcome — including the induced `REGION_OVERLAP` — is the recorded insight. No `v1.3.7` code or golden impact.

## §P2 — `free`-container wrapper align + rigid subtree translation (`structure` packages) — verified 2026-12-13

**Prompt intent:** a `structure` package diagram with `pkg_core` (nested `pkg_internal` holding two classes, plus a border-mounted `left` port `api`) and a sibling `pkg_ui`; center-align `pkg_ui` under `pkg_core` along `x`; verify the whole `pkg_core` subtree translates rigidly and the port stays pinned; `warnings: []`.

**Executor report (gist):** built via `structure` macro + `patch_diagram` (Recipe-5 pattern); added `cst_offset_ui` (places `pkg_ui` below `pkg_core`) + `cst_align_pkg` (`align`, `entityIds: [pkg_ui, pkg_core]`, `x`, `center`). Reports `warnings: []`, whole `pkg_core` subtree moved `dx = −1.375`, port pin preserved; flags (1) a bare align overlaps the two packages (same Dagre rank) so an offset was needed first, and (2) `DistributeConstraint` inert in this field.

**Artifact:** `docs/milestone/m23-session-5/stress-test-v1.3.7/diagrams/P2-package.{udsg.json,svg,png}` — `udsg validate` ✅ (1 field / 9 regions / 0 paths / 6 glyphs); final constraints = `offset(pkg_ui = pkg_core + (0, 285))` + `align([pkg_ui, pkg_core], x, center)`.

**Re-verified in-repo** (read-only probes `/tmp/opencode/p2-check*.mjs` against built `v1.3.7` `dist/`; absolute coords are per-solve — normalization shifts each scene):

| State | `pkg_core` (x, y) | `pkg_ui` (x, y) | `warnings` |
| :--- | :--- | :--- | :--- |
| baseline (no offset / align) | (48, 79.4) | (601.19, 156.4) | `[]` |
| align only | (412.59, 79.4) | (601.19, 156.4) | `REGION_OVERLAP` ×2 |
| offset only | (48, 79.4) | (32, 317) | `[]` |
| final (offset + align) | (46.63, 79.4) | (235.22, 317) | `[]` |

Final AABBs reproduce the executor's table exactly. Rigid-translation deltas (final − baseline): `pkg_core` / `pkg_internal` / `CoreService` / `CoreStore` / `api` port all `dx = −1.37`, `dy = 0`; `pkg_ui` `dx = −365.97`, `dy = +160.6`. Port pin `api.x − pkg_core.x = −14.63` in **both** baseline and final.

**Insights:**
1. **M23 §3 (Pass B `free`-wrapper align + recursive translation) verified end-to-end externally.** `pkg_core` is a `free` container; the align names it as the movable, so its **whole subtree translated rigidly** — nested `pkg_internal`, both classes, and the `left` `api` port all `dx = −1.37` — with the port pin preserved (`−14.63` pre/post) and `warnings: []`.
2. **`AlignConstraint` is order-sensitive — `entityIds[0]` is the fixed anchor.** The executor wrote `entityIds: [pkg_ui, pkg_core]` while describing "`pkg_ui` centred on `pkg_core`"; that made **`pkg_core`** the mover (the wrapper), which is exactly what exercised §3. Ordered `[pkg_core, pkg_ui]`, the non-wrapper `pkg_ui` would have moved and Pass B would not have run. The skill docs state `entityIds[0]` is the anchor, but agents can still invert the intent without noticing.
3. **`OffsetConstraint` deltas drift when the reference is a `free` container (topological).** Authored `pkg_ui = pkg_core + (0, 285)` yields an observed relative delta of `(−16, +237.6)` (offset-only solve) — the `dy` is off by `−47.4px`. Root cause: offsets run **before** `wrapFreeGroupContainers` / mount / enclose finalize the reference's bounds, so `pkg_core`'s top-left moves by `(+16, +47.4)` after the offset while `pkg_ui` stays put. **Pre-existing** (verified: `v1.3.6` already ran `evaluateFieldOffsets` → `wrapFreeGroupContainers` with no align between; M23 §2 inserted the align, it did not reorder offsets vs wrapping). Generalises §P1.4 (offsets resolved against a transient reference position). → **M24 knowledge-base + `udsg-spec.md` §4.B.6 candidate.**
4. **Same-rank collision recurs.** As in §P1, two unconnected packages land in the same Dagre rank, so a bare `x`-align collides (`REGION_OVERLAP` ×2); the executor again used an offset workaround. A rank relationship (a dependency arrow or containment) established **before** aligning is the shape that would avoid the workaround (recorded for coverage awareness; the prompt is intentionally fixed). `DistributeConstraint` inert in `topological` (already logged in §P1.3).
5. **Emerging external idiom:** "offset below, then align" is becoming the de-facto pattern for *"place B under A and centre it"* in `topological` fields — a candidate entry for the M24 quality playbook.

**Disposition:** no engine change indicated (all behaviour matches the M23 contract; insight 3 is pre-existing and out of M23 scope). Candidate doc/knowledge-base additions recorded for M24 (insights 3–5). The prompt is intentionally fixed; its outcome (same-rank collision + offset workaround) is the recorded insight. No `v1.3.7` code or golden impact.

## §P3 — Two `structure` components with opposing wide ports — verified 2026-12-13

**Prompt intent:** two compact `structure` components `u`/`v` joined by a single `u → v` dependency; `u` gets a wide named `left` port (~160px), `v` a wide named `right` port (~160px) on opposite sides; expect the connector to be a straight `bendCount: 0` run with `warnings: []` (no `SHORT_SEGMENT`) — i.e. reproduce M23 §4 "Finding B".

**Executor report (gist):** built with the `structure` macro; labeled ports size to their text (~37–46px), so it patched `definition.width = 160` on both ports; chose field direction `RL` so the two named ports face each other; reports `path_u_to_v` `startPort: left` / `endPort: right`, **`bendCount: 0`**, **`warnings: []`**, ports facing across a **48px** lane (`v`'s right port ends at x=311.8, `u`'s left port starts at x=359.8). Also measured an alternative "ports facing away" arrangement at `bendCount: 4`.

**Artifact:** `docs/milestone/m23-session-5/stress-test-v1.3.7/diagrams/P3-component.{udsg.json,svg,png}` — `udsg validate` ✅ (1 field / 6 regions / 1 path / 6 glyphs); field `direction: "RL"`; the dependency `path_u_to_v` targets the **ports** (`reg_port_u_left` → `reg_port_v_right`); both port regions have `definition.width: 160`.

**Re-verified in-repo** (read-only probes `/tmp/opencode/p3-check*.mjs` against built `v1.3.7` `dist/`):

| Variant | `bends` | `u.centerX` | `v.centerX` | `warnings` |
| :--- | :--- | :--- | :--- | :--- |
| as-built (`RL`, path → ports) | **0** | 536.66 | 134.89 | `[]` |
| `RL`, path → bodies | 0 | 536.66 | 134.89 | `[]` |
| `TB`, path → bodies | 0 | 211.89 | 134.89 | `[]` |
| `LR`, path → bodies | 0 | 208.89 | 456.66 | `[]` |
| `TB`, bodies 60w + outward port `dx±40` | 0 | 231.89 | 114.89 | `[]` |

Executor's numeric claims all reproduce: `startPort: left` / `endPort: right`, `bendCount: 0`, `warnings: []`, lane gap **48px**, ports **160px**.

**Insights:**
1. **Executor's report is accurate**, and its *mechanism* explanation is correct — but it validates **M22's outward-overhang lane reservation**, not M23 §4. The connector length is **exactly 48px** (`u`'s left port at 359.77 minus `v`'s right port end at 311.77), i.e. precisely the `SHORT_SEGMENT` threshold: `>= 48` so no warning, held at the boundary by the M22 lane.
2. **P3 as designed/executed does NOT exercise M23 §4 (coverage gap — it lands on the M22/M21 paths instead).** Two independent reasons: (a) the dependency **targets the mounted ports**, and `straightenTopologicalChains` explicitly excludes mounted-port-targeted edges (`if (mountedEntityIds.has(rawStart) || mountedEntityIds.has(rawEnd)) continue`); (b) the 160px ports intrude 80px, so the Pass-1 host expansion makes the component bodies ~194px wide — `u`/`v` then **overlap** on the cross-axis, so M21's face-overlap straight lane yields the 0-bend run and §4's `crossOverlap <= 0` gate is never met. Every variant I tried (RL/TB/LR, port- vs body-targeted, 60px bodies with outward `dx±40` ports) stays at `bends = 0` with `u.centerX ≠ v.centerX` — i.e. §4 never fires.
3. **`u.centerX ≠ v.centerX` in every variant** confirms §4 was not the cause (a §4 straightening would equalise the cross-axis centers).
4. **The `structure` macro exposes no macro-level port width.** Labeled ports size to their text (~37–46px for `"left"`/`"right"`), so hitting a specific port width required a post-compile `patch_diagram` writing `definition.width`. Usability gap → **M24 candidate** (expose port size, or document the patch idiom).
5. **Coverage note:** a scenario that *would* exercise §4 must (a) connect the component **bodies** (`u → v`) with the wide ports **decorative/un-targeted**, and (b) produce **disjoint** cross-axis faces (compact bodies + wide outward-offset ports) so `crossOverlap <= 0`. As written, the natural reading produces a port-targeted dependency that §4 excludes — the prompt is intentionally fixed, and this coverage gap is the recorded insight.

**Disposition:** no engine change indicated. P3 confirms M22 lane reservation + M21 straight lane rather than M23 §4 — the prompt is intentionally fixed and this is the recorded insight. M24 candidate recorded (insight 4). No `v1.3.7` code or golden impact.

## §P4 — Decision diamond with a perpendicular `right`-locked branch (`flowchart` TB) — verified 2026-12-13

**Prompt intent:** `flowchart` (TB) where decision `check` has `check → backorder` locked to `check`'s **right** port and `check → proceed` locked to its **bottom** port; expect `check→backorder` to stay a 1-bend L-route (not collapsed) with `warnings: []` — i.e. exercise M23 §4 Decision #3.

**Executor report (gist):** rendered cleanly on the first pass (no cleanup patches); `check→backorder` `right → top` with `bendCount: 1`; `check→proceed` `bottom → top` with `bendCount: 0`; `warnings: []`.

**Artifact:** `docs/milestone/m23-session-5/stress-test-v1.3.7/diagrams/P4-flowchart.{udsg.json,svg,png}` — `udsg validate` ✅ (1 field / 4 regions / 3 paths / 7 glyphs); `path_check_to_backorder.start.port = "right"`, `path_check_to_proceed.start.port = "bottom"` / `.end.port = "top"`.

**Re-verified in-repo** (read-only probes `/tmp/opencode/p4-check*.mjs` against built `v1.3.7` `dist/`):

| Connector | startPort → endPort | bends |
| :--- | :--- | :--- |
| `path_start_to_check` | bottom → top | 0 |
| `path_check_to_backorder` | right → top | **1** |
| `path_check_to_proceed` | bottom → top | 0 |

`warnings: []`; `check` out-degree = **2**; `check→backorder` points `(328.56,186.8) → (360.98,186.8) → (360.98,292.8)` — exits the diamond's right vertex, elbows down into `backorder`'s top (a true 1-bend L).

**Insights:**
1. **Executor's report is accurate** — both explicit faces honored (`right`, `bottom`), `check→backorder` a 1-bend L, `warnings: []`.
2. **P4 does not reach M23 §4.** `check` has out-degree 2, so neither branch is a `1 ↔ 1` chain (`outDeg(u) === 1 && inDeg(v) === 1`), and `check→backorder` also carries an explicit non-`auto` port lock — **both** independently exclude it from `straightenTopologicalChains`. P4 therefore verifies the **explicit-port contract** and the L-route shape, not §4's Decision #3 guard (only vacuously satisfied here).
3. **The explicit lock is exactly what forces the L.** Forcing a `1 ↔ 1` by dropping the `proceed` edge: with the `right` lock the route stays `right→top` at **1** bend; dropping the lock lets the auto-port pick `bottom→top` at **0** bends. The perpendicular `right` lock is honored and produces the L (explicit-port precedence preserved).
4. **Meta-observation (coverage):** the two §4-targeting probes (P3, P4) did **not** reach §4 — its eligibility gates (`outDeg == 1 && inDeg == 1`, no explicit non-`auto` `start.port`/`end.port` or `start.t`/`end.t`, no `waypoints`, non-mounted targets, disjoint `crossOverlap <= 0` faces) were not met by either natural agent scene. §4 is a narrow, heavily-guarded mechanism; the in-repo canonical tests remain its only direct coverage.
5. No regression surfaced in explicit-port handling or the `right`-vertex diamond exit.

**Disposition:** no engine change indicated. P4 confirms explicit-port + L-route behavior; §4 not exercised (coverage note). No `v1.3.7` code or golden impact.

## §P5 — Cross-`fieldId` `AlignConstraint` integrity rejection (`state` composite) — verified 2026-12-13

**Prompt intent:** `state` machine with top-level `Idle` + composite `Processing` nesting `Validate`; attempt a **single** `AlignConstraint` aligning top-level `Idle` with nested `Validate` (different fields); expect the tool to **reject** it with a referential-integrity / fieldId-mismatch error.

**Executor report (gist):** baseline clean (`warnings: []`, `Idle → Processing` `bottom → top` at 0 bends); the single cross-field align was **rejected** with a `ReferentialIntegrityError` at `/operators/constraints/3/entityIds/1` naming both fieldIds; rejection was atomic (no `cst_align_idle_validate` in the sidecar, no re-render); listed correct same-field alternatives.

**Artifact:** `docs/milestone/m23-session-5/stress-test-v1.3.7/diagrams/P5-state.{udsg.json,svg,png}` — `udsg validate` ✅ (2 fields / 3 regions / 1 path / 3 glyphs); `field_root` + nested `field_state_processing`; `reg_state_idle` / `reg_state_processing` in `field_root`, `reg_state_validate` in `field_state_processing`; constraints = **3** `contain` only (no align).

**Re-verified in-repo** (read-only probe `/tmp/opencode/p5-check.mjs` against built `v1.3.7` `dist/`):

- baseline solve: `warnings: []`, `path_idle_to_processing` `bottom → top`, **0** bends ✅
- `applySceneGraphPatch(sidecar, add cross-field align)` → throws **`ReferentialIntegrityError`** (`instanceof` confirmed) with:
  `[UDSG ReferentialIntegrity] /operators/constraints/3/entityIds/1 -> "reg_state_validate" (AlignConstraint entityId fieldId "field_state_processing" does not match anchor entityId "reg_state_idle" fieldId "field_root")` — **byte-identical** to the executor's transcription.
- **atomicity:** input scene graph **unmutated** (`constraints` still 3); no align persisted.

**Insights:**
1. **M23 §1 (same-`fieldId` `AlignConstraint` integrity) verified end-to-end externally — and this is the first probe that directly hits its M23 target** (P1 → §2, P2 → §3, P5 → §1; P3/P4 missed §4). The patch engine refuses the cross-field align with an actionable `ReferentialIntegrityError` at the exact pointer, naming both `fieldId`s.
2. **The gate is compile-time, not a solver warning** — the agent gets a hard error rather than a silent no-op or a soft `warnings[]` entry (intended: fail loud).
3. **Atomic:** the patch throws before any write — input unmutated, sidecar unchanged, no re-render.
4. The executor's follow-up alternatives (align within the nested field; move `Idle` into the composite; align `Processing`↔`Idle`, both top-level) are all correct same-field resolutions.
5. **Coverage summary (P1–P5):** §1 ✅ (P5), §2 ✅ (P1), §3 ✅ (P2); **§4 remains the only M23 section without external coverage** (P3/P4 both missed its gates).

**Disposition:** no engine change indicated. P5 confirms M23 §1 exactly (error path, message text, atomicity). No `v1.3.7` code or golden impact.

## §P6 — Authoritative snap surfaces `REGION_OVERLAP` (same-rank siblings) — verified 2026-12-13

**Prompt intent:** `flowchart` (TB) `root → {a, b}` (same rank, side by side); add `AlignConstraint` (`axis: "x"`, `mode: "center"`) aligning `a` to `b`; expect identical `centerX` **and** a `REGION_OVERLAP` warning — proving the align snapped rather than being silently dropped.

**Executor report (gist):** made `b` the anchor (`entityIds: ["reg_b", "reg_a"]`, reading "aligning `a` **to** `b`"); after the patch both regions land at `x=32` (identical `centerX 52.075`) with `REGION_OVERLAP` (~1959.5px²) **and** a secondary `PATH_COLLINEAR_OVERLAP` (both `root→{a,b}` connectors share a trunk; `bendCount` rose to 2); baseline (no align) had distinct centers (`140.225` vs `52.075`) and `warnings: []`. Deliberately left the warnings as the requested diagnostic evidence.

**Artifact:** `docs/milestone/m23-session-5/stress-test-v1.3.7/diagrams/P6-flowchart.{udsg.json,svg,png}` — `udsg validate` ✅ (1 field / 3 regions / 2 paths / 3 glyphs); `cst_align_ab_center` = `align([reg_b, reg_a], x, center)`.

**Re-verified in-repo** (read-only probe `/tmp/opencode/p6-check.mjs` against built `v1.3.7` `dist/`):

| State | `reg_a.centerX` | `reg_b.centerX` | bends (a / b) | `warnings` |
| :--- | :--- | :--- | :--- | :--- |
| baseline (no align) | 140.225 | 52.075 | 0 / 0 | `[]` |
| final (align) | **52.075** | **52.075** | 2 / 2 | `REGION_OVERLAP[reg_a,reg_b]` + `PATH_COLLINEAR_OVERLAP[path_root_to_a,path_root_to_b]` |

Reproduces the executor's table exactly (`x=32, y=128.8, w=40.15`, `centerX=52.075`; `REGION_OVERLAP` ~1959.5px²).

**Insights:**
1. **M23 §2 authoritative snap verified end-to-end** — the explicit align snapped `a` onto `b` (identical `centerX`) and `REGION_OVERLAP` fired, proving the align was not silently dropped (baseline was clean with distinct centers).
2. **A forced align can cascade *downstream* warnings.** Stacking the siblings also produced `PATH_COLLINEAR_OVERLAP` (both `root→{a,b}` connectors share the trunk) and raised `bendCount` 0 → 2 — an agent forcing an overlap should anticipate collateral routing warnings, not just `REGION_OVERLAP`.
3. **`entityIds[0]`-anchor semantics are externally inferable.** The executor correctly read "aligning `a` **to** `b`" as `b` = anchor (`["reg_b","reg_a"]`) and noted the reversal is equivalent (same outcome, anchored at `a`'s original `x`) — the anchor rule is discoverable from the docs without insider knowledge.
4. **P6 deliberately reproduces P1's accidental scenario.** P1's `N1 → {N2, N3}` fork with an `N2→N1` align collapsed the same way; P6 pins the behavior on a direct sibling pair, confirming it is general (not specific to Dagre centering `N1` over the pair).
5. Correct handling: the executor left the warnings in place as the requested evidence and offered a clean-state follow-up — appropriate for a diagnostic probe.

**Disposition:** no engine change indicated. P6 confirms M23 §2's authoritative-snap + warning path (the deliberate counterpart to P1). No `v1.3.7` code or golden impact.

## §P7 — Dense multi-branch order-fulfillment flowchart (`track` / swimlanes, 16 edges) — verified 2026-12-13

**Prompt intent (real-user rewrite):** *"draw our order-fulfillment process as a left-to-right flowchart … keep it clean, no spaghetti of crossed/overlapping lines; if the layout flags anything, tighten it up"* — a dense process with 2 rework loops, converging rejoin paths, and multiple decision diamonds. Diagnostic goal: dense-routing quality (`bendCount`, `PATH_CROSSING` / `PATH_COLLINEAR_OVERLAP` / `SHORT_SEGMENT`).

**Executor report (gist):** built 13 nodes / 16 edges; the **topological baseline mis-ranked the entry node into the middle** ("cycle-handling quirk from the two rework loops") with `PATH_COLLINEAR_OVERLAP` warnings, so it switched to **`track` / swimlane mode with `column` ordering** (3 lanes: Main Flow / Backorder Branch / Fraud Review Branch); then hit `SEGMENT_ON_BORDER` (the "out of stock" cross-lane edge hugged a lane divider) and patched that port; final is "warning-free", all `bendCount ≤ 2`. It added a terminal `Order Fulfilled` node.

**Artifact:** `docs/milestone/m23-session-5/stress-test-v1.3.7/diagrams/P7-flowchart.{udsg.json,svg,png}` — `udsg validate` ✅ (1 field / 16 regions / 16 paths / 26 glyphs); `mode: "track"`, `direction: "LR"`, 3 `zone.lane` tracks; constraints = 3 lane `track`s + 12 node `track`s + 1 `align` (`cst_align_column_8`) + 1 `distribute` (`cst_distribute_columns`).

**Re-verified in-repo** (read-only probe `/tmp/opencode/p7-check.mjs` against built `v1.3.7` `dist/`): **`warnings: []`**; all 16 edges' `startPort` / `endPort` / `bendCount` reproduce the executor's table **exactly**; total bends **11**, max **2**.

| edge | from → to | ports | bends |
| :--- | :--- | :--- | :--- |
| e1 | order_in → fraud | right→left | 0 |
| e2 | fraud → manual | bottom→left | 1 |
| e3 | fraud → pay | right→left | 0 |
| e4 | pay → order_in (retry) | top→top | 2 |
| e5 | pay → stock | right→left | 0 |
| e6 | stock → backorder | top→left | 1 |
| e7 | backorder → notify | right→left | 0 |
| e8 | notify → restock | right→left | 0 |
| e9 | restock → pick (rejoin) | bottom→top | 2 |
| e10 | stock → pick (in stock) | right→left | 0 |
| e11 | pick → pack | right→top | 1 |
| e12 | pack → ship | right→bottom | 1 |
| e13 | ship → ship_ok | right→left | 0 |
| e14 | ship_ok → done | right→left | 0 |
| e15 | ship_ok → pack (retry) | top→top | 2 |
| e16 | manual → ship (rejoin) | right→bottom | 1 |

**Insights:**
1. **Dense multi-branch routing held up cleanly — the strongest positive result in the suite.** 16 edges / 13 nodes / 2 rework loops / 3 converging rejoin paths solve `warnings: []` with **max 2 bends**; no `PATH_CROSSING`, `PATH_COLLINEAR_OVERLAP`, or `SHORT_SEGMENT`.
2. **Topological (Dagre) ranking degrades with multiple back-edges.** The executor's topological baseline ranked the **entry node into the middle** ("cycle-handling quirk from the two rework loops") and emitted `PATH_COLLINEAR_OVERLAP`; it recovered by switching to `track` / swimlane mode + `column` ordering. For cyclic / rework-heavy processes, `track`+`column` is the robust mode (matching the skill's "prefer `column`" guidance). Note M23 §4's `straightenTopologicalChains` does **not** address cycle-induced ranking.
3. **Cross-lane edges can hug lane dividers → `SEGMENT_ON_BORDER`.** The "out of stock" edge (main → backorder lane) initially ran along a lane divider; a port patch cleared it. Known friction for swimlane exception branches.
4. **Autonomous quality judgment.** The agent added a terminal `Order Fulfilled` node and split the two exception branches into their own swimlane bands, explicitly reasoning that flattening made the branches read as one misleading linear path.
5. **Iterative multi-turn cleanup works.** topological baseline (warnings) → track+column → `SEGMENT_ON_BORDER` → port patch → clean, across several turns (beyond a single 2–3-patch budget — expected for a dense scene).

**Disposition:** no engine change indicated. P7 exercises `track`-mode dense routing (not M23 — its field is `track`, so §2/§4 do not apply); a positive robustness signal. No `v1.3.7` code or golden impact.
