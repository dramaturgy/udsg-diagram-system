# Clean-Room Battery Insights — `v1.4.0` (`v1.3.7` frozen baseline)

> **Purpose.** Execute the M24 §5 prioritized slice of the coverage-driven clean-room
> battery (`docs/milestone/m24-session-4/harness/`) against the **frozen `v1.3.7` dist**,
> staged in isolation by the S4 harness (bundled plugin, external workdir, **zero repo
> access**), and record each probe's observed behaviour plus the resulting knowledge
> capture. Verification is always done **in-repo** by re-solving the captured `.udsg.json`
> against the built `dist/` — never by trusting the run narration (M23's method).
>
> **Observational / non-gating.** Nothing here is wired into `npm test`; the deterministic
> suites stay green separately. The frozen artifact is the evidence.
>
> Captures: [`diagrams/`](diagrams/) (`<id>.{udsg.json,svg,png}` + `<id>-session-log-excerpt.md`);
> machine results: [`slice-results.json`](slice-results.json).

**Probe log** (37 run · 2 deferred; status per-probe):

| Probe | Cell | Scene / ask | Warnings | Max bends | Insight |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `T1-F1-flow` | `F1·C4` | Layered decision flow | `[]` | 1 | Family spine clean |
| `T1-F1-swimlane` | `F1·C4` | Two-team swimlane | `[]` | 1 | `track` + `column` clean |
| `T1-F2-sequence` | `F2·C4` | Request/reply + self-call | `[]` | 2 | Family spine clean |
| `T1-F3-class` | `F3·C4` | Class hierarchy + note | `[]` | 1 | Family spine clean |
| `T1-F3-component` | `F3·C4` | Components + deployment | `[]` | 0 | Family spine clean |
| `T1-F4-usecase` | `F4·C4` | Actors outside a boundary | `[]` | 1 | Family spine clean |
| `T1-F4-activity` | `F4·C4` | Decision + fork/join | `[]` | 1 | Family spine clean |
| `T1-F4-state` | `F4·C4` | Composite + self-transition | `[]` | 2 | Family spine clean |
| `T1-F5-communication` | `F5·C4` | Three objects, numbered msgs | `[]` | 2 | Family spine clean |
| `T1-F5-timing` | `F5·C4` | Two lifelines over time | `[]` | 0 | Family spine clean |
| `T1-F6-tree` | `F6·C4` | Balanced org chart | `[]` | 2 | Family spine clean |
| `T1-F7-ring` | `F7·C4` | Ring + satellite | `[]` | 2 | Family spine clean |
| `T1-F7-radar` | `F7·C4` | Four-axis radar | `[]` | 0 | Raw `polar` clean |
| `T1-F8-matrix` | `F8·C4` | 2×2 track matrix | `[]` | 0 | No macro; raw `track` (§F8) |
| `T1-F8-pyramid` | `F8·C4` | Four-tier pyramid | `[]` | 0 | No macro; raw `cartesian` (§F8) |
| `T1-F9-atomic` | `F9·C4` | Container + 3 cards + links | `[]` | 0 | Gap ≥ 48px required (§F9) |
| `T2-scripted-swimlane` | `F1·C4` | Swimlane + tokenOverrides patch | `[]` | 1 | Geometry-neutral patch |
| `T2-scripted-structure-ports` | `F3·C4` | Components + ports | `[]` | 0 | S4 input defect (§F3) |
| `T3-collinear` | `F1·C8` | Three parallel connectors | `[]` | 0 | No collinear pass-through |
| `T3-ranking` | `F1·C8` | 13 nodes, 2 rework loops | `[]` | 2 | Entry node mis-ranked (§F1·C8) |
| `T3-arrow-vertex` | `F1·C8` | Box → diamond → outcomes | `[]` | 0 | Arrow meets the vertex |
| `T3-label-density` | `F1·C7` | 3×4 small labelled grid | `[]` | 0 | No clipping/collision |
| `A-P1` | `F1·C1/C2` | Layered fork + x-align | `[]` | 0 | Offset drift re-confirmed |
| `A-P2` | `F1·C2` | Package wrapper align | `[]` | 0 | Rigid subtree translate |
| `A-P3` | `F3·C4` | Opposing wide ports | `[]` | 0 | 48px lane holds |
| `A-P4` | `F1·C3` | Right-locked branch | `[]` | 1 | Explicit-port L honored |
| `A-P5` | `F4·C1` | Cross-field align | `[]` | 0 | Atomic rejection |
| `A-P6` | `F1·C3` | Same-rank sibling align | **2** | 2 | Intentional trap evidence |
| `A-P7` | `F1·C8` | Dense track flow | `[]` | 2 | Robust dense routing |
| `T2-distribute-topological` | `F1·C1` | `distribute` in topological | `[]` | 0 | **Silent no-op** |
| `T2-align-polar` | `F7·C1` | `align` in polar | `[]` | 2 | **Silent no-op** |
| `T2-track-outside` | `F1·C1` | `track` in cartesian | `[]` | 0 | **Silent no-op** (with a band) |
| `T2-offset-order` | `F1·C2` | `offset` then `align` | `[]` | 3 | Delta drift + mid-way overlap |
| `T2-align-same-field` | `F4·C1` | Cross-field align | `[]` | 2 | **Atomic rejection** |
| `T2-port-width` | `F3·C4` | Wide named port | `[]` | 0 | Width via patch |
| `T2-multiturn-refine` | `F1·C6` | Relabel + highlight | `[]` | 0 | Patches, not rebuild |
| `T2-theme-swap` | `F1·C5` | Dark theme | `[]` | 0 | Geometry-neutral |
| `T1-F8-venn` | `F8·C4` | Two-set Venn | — | — | **Deferred** (no clean input) |
| `T1-F8-sankey` | `F8·C4` | Three-stage Sankey | — | — | **Deferred** (no clean input) |

**Battery totals:** 37 run · 36 `warnings: []` · 1 intentional (`A-P6`) · 37/37 `.svg`
byte-parity · 0 `waypoints` · explicit literal dims only in macro-emitted/UML scaffolding
and the authored `radar` (all pre-existing).

---

## §F1·C1 — constraint silent no-ops (per-mode applicability) — confirmed

- **`distribute` in `topological`:** the flow solves identically with and without the
  constraint — same canvas (`245.89×209.6`) and same path ports/bends (`bottom→top`, `0`).
  Silent no-op, `warnings: []`. (`T2-distribute-topological`.)
- **`track` in `cartesian`:** after declaring a band on the field, the constraint is a
  silent no-op (identical canvas across all three steps). (`T2-track-outside`.)
- **New nuance (battery-discovered):** a `track` constraint whose `trackId` does **not**
  exist on the field is **rejected** by the referential-integrity gate
  (`Track "t1" does not exist on Field "field_pyramid"`), *not* silently ignored. So the
  observable behaviour depends on whether the field declares `tracks[]`. → the shipped
  playbook's `F1·C1` *track* entry was **corrected** to state both outcomes.

## §F1·C2 — `offset` resolves against a transient reference position — confirmed + extended

- `offset(reg_n3 = reg_n2 + {dx:26})` **alone** yields the authored `dx` (`n3.x − n2.x = 26`),
  but emits `PATH_CROSSING` + `PATH_THROUGH_LABEL` + `REGION_OVERLAP` (`reg_n2`/`reg_n3`,
  ~1600px²) because the two siblings collide.
- Adding `align([reg_n1, reg_n2], x, center)` afterwards moves `reg_n2` by **−57.5px**
  (`n2.centerX 184.5 → 127.02`) while `reg_n3.x` stays put — so the *effective* `n3−n2`
  delta no longer matches the authored `26`. `warnings` clear, but the geometry drifted.
  (`T2-offset-order`; corroborates `A-P1`/`A-P2`.)
- → the shipped playbook's `F1·C2` *symptom* was **extended** to name the offset-then-align
  collision.

## §F1·C5 — a literal override color does not follow a theme change (new cell)

- `switch_theme(blueprint-light → blueprint-dark)` re-renders the same geometry
  (`245.89×209.6`, identical ports/bends) — a theme change never needs geometry patches.
- But a node styled with a **literal** `tokenOverrides.fill = "#ff0000"` renders `#ff0000`
  under **both** themes, while a `semanticRole: entity.accent` node recolors
  (`#EFF6FF` → `#172554`). (`T2-theme-swap` + `harness/check-theme.mjs`.)
- → new playbook entry `F1·C5`: prefer `semanticRole` / token aliases over literal overrides.

## §F1·C6 — iteration is sidecar patches, and a rejected patch is atomic (new cell)

- Relabelling a node (`replace /entities/glyphs/glyph_n2/content/text`) and adding a
  highlight (`tokenOverrides`) in one `patch_diagram` call re-solves `warnings: []` and
  grows the canvas (`245.89 → 289.98`) — no rebuild. (`T2-multiturn-refine`.)
- A cross-field `align` is rejected atomically: the tool returns a
  `ReferentialIntegrityError` at the exact pointer and writes nothing (`T2-align-same-field`;
  `A-P5`).
- → new playbook entry `F1·C6`: refine with patches, not a rebuild; a rejected patch
  applies nothing.

## §F1·C7 — dense small-card grids stay clean (positive)

- A 3×4 grid of twelve labelled cards solves `warnings: []` with no clipping/collision when
  each label carries a `maxWidth` cap. (`T3-label-density`.) No pitfall surfaced → **no new
  entry** (recorded for coverage).

## §F1·C8 — layered ranking degrades with rework loops — confirmed (warnings-free)

- A 13-node LR flow with two rework loops solves `warnings: []` but **mis-ranks the entry
  node**: `reg_order_in.x = 405` while its successor `reg_fraud.x = 32` — the flow's first
  edge reads right-to-left, and the canvas stretches to `1846.8×302.2`. The `track`+`column`
  swimlane (`T2-scripted-swimlane`, `A-P7`) is the robust alternative.
  (`T3-ranking`; corroborates `P7.2`.) No new entry (existing `F1·C8` entry already states
  this; the battery **confirms** it).

## §F2–§F7 — family spine clean (positive)

- Every built-in macro family renders `warnings: []` from its canonical build through the
  staged MCP `create_diagram` path: `sequence` (`F2`), `structure` class/component (`F3`),
  `usecase`/`activity`/`state` (`F4`), `communication`/`timing` (`F5`), `tree` (`F6`),
  `ring` + raw `radar` (`F7`). No new pitfall surfaced in these families → **no new entries**.

## §F3·C4 — `structure` requires a per-node `kind` (new entry)

- The S4 harness's scripted `T2-scripted-structure-ports` input is **malformed**: it passes a
  top-level `kind` and per-node nodes without the required per-node `kind`, so the macro
  rejects it (`Node "api" has invalid kind "undefined"`). This is a **latent S4 harness
  defect** (the S4 session never executed the battery). S5 drove a corrected equivalent
  (per-node `kind: "component"`) — clean, `warnings: []`. (`T2-scripted-structure-ports`,
  `T2-port-width`.)
- → new playbook entry `F3·C4`: set `kind` on each node; a top-level `kind` is ignored.
- The pre-existing `F3·C4` port-width entry is re-confirmed by `T2-port-width`
  (`definition.width = 160` grew the canvas `257 → 337.77`, connector stays `0`-bend).

## §F7·C1 — `align` is a silent no-op in `polar` — confirmed

- A ring scene is byte-identical with and without `align([reg_node_plan, reg_node_build], x,
  center)`: same canvas (`334.35×438`), same ports/bends. (`T2-align-polar`.) Existing
  `F7·C1` entry stands.

## §F8·C4 — no built-in macro for quantitative / set diagrams (new cell)

- `matrix` (two-axis `track`) and `pyramid` (`cartesian` `trapezoid` tiers) render cleanly
  from the `references/recipes/` snippets — but there is **no** `matrix`/`pyramid`/`venn`/
  `sankey` macro, so a flow macro produces the wrong shape. (`T1-F8-matrix`,
  `T1-F8-pyramid`.) `venn`/`sankey` were **deferred** (no warning-free input authored —
  overlap-region and `boundary_driven` ribbon composition).
- → new playbook entry `F8·C4`: compose from raw fields/recipes; don't force a flow macro.

## §F9·C4 — tightly-packed card connectors warn `SHORT_SEGMENT` (new cell)

- A container of three cards wired left-to-right with `gapToken: "space.lg"` (24px) flags
  `SHORT_SEGMENT` on **both** connectors (routed 24px < 48px). Widening the gap to
  `space.xxl` (48px) clears both. (`T1-F9-atomic`, first attempt → fixed.)
- → new playbook entry `F9·C4`: keep adjacent cards ≥ 48px apart (or connect across a
  larger span).

---

## Playbook fill (shipped edit — external-user-safe)

`references/quality-playbook.md` **coverage** grew `7 → 11` documented `F·C` cells:

| Cell | Change | Grounded in |
| :--- | :--- | :--- |
| `F1·C1` | **updated** (`track` rejection vs. silent no-op nuance) | `T2-track-outside` |
| `F1·C2` | **updated** (offset-then-align collision) | `T2-offset-order` |
| `F1·C5` | **new** — literal override color ignores a theme change | `T2-theme-swap`, `check-theme.mjs` |
| `F1·C6` | **new** — patch (not rebuild); rejected patch is atomic | `T2-multiturn-refine`, `T2-align-same-field` |
| `F3·C4` | **new entry** — per-node `kind` required | `T2-scripted-structure-ports` |
| `F8·C4` | **new** — no quantitative/set macro | `T1-F8-matrix`, `T1-F8-pyramid` |
| `F9·C4` | **new** — container gap < 48px → `SHORT_SEGMENT` | `T1-F9-atomic` |

The playbook stays **unstamped** and carries none of the banned identifiers (no version,
repo path, solver symbol, probe id, or process label). The `skill-recipes.test.ts`
playbook-coverage assertions were **expanded** (11 cells + 5 new-content anchors), never
weakened.

## Follow-up round (unfilled cells — never a silent hole)

The taxonomy is `F1`–`F9` × `C1`–`C9` = **81 cells**; **11** are documented. The rest are
explicitly *not yet documented* (the shipped playbook states this). Prioritized follow-up:

- **Deferred probes:** `T1-F8-venn`, `T1-F8-sankey` (need a warning-free raw composition).
- **Discoverability probes (`C9`, not in the slice):** `D-deployment`, `D-request-flow`,
  `D-org` (vague real-user asks; measure macro/shape selection).
- **Family × concern cells with no capture:** `F2·C5/C6/C7/C9`, `F3·C9`, `F4·C5/C6/C7`,
  `F5·C5/C6/C7`, `F6·C5/C6/C7/C9`, `F7·C4`, `F8·C9`, `F9·C1/C2/C3`, and the `C5`–`C7`
  concerns for `F2`–`F9`.
- **Corpus v2 (carried from S4):** add an `F8` corpus entry; refine `radar` to fully
  declarative sizing.

## Disposition

**No engine change is indicated by any probe.** Every observed behaviour matches the frozen
`v1.3.7` contract (silent no-ops, transient-reference offsets, atomic integrity rejection,
authoritative align snap, geometry-neutral theme swap). The battery's value is **knowledge
capture** (playbook fill) and **doc-drift detection** — one shipped playbook entry
(`F1·C1` *track*) was factually incomplete and is now corrected. No `v1.3.7` code or golden
impact; `examples/` untouched.
