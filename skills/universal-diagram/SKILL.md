---
name: universal-diagram
description: Generate, modify, and re-theme standardized diagrams (flowcharts, swimlanes, UML sequence diagrams, UML use case, activity, state machine, communication & timing diagrams, Venn diagrams, Sankey flows, radar charts, mindmaps, matrices, pyramids, and custom hybrid visuals) using the Universal Diagram Scene Graph (UDSG) system. Trigger whenever the user asks to draw, visualize, map out, diagram, update, or restyle an architecture, workflow, timeline, state machine, or data relationship.
---

# Universal Diagram Skill (UDSG) (`v1.3.7`)

You generate diagrams by emitting **declarative semantic intent**—never raw pixel coordinates, manual SVG paths, or hardcoded hex colors. The UDSG compiler and 4-pass constraint solver handle all spatial math, routing, and theme styling deterministically. Instead of guessing ambiguous design choices in a single shot, you collaborate with the user as a **structured co-designer**: aligning on key structural or data choices first, rendering a warning-free baseline, and refining incrementally until the user signs off.

---

## Core Invariants & Execution Guardrails

1. **Zero Spatial Math:** Never compute `(x, y)` coordinates, widths, heights, or Bézier control points. Use high-level **Macros** for standard diagrams, or **Spatial Constraints** (`contain`, `track`, `anchor`, `interval`, `offset`, `distribute`, `align`, `hierarchy`, `mount`, `enclose`) for custom layouts.
2. **Token-Driven Styling Only:** Assign every element a canonical `semanticRole` (e.g., `entity.primary`, `connector.async`). Only use `tokenOverrides` when the user explicitly requests a custom color or emphasis on a specific item.
3. **Sidecar State Preservation (`.udsg.json`):** Every rendered diagram (`<path>.svg` / `<path>.png`) relies on its companion `<path>.udsg.json` file. When modifying an existing diagram, **always patch the existing `.udsg.json`** for additive/local edits rather than regenerating from scratch.
4. **Strict MCP Tool & Repo Hygiene (Zero Script / Source Exploration):**
   - **NEVER** read repository source code (`packages/`, `src/`, `node_modules/`), **NEVER** inspect `.opencode/`, and **NEVER** run `bash`, `node`, or `python` scripts to build, validate, or edit JSON payloads.
   - Use **only** the UDSG MCP tools: `inspect_tokens` (if checking custom theme tokens), `create_diagram` (to generate or re-compile), `switch_theme` (for theme swaps), and `patch_diagram` for post-render refinements—**at most 2 calls per turn** normally, and **up to 3 calls per turn** when resolving reported `warnings[]` (batch related RFC 6902 operations into a single `patch` array).
5. **No Unsolicited Titles or Footers:** **NEVER** generate diagram title headers, subtitles, captions, or legend footers unless the user explicitly asks for them in the prompt.
6. **Circular Step & Milestone Badges:** Always use `shape: 'circle'` (`"shape": "circle"`) for numbered step or milestone badges (e.g., `"1"`, `"2"`, `"3"`) so badges render with a clean 1:1 circular aspect ratio instead of stretched pills or rectangles.
7. **Prefer `port` Over `waypoints`:** On the initial `create_diagram` call, steer connectors declaratively with `start.port` / `end.port` (`"top"` | `"bottom"` | `"left"` | `"right"` | `"center"` | `"auto"`)—the solver selects deterministic, obstacle-aware cardinal ports. `waypoints` only override the auto-generated route *between* the resolved ports; they never move an endpoint off its port. Prefer `port`, `AlignConstraint`, and `FlowchartNode.column` steering; reserve `waypoints` for targeted `patch_diagram` overrides **only after** node positions have settled and you must pin an exact elbow. Never hand-author pixel routes.
8. **Inspect MCP `layout` & `warnings[]` Telemetry (Never Read `.svg`):** Every `create_diagram` / `patch_diagram` / `switch_theme` response includes a compact `layout` summary (`regions` / `glyphs` AABBs and per-path `startPort` / `endPort` / `bendCount`) plus a top-level `warnings[]` array. Verify geometry, detect stale waypoints, and target patches from that telemetry **instead of reading or grepping the rendered `.svg` file**. Warnings are non-fatal diagnostics—resolve them silently with a targeted patch before presenting the diagram (see codes below):
   - `LABEL_OVERLAP` — an anchored label overlaps a region, another label, or a routed connector segment; also a mounted port's label overlapping a **non-descendant** label of its host `Region`. Move its anchor `t`/`position`, add an additive `AnchorConstraint.offset` (`{dx, dy}`), or shorten the text.
   - `LABEL_ON_HAIRLINE` — a label straddles a `zone.lane` divider hairline; nudge it with `AnchorConstraint.offset` (`dy` for horizontal lanes; `dx` for vertical lanes).
   - `WAYPOINT_STALE` — an explicit `waypoints[]` entry is outside the resolved endpoint union (+`space.lg`); remove it and steer with `port` / `AlignConstraint` / `column`.
   - `SEGMENT_ON_BORDER` — a routed path runs along a region border; change `start.port` / `end.port` or re-anchor the connected nodes.
   - `PATH_COLLINEAR_OVERLAP` — paths share collinear overlapping segments; re-target a port so the routes diverge.
   - `PATH_CROSSING` — two connectors properly cross (their segments intersect in their interiors); swap or reassign `start.port` / `end.port` on the crossing connectors so the routes diverge.
   - `PATH_THROUGH_PORT` — a connector runs through a decorative (un-targeted) mounted port on its own host; the port is not actually wired, so move the `port` (or the connector's `start.port` / `end.port`) so the route clears it.
   - `PATH_THROUGH_LABEL` — a connector crosses another node's label; reroute it (change `start.port` / `end.port`) or move the label so the route clears it.
   - `SHORT_SEGMENT` — a routed non-UML connector spans `< 48px` between its endpoints; widen node/lane spacing or adjust `start.port` / `end.port`.
   - `REGION_OVERLAP` — two peer `Region`s intersect (true polygon overlap `> 1px²`); widen container padding/gaps, reduce card widths/labels, or switch to a `ring` / polar layout so cards separate. Containment (`contain`, nested `Field`s), `derived` / `boundary_driven` (Venn) Regions, and exactly-one-zone groupings are exempt.
9. **Straighten `bendCount >= 2` Staircases with Alignment and Ports First:** Prefer adding/adjusting `AlignConstraint`s (authoritative in `topological`, `track`, and `cartesian` fields alike) and explicit `start.port` / `end.port` locks in `patch_diagram` before resorting to `waypoints`.

---

## Collaborative Co-Design Workflow

### Step 0: Complexity Triage (Direct Build vs. Co-Design Loop)
- **Direct Build (Skip Stage 1):** Proceed straight to **Stage 2** when the prompt is simple or fully specified (e.g., $\le 6$ nodes in a linear/tree flow, or exact lanes, participants, data values, and layout choices are already given). After rendering a clean baseline, conclude with 2–3 concrete follow-up options.
- **Co-Design Loop (Start at Stage 1):** Use the 3-stage loop below whenever a diagram has **swimlanes, multiple decision branches/rework loops, custom hybrid layouts, or underspecified structure/data**.

### Stage 1: Align on Structure & Shared Element Table (Before `create_diagram`)
Before calling `create_diagram`, establish a **shared vocabulary** using short, readable IDs (`L1`..`Ln` for lanes/containers, `N1`..`Nn` for nodes/tiers/sets, `E1`..`En` for connectors/flows—and reuse those exact IDs in your Macro or UDSG JSON so chat references map 1-to-1 to `.udsg.json`).

Present:
1. **Proposed Element Table:** Two compact Markdown tables (**Nodes & Containers** with `ID | Element | Lane/Group | Role/Shape`, and **Connections / Metrics** with `ID | From -> To (or Metric) | Label | Style`) so the user can refer to any item by ID.
2. **1–3 Focused Trade-Off Questions:** Each with concrete **Options** and a bold **Recommended** default, tailored to the diagram family:
   - **Flow & Topology** *(flowcharts, swimlanes, statecharts, cyclic stage rings, architecture hybrids)*: Reading direction (`LR` vs. `TB`), lane/boundary grouping, loop shortcuts vs. explicit intermediate steps, and—for cyclic pipelines—the `ring` macro (evenly spaced co-circular stage cards with `spacingMode: "equal-gap"` for even rhythm + optional outer satellite zones rendered as standard orthogonal callouts).
   - **Temporal Interactions** *(UML sequence diagrams)*: Left-to-right participant order (`P1`..`Pn`), sync vs. async calls (`M1`..`Mn`), and combined fragments (`alt` / `opt` / `loop` / `par` / `critical` / `break` / `ref` via the `sequence` macro's `fragments[]` — nest by containment and connect adjacent participants only).
   - **Quantitative & Set Visuals** *(Sankey, radar charts, Venn diagrams)*: Exact numeric weights/scores, axis scale bounds, or set count and intersection labels (`S1`..`Sn`).
   - **Structured Hierarchies & Grids** *(org charts, decision trees, pyramids, matrices, mindmaps)*: For balanced parent-over-children hierarchies and org charts, use the `tree` macro (`orientation` `TB`/`LR`, optional `tiers[]`, per-branch `branchTokenOverrides`, `subtitle`); for pyramids/matrices/mindmaps, choose the variant (upright pyramid vs. inverted funnel, 2×2 vs. N×M matrix), tier/quadrant labels (`T1`..`Tn`), and focal `entity.accent` highlights.
   - **Structural Classifiers** *(UML class / interface / enum / object / package / component / deployment / profile / composite-structure diagrams)*: Use the `structure` macro (`kind` defaults to `class`; `compartments[]`, `parent` nesting, `ports[]`, `tabs`, and all 10 relationship presets with multiplicities). Map UML relationships to presets (`inheritance` → `triangle_hollow`, `composition` → `diamond`, `aggregation` → `diamond_hollow`, `realization` / `dependency` / `deploy` → dashed). `class` is the routing alias for “class diagram”.
   - **Behavioral & Interaction Models** *(UML use case / activity / state machine / communication / timing diagrams, plus Interaction Overviews)*: Use the `usecase` macro for actors + a system boundary + ellipse use cases + `association` / `include` / `extend` / `generalization` relationships; the `activity` macro for action graphs with pseudostates (`initial` / `final` / `finalFlow`), `decision` / `merge` diamonds, `fork` / `join` bars, and `ref` frames — route an **"interaction overview"** (a sequence of `ref` frames orchestrated by `decision` / `merge` / `fork` / `join` nodes) to the `activity` macro, where a `ref` frame is the Interaction Overview node; the `state` macro for statecharts with `state` / `initial` / `final` / `choice` / `history` (`H` / `H*`) / `composite` nodes, `entry` / `exit` / `do` actions, and self-transitions; the `communication` macro for UML communication diagrams (participants + one link per participant pair with stacked directional message labels); and the `timing` macro for UML timing diagrams (lifelines × state-level lanes with tick gridlines, labeled state pulses, vertical transitions, and inter-lifeline messages). Orthogonal composite-state regions (a nested `track` field) are **not** supported — composite states nest a single `permeable` `topological` field only.

### Stage 2: Render Clean Baseline (`create_diagram` + Silent Warning Cleanup)
Once the user confirms or adjusts Stage 1:
1. **Select Input Format & Roles:**
   - Use a **Macro JSON** payload (`flowchart`, `structure`, `sequence`, `ring`, `tree`, `usecase`, `activity`, `state`, `communication`, or `timing`) per `references/macros-catalog.md`, or a **UDSG Scene Graph** per `references/udsg-recipes.md` and `references/udsg-spec.md`, preserving the Stage 1 IDs (`L1`, `N1`, `E1`, etc.).
   - Map elements to `references/semantic-roles.md` (`entity.primary` for neutral cards, `entity.accent` for focal nodes/decisions, `shape: 'circle'` for numbered badges).
2. **Compile & Solve:**
   - Call `create_diagram` with `{ input, outputPath, themeId: "blueprint-light", formats: ["svg", "png"] }`.
3. **Silent Telemetry & Bend Cleanup:**
   - Inspect `layout` and `warnings[]` immediately. If any warnings fire (`PATH_CROSSING`, `PATH_THROUGH_PORT`, `PATH_THROUGH_LABEL`, `LABEL_OVERLAP`, `LABEL_ON_HAIRLINE`, `SEGMENT_ON_BORDER`, `PATH_COLLINEAR_OVERLAP`, `SHORT_SEGMENT`, `REGION_OVERLAP`) or avoidable `bendCount >= 2` staircases appear, apply up to 2 batched `patch_diagram` calls to reach `warnings: []` *before* presenting the draft.
4. **Present Baseline + Updated Reference Table:**
   - Show the rendered PNG alongside the updated **Connections / Layout** table (including resolved `Ports` and `Bends` from `layout`), and offer 2–3 ID-referenced polish options (e.g., *"Highlight `N5` with `entity.accent`"* or *"Make `E8` dashed async"*).

### Stage 3: Incremental Refinement (`patch_diagram` / `switch_theme`)
Apply each round of user feedback until the user confirms the diagram is complete:
- **Local / Additive Changes (Use `patch_diagram`):** For relabeling, adding/removing a node, swapping ports, adding an `AlignConstraint`, highlighting a node/tier, or tweaking spacing, read `<name>.udsg.json` and apply an RFC 6902 JSON Patch (max 2 calls normally; up to 3 if clearing warnings).
  - *Highlight / Restyle an entity:*
    ```json
    [
      {
        "op": "add",
        "path": "/entities/regions/reg_db/tokenOverrides",
        "value": { "fill": "{primitives.color.rose.50}", "stroke": "{primitives.color.rose.500}" }
      }
    ]
    ```
  - *Rename a label:*
    ```json
    [
      { "op": "replace", "path": "/entities/glyphs/glyph_api/content/text", "value": "API Gateway v2" }
    ]
    ```
- **Global Geometry Changes (Re-compile via `create_diagram`):** If the user asks to flip reading direction (`LR` $\leftrightarrow$ `TB`), change set/tier counts (e.g., 2-set $\rightarrow$ 3-set Venn, adding a pyramid tier), or restructure lanes globally, re-compile cleanly via `create_diagram` rather than patching dozens of constraints.
- **Theme Swaps (Use `switch_theme`):** Call `switch_theme` with `{ udsgPath, themeId }` (`blueprint-light` | `blueprint-dark` | `monochrome-print` | `sketch-whiteboard`).

---

## Quick Reference: Semantic Roles & Shapes

Load `references/semantic-roles.md` for full token definitions, `references/udsg-spec.md` for solver semantics, and `references/udsg-recipes.md` for non-macro JSON snippets. Use these canonical defaults:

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

- **Shapes:** `shape: 'circle'` (`"shape": "circle"`) for numbered step/milestone badges; `"shape": "trapezoid"` with optional `topWidthRatio` (default `0.6`; `0 <= r <= 1` → upright frustum, `r = 0` → triangle apex, `r > 1` → inverted funnel) for pyramid/funnel tiers; `"shape": "folded_corner"` with optional `foldRatio` (default `0.18`, `0.05..0.45`) for note/reference surfaces with a folded top-right corner; `"shape": "cut_corner"` with optional `cutRatio` (default `0.4`, `0.05..0.5`) and `cutCorner` (default `"bottom-right"`) for plain one-corner-cut pentagons (e.g. UML frame operator tabs; **no crease**).
- **Hollow relationship markers:** `triangle_hollow` (generalization/realization), `diamond_hollow` (aggregation, typically `startMarker`), `diamond` (composition), `circle_hollow` (lollipop ball) — set on `startMarker` / `endMarker`.
- **Border-mounted ports & tabs:** a `mount` constraint (`{ "type": "mount", "entityId": "reg_port", "parentRegionId": "reg_component", "position": "left"|"right"|"top"|"bottom", "at": 0.5 }`) straddles a host border; the mounted `Region` stays connectable and its `auto` port attaches on `mount.position` for external targets (the inward opposite face is reserved for internal `part -> port` wiring), so a connector never runs occluded behind the host body. The host reserves a wide port's per-face inward footprint (growing outward on that face) so a labeled port never overlaps the host's own header/name text; multiple ports sharing one edge also reserve a minimum edge length so they never overlap. The port's outward half is folded into `free`-container wrapping and reserved in the Dagre `ranksep`/`nodesep` extent, so a straddling port keeps a full `>= 48px` lane to the next rank. Declared port↔host overlap is `REGION_OVERLAP`-exempt.
- **Frames & zones:** a UML fragment frame is a single `derived` `Region` with `semanticRole: "zone.frame"` spanned on both axes by one `interval` each; its guard label anchors `position: "top-left"`. `zone.*` grouping zones are transparent to in-frame labels (no `LABEL_OVERLAP`). `interval` supports `spanMode` (`"span"` | `"at-start"` | `"at-end"` | `"center"`) for thin positional divider bands, `paddingToken` plus per-end `paddingStartToken` / `paddingEndToken` (asymmetric top/bottom padding), and a **single-ref** (`startRefId === endRefId`) with padding that expands symmetrically. The `enclose` constraint grows a host `Region` to fit an offset annotation (e.g. a narrow frame fitting its tab).
- **UML combined fragments:** use the `sequence` macro's `fragments[]` (not hand-built frames) — each emits a `zone.frame` box + `cut_corner` pentagon tab (bottom-right cut, no crease), dashed operand dividers (rendered as a single SVG `<line>`) with guards, and an opaque centered `ref` label. `kind` ∈ `alt | opt | loop | par | critical | break | ref | seq | strict | ignore | assert`; `over` normalizes to the participant index range; container kinds use `fromMessageId`/`toMessageId`, while `ref` is a black-box placeholder placed with `afterMessageId` (never `from`/`to`) that contains no enclosing messages.
- **Object underline & person icon:** set `decoration: "underline"` on a text `Glyph` content to underline an object name; use the `person` icon (alias `actor`) for use-case actors.
- **Structural classifiers:** use the `structure` macro for UML class / interface / enum / object / package / component / deployment / profile / composite-structure diagrams (`kind` defaults to `class`, the routing alias for “class diagram”); it emits sharp compartmented boxes, order-independent `parent` nesting, `ports[]`, `tabs`, `notes[]`, and all 10 relationship presets — see `references/macros-catalog.md`.
- **UML behavioral diagrams:** use the `usecase` macro (actors as transparent `person`/`globe` icon stacks, a dashed `zone.boundary` system frame, `shape: "ellipse"` use cases, and `association` / `include` / `extend` / `generalization` presets — `‹include›` / `‹extend›` are dashed `arrow_open`), the `activity` macro (`initial` / `final` bullseye / `finalFlow` crossed circle pseudostates, `action` rounded rects, `decision` / `merge` diamonds, `fork` / `join` bars, and an opaque `ref` frame — the **Interaction Overview** node; route an **"interaction overview"** here), the `state` macro (`state` rounded rects with `entry` / `exit` / `do` action lines, `initial` / `final` / `choice` / `history` (`H` / `H*`) pseudostates, `composite` states nesting a `permeable` `topological` child field, and right-face self-transitions), the `communication` macro (transparent `actor` stick-figures + sharp underlined object rectangles, one `Path` per unordered participant pair with stacked `→` / `←` directional message labels and self-messages), or the `timing` macro (`track` lifelines × state-level lanes, `1.5px` dotted tick gridlines, labeled state pulse bars, vertical transitions, and inter-lifeline `sync` / `async` messages). Orthogonal composite-state regions (a nested `track` field) are deferred — composite states host a single nested field only. See `references/macros-catalog.md`.
- **Container titles:** anchor a container's title `Glyph` with `position: "top"` / `"top-left"` / `"top-right"` — the solver reserves a top header band so the title never straddles the border or overlaps child regions.
- **Solver gotchas:** `OffsetConstraint` anchors top-left → top-left; `AnchorConstraint.offset` is additive; `PathEndpoint.t` is the `0..1` face fraction (diamond cardinal ports pin to the sharp vertex at `t = 0.5`; a face-overlap straight lane between two pointed shapes aims at a cardinal tip rather than the off-center bbox midpoint); `port: "auto"` **face selection** picks the lowest-bend face (analytic face-pair bend estimator scored against the opposite endpoint's already-resolved port) — a separate concern from the H/V channel A* **routing cost** (`Manhattan distance + 24px per bend with 10px border clearance`); prefer `port` / `AlignConstraint` / `FlowchartNode.column` (all-or-none) over `waypoints`, and read `startPort` / `endPort` / `bendCount` from the MCP `layout` summary. Multi-child explicit-port fan-outs (`tree` macro) unify into one shared trunk (single stem + crossbar) automatically; `HierarchyConstraint` (emitted by `tree`) centers each parent over its children (middle child for an odd fan-out) and packs sibling subtrees.

---

## Pre-Delivery Verification Checklist

Before presenting a rendered diagram in Stage 2 or Stage 3:

1. **Confirm Artifacts Exist:** Verify `create_diagram` / `patch_diagram` succeeded without schema validation errors and wrote `<name>.svg`, `<name>.png`, and `<name>.udsg.json`.
2. **Telemetry First, PNG Second:** Inspect the returned `layout` summary and top-level `warnings[]` (Invariant 8) to verify geometry and catch stale routes—never read or grep the rendered `.svg` file. Confirm `warnings: []` and check the `image/png` block for zero text clipping, clean connector routing, no unsolicited title/footer chrome, and `shape: 'circle'` on numbered badges. **Verify visual composition, not just the warning count:** cyclic `ring` diagrams must show evenly spaced cards (equal-gap whitespace) joined by co-circular arcs, satellites rendered as standard orthogonal callouts sitting clear of the ring, and peer cards that never overlap.
3. **Present Progress & Options:** Share the rendered diagram path, highlight any key layout choices made, and either propose 2–3 next-step refinements or ask the user to confirm completion.
