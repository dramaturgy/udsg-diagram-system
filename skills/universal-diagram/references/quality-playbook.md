# UDSG Quality Playbook — Common Pitfalls by Diagram Family & Concern

A companion to `SKILL.md` and `references/udsg-spec.md`: a catalogue of **documented pitfalls that can produce an unintended layout even though the scene graph validates and solves cleanly** (often with `warnings: []`). Each entry is keyed by **diagram family × cross-cutting concern**, so you can look up the families you are drawing and the concerns you are wrestling with.

> **Entry shape:** `Symptom → Cause → Fix → Reference → Worked example`.
>
> **This catalogue grows over time.** Only the combinations listed under *Coverage so far* are documented. A combination with **no** entry is **not yet documented** — treat it as unknown, not as safe. When you hit an undocumented pitfall, work from `references/udsg-spec.md` (constraint semantics) and `references/macros-catalog.md` (macro schemas).

---

## Diagram families (`family/*`)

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

## Cross-cutting concerns (`concern/*`)

| Key | Concern |
| :--- | :--- |
| `C1` | Constraint applicability (silent no-ops; the `constraint × field-mode` matrix) |
| `C2` | Evaluation order & interaction (offset before align/wrap; interval-locked axes; Pass A/B ordering) |
| `C3` | Routing & the 10 warning codes (per-code remedy + collateral chains) |
| `C4` | Macro ergonomics & selection (which macro; `structure` port width; `column`; fragment rules) |
| `C5` | Theming & tokens (`semanticRole` choice, `tokenOverrides`, `switch_theme`, `inspect_tokens`) |
| `C6` | Patch & iteration discipline (sidecar RFC 6902 shapes, batching, integrity-error recovery) |
| `C7` | Scale, density & text (dense graphs, label wrapping/clipping, `maxWidth`, rotated headers) |
| `C8` | Quality bar & visual composition (warnings-free defects: collinear pass-throughs, ranking instability, arrow-at-vertex) |
| `C9` | Discoverability (selecting the right primitive / constraint / shape) |

**Coverage so far:** `F1·C1`, `F1·C2`, `F1·C3`, `F1·C5`, `F1·C6`, `F1·C8`, `F3·C4`, `F4·C1`, `F7·C1`, `F8·C4`, `F9·C4`. Every other `family × concern` combination is not yet documented here.

---

## `F1·C1` — `distribute` has no effect in a `topological` flow field

- **Symptom:** Adding a `distribute` constraint (any `axis`, `gapToken`, or `monotonic`) to a `mode: "topological"` field changes nothing — the entities keep their laid-out positions, and **no warning** is raised.
- **Cause:** A `topological` field is ranked by a layered layout engine, and `distribute` spacing is only applied in `track`, `polar`, and `cartesian` fields. In `topological` there are no spacing bands for it to act on, so it is ignored.
- **Fix:** Express spacing through the graph itself (`Path` edges + `align`), or switch to a `track` field, where `distribute` *is* honored. In the `flowchart` macro, set `lanes[]` (which switches to `track`) and use per-node `column`.
- **Reference:** `references/udsg-spec.md` §4.B (*Field-mode applicability*).
- **Worked example:** `references/corpus/` — the swimlane (`track`) vs. flowchart (`topological`) pair.

## `F1·C1` — `track` has no effect outside a `track` / `polar` field

- **Symptom:** A `track` constraint authored in a `cartesian` or `topological` field either does nothing (no warning) or is rejected outright with a "track … does not exist on field" error.
- **Cause:** A `track` constraint pins an entity to a **named** band in the field's `tracks[]`, and the `trackId` must exist on that field — so a field that declares no `tracks[]` rejects the constraint. Even when a band is declared, only `track` and `polar` fields actually place entities onto bands, so a `cartesian` / `topological` field ignores the constraint.
- **Fix:** Use a `track` field (swimlanes / matrices) or a `polar` field (radial / angular tracks) when you need `track`; otherwise position with `contain`, `align`, `hierarchy`, or `offset`.
- **Reference:** `references/udsg-spec.md` §3.A (`Field.tracks`) and §4.B.
- **Worked example:** `references/corpus/` — the swimlane and radar examples.

## `F1·C2` — `offset` is measured before later alignment and wrapping

- **Symptom:** An `offset` delta (for example `{ "dx": 0, "dy": 285 }`) places the entity at a different relative position than authored — the value behaves as if it were tuned to where the reference entity sat *earlier* in the solve, not where it ends up. Adding the `offset` *before* a later `align` can also collide the offset target with a sibling (`REGION_OVERLAP`, plus collateral `PATH_CROSSING` / `PATH_THROUGH_LABEL`).
- **Cause:** In a `topological` field, `offset` (top-left → top-left) is applied **before** `align`, before `free`-container wrapping, and before `mount` / `enclose` finalize geometry. A later `align` or wrap can move the reference's top-left *after* the offset target has already been placed, so the effective delta drifts.
- **Fix:** Do not tune an offset against a reference that a later `align` or wrap will move. Establish the relationship from the graph (edges, `contain`, `track`, `hierarchy`) instead, or re-apply the offset once the geometry has settled.
- **Reference:** `references/udsg-spec.md` §4.B (*`topological` evaluation order*).
- **Worked example:** `references/corpus/` — the structure/class example.

## `F1·C3` — an `align` constraint can *cause* `REGION_OVERLAP`

- **Symptom:** After adding an `align`, two cards that sat side by side land on the same cross coordinate → `REGION_OVERLAP`. Their connectors can then share a trunk → `PATH_COLLINEAR_OVERLAP`, with bend counts rising.
- **Cause:** An `align` is **authoritative** — it always snaps and is never silently dropped. When the anchor is centered over a sibling pair, aligning a sibling onto the anchor *must* collide; the overlap then perturbs routing.
- **Fix:** Remove the *cause*, not the align. Give the cards a rank / containment relationship first (a dependency edge, `contain`, or a `track` lane), or add a separating `offset` **after** the `align`. Keep the `align`.
- **Reference:** the `REGION_OVERLAP` remedy in `SKILL.md` (§5 *Layout Warnings & Remedies*).
- **Worked example:** `references/corpus/` — the flowchart example.

## `F1·C3` — a swimlane cross-lane edge can hug a lane divider (`SEGMENT_ON_BORDER`)

- **Symptom:** a connector that crosses from one lane to another runs along the shared divider → `SEGMENT_ON_BORDER`.
- **Cause:** routing keeps clear of region borders, but an exception branch launched from a lane-aligned card can still resolve onto the divider (a `zone.lane` border).
- **Fix:** set the connector's `fromPort` / `toPort` (or re-anchor the source card) so the route exits clear of the divider; in a swimlane use `column` ordering with explicit ports.
- **Reference:** `references/udsg-spec.md` §5 (`SEGMENT_ON_BORDER`).
- **Worked example:** `references/corpus/` — the swimlane example.

## `F1·C8` — a rework-heavy flowchart can be ranked out of order

- **Symptom:** a `topological` flowchart with several cycles (rework loops) can rank the entry step into the middle and raise `PATH_COLLINEAR_OVERLAP`, even though every edge is correct and the scene graph validates.
- **Cause:** the ranking runs over a cycle-broken graph; multiple back-edges perturb the layer assignment. Automatic chain straightening only touches simple straight connections — it does **not** repair cycle-induced ranking.
- **Fix:** for cyclic / rework-heavy processes prefer a `track` field (swimlanes) with `column` ordering, which pins the flow order explicitly.
- **Reference:** `references/udsg-spec.md` §4.B (automatic `1 ↔ 1` straightening).
- **Worked example:** `references/corpus/` — the swimlane example.

## `F3·C4` — the `structure` macro has no port width option

- **Symptom:** a `structure` port exposes no width / size setting; a **labeled** port is only as wide as its text, so a port that must face a peer across a fixed lane cannot be widened from the macro.
- **Cause:** the port definition is `{ id, label?, position, at?, semanticRole? }` — there is no `width` / `size`. A bare port is `12×12`; a labeled port sizes to its text.
- **Fix:** after compiling, `patch_diagram` the port region's `definition.width`, for example `[{ "op": "add", "path": "/entities/regions/reg_port_u_left/definition/width", "value": 160 }]`.
- **Reference:** `references/macros-catalog.md` §5 (`structure` → `ports[]`).
- **Worked example:** `references/corpus/` — the class / component example.

## `F4·C1` — `align` requires both entities in the same field

- **Symptom:** aligning a state in the top field with a state nested inside a composite is **rejected** with a referential-integrity error that names both field ids, and nothing is written.
- **Cause:** an `align` is a same-field operation — every target must reference a region in the same field as the first (the anchor). A cross-hierarchy relationship is a `Path`, not an `align`.
- **Fix:** keep both entities in one field, align within the nested field, or move the entity into the composite. Align `Processing ↔ Idle` (both top-level), not `Idle ↔ <nested state>`.
- **Reference:** `references/udsg-spec.md` §4.B (`align` → same-`fieldId` requirement).
- **Worked example:** `references/corpus/` — the state machine example.

## `F7·C1` — `interval` and `hierarchy` have no effect in a `polar` field

- **Symptom:** An `interval` (which normally derives a spanned band) or a `hierarchy` (which centers a parent over its children) authored in a `mode: "polar"` field changes nothing and raises no warning.
- **Cause:** neither is evaluated in `polar` fields — `interval` is applied in `topological`, `track`, and `cartesian`, and `hierarchy` in `track` and `cartesian`. `polar` placement is radial / angular instead.
- **Fix:** for radial layouts position with `track` pins (radial + angular) and angular `distribute`; put an `interval`/`hierarchy` on the axis-oriented field they belong to (for example a `track` field behind a ring).
- **Reference:** `references/udsg-spec.md` §4.B (*Field-mode applicability*).
- **Worked example:** `references/corpus/` — the radar / ring example.

## `F1·C5` — a literal override color does not follow a theme change

- **Symptom:** after switching a diagram to another theme, one node keeps its old color while everything else recolors.
- **Cause:** an explicit `tokenOverrides` value that is a **literal** (for example a hex color) is applied verbatim; a theme change only re-resolves `semanticRole` bindings, so the literal stays fixed.
- **Fix:** style nodes with `semanticRole` (or a token alias such as `{primitives.color.rose.50}`) instead of a literal, and reserve literal `tokenOverrides` for values that must not change with the theme.
- **Reference:** `references/semantic-roles.md` (*Choosing between `entity.primary` and `entity.accent`*) and `references/udsg-spec.md` (token resolution).
- **Worked example:** `references/corpus/` — the flowchart example.

## `F1·C6` — a rejected edit writes nothing; refine with patches, not a rebuild

- **Symptom:** a follow-up edit seems to have no effect, or a rebuild loses an earlier relabel / highlight.
- **Cause:** edits are applied as **sidecar JSON patches**. A patch that breaks a cross-reference is rejected **atomically** — no partial write — and regenerating the whole diagram from scratch discards every prior patch.
- **Fix:** keep iteration as targeted patches (relabel a node, add a `tokenOverrides` highlight) rather than regenerating; if a patch is rejected, read the pointer in the error, fix the reference, and re-send it — nothing was applied.
- **Reference:** `SKILL.md` (patch discipline / per-turn call budget).
- **Worked example:** `references/corpus/` — the flowchart example.

## `F3·C4` — the `structure` macro needs a per-node `kind`

- **Symptom:** a `structure` build is rejected with "node … has invalid kind" and nothing renders.
- **Cause:** every node in a `structure` diagram must carry its own `kind` (`class` / `component` / `package` / `node` / …). A diagram-wide `kind` given at the top level is ignored, so the nodes end up with no kind.
- **Fix:** set `kind` on each node (`{ "id": "api", "kind": "component", … }`), and nest nodes with `parent` when a package / component / node should contain them.
- **Reference:** `references/macros-catalog.md` §5 (`structure`).
- **Worked example:** `references/corpus/` — the class / component example.

## `F8·C4` — there is no built-in macro for quantitative / set diagrams

- **Symptom:** a matrix, pyramid, Venn, or Sankey request has no matching macro, and a flow macro produces the wrong shape.
- **Cause:** these families are composed from raw fields and primitives — a matrix is a two-axis `track` field, a pyramid is `cartesian` tiers of `trapezoid` regions, set overlaps use the boolean operators, and a Sankey is `boundary_driven` ribbons.
- **Fix:** start from the ready-made snippets in `references/recipes/` (flush `track` matrices; `cartesian` pyramid tiers) and adapt them, rather than forcing a flow macro.
- **Reference:** `references/udsg-spec.md` §3 (field modes and shapes) and `references/macros-catalog.md`.
- **Worked example:** `references/recipes/` — the matrix and pyramid snippets.

## `F9·C4` — connectors between tightly-packed cards warn `SHORT_SEGMENT`

- **Symptom:** a container of three small cards wired left-to-right flags `SHORT_SEGMENT` on every connector, even though nothing overlaps.
- **Cause:** the routed length between adjacent cards is the container's gap; when that gap is below the minimum connector length (48px), each connector is too short.
- **Fix:** widen the container's `gapToken` (for example `space.xxl`) so adjacent cards sit at least 48px apart, or connect across a larger span.
- **Reference:** `references/udsg-spec.md` §5 (`SHORT_SEGMENT`).
- **Worked example:** `references/recipes/` — the nested-container snippet.
