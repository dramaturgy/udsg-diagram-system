---
name: universal-diagram
description: Generate, modify, and re-theme standardized diagrams (flowcharts, swimlanes, UML sequence diagrams, UML use case, activity, state machine, communication & timing diagrams, Venn diagrams, Sankey flows, radar charts, mindmaps, matrices, pyramids, and custom hybrid visuals) using the Universal Diagram Scene Graph (UDSG) system. Trigger whenever the user asks to draw, visualize, map out, diagram, update, or restyle an architecture, workflow, timeline, state machine, or data relationship.
---

# Universal Diagram Skill (UDSG) (`v1.4.0`)

Generate diagrams by emitting **declarative semantic intent** — never raw `(x, y)` coordinates, manual SVG paths, or hex colors; the UDSG compiler and its 4-pass constraint solver own all spatial math, routing, and theming. Work as a **structured co-designer**: agree on structure first, render a warning-free baseline, then refine until the user signs off.

## 1. Core Invariants

> **(ALWAYS)** = mandate · **(NEVER)** = hard prohibition · **(PREFER)** = default — deviate only with a stated reason. Ordered by priority: the top rules most often decide whether a diagram is correct.

**Foundations** — build & edit correctly.

1. **(ALWAYS) Zero Spatial Math.** Never compute `(x, y)`, widths, heights, or Bézier control points. Use a **Macro** for standard diagrams, or **Spatial Constraints** (`contain`, `track`, `anchor`, `interval`, `offset`, `distribute`, `align`, `hierarchy`, `mount`, `enclose`) for custom layouts.
2. **(ALWAYS) Token-Driven Styling Only.** Give every element a canonical `semanticRole` (e.g. `entity.primary`, `connector.async`); use `tokenOverrides` only when the user explicitly asks for a custom color/emphasis on one item.
3. **(ALWAYS) Sidecar State Preservation (`.udsg.json`).** Every `<path>.svg` / `<path>.png` render relies on its companion `<path>.udsg.json`. To change an existing diagram, **patch that `.udsg.json`** (additive/local edits) instead of regenerating from scratch.
4. **(NEVER) Strict MCP Tool & Repo Hygiene.** **NEVER** read repository source (`packages/`, `src/`, `node_modules/`), **NEVER** inspect `.opencode/`, and **NEVER** run `bash` / `node` / `python` scripts to build, validate, or edit JSON. Use only the UDSG MCP tools — `inspect_tokens`, `create_diagram`, `switch_theme`, `patch_diagram`: **at most 2 calls per turn** normally, **up to 3 calls per turn when resolving reported `warnings[]`** (batch related RFC 6902 ops into one `patch` array).

**Connector & layout quality** — make it read cleanly.

5. **(ALWAYS) Inspect `layout` & `warnings[]` Telemetry (Never Read `.svg`).** Every `create_diagram` / `patch_diagram` / `switch_theme` response carries a compact `layout` summary (`regions`/`glyphs` AABBs + per-path `startPort`/`endPort`/`bendCount`) and a top-level `warnings[]`. Verify geometry and target patches from that telemetry **instead of reading or grepping the rendered `.svg`**, and resolve every warning silently before presenting — the 10 codes and their fixes are in **§5**.
6. **(PREFER) Prefer `port` Over `waypoints`.** Steer connectors declaratively with `start.port` / `end.port` (`"top" | "bottom" | "left" | "right" | "center" | "auto"`) — the solver picks deterministic, obstacle-aware cardinal ports. `waypoints` override only the auto route *between* the resolved ports and never move an endpoint off its port; reserve `waypoints` for targeted `patch_diagram` overrides **only after** positions settle. Prefer `port`, `AlignConstraint`, and `FlowchartNode.column`; never hand-author pixel routes.
7. **(PREFER) Straighten `bendCount >= 2` Staircases with Alignment and Ports First.** Before `waypoints`, prefer `AlignConstraint`s (authoritative in `topological`, `track`, and `cartesian` fields) and explicit `start.port` / `end.port` locks in `patch_diagram`. `FlowchartNode.column` grouping is **all-or-none** (if any node sets `column`, every node must).

**Output hygiene** — ship only what was asked.

8. **(PREFER) Circular Step & Milestone Badges.** For numbered step/milestone badges always use `shape: 'circle'` (`"shape": "circle"`) so they render 1:1, not stretched pills.
9. **(NEVER) No Unsolicited Titles or Footers.** **NEVER** emit title headers, subtitles, captions, or legend footers unless the user explicitly asks.

## 2. Collaborative Co-Design Workflow

### Stage 0 — Triage
- **Direct build (skip Stage 1):** the request is fully-specified (all nodes/lanes/labels/values given) and small (≤ ~6 nodes) → go to **Stage 2**, then close with 2–3 concrete follow-up options.
- **Co-design loop (start Stage 1):** swimlanes, multiple branches/rework loops, custom hybrid layouts, or an underspecified request.

### Stage 1 — Align on structure (before `create_diagram`)
Fix a shared vocabulary of short IDs (`L1`..`Ln` containers/lanes, `N1`..`Nn` nodes/tiers/sets, `E1`..`En` connectors/flows) and reuse them in the Macro/UDSG JSON. Present:
1. **Element table** — **Nodes & Containers** (`ID | Element | Lane/Group | Role/Shape`) + **Connections / Metrics** (`ID | From → To (or Metric) | Label | Style`).
2. **1–3 trade-off questions**, each with options and a bold **Recommended** default, tailored to the family: reading direction (`LR`/`TB`), lanes/grouping, loop shortcuts vs. explicit steps, participant order, sync vs. async, numeric weights / scale bounds, set/tier counts, and focal `entity.accent` highlights. Choose the macro and visual idiom from **§3** and `references/macros-catalog.md`.

### Stage 2 — Render a clean baseline
1. **Build:** a **Macro JSON** payload per `references/macros-catalog.md`, or a **UDSG Scene Graph** per `references/udsg-recipes.md` + `references/udsg-spec.md`, keeping the Stage 1 IDs; map elements to `references/semantic-roles.md`.
2. **Compile & solve:** call `create_diagram` with the Stage 1 payload — canonical arguments (macro shown; pass a UDSG scene graph for non-macro families):
   ```json
   { "input": { "macro": "flowchart", "direction": "LR", "nodes": [{ "id": "a", "label": "Start" }, { "id": "b", "label": "Done" }], "edges": [{ "from": "a", "to": "b" }] }, "outputPath": "docs/flow", "themeId": "blueprint-light", "formats": ["svg", "png"] }
   ```
3. **Clean silently, then stop.** Inspect `layout` + `warnings[]`; resolve warnings and avoidable `bendCount >= 2` staircases with **up to 2 batched `patch_diagram` calls** (fixes per **§5**). **If warnings persist after that budget, present the draft anyway and state the remaining warning(s) and what you tried** — do not keep patching.
4. **Present:** the PNG plus the updated **Connections / Layout** table (resolved `Ports` / `Bends` from `layout`), with 2–3 ID-referenced polish options.

### Stage 3 — Refine (`patch_diagram` / `switch_theme`)
- **Local edits (`patch_diagram`)** — relabel, add/remove a node, swap ports, add an `AlignConstraint`, highlight, spacing. Read `<name>.udsg.json` and apply RFC 6902 (max 2 calls; up to 3 while clearing warnings). Examples:
  ```json
  [{ "op": "add", "path": "/entities/regions/reg_db/tokenOverrides", "value": { "fill": "{primitives.color.rose.50}", "stroke": "{primitives.color.rose.500}" } }]
  ```
  ```json
  [{ "op": "replace", "path": "/entities/glyphs/glyph_api/content/text", "value": "API Gateway v2" }]
  ```
- **Global geometry changes** — flip reading direction, change set/tier counts, restructure lanes: re-compile via `create_diagram` rather than patching many constraints.
- **Theme swaps (`switch_theme`)** — `{ udsgPath, themeId }` ∈ `blueprint-light` | `blueprint-dark` | `monochrome-print` | `sketch-whiteboard`.

## 3. Roles, Shapes & Visual Idioms

Load `references/semantic-roles.md` (tokens), `references/udsg-spec.md` (solver semantics), `references/udsg-recipes.md` (raw JSON), and `references/macros-catalog.md` (full macro schemas).

| Role | Use for |
| :--- | :--- |
| `entity.primary` | Neutral surface card — default services, steps, states, participant headers |
| `entity.secondary` | Supporting metadata, passive store, sub-component |
| `entity.accent` | Theme highlight color — focal nodes, entry points, decision gates |
| `entity.status.success` / `.warning` / `.danger` | Health / state indicators |
| `zone.boundary` | Subgraph clusters, composite state containers, network/VPC boundaries |
| `zone.lane` | Zero-gap flush swimlane & matrix bands |
| `zone.overlap.venn_a` / `.venn_b` / `.intersection` | Venn set overlaps |
| `connector.sync` / `.async` / `.lifeline` | Solid flow / dashed async / UML participant lifeline |
| `glyph.label.node` / `.edge` / `.icon.default` | In-region text / edge label / registry icon |

**Family → macro** (schemas in `references/macros-catalog.md`):

| Family | Macro | Key options |
| :--- | :--- | :--- |
| Flow & swimlanes | `flowchart` | `topological`; `lanes[]` → `track`; `groups[]` clustering; per-node `column` |
| Temporal | `sequence` | `sync`/`async`/`return`; `fragments[]` `alt`/`opt`/`loop`/`par`/`critical`/`break`/`ref`/`seq`/`strict`/`ignore`/`assert` (nest by containment; connect **adjacent** participants only) |
| Structural | `structure` | `kind` (default `class`); `compartments[]`, `parent`, `ports[]`, `tabs`, `notes[]`; 10 presets (`inheritance`→`triangle_hollow`, `composition`→`diamond`, `aggregation`→`diamond_hollow`, `realization`/`dependency`/`deploy`→dashed) |
| Behavioral | `usecase` · `activity` · `state` | actors + dashed `zone.boundary` frame + `shape: "ellipse"` use cases + `association`/`include`/`extend`/`generalization`; action graph (`initial`/`final`/`finalFlow`, `decision`/`merge`, `fork`/`join`, `ref` = the **Interaction Overview** node); states (`entry`/`exit`/`do`, `choice`/`history` (`H`/`H*`), `composite` nesting a `permeable` `topological` field) |
| Interaction | `communication` · `timing` | one `Path` per unordered participant pair with stacked `→`/`←` labels; `track` lifelines × level lanes + `1.5px` tick gridlines |
| Hierarchies | `tree` | `orientation` `TB`/`LR`; `tiers[]`; `branchTokenOverrides`; `subtitle` |
| Cyclic / polar | `ring` | co-circular `arc`s; `spacingMode: "equal-gap"`; outer satellite callouts |
| Quantitative / set / raw | — | compose Venn / Sankey / radar / matrix / pyramid from `references/udsg-recipes.md` |

**Shapes.** `shape: 'circle'` for badges; `"trapezoid"` + `topWidthRatio` (default `0.6`; `0<=r<=1` upright frustum, `r=0` apex, `r>1` inverted funnel) for pyramid/funnel tiers; `"folded_corner"` + `foldRatio` (default `0.18`) for folded-note surfaces; `"cut_corner"` + `cutRatio`/`cutCorner` for one-corner-cut pentagons (UML frame tabs; **no crease**).

**Relationship markers.** `triangle_hollow` (generalization/realization), `diamond_hollow` (aggregation, typically on `startMarker`), `diamond` (composition), `circle_hollow` (interface lollipop) — set on `startMarker` / `endMarker`.

**Ports & tabs.** A `mount` constraint (`{ "type": "mount", "entityId": "reg_port", "parentRegionId": "reg_component", "position": "left"|"right"|"top"|"bottom", "at": 0.5 }`) straddles a host border; the port stays connectable and its `auto` port attaches on `mount.position` for external targets (the inward opposite face is reserved for internal `part → port` wiring), so a connector never runs occluded behind the host. The host reserves a wide port's inward footprint (growing outward on that face) so a labeled port never overlaps the host's own header/name text, sibling ports on one edge reserve a minimum edge length, and the port's outward half is folded into `free`-container wrapping and Dagre `ranksep`/`nodesep`, keeping a `>= 48px` lane to the next rank. Declared port↔host overlap is `REGION_OVERLAP`-exempt, but a port label overlapping a **non-descendant** host label still warns (`LABEL_OVERLAP`).

**Frames & zones.** A UML fragment frame is one `derived` `Region` (`semanticRole: "zone.frame"`) spanned by one `interval` per axis, with a `position: "top-left"` guard; `zone.*` grouping zones are transparent to in-frame labels. `interval` supports `spanMode` (`"span"` | `"at-start"` | `"at-end"` | `"center"`), `paddingToken` + per-end `paddingStartToken` / `paddingEndToken`, and a **single-ref** (`startRefId === endRefId`) symmetric padding. `enclose` grows a host `Region` to fit an offset annotation (e.g. a frame fitting its tab). A face-overlap straight lane between two pointed shapes aims at a cardinal tip rather than the off-center bbox midpoint.

**Container titles.** Anchor the title `Glyph` with `position: "top"` / `"top-left"` / `"top-right"` — the solver reserves a top header band so it never straddles the border or overlaps children.

**Underline & icons.** `decoration: "underline"` on a text `Glyph` underlines an object name; use the `person` icon (alias `actor`) for use-case actors.

## 4. Solver Gotchas

- **Applicability.** Not every constraint is evaluated in every field mode — an unsupported one is a **silent no-op** (no warning): **`distribute` is never evaluated in `topological`**; **`align` is never evaluated in `polar`**. Full matrix in `references/udsg-spec.md` §4.B.
- **`OffsetConstraint` anchors top-left → top-left** and is evaluated **before** `align` and `free`-container wrapping, so its delta resolves against a *transient* reference position — a later align/wrap can move the reference after the offset target is placed. Derive the relationship from the graph rather than tuning offsets. **`AnchorConstraint.offset` is additive** (applied after the anchor resolves).
- **`PathEndpoint.t`** is the `0..1` face fraction; `diamond cardinal ports pin to the sharp vertex at `t = 0.5`` unless `t` is explicit.
- **`port: "auto"` face selection** picks the lowest-bend face (analytic face-pair estimate vs. the opposite endpoint's already-resolved port); the H/V channel A* **routing cost** is separate (`Manhattan distance + 24px per bend with 10px border clearance`). Steer with `port` / `AlignConstraint` / `column` and read `startPort` / `endPort` / `bendCount` from the `layout` summary.
- **Shared trunks.** Multi-child explicit-port fan-outs (`tree`) unify into one stem + crossbar; `HierarchyConstraint` centers each parent over its children (middle child for odd fan-out) and packs sibling subtrees.

## 5. Layout Warnings & Remedies

`warnings[]` entries are non-fatal diagnostics; listed **most-common first**. Resolve each silently with a targeted `patch_diagram` (never read the `.svg`); if the 2–3-call turn budget can't clear one, present the draft and report it rather than looping. Full field rules are in `references/udsg-spec.md` §5.

| Code | Remedy |
| :--- | :--- |
| `LABEL_OVERLAP` | Move the anchor `t`/`position`, add an additive `AnchorConstraint.offset` (`{dx, dy}`), or shorten the text. Also fires when a mounted port's label overlaps a **non-descendant** host label. |
| `REGION_OVERLAP` | Two peer `Region`s intersect (overlap `> 1px²`). **An authored `AlignConstraint` can *cause* this** — it always snaps, so aligning a same-rank sibling onto a centered anchor collides, and the stack then drives collateral routing warnings (e.g. `PATH_COLLINEAR_OVERLAP`). Fix the *cause*, not the align: give the cards a rank/containment relationship first (edge, `contain`, or `track` lane), add a separating `OffsetConstraint` **after** the align, widen padding/gaps, shorten labels, or switch to a `ring`/polar layout. Containment (`contain`, nested `Field`s), `derived`/`boundary_driven` (Venn) Regions, mount-straddle ports, and single-zone groupings are exempt. See `references/quality-playbook.md` (`F1·C3`). |
| `PATH_COLLINEAR_OVERLAP` | Re-target a port so the routes diverge. |
| `PATH_CROSSING` | Swap/reassign `start.port` / `end.port` on the crossing connectors. |
| `SEGMENT_ON_BORDER` | Change `start.port` / `end.port` or re-anchor the connected nodes. |
| `PATH_THROUGH_LABEL` | Reroute (`start.port` / `end.port`) or move/shorten the label. |
| `PATH_THROUGH_PORT` | Move the port (`mount.at`) or the connector's `start.port` / `end.port`. |
| `LABEL_ON_HAIRLINE` | Nudge with `AnchorConstraint.offset` (`dy` on horizontal lanes, `dx` on vertical). |
| `SHORT_SEGMENT` | Widen node/lane spacing or adjust `start.port` / `end.port`. |
| `WAYPOINT_STALE` | Delete the out-of-bounds `waypoints[]` entry; steer with `port` / `AlignConstraint` / `column`. |

## 6. Anti-Patterns

- **Reading or grepping the rendered `.svg`** for geometry — use the `layout` / `warnings[]` telemetry instead (Invariant 5).
- **Hand-authoring `waypoints` / pixel routes** on the first render — steer with `port` / `AlignConstraint` / `column`; pin `waypoints` only after positions settle.
- **Regenerating a diagram from scratch** for a small edit — patch the existing `.udsg.json`.
- **Adding unsolicited title / footer chrome.**
- **Reaching for a constraint in a field mode where it silently no-ops** — `distribute` in `topological`, `align` in `polar`, `track` outside `track`/`polar` (see §4).
- **Silencing a warning by deleting its cause** — e.g. dropping an `AlignConstraint` to clear a `REGION_OVERLAP`; fix the rank/containment instead (see §5).
- **Looping past the turn budget** to chase the last warning — present the draft and report it.
- **Unbounded label text** in a dense scene — set `maxWidth` (and shorten) so labels don't clip or overlap.

## 7. Reference Map

Ordered by how often you'll reach for them:

- `references/macros-catalog.md` — exact JSON schemas for all 10 built-in macros + non-macro domain compositions.
- `references/semantic-roles.md` — full token definitions and role selection.
- `references/udsg-spec.md` — scene-graph spec: 4 primitives, 2 operators, field-mode applicability matrix, warning table.
- `references/udsg-recipes.md` — the **index** of copy-ready non-macro `UniversalDiagramSceneGraph` JSON snippets.
- `references/recipes/` — one file per recipe (the copy-ready JSON snippets), linked from the index.
- `references/quality-playbook.md` — the `Family × Concern` catalogue of common pitfalls (start here when a layout looks off but `warnings: []`).
- `references/corpus/` — canonical `warnings: []` reference scene graphs + SVGs (worked examples).
- `references/clean-room-eval.md` — a harness-agnostic rubric + methodology for judging a diagram against the quality bar.

## 8. Pre-Delivery Checklist

1. **Artifacts exist.** `create_diagram` / `patch_diagram` succeeded without schema errors and wrote `<name>.svg`, `<name>.png`, and `<name>.udsg.json`.
2. **Telemetry first, PNG second.** Inspect the `layout` summary and top-level `warnings[]` — never read or grep the rendered `.svg`. Confirm `warnings: []`, then check the PNG for zero text clipping, clean routing, no title/footer chrome, and `shape: 'circle'` on numbered badges. Verify composition, not just the count: `ring` diagrams need evenly spaced cards (equal-gap) joined by co-circular arcs, satellites clear of the ring, and no overlapping peers.
3. **Present.** Share the diagram path, note key layout choices, and propose 2–3 refinements or ask the user to confirm completion.
