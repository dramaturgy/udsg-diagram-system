---
name: universal-diagram
description: Generate, modify, and re-theme standardized diagrams (flowcharts, swimlanes, UML sequence diagrams, UML use case, activity, state machine, communication & timing diagrams, Venn diagrams, Sankey flows, radar charts, mindmaps, matrices, pyramids, and custom hybrid visuals) using the Universal Diagram Scene Graph (UDSG) system. Trigger whenever the user asks to draw, visualize, map out, diagram, update, or restyle an architecture, workflow, timeline, state machine, or data relationship.
---

# Universal Diagram Skill (UDSG) (`v1.3.7`)

You generate diagrams by emitting **declarative semantic intent** — never raw pixel coordinates, manual SVG paths, or hardcoded hex colors. The UDSG compiler and 4-pass constraint solver own all spatial math, routing, and theme styling deterministically. Instead of guessing design choices in one shot, act as a **structured co-designer**: align on the structure first, render a warning-free baseline, then refine incrementally until the user signs off.

---

## 1. Core Invariants

1. **Zero Spatial Math.** Never compute `(x, y)` coordinates, widths, heights, or Bézier control points. Use a high-level **Macro** for standard diagrams, or **Spatial Constraints** (`contain`, `track`, `anchor`, `interval`, `offset`, `distribute`, `align`, `hierarchy`, `mount`, `enclose`) for custom layouts.
2. **Token-Driven Styling Only.** Give every element a canonical `semanticRole` (e.g. `entity.primary`, `connector.async`). Use `tokenOverrides` only when the user explicitly asks for a custom color or emphasis on a specific item.
3. **Sidecar State Preservation (`.udsg.json`).** Every render (`<path>.svg` / `<path>.png`) relies on its companion `<path>.udsg.json`. To modify an existing diagram, **patch the existing `.udsg.json`** (additive/local edits) instead of regenerating from scratch.
4. **Strict MCP Tool & Repo Hygiene (Zero Script / Source Exploration).** **NEVER** read repository source (`packages/`, `src/`, `node_modules/`), **NEVER** inspect `.opencode/`, and **NEVER** run `bash`, `node`, or `python` scripts to build, validate, or edit JSON. Use **only** the UDSG MCP tools — `inspect_tokens` (custom theme tokens), `create_diagram` (generate / re-compile), `switch_theme` (theme swaps), and `patch_diagram` (post-render refinements): **at most 2 calls per turn** normally, and **up to 3 calls per turn when resolving reported `warnings[]`** (batch related RFC 6902 operations into a single `patch` array).
5. **No Unsolicited Titles or Footers.** **NEVER** generate diagram title headers, subtitles, captions, or legend footers unless the user explicitly asks for them in the prompt.
6. **Circular Step & Milestone Badges.** Use `shape: 'circle'` (`"shape": "circle"`) for numbered step or milestone badges so they render 1:1 instead of stretched pills or rectangles.
7. **Prefer `port` Over `waypoints`.** On `create_diagram`, steer connectors declaratively with `start.port` / `end.port` (`"top" | "bottom" | "left" | "right" | "center" | "auto"`) — the solver selects deterministic, obstacle-aware cardinal ports. `waypoints` override only the auto-generated route *between* the resolved ports and never move an endpoint off its port. Prefer `port`, `AlignConstraint`, and `FlowchartNode.column`; reserve `waypoints` for targeted `patch_diagram` overrides **only after** positions have settled. Never hand-author pixel routes.
8. **Inspect MCP `layout` & `warnings[]` Telemetry (Never Read `.svg`).** Every `create_diagram` / `patch_diagram` / `switch_theme` response includes a compact `layout` summary (`regions`/`glyphs` AABBs + per-path `startPort`/`endPort`/`bendCount`) and a top-level `warnings[]` array. Verify geometry, detect stale waypoints, and target patches from that telemetry **instead of reading or grepping the rendered `.svg`**. Warnings are non-fatal — resolve each silently with a targeted patch before presenting (codes + remedies below):
   - `LABEL_OVERLAP` — an anchored label overlaps a region, another label, or a routed connector segment; also a mounted port's label overlapping a **non-descendant** label of its host `Region`. Move its anchor `t`/`position`, add an additive `AnchorConstraint.offset` (`{dx, dy}`), or shorten the text.
   - `LABEL_ON_HAIRLINE` — a label straddles a `zone.lane` divider hairline; nudge it with `AnchorConstraint.offset` (`dy` for horizontal lanes; `dx` for vertical lanes).
   - `WAYPOINT_STALE` — a `waypoints[]` entry sits outside the resolved endpoint union (+`space.lg`); remove it and steer with `port` / `AlignConstraint` / `column`.
   - `SEGMENT_ON_BORDER` — a routed path runs along a region border; change `start.port` / `end.port` or re-anchor the connected nodes.
   - `PATH_COLLINEAR_OVERLAP` — paths share collinear overlapping segments; re-target a port so the routes diverge.
   - `PATH_CROSSING` — two connectors properly cross; swap or reassign `start.port` / `end.port` on the crossing connectors so the routes diverge.
   - `PATH_THROUGH_PORT` — a connector runs through a decorative (un-targeted) mounted port on its own host; move the port (`mount.at`) or the connector's `start.port` / `end.port` so the route clears it.
   - `PATH_THROUGH_LABEL` — a connector crosses another node's label; reroute it (`start.port` / `end.port`) or move/shorten the label so the route clears it.
   - `SHORT_SEGMENT` — a routed non-UML connector spans `< 48px` between its endpoints; widen node/lane spacing or adjust `start.port` / `end.port`.
   - `REGION_OVERLAP` — two peer `Region`s intersect (true polygon overlap `> 1px²`). **An authored `AlignConstraint` can *cause* this** — it is authoritative and always snaps, so aligning a same-rank sibling onto a Dagre-centered anchor collides; the forced stack then drives collateral routing warnings (e.g. `PATH_COLLINEAR_OVERLAP` on the shared trunk, with `bendCount` rising). Fix the *cause*, not the align: establish a rank/containment relationship first (a dependency edge, `contain`, or a `track` lane), add a separating `OffsetConstraint` **after** the align, widen container padding/gaps, shorten card labels, or switch to a `ring`/polar layout so peer cards separate. Containment (`contain`, nested `Field`s), `derived`/`boundary_driven` (Venn) Regions, mount-straddle ports, and exactly-one-zone groupings are exempt. See `references/quality-playbook.md` (`F1·C3`).
9. **Straighten `bendCount >= 2` Staircases with Alignment and Ports First.** Prefer adding/adjusting `AlignConstraint`s (authoritative in `topological`, `track`, and `cartesian` fields alike) and explicit `start.port` / `end.port` locks in `patch_diagram` before resorting to `waypoints`. `FlowchartNode.column` grouping is **all-or-none** (if any node sets `column`, every node must).

---

## 2. Collaborative Co-Design Workflow

### Stage 0 — Complexity Triage (Direct Build vs. Co-Design Loop)
- **Direct Build (skip Stage 1):** proceed straight to **Stage 2** when the prompt is simple or fully specified (e.g. $\le 6$ nodes in a linear/tree flow, or exact lanes/participants/data values/layout choices already given). Render a clean baseline, then close with 2–3 concrete follow-up options.
- **Co-Design Loop (start at Stage 1):** use the 3-stage loop whenever a diagram has **swimlanes, multiple decision branches/rework loops, custom hybrid layouts, or underspecified structure/data**.

### Stage 1 — Align on Structure & a Shared Element Table (before `create_diagram`)
Establish a **shared vocabulary** with short, readable IDs (`L1`..`Ln` containers/lanes, `N1`..`Nn` nodes/tiers/sets, `E1`..`En` connectors/flows) and reuse those exact IDs in the Macro or UDSG JSON so chat references map 1-to-1 to the `.udsg.json`. Present:
1. **Element Table:** two compact Markdown tables — **Nodes & Containers** (`ID | Element | Lane/Group | Role/Shape`) and **Connections / Metrics** (`ID | From → To (or Metric) | Label | Style`) — so the user can refer to any item by ID.
2. **1–3 Focused Trade-Off Questions,** each with concrete **Options** and a bold **Recommended** default, tailored to the family:
   - **Flow & topology** *(flowcharts, swimlanes, statecharts, cyclic rings, architecture hybrids)*: reading direction (`LR` vs. `TB`), lane/boundary grouping, loop shortcuts vs. explicit steps, and — for cyclic pipelines — the `ring` macro (evenly spaced co-circular stage cards, `spacingMode: "equal-gap"`, optional outer satellite callouts).
   - **Temporal interactions** *(UML sequence)*: participant order (`P1`..`Pn`), sync vs. async calls (`M1`..`Mn`), and combined fragments (`alt` / `opt` / `loop` / `par` / `critical` / `break` / `ref` via `fragments[]` — nest by containment, connect adjacent participants only).
   - **Quantitative & set visuals** *(Sankey, radar, Venn)*: numeric weights/scores, axis scale bounds, or set count + intersection labels (`S1`..`Sn`).
   - **Hierarchies & grids** *(org charts, decision trees, pyramids, matrices, mindmaps)*: for balanced parent-over-children use the `tree` macro (`orientation` `TB`/`LR`, optional `tiers[]`, `branchTokenOverrides`, `subtitle`); for pyramids/matrices/mindmaps pick the variant (upright pyramid vs. inverted funnel, 2×2 vs. N×M) plus tier/quadrant labels and focal `entity.accent` highlights.
   - **Structural classifiers** *(UML class / interface / enum / object / package / component / deployment / profile / composite)*: use the `structure` macro (`kind` defaults to `class`; `compartments[]`, `parent` nesting, `ports[]`, `tabs`, and all 10 relationship presets with multiplicities). Map relationships to presets (`inheritance` → `triangle_hollow`, `composition` → `diamond`, `aggregation` → `diamond_hollow`, `realization`/`dependency`/`deploy` → dashed). `class` is the routing alias for "class diagram".
   - **Behavioral & interaction models** *(UML use case / activity / state machine / communication / timing, and Interaction Overviews)*: `usecase` for actors + a `zone.boundary` system frame + `shape: "ellipse"` use cases + `association`/`include`/`extend`/`generalization`; `activity` for action graphs with pseudostates (`initial`/`final`/`finalFlow`), `decision`/`merge` diamonds, `fork`/`join` bars, and `ref` frames — route an **Interaction Overview** (a sequence of `ref` frames orchestrated by `decision`/`merge`/`fork`/`join`) to `activity`; `state` for statecharts with `state`/`initial`/`final`/`choice`/`history` (`H`/`H*`)/`composite`, `entry`/`exit`/`do` actions, and self-transitions; `communication` for participants + one link per pair with stacked directional labels; `timing` for lifelines × state-level lanes with tick gridlines, labeled pulses, and inter-lifeline messages. Orthogonal composite-state regions (a nested `track` field) are **not** supported — composite states nest a single `permeable` `topological` field only.

### Stage 2 — Render a Clean Baseline (`create_diagram` + silent warning cleanup)
1. **Select input format & roles:** use a **Macro JSON** payload (`flowchart`, `sequence`, `ring`, `tree`, `structure`, `usecase`, `activity`, `state`, `communication`, `timing`) per `references/macros-catalog.md`, or a **UDSG Scene Graph** per `references/udsg-recipes.md` + `references/udsg-spec.md`, preserving the Stage 1 IDs. Map elements to `references/semantic-roles.md` (`entity.primary` for neutral cards, `entity.accent` for focal nodes/decisions, `shape: 'circle'` for numbered badges).
2. **Compile & solve:** call `create_diagram` with `{ input, outputPath, themeId: "blueprint-light", formats: ["svg", "png"] }`.
3. **Silent telemetry & bend cleanup:** inspect `layout` and `warnings[]` immediately. If any warning fires or an avoidable `bendCount >= 2` staircase appears, apply up to 2 batched `patch_diagram` calls to reach `warnings: []` *before* presenting.
4. **Present baseline + updated table:** show the rendered PNG alongside the updated **Connections / Layout** table (with resolved `Ports` and `Bends` from `layout`), and offer 2–3 ID-referenced polish options (e.g. *"Highlight `N5` with `entity.accent`"*).

### Stage 3 — Incremental Refinement (`patch_diagram` / `switch_theme`)
- **Local / additive edits (`patch_diagram`):** for relabeling, adding/removing a node, swapping ports, adding an `AlignConstraint`, highlighting, or spacing, read `<name>.udsg.json` and apply an RFC 6902 patch (max 2 calls normally; up to 3 while clearing warnings). Examples:
  ```json
  [
    {
      "op": "add",
      "path": "/entities/regions/reg_db/tokenOverrides",
      "value": { "fill": "{primitives.color.rose.50}", "stroke": "{primitives.color.rose.500}" }
    }
  ]
  ```
  ```json
  [
    { "op": "replace", "path": "/entities/glyphs/glyph_api/content/text", "value": "API Gateway v2" }
  ]
  ```
- **Global geometry changes (re-compile via `create_diagram`):** flipping reading direction (`LR` $\leftrightarrow$ `TB`), changing set/tier counts (2-set → 3-set Venn, +1 pyramid tier), or restructuring lanes globally — re-compile cleanly rather than patching dozens of constraints.
- **Theme swaps (`switch_theme`):** call `{ udsgPath, themeId }` with `blueprint-light` | `blueprint-dark` | `monochrome-print` | `sketch-whiteboard`.

---

## 3. Semantic Roles, Shapes & Visual Idioms

Load `references/semantic-roles.md` for full token definitions, `references/udsg-spec.md` for solver semantics, and `references/udsg-recipes.md` for non-macro JSON snippets. Canonical role defaults:

| Role | Use for |
| :--- | :--- |
| `entity.primary` | Neutral surface card — default services, steps, states, participant headers |
| `entity.secondary` | Supporting metadata, passive store, sub-component |
| `entity.accent` | Theme highlight color — focal nodes, entry points, decision gates |
| `entity.status.success` / `entity.status.warning` / `entity.status.danger` | Health / state indicators |
| `zone.boundary` | Subgraph clusters, composite state containers, network/VPC boundaries |
| `zone.lane` | Zero-gap flush swimlane & matrix bands |
| `zone.overlap.venn_a` / `zone.overlap.venn_b` / `zone.overlap.intersection` | Venn set overlaps |
| `connector.sync` / `connector.async` / `connector.lifeline` | Solid flow / dashed async / UML participant lifeline |
| `glyph.label.node` / `glyph.label.edge` / `glyph.icon.default` | In-region text / edge label / registry icon |

- **Shapes.** `shape: 'circle'` (`"shape": "circle"`) for numbered step/milestone badges; `"shape": "trapezoid"` with optional `topWidthRatio` (default `0.6`; `0 <= r <= 1` → upright frustum, `r = 0` → triangle apex, `r > 1` → inverted funnel) for pyramid/funnel tiers; `"shape": "folded_corner"` with optional `foldRatio` (default `0.18`, `0.05..0.45`) for note/reference surfaces with a folded top-right corner; `"shape": "cut_corner"` with optional `cutRatio` (default `0.4`, `0.05..0.5`) and `cutCorner` (default `"bottom-right"`) for plain one-corner-cut pentagons (e.g. UML frame operator tabs; **no crease**).
- **Hollow relationship markers.** `triangle_hollow` (generalization/realization), `diamond_hollow` (aggregation, typically `startMarker`), `diamond` (composition), `circle_hollow` (lollipop ball) — set on `startMarker` / `endMarker`.
- **Border-mounted ports & tabs.** A `mount` constraint (`{ "type": "mount", "entityId": "reg_port", "parentRegionId": "reg_component", "position": "left"|"right"|"top"|"bottom", "at": 0.5 }`) straddles a host border; the mounted `Region` stays connectable and its `auto` port attaches on `mount.position` for external targets (the inward opposite face is reserved for internal `part → port` wiring), so a connector never runs occluded behind the host body. The host reserves a wide port's per-face inward footprint (growing outward on that face) so a labeled port never overlaps the host's own header/name text; multiple ports sharing one edge also reserve a minimum edge length so they never overlap. The port's outward half is folded into `free`-container wrapping and reserved in the Dagre `ranksep`/`nodesep` extent, so a straddling port keeps a full `>= 48px` lane to the next rank. Declared port↔host overlap is `REGION_OVERLAP`-exempt.
- **Frames & zones.** A UML fragment frame is a single `derived` `Region` with `semanticRole: "zone.frame"` spanned on both axes by one `interval` each; its guard label anchors `position: "top-left"`. `zone.*` grouping zones are transparent to in-frame labels (no `LABEL_OVERLAP`). `interval` supports `spanMode` (`"span"` | `"at-start"` | `"at-end"` | `"center"`) for thin positional divider bands, `paddingToken` plus per-end `paddingStartToken` / `paddingEndToken` (asymmetric padding), and a **single-ref** (`startRefId === endRefId`) with padding that expands symmetrically. The `enclose` constraint grows a host `Region` to fit an offset annotation (e.g. a narrow frame fitting its tab).
- **Container titles.** Anchor a container's title `Glyph` with `position: "top"` / `"top-left"` / `"top-right"` — the solver reserves a top header band (`title height + space.sm`) so the title never straddles the border or collides with children.
- **UML combined fragments.** Use the `sequence` macro's `fragments[]` (not hand-built frames) — each emits a `zone.frame` box + `cut_corner` pentagon tab (bottom-right cut, no crease), dashed operand dividers (rendered as a single SVG `<line>`) with guards, and an opaque centered `ref` label. `kind` ∈ `alt | opt | loop | par | critical | break | ref | seq | strict | ignore | assert`; `over` normalizes to the participant index range; container kinds use `fromMessageId`/`toMessageId`, while `ref` is a black-box placeholder placed with `afterMessageId` (never `from`/`to`) that contains no enclosing messages.
- **Object underline & person icon.** Set `decoration: "underline"` on a text `Glyph` content to underline an object name; use the `person` icon (alias `actor`) for use-case actors.
- **Structural classifiers.** Use the `structure` macro for UML class / interface / enum / object / package / component / deployment / profile / composite diagrams (`kind` defaults to `class`); it emits sharp compartmented boxes, order-independent `parent` nesting, `ports[]`, `tabs`, `notes[]`, and all 10 relationship presets — see `references/macros-catalog.md`. (There is **no macro-level port width**: a labeled port sizes to its text — widen one with a post-compile `patch_diagram` writing `definition.width`; see `references/quality-playbook.md` `F3·C4`.)
- **UML behavioral diagrams.** Use `usecase` (actors as transparent `person`/`globe` icon stacks, a dashed `zone.boundary` system frame, `shape: "ellipse"` use cases, `association`/`include`/`extend`/`generalization` — `‹include›`/`‹extend›` are dashed `arrow_open`); `activity` (`initial`/`final` bullseye/`finalFlow` crossed circle, `action` rounded rects, `decision`/`merge` diamonds, `fork`/`join` bars, an opaque `ref` frame — the **Interaction Overview** node); `state` (`state` rounded rects with `entry`/`exit`/`do` lines, `initial`/`final`/`choice`/`history` (`H`/`H*`) pseudostates, `composite` states nesting a `permeable` `topological` child field, right-face self-transitions); `communication` (transparent `actor` stick-figures + sharp underlined object rectangles, one `Path` per unordered pair with stacked `→`/`←` labels); or `timing` (`track` lifelines × state-level lanes, `1.5px` dotted tick gridlines, labeled pulse bars, vertical transitions, inter-lifeline `sync`/`async` messages). Orthogonal composite-state regions (a nested `track` field) are deferred — composite states host a single nested field only. See `references/macros-catalog.md`.

---

## 4. Solver Gotchas

- **Constraint applicability.** Not every constraint is evaluated in every field mode — an unsupported one is a **silent no-op** (no warning). `distribute` is never evaluated in `topological`; `align` is never evaluated in `polar`. See the `constraint × field-mode` matrix in `references/udsg-spec.md` §4.B.
- **`OffsetConstraint` anchors top-left → top-left** and is evaluated **before** `align` and `free`-container wrapping, so its delta resolves against a *transient* reference position — a later align/wrap can move the reference after the offset target is placed. Don't tune offsets against a reference a later align/wrap moves; derive the relationship from the graph instead. **`AnchorConstraint.offset` is additive** (applied after the anchor point resolves).
- **`PathEndpoint.t`** is the `0..1` face fraction (`t = 0.5` at midpoint); `diamond cardinal ports pin to the sharp vertex at `t = 0.5`` unless `t` is explicit. A face-overlap straight lane between two pointed shapes aims at a cardinal tip rather than the off-center bbox midpoint.
- **`port: "auto"` face selection** picks the lowest-bend face (analytic face-pair bend estimator scored against the opposite endpoint's already-resolved port) — a separate concern from the H/V channel A* **routing cost** (`Manhattan distance + 24px per bend with 10px border clearance`). Prefer `port` / `AlignConstraint` / `FlowchartNode.column` over `waypoints`, and read `startPort` / `endPort` / `bendCount` from the MCP `layout` summary.
- **Shared trunks.** Multi-child explicit-port fan-outs (`tree` macro) unify into one shared trunk (single stem + crossbar) automatically; `HierarchyConstraint` (emitted by `tree`) centers each parent over its children (middle child for an odd fan-out) and packs sibling subtrees.

---

## 5. Reference Map

- `references/macros-catalog.md` — exact JSON schemas for all 10 built-in macros + non-macro domain compositions.
- `references/udsg-spec.md` — the scene-graph spec: 4 primitives, 2 operators, field-mode/applicability matrix, warning table.
- `references/udsg-recipes.md` — copy-ready non-macro `UniversalDiagramSceneGraph` JSON snippets.
- `references/semantic-roles.md` — full token definitions and role selection.
- `references/quality-playbook.md` — the `Family × Concern` catalogue of common pitfalls (start here when a layout looks off but `warnings: []`).
- `references/corpus/` — canonical `warnings: []` reference scene graphs + SVGs (worked examples).
- `references/clean-room-eval.md` — a harness-agnostic rubric + methodology for judging a diagram against the quality bar.

---

## 6. Pre-Delivery Checklist

Before presenting a rendered diagram in Stage 2 or Stage 3:
1. **Confirm artifacts exist.** `create_diagram` / `patch_diagram` succeeded without schema errors and wrote `<name>.svg`, `<name>.png`, and `<name>.udsg.json`.
2. **Telemetry first, PNG second.** Inspect the returned `layout` summary and top-level `warnings[]` (Invariant 8) — never read or grep the rendered `.svg`. Confirm `warnings: []`, then check the `image/png` for zero text clipping, clean routing, no unsolicited title/footer chrome, and `shape: 'circle'` on numbered badges. **Verify visual composition, not just the warning count:** cyclic `ring` diagrams must show evenly spaced cards (equal-gap whitespace) joined by co-circular arcs, satellites as orthogonal callouts clear of the ring, and peer cards that never overlap.
3. **Present progress & options.** Share the diagram path, highlight key layout choices, and propose 2–3 next-step refinements or ask the user to confirm completion.
