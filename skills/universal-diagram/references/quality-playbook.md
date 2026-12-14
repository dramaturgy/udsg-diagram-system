# UDSG Quality Playbook — `Family × Concern` Trap Index (`v1.3.7`)

This reference indexes **documented-but-easily-missed traps** that survive `warnings: []` (or surface as a warning whose root cause is elsewhere). It is **open-ended**: the taxonomy is a fixed `Family × Concern` grid, but the entries are filled from the external stress-test battery, one entry per eval-discovered trap. An out-of-repo agent can read it to avoid the same dead ends without engine access.

> **Entry shape:** `Symptom → Cause (solver mechanism) → Fix (declarative) → Source (probe id) → Corpus pointer`.
>
> **Sparsity is explicit (by design).** The `v1.3.7` seed (`P1`–`P7`) fills only **6 of 81** cells; every unfilled cell is an explicit **follow-up round**, never a silent hole. Do not read an absent cell as "no trap".
>
> **Related references:** `references/corpus/` (canonical `warnings: []` scene graphs, materialized in a later session), `references/clean-room-eval.md` (harness-agnostic reproduction rubric + the tiered battery that fills the grid, materialized later), `references/udsg-spec.md` (constraint semantics), `references/macros-catalog.md` (macro schemas).

---

## Axis 1 — Diagram family (`family/*`)

| Key | Family | Built-in macro / composition |
| :--- | :--- | :--- |
| `F1` | Flow & swimlanes | `flowchart` (`topological`, or `track` with `lanes[]`) |
| `F2` | Temporal interactions | `sequence` (+ `fragments[]`) |
| `F3` | Structural classifiers | `structure` (class / interface / enum / object / package / component / deployment / profile / composite) |
| `F4` | Behavioral | `usecase`, `activity` (+ Interaction Overview), `state` |
| `F5` | Interaction | `communication`, `timing` |
| `F6` | Hierarchies | `tree` (org charts, decision trees) |
| `F7` | Cyclic / polar | `ring`, radar, radial mindmap |
| `F8` | Quantitative / set | venn, sankey, matrix, pyramid |
| `F9` | Raw atomic compositions | no-macro primitives + the 2 operators |

## Axis 2 — Cross-cutting concern (`concern/*`)

| Key | Concern |
| :--- | :--- |
| `C1` | Constraint semantics & per-mode applicability (silent no-ops; the `constraint × field-mode` matrix) |
| `C2` | Evaluation order & interaction (offset/align/wrap transient-reference hazard; interval-locked axes; Pass-A/B ordering) |
| `C3` | Routing & the 10 warning codes (per-code remedy + collateral chains) |
| `C4` | Macro ergonomics & selection (which macro; `structure` port width; `column`; fragment rules) |
| `C5` | Theming & tokens (`semanticRole` choice, `tokenOverrides`, `switch_theme`, `inspect_tokens`) |
| `C6` | Patch & iteration discipline (sidecar RFC 6902 shapes, batching, integrity-error recovery) |
| `C7` | Scale, density & text (dense graphs, label wrapping/clipping, `maxWidth`, rotated headers) |
| `C8` | Quality bar & visual composition (warnings-free defects: collinear pass-throughs, ranking instability, arrow-at-vertex) → ties to `references/corpus/` |
| `C9` | Discoverability / closed-surface (selecting the right primitive/constraint/shape; the 1:1 parity surface) |

**Seeded cells (6 of 81):** `F1·C1`, `F1·C2`, `F1·C3`, `F1·C8`, `F3·C4`, `F4·C1`. All other cells are unfilled and tracked as an explicit follow-up round.

**Candidate entries (code-inspection; pending battery confirmation).** The cells below are **not** counted in the 6-of-81 probe-seeded total — they were recorded from `v1.3.7` solver code inspection while authoring this reference and are reserved for confirmation by the battery (`S5`). They are the additional constraint/per-mode silent no-ops found beyond the seeded traps:

- **`F1·C1` — `track` is inert outside `track` / `polar` fields.** A `TrackConstraint` pins an entity to a `tracks[]` band; `cartesian` and `topological` fields expose no track bands, so an authored `track` there is a silent no-op. (Code: `solveTopologicalField` / `solveCartesianField` never build track-band assignments; only `solveTrackField` / `solvePolarField` do.)
- **`F1·C2` — `interval` is not evaluated in `polar` fields.** `evaluateFieldIntervals` runs only in `topological` / `track` / `cartesian`; a `polar` field silently ignores an authored `interval`. (See `references/udsg-spec.md` §4.B *Field-mode applicability*.)
- **`F1·C2` — `hierarchy` is not evaluated in `polar` or `topological` fields.** `evaluateFieldHierarchies` runs only in `track` / `cartesian`, so a `HierarchyConstraint` authored in a `topological` tree field is a silent no-op (use the `tree` macro's `track` field instead).

All three land squarely in `C1` (per-mode applicability); none is a `v1.3.7` engine defect — they are recorded here so an out-of-repo agent is never surprised, and the engine feedback is deferred to a later milestone.

---

## `F1·C1` — `distribute` is a silent no-op in `topological` fields

- **Symptom:** An authored `DistributeConstraint` (`axis: "x" | "y" | "angular"`, `gapToken`, `monotonic`) has **no effect** in a `mode: "topological"` field — geometry is byte-identical with or without it, and **no warning** is emitted.
- **Cause (solver):** `solveTopologicalField` never dissects `DistributeConstraint`s; distributes are filtered and evaluated only in `solveTrackField` / `solveCartesianField` / `solvePolarField` (`packages/solver/pass2-fields.ts`). Dagre owns cross-rank placement in `topological`.
- **Fix (declarative):** For topological flow, steer with `Path` edges + `AlignConstraint`; or switch to a `track` field, where `distribute` is honored. In the `flowchart` macro, set `lanes[]` (→ `track`) and use per-node `column`.
- **Source:** `P1.3` (re-confirmed `P2.4`).
- **Corpus:** → `references/corpus/swimlane.*` (track) / `references/corpus/flowchart.*` (topological).

## `F1·C2` — `offset` resolves against a transient (pre-align / pre-wrap) reference position

- **Symptom:** `offset(entityId = referenceEntityId + { dx, dy })` yields a delta that drifts from the authored `{ dx, dy }` (e.g. an authored `(0, +285)` is observed as `(−16, +237.6)`); the literal is secretly tuned to the reference's pre-align / pre-wrap placement.
- **Cause (solver):** `topological` evaluation runs `interval` → `offset` → `align` [Pass A] → `straightenTopologicalChains` → `wrapFreeGroupContainers` → `align` [Pass B] → `mount` → `enclose`. `OffsetConstraint` (top-left → top-left) is evaluated **before** any alignment or `free`-container wrapping moves the reference, so a later align/wrap shifts the reference's top-left while the offset target stays put.
- **Fix (declarative):** Do not depend on a stable relative delta that spans a subsequent align/wrap. Establish the rank relationship from the graph (`edges`, `contain`, `track`, `HierarchyConstraint`) instead of hand-tuned offsets, or re-apply the offset after the geometry settles. See `references/udsg-spec.md` §4.B (*`topological` evaluation order*).
- **Source:** `P1.4`; `P2.3`.
- **Corpus:** → `references/corpus/class-model.*`.

## `F1·C3` — an authored `align` can *cause* `REGION_OVERLAP` (+ collateral routing warnings)

- **Symptom:** After adding an `AlignConstraint`, two same-rank peers land on the same cross coordinate → `REGION_OVERLAP`. The forced stack then sends both connectors down a shared trunk → collateral `PATH_COLLINEAR_OVERLAP`, with `bendCount` rising (e.g. `0 → 2`).
- **Cause (solver):** An explicit `AlignConstraint` is **authoritative** — it always snaps and is never silently dropped. When Dagre centers an anchor over a sibling pair, aligning one sibling onto the anchor *must* collide; the overlap then perturbs Pass-4 routing.
- **Fix (declarative):** Remove the *cause*, not the align. Establish a rank / containment relationship before aligning (a dependency edge, `contain`, or `track` lane), or add a separating `OffsetConstraint` **after** the align (the "offset below, then align" idiom). The explicit align must stay. See the extended `REGION_OVERLAP` remedy in `SKILL.md`.
- **Source:** `P1.2`, `P1.5`; `P6.2`.
- **Corpus:** → `references/corpus/flowchart.*`.

## `F1·C3` — a cross-lane swimlane edge hugs a lane divider → `SEGMENT_ON_BORDER`

- **Symptom:** A connector crossing from one `zone.lane` band to another runs along the divider hairline → `SEGMENT_ON_BORDER`.
- **Cause (solver):** Pass-4 border-clear routing refuses lanes collinear with a `Region` border, but an exception branch launching from a lane-aligned node can still resolve its stub onto the shared divider (a `zone.lane` border).
- **Fix (declarative):** Re-lock the connector's `fromPort` / `toPort` (or re-anchor the source node) so the route exits clear of the divider. In a `flowchart` `track` scene, prefer `column` ordering + explicit ports.
- **Source:** `P7.3`.
- **Corpus:** → `references/corpus/swimlane.*`.

## `F1·C8` — topological Dagre ranking degrades with multiple back-edges

- **Symptom:** In a rework-heavy `topological` flowchart (≥ 2 cycles), the entry node can be mis-ranked into the middle and `PATH_COLLINEAR_OVERLAP` appears — with a "valid" scene graph and semantically-correct edge list.
- **Cause (solver):** Dagre ranks over a cycle-broken DAG; multiple back-edges perturb the layer assignment. `straightenTopologicalChains` (see `references/udsg-spec.md` §4.B.7) only touches eligible disjoint-face `1 ↔ 1` cross-rank edges — it does **not** repair cycle-induced ranking.
- **Fix (declarative):** For cyclic / rework-heavy processes prefer a `track` field (swimlanes) with `FlowchartNode.column` ordering, where explicit column tracks pin the flow order deterministically.
- **Source:** `P7.2`.
- **Corpus:** → `references/corpus/swimlane.*`.

## `F3·C4` — no macro-level `structure` port width; labeled ports size to their text

- **Symptom:** A `structure` `ports[]` entry exposes no width/size option; a **labeled** port grows only to its text (≈ `37–46px` for `"left"` / `"right"`), so a port that must face a peer across a fixed `>= 48px` lane cannot be made wide from the macro.
- **Cause (solver/macro):** `StructurePort` is `{ id, label?, position, at?, semanticRole? }` — there is no `width` / `size` field. A bare port is `12×12`; a labeled one is intrinsic.
- **Fix (declarative):** Post-compile `patch_diagram` writing the port `definition.width` on `reg_port_<nodeId>_<portId>`, e.g. `[{ "op": "add", "path": "/entities/regions/reg_port_u_left/definition/width", "value": 160 }]`. See `references/macros-catalog.md` §5.
- **Source:** `P3.4`.
- **Corpus:** → `references/corpus/class-model.*`.

## `F4·C1` — `AlignConstraint` requires one `fieldId`; cross-field is a hard rejection

- **Symptom:** Aligning a node in a parent `Field` with a node in a nested `Field` (e.g. a top-level `Idle` state with a composite-state child) is **rejected** with `ReferentialIntegrityError` — atomically (no sidecar write, no re-render), never a silent no-op or soft warning.
- **Cause (solver/compiler):** `assertReferentialIntegrity` (and the solver) require every `entityIds[i]` to reference a `Region` in the **same `Field`** as `entityIds[0]`; alignment is a same-field operation (mirrors `mount`).
- **Fix (declarative):** Keep both endpoints in one `Field`, align within the nested field, or move the node into the composite. A cross-hierarchy transition is expressed with a `Path`, not an `align`.
- **Source:** `P5.1`, `P5.2`.
- **Corpus:** → `references/corpus/uml-state.*`.
