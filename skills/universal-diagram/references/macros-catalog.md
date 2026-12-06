# UDSG Macros & Domain Composition Catalog (`v1.2.3`)

This catalog documents the exact JSON input schemas for the built-in UDSG Macro compilers (`@udsg/compiler`) and canonical atomic compositions for domain diagrams without dedicated macros (`venn`, `radar`, `statechart`, `sankey`).

---

## 1. Built-In Macro: `"flowchart"` (DAGs, Subgraph Zones & Swimlanes)

Compiles topological flowcharts (`mode: "topological"`), clustered architecture diagrams (`groups[]`), and cross-functional swimlanes (`lanes[]` $\rightarrow$ `mode: "track"`).

### Schema (`FlowchartMacroInput`)

```json
{
  "macro": "flowchart",
  "themeId": "blueprint-light",
  "direction": "TB",
  "lanes": [
    {
      "id": "lane_id",
      "label": "Swimlane Title",
      "size": "auto",
      "semanticRole": "zone.lane",
      "tokenOverrides": {}
    }
  ],
  "groups": [
    {
      "id": "vpc_zone",
      "label": "Private Subnet",
      "nodeIds": ["api", "db"],
      "semanticRole": "zone.boundary"
    }
  ],
  "nodes": [
    {
      "id": "api",
      "label": "API Gateway",
      "shape": "rectangle",
      "icon": "server",
      "laneId": "lane_id",
      "semanticRole": "entity.primary",
      "maxLabelWidth": 180,
      "tokenOverrides": {}
    }
  ],
  "edges": [
    {
      "id": "api_to_db",
      "from": "api",
      "to": "db",
      "label": "SQL Query",
      "kind": "sync",
      "curveType": "orthogonal",
      "fromPort": "auto",
      "toPort": "auto",
      "startMarker": "none",
      "endMarker": "arrow_filled",
      "semanticRole": "connector.sync"
    }
  ]
}
```

### Key Field Rules & Generated Entity IDs
- **`direction`:** `"TB"` | `"LR"` | `"BT"` | `"RL"` (defaults to `"LR"` when `lanes` are present, `"TB"` otherwise).
- **`lanes[].semanticRole`:** Defaults to `"zone.lane"` (stacks adjacent swimlane tracks edge-to-edge with zero gap).
- **`nodes[].shape`:** `"rectangle"` (default) | `"circle"` *(use for numbered step/milestone badges)* | `"ellipse"` | `"diamond"` | `"hexagon"` | `"cylinder"` | `"trapezoid"` *(sloped pyramid/funnel tiers; pair with optional `topWidthRatio`, default `0.6`, `> 1` for inverted funnels)*.
- **`nodes[].topWidthRatio`** *(optional, `"trapezoid"` only)*: `number` — top-edge width as a fraction of the node width (`0 <= r <= 1` → upright frustum, `r = 0` → triangle apex; `r > 1` → inverted funnel). Forwarded onto `Region.definition.topWidthRatio`.
- **`nodes[].semanticRole`:** Defaults to `"entity.primary"`. Use `entity.primary` for neutral surface cards and `entity.accent` to apply the theme's highlight color to focal nodes. Always use `"semanticRole"` (never `"role"`).
- **`nodes[].laneId`:** Required on every node when `lanes` is non-empty.
- **`nodes[].column`** *(optional, all-or-none swimlane columns)*: Non-negative integer. If **any** node sets `column`, **every** node must set it (and `lanes` must be non-empty) or compilation is rejected. Nodes sharing a `column` are center-aligned along the flow axis by a generated `AlignConstraint` (`mode: "center"`; the widest-label member anchors the group), and the ordered columns are spaced by one monotonic `DistributeConstraint` (`space.xxl`, `48px`) instead of per-edge chains — so cross-lane loops stack cleanly on the first render. Prefer `column` (plus `fromPort`/`toPort`) over raw `waypoints` for taming swimlane routing.
- **`edges[].kind`:** `"sync"` (default $\rightarrow$ `connector.sync` + `arrow_filled`) | `"async"` ($\rightarrow$ `connector.async` + `arrow_open`).
- **`edges[].fromPort` / `toPort`:** `"auto"` (default) | `"top"` | `"bottom"` | `"left"` | `"right"` | `"center"`. These lock the requested cardinal face declaratively on the initial `create_diagram` call—the solver routes obstacle-aware around siblings. Authored `waypoints` (raw UDSG only) never move an endpoint off its port; they only override the auto-generated route *between* the resolved ports. Reserve raw `waypoints` for targeted `patch_diagram` refinements once positions have settled.
- **`groups[].label`:** Rendered as a container title in the group's reserved top-left header band, so group labels never overlap member nodes.
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Root field: `field_root`
  - Node region / label / icon: `reg_<nodeId>`, `glyph_<nodeId>`, `glyph_icon_<nodeId>`
  - Group region / label: `reg_group_<groupId>`, `glyph_group_<groupId>`
  - Swimlane region / label / track: `reg_lane_<laneId>`, `glyph_lane_<laneId>`, `track_lane_<laneId>`
  - Column grouping constraints (`nodes[].column`): `cst_align_column_<column>`, `cst_distribute_columns`
  - Edge path / label: `path_<edgeId>` (or `path_<from>_to_<to>`), `glyph_edge_<edgeId>`

---

## 2. Built-In Macro: `"sequence"` (UML Sequence Diagrams)

Compiles hybrid `track` + monotonic time `Y` sequence diagrams with participant headers at `Y = 0`, dashed lifelines, `IntervalConstraint`-derived activation bars, ordered fallback `targetIds`, and `+Δx` nested self-call activation bars.

### Schema (`SequenceMacroInput`)

```json
{
  "macro": "sequence",
  "themeId": "blueprint-light",
  "selfCallOffsetX": 8,
  "participants": [
    {
      "id": "client",
      "label": "SPA Client",
      "shape": "rectangle",
      "icon": "monitor",
      "semanticRole": "entity.primary"
    },
    {
      "id": "api",
      "label": "API Gateway",
      "semanticRole": "entity.primary"
    }
  ],
  "messages": [
    {
      "id": "m1_req",
      "from": "client",
      "to": "api",
      "label": "POST /oauth/token",
      "kind": "sync",
      "activate": true
    },
    {
      "id": "m2_verify",
      "from": "api",
      "to": "api",
      "label": "verifyPKCE()",
      "kind": "sync",
      "activate": true
    },
    {
      "id": "m3_verified",
      "from": "api",
      "to": "api",
      "label": "pkceValid = true",
      "kind": "return",
      "deactivate": true
    },
    {
      "id": "m4_res",
      "from": "api",
      "to": "client",
      "label": "200 OK { access_token }",
      "kind": "return",
      "deactivate": true
    }
  ]
}
```

### Key Field Rules & Generated Entity IDs
- **`participants[].shape`:** `"rectangle"` (default) | `"circle"` | `"ellipse"` | `"cylinder"` | `"hexagon"`.
- **`messages[].kind`:** `"sync"` (default, solid + `arrow_filled`) | `"async"` (dashed + `arrow_open`) | `"return"` (dashed + `arrow_open`).
- **Inline vs. Explicit Activations:**
  - Set `"activate": true` on a call message to open an activation bar on `to`, and `"deactivate": true` on a reply message to close the innermost open bar on `from`.
  - Alternatively, supply `"activations": [{ "id": "act1", "participant": "api", "startMessageId": "m1_req", "endMessageId": "m4_res" }]`.
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Participant header region / label / lifeline: `reg_part_<id>`, `glyph_part_<id>`, `path_lifeline_<id>`
  - Message path / label: `path_msg_<msgId>`, `glyph_msg_<msgId>`
  - Activation bar region: `reg_act_<participantId>_<startMsgId>` (or `reg_act_<explicitId>`)

---

## 3. Atomic Scene Graph Compositions (Non-Macro Domains)

Diagrams outside `"flowchart"` and `"sequence"` are emitted directly as raw `UniversalDiagramSceneGraph` JSON (`version: "1.0.0"`, see `references/udsg-recipes.md` for copy-ready JSON snippets and `references/udsg-spec.md` for full field rules) with zero spatial math:

1. **Venn / Set Overlaps:**
   - Root `Field` (`mode: "cartesian"`).
   - Two or more `parametric` `"ellipse"` `Region`s (`semanticRole`: `"zone.overlap.venn_a"`, `"zone.overlap.venn_b"`) positioned relative to one another via `OffsetConstraint` (e.g., `delta: { "dx": 110, "dy": 0 }` on ` width: 180, height: 180` ellipses—no manual `(x, y)` coordinates).
   - A `derived` `Region` (`sourceOperatorId: "bool_ab"`, `semanticRole: "zone.overlap.intersection"`) populated by `BooleanGeometry` (`operation: "intersect"`, `operandRegionIds: ["reg_a", "reg_b"]`, `outputRegionId: "reg_ab"`).
   - Labels attached to `"reg_a"`, `"reg_b"`, and `"reg_ab"` via `AnchorConstraint` (`position: "center"`).

2. **Hierarchical Statecharts:**
   - Root `Field` (`mode: "topological"`, `collisionPolicy: "permeable"`).
   - Simple states: `Region` + `Glyph` + `ContainConstraint`.
   - Composite states: Parent `Region` (`semanticRole: "zone.boundary"`) containing an embedded child `Field` (`parentRegionId: "reg_composite_state"`, `mode: "topological"`, `collisionPolicy: "permeable"`), allowing cross-hierarchy transitions (`Path`s) to route cleanly across parent boundaries.

3. **Polar / Radar Charts:**
   - Root or nested `Field` with `mode: "polar"`, `polarConfig: { "startAngleDeg": -90, "endAngleDeg": 270, "innerRadiusRatio": 0 }`, and `angular` + `radial` `tracks[]`.
   - Data vertices pinned via `TrackConstraint`s to `(angularTrack, radialTrack)` intersections and connected by `linear` `Path`s forming a `boundary_driven` `Region`.

4. **Sankey Flow Ribbons:**
   - Root `Field` (`mode: "track"` with `x` column tracks and `y` band tracks).
   - Flow ribbons modeled as `boundary_driven` `Region`s bounded by `bezier` top/bottom `Path`s connecting source and sink `Region`s.
