# UDSG Macros & Domain Composition Catalog (`v1.3.7`)

This catalog documents the exact JSON input schemas for the built-in UDSG Macro compilers (`@udsg/compiler`) and canonical atomic compositions for domain diagrams without dedicated macros (`venn`, `radar`, `sankey`).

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
- **`nodes[].shape`:** `"rectangle"` (default) | `"circle"` *(use for numbered step/milestone badges)* | `"ellipse"` | `"diamond"` | `"hexagon"` | `"cylinder"` | `"trapezoid"` *(sloped pyramid/funnel tiers; pair with optional `topWidthRatio`, default `0.6`, `> 1` for inverted funnels)* | `"folded_corner"` *(note/reference surface with a folded top-right corner; pair with optional `foldRatio`, default `0.18`, clamped `0.05..0.45`)* | `"cut_corner"` *(plain pentagon with a single cut corner and no crease; pair with optional `cutRatio`/`cutCorner`)*.
- **`nodes[].topWidthRatio`** *(optional, `"trapezoid"` only)*: `number` — top-edge width as a fraction of the node width (`0 <= r <= 1` → upright frustum, `r = 0` → triangle apex; `r > 1` → inverted funnel). Forwarded onto `Region.definition.topWidthRatio`.
- **`nodes[].foldRatio`** *(optional, `"folded_corner"` only)*: `number` — fold-cut size as a fraction of `min(width, height)` (default `0.18`, clamped `0.05..0.45`). Forwarded onto `Region.definition.foldRatio`.
- **`nodes[].cutRatio` / `nodes[].cutCorner`** *(optional, `"cut_corner"` only)*: `number` (default `0.4`, clamped `0.05..0.5`) and `"top-left" | "top-right" | "bottom-left" | "bottom-right"` (default `"bottom-right"`). Forwarded onto `Region.definition.cutRatio` / `cutCorner`.
- **`nodes[].semanticRole`:** Defaults to `"entity.primary"`. Use `entity.primary` for neutral surface cards and `entity.accent` to apply the theme's highlight color to focal nodes. Always use `"semanticRole"` (never `"role"`).
- **`nodes[].laneId`:** Required on every node when `lanes` is non-empty.
- **`nodes[].column`** *(optional, all-or-none swimlane columns)*: Non-negative integer. If **any** node sets `column`, **every** node must set it (and `lanes` must be non-empty) or compilation is rejected. Nodes sharing a `column` are center-aligned along the flow axis by a generated `AlignConstraint` (`mode: "center"`; the widest-label member anchors the group), and the ordered columns are spaced by one monotonic `DistributeConstraint` (`space.xxl`, `48px`) instead of per-edge chains — so cross-lane loops stack cleanly on the first render. Prefer `column` (plus `fromPort`/`toPort`) over raw `waypoints` for taming swimlane routing.
- **`edges[].kind`:** `"sync"` (default $\rightarrow$ `connector.sync` + `arrow_filled`) | `"async"` ($\rightarrow$ `connector.async` + `arrow_open`).
- **`edges[].startMarker` / `endMarker`:** `"none"` | `"arrow_open"` | `"arrow_filled"` | `"triangle_hollow"` | `"diamond"` | `"diamond_hollow"` | `"circle"` | `"circle_hollow"` | `"bar"`. UML relationship idiom: `triangle_hollow` = generalization/realization, `diamond_hollow` = aggregation, `diamond` = composition, `circle_hollow` = interface/lollipop ball.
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

## 2. Built-In Macro: `"ring"` (Cyclic Polar Pipelines & Satellites)

Composes a `mode: "polar"` field of stage cards whose connectors are **co-circular** `arc`s (omitting `start.port` / `end.port` so the solver clips each arc exactly at the shared solved circle), plus optional outer **satellite** zones rendered as conventional **orthogonal** callouts. Ring cards default to `spacingMode: "equal-gap"` so the whitespace between neighbours is even despite differing card widths.

### Schema (`RingMacroInput`)

```json
{
  "macro": "ring",
  "themeId": "blueprint-light",
  "direction": "cw",
  "startAngleDeg": -90,
  "ringRadius": 180,
  "gapToken": "space.lg",
  "nodes": [
    { "id": "execute", "label": "Execute Task", "badge": "1", "semanticRole": "entity.accent", "icon": "activity", "maxLabelWidth": 130, "edgeLabel": "run traces + eval" },
    { "id": "validate", "label": "Validate on Golden Dataset", "badge": "2", "semanticRole": "entity.status.success", "maxLabelWidth": 130 }
  ],
  "satellites": [
    { "id": "guardrail", "label": "Human-in-the-Loop Guardrail", "semanticRole": "entity.status.warning", "attachedTo": [{ "node": "execute" }, { "node": "validate" }], "angleDeg": -90, "ringRadius": 320, "maxLabelWidth": 150 }
  ]
}
```

### Key Field Rules & Generated Entity IDs
- **`direction`:** `"cw"` (default — increasing angle) | `"ccw"`. Drives cyclic stage order and the co-circular arc sweep direction.
- **`startAngleDeg`:** angle of the first stage card (default `-90`, i.e. top).
- **`ringRadius`** *(optional)*: explicit ring radius; omit for an auto tight non-overlapping ring.
- **`gapToken`** *(optional)*: angular `DistributeConstraint` spacing token (default `space.lg`).
- **`spacingMode`** *(optional)*: `"equal-gap"` (default) | `"equal-angle"`. `"equal-gap"` solves card angles so the residual connector **arc spans** between consecutive cards are equal (compensating each card's exact circle-occlusion footprint at its width/orientation); `"equal-angle"` uses uniform `360° / n` slices. Falls back to uniform slices when the residual gap would be non-positive. See `references/udsg-spec.md` §4.B.
- **`nodes[].badge`** *(optional)*: rendered as a 1:1 circular `shape: "circle"` badge inside the card.
- **`nodes[].edgeLabel`** *(optional)*: label anchored at `t = 0.5` on the node's outgoing ring connector.
- **`satellites[].attachedTo`:** bare node IDs or `{ "node", "label"? , "curveType"?, "startPort"?, "endPort"? }` objects; each attachment emits a `connector.async` callout from the satellite to the target node.
- **Satellite connectors:** default `satelliteCurveType: "orthogonal"` with **auto facing ports** (solver picks the target face looking toward the source) — override with `satelliteStartPort` / `satelliteEndPort`, per-`satellites[]` `curveType` / `startPort` / `endPort`, or per-attachment object overrides (precedence **attachment > satellite > macro**). A resolved `"auto"` port is omitted so the solver decides. `satelliteCurveType: "arc"` retains the legacy polar outward port (inner face → node outer face). In a `direction: "ccw"` ring the default **end** port is instead the target's **outer radial face** (the target's own outgoing ring arc would otherwise be crossed); `cw` stays auto/facing.
- **Co-circular ring arcs:** ring connectors omit `start.port` / `end.port`, so same-radius auto `arc`s route along the exact shared circle `(cx, cy, R)` clipped at each card's solved perimeter (see `references/udsg-spec.md` → *Co-circular `arc` routing in `polar` fields*). Satellite connectors are orthogonal by default; their `"arc"` option keeps the chord-bulge route.
- **No radial alignment:** radial placement uses `radial` + `angular` `track`s only (`AlignConstraint` supports `"x"` / `"y"` axes).
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Field / tracks / distribute: `field_ring`, `rad_ring`, `rad_satellite`, `ang_sat_<id>`, `cst_distribute_ring`
  - Node region / badge / badge number / label / icon: `reg_node_<id>`, `reg_badge_<id>`, `glyph_badge_<id>`, `glyph_node_<id>`, `glyph_icon_<id>`
  - Satellite region / label: `reg_sat_<id>`, `glyph_sat_<id>`
  - Ring connector / label: `path_<from>_to_<to>`, `glyph_edge_<from>_<to>`
  - Satellite connector / label: `path_<satelliteId>_to_<nodeId>`, `glyph_edge_<satelliteId>_to_<nodeId>`

---

## 3. Built-In Macro: `"tree"` (Hierarchies, Org Charts & Decision Trees)

Composes a balanced hierarchy in a `mode: "track"` field: depth tiers become flush `zone.lane` bands, each parent is centered by a generated `HierarchyConstraint` (over the middle child for an odd fan-out, over the children block midpoint for an even fan-out), sibling subtrees pack with `gapToken` spacing, and every multi-child fan-out routes as a **unified shared trunk** (one stem + one crossbar) via Pass 4's shared-trunk bus routing.

### Schema (`TreeMacroInput`)

```json
{
  "macro": "tree",
  "themeId": "blueprint-light",
  "orientation": "TB",
  "gapToken": "space.xxl",
  "tiers": [
    { "id": "exec", "label": "Executive", "size": "auto" },
    { "id": "directors", "label": "Directors" },
    { "id": "leads", "label": "Squad Leads" }
  ],
  "root": {
    "id": "ceo",
    "label": "CEO",
    "subtitle": "Chief Executive Officer",
    "semanticRole": "entity.accent",
    "branchSemanticRole": "entity.primary",
    "branchTokenOverrides": { "stroke": "{primitives.color.blue.500}" },
    "children": [
      { "id": "vp_eng", "label": "VP Engineering", "children": [
        { "id": "core_lead", "label": "Core Engine Lead" },
        { "id": "ds_lead", "label": "Design Systems Lead" }
      ] }
    ]
  }
}
```

### Key Field Rules & Generated Entity IDs
- **`orientation`:** `"TB"` (default, top→bottom) | `"LR"` (left→right). Sets the depth axis and connector ports (`bottom→top` for TB, `right→left` for LR).
- **`gapToken`** *(optional)*: sibling-subtree gap token (default `space.xxl`).
- **`tiers`** *(optional)*: exactly one entry per depth level (`maxDepth + 1`) with unique ids; each becomes a flush `zone.lane` band (`alignInTrack: "stretch"`) with an optional `label` margin badge. `tiers[].size` (`number | "auto"`, default `"auto"`) forwards onto the tier track. Omit `tiers` to place depths by the per-edge depth `DistributeConstraint` alone.
- **`root` / `children`:** recursive node tree; duplicate ids throw. Each node renders a label `Glyph` plus an optional `subtitle` line.
- **`tier`** *(optional, per node)*: explicit 0-based tier-band override for **skip-level reports** — place a node on a deeper band than its tree depth while its connector still targets its real parent (e.g. a team lead reporting directly to the root). Must be an integer `>=` the node's natural tree depth; the `tiers[]` count must cover the deepest `tier`.
- **Branch style inheritance:** each node's **effective** branch style = own `branchSemanticRole` / `branchTokenOverrides` merged over the inherited parent style. It is applied to (a) every **descendant** region (`semanticRole` fallback `node.semanticRole ?? inherited.branchSemanticRole ?? "entity.primary"`; `tokenOverrides` `{ ...inherited.branchTokenOverrides, ...node.tokenOverrides }`) and (b) the node's **outgoing** connectors (each edge styled by its parent's effective branch style; paths keep `semanticRole: "connector.sync"`). A node's own region uses node-level style plus the *inherited* (parent) branch style.
- **Per-edge depth `DistributeConstraint`:** one per parent→child edge. With `tiers[]` it uses `gapToken: "space.none"` so tier bands stack **flush** (shared borders) and the `space.lg` lane inner padding alone guarantees a `>= 48px` inter-tier corridor; without `tiers[]` it uses `gapToken: "space.xxl"`. Either way the shared-trunk bus stays eligible and `SHORT_SEGMENT` stays clean.
- **Shared-trunk bus:** a multi-child parent's connectors share one `t = 0.5` stem + crossbar (see `references/udsg-spec.md` → *Shared-trunk orthogonal bus routing*); the crossbar bisects the widest divider-free sub-corridor (equal-width sub-corridors tie toward the parent so the arrow run into the target stays long), so it never straddles a `zone.lane` hairline.
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Field / tiers: `field_tree`, `track_tier_<tierId>`, `reg_tier_<tierId>`, `glyph_tier_<tierId>`
  - Node region / label / subtitle: `reg_node_<id>`, `glyph_node_<id>`, `glyph_sub_<id>`
  - Connector: `path_<parent>_to_<child>`
  - Constraints: `cst_contain_node_<id>`, `cst_track_node_<id>`, `cst_distribute_depth_<parent>_<child>`, `cst_hierarchy_<parentId>`

---

## 4. Built-In Macro: `"sequence"` (UML Sequence Diagrams)

Compiles hybrid `track` + monotonic time `Y` sequence diagrams with participant headers at `Y = 0`, dashed lifelines, `IntervalConstraint`-derived activation bars, ordered fallback `targetIds`, `+Δx` nested self-call activation bars, and UML **combined fragments** (`alt` / `opt` / `loop` / `par` / `critical` / `break` / `ref` / `seq` / `strict` / `ignore` / `assert`).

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
  ],
  "fragments": [
    {
      "id": "alt_auth",
      "kind": "alt",
      "over": ["client", "api"],
      "fromMessageId": "m1_req",
      "toMessageId": "m4_res",
      "operands": [
        { "condition": "[invalid token]", "fromMessageId": "m1_req", "toMessageId": "m2_verify" },
        { "condition": "[valid]", "fromMessageId": "m3_verified", "toMessageId": "m4_res" }
      ]
    },
    {
      "id": "opt_cache",
      "kind": "opt",
      "over": ["api"],
      "fromMessageId": "m3_verified",
      "toMessageId": "m3_verified",
      "condition": "[cache miss]"
    },
    {
      "id": "verify",
      "kind": "ref",
      "over": ["client", "api"],
      "afterMessageId": "m4_res",
      "ref": "Verify Token"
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
- **Combined fragments (`fragments[]`):**
  - `kind`: `"alt"` | `"opt"` | `"loop"` | `"par"` | `"critical"` | `"break"` | `"ref"` | `"seq"` | `"strict"` | `"ignore"` | `"assert"`.
  - `over`: participant IDs; normalized to the declared index range (`["client","api"]`). A single participant produces a bordered frame around that one lifeline (the frame grows via an `enclose` constraint to fit its cut-corner tab).
  - Container kinds (`alt` / `opt` / `loop` / `par` / `critical` / `break` / `seq` / `strict` / `ignore` / `assert`) bound the frame with `fromMessageId` / `toMessageId` (top edge above the first message, bottom edge below the last; top padding `space.xxl`, bottom padding `space.sm`).
  - Multi-operand kinds (`alt` / `par` / `critical`) use `operands[]` (≥ 2, contiguous, covering `[fromMessageId..toMessageId]`); operand 0's `condition` renders on the tab, operands 1..k become dashed dividers with guard labels.
  - Single-operand kinds (`opt` / `loop` / `break` / ...) use `condition` (optional) on the tab.
  - `ref` is a **placeholder**, not a container: use `afterMessageId` (never `fromMessageId`/`toMessageId`), require `ref`, and forbid `operands`. It renders as an opaque box with a centered interaction name and **contains no enclosing-interaction messages**.
  - Fragments compose by **containment**; improperly crossing fragments (partially overlapping message + participant ranges) are rejected with `[UDSG SequenceMacro]`.
  - Connect **adjacent** participants only — a message that skips an intermediate lifeline emits `PATH_CROSSING`.
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Participant header region / label / lifeline: `reg_part_<id>`, `glyph_part_<id>`, `path_lifeline_<id>`
  - Message path / label: `path_msg_<msgId>`, `glyph_msg_<msgId>`
  - Activation bar region: `reg_act_<participantId>_<startMsgId>` (or `reg_act_<explicitId>`)
  - Fragment frame / tab / divider / guard / ref: `reg_frag_<fragId>`, `reg_frag_tab_<fragId>`, `glyph_frag_tab_<fragId>`, `reg_frag_div_<fragId>_<n>`, `glyph_frag_guard_<fragId>_<n>`, `glyph_frag_ref_<fragId>`

---

## 5. Built-In Macro: `"structure"` (UML Structural Classifiers, Packages, Components & Composite Structure)

Composes UML **structure** diagrams — the *class / interface / enum / object / package / component / deployment / profile / composite-structure* superfamily — from one shared classifier-box engine. Leaf classifiers become sharp compartmented boxes, container kinds (`package` / `component` / composite `class` / `node`) nest their `parent` children in a compound cluster, `ports[]` mount connectable sub-regions on a host border, and `notes[]` attach folded-corner callouts. Reuses the Tier-2 primitives (hollow markers, `mount` ports/tabs, `folded_corner` notes, underline, `EncloseConstraint`). `class` is the default kind and the skill routing alias for "class diagram".

### Schema (`StructureMacroInput`)

```json
{
  "macro": "structure",
  "themeId": "blueprint-light",
  "direction": "TB",
  "nodes": [
    {
      "id": "oauth_client",
      "kind": "class",
      "label": "OAuthClient",
      "parent": "auth",
      "stereotype": "entity",
      "icon": "monitor",
      "compartments": [
        { "items": ["- clientId: string", "- redirectUri: URI"] },
        { "items": ["+ authorize(scopes): Redirect"] }
      ],
      "semanticRole": "entity.primary",
      "maxLabelWidth": 200,
      "tokenOverrides": {}
    },
    { "id": "auth", "kind": "package", "label": "auth" }
  ],
  "relationships": [
    {
      "id": "rel_gen",
      "from": "oauth_client",
      "to": "authenticator",
      "kind": "inheritance",
      "fromMultiplicity": "1",
      "toMultiplicity": "1..*",
      "label": "implements",
      "fromPort": "right",
      "toPort": "auto",
      "fromMarker": "none",
      "toMarker": "triangle_hollow",
      "curveType": "orthogonal"
    }
  ],
  "notes": [
    { "id": "note_pkce", "text": "PKCE required for public clients", "attachTo": "oauth_client", "side": "left" }
  ]
}
```

### Options & Semantics

- **`direction`** *(optional)*: `"TB"` (default) | `"LR"` | `"BT"` | `"RL"` — sets the root `topological` field direction; notes map their `side` to the Dagre rank direction so they never float to rank 0.
- **`nodes[]` — `kind` (all 11):**
  - Leaf classifiers: `class`, `interface`, `enum`, `object`, `stereotype`, `metaclass`, `node`, `artifact`, `part`. Each renders a sharp-cornered (`cornerRadius: "{primitives.radius.none}"`) classifier box.
  - Container kinds (`parent` children allowed): `package`, `component`, and `class` / `node` used as composite containers.
- **Auto stereotypes** (guillemet-wrapped, overridable via `stereotype`, suppressible with `""`): `interface` → `‹interface›`, `enum` → `‹enumeration›`, `stereotype` → `‹stereotype›`, `metaclass` → `‹metaclass›`, `node` → `‹node›`, `artifact` → `‹artifact›`, `component` → `‹component›`. `class`, `object`, `package`, and `part` have no auto stereotype.
- **`icon` / `stereotype`:** when both are present, `[icon, label]` compose into a transparent `stack_h` header row under the stereotype line.
- **`object`:** the name `Glyph` gets `content.decoration: "underline"`.
- **`compartments[]`:** each `{ "items": string[] }` becomes a flush `stack_v` band (an empty `items: []` renders a compact blank band); omitted/empty yields a single name compartment. The outer `reg_node_<id>` paints the crisp border (`zIndex: 11`) over the flush `reg_comp_*` seam bands (`zIndex: 10`).
- **`parent`:** id of a container node; nesting is **order-independent** and compiled bottom-up (`ContainConstraint(layout: "free")`). Rejected: unknown/self/cyclic parents, non-container parents, and a node that declares **both** `compartments` and container children.
- **`ports[]`:** `{ "id", "label?", "position": "top"|"bottom"|"left"|"right", "at?": 0..1, "semanticRole?" }` mounts `reg_port_<nodeId>_<portId>` on the node border (a labeled port grows to fit its text; a bare port is `12×12`); a port is a fully connectable routing target. Relationship endpoints may reference `"nodeId.portId"` or a globally unique bare `portId`.
  - **No macro-level port width/size.** `StructurePort` exposes only `{ id, label?, position, at?, semanticRole? }` — there is **no** `width` / `size` field. A labeled port is sized to its text and a bare port is `12×12`, so a port that must face a peer across a fixed lane cannot be widened from the macro. To hit a target width, post-compile a `patch_diagram` writing `definition.width` on the port region (`reg_port_<nodeId>_<portId>`), e.g. `[{ "op": "add", "path": "/entities/regions/reg_port_u_left/definition/width", "value": 160 }]`.
- **`tabs`** *(component only, default `true`)*: two decorative `12×6` left-edge tabs; suppressed when the component declares a `left` port.
- **Relationship presets (`kind`):**

  | `kind` | line | markers | default label |
  | :--- | :--- | :--- | :--- |
  | `association` | solid | `none` / `none` | — |
  | `directed_association` | solid | `none` / `arrow_open` | — |
  | `inheritance` | solid | `none` / `triangle_hollow` | — |
  | `realization` | dashed | `none` / `triangle_hollow` | — |
  | `aggregation` | solid | `diamond_hollow` / `none` | — |
  | `composition` | solid | `diamond` / `none` | — |
  | `dependency` | dashed | `none` / `arrow_open` | — |
  | `include` | dashed | `none` / `arrow_open` | `‹include›` |
  | `extend` | dashed | `none` / `arrow_open` | `‹extend›` |
  | `deploy` | dashed | `none` / `arrow_open` | `‹deploy›` |

  Explicit `fromMarker` / `toMarker` override the preset markers (e.g. an end `triangle_hollow` vs. a start `diamond`); `fromPort` / `toPort` steer the faces; `fromMultiplicity` / `toMultiplicity` anchor labels at `t = 0.15` / `0.85` (no hardcoded offset, so Pass-4 avoidance still applies); an explicit `label` overrides the preset default.
- **`notes[]`:** `{ "id", "text", "attachTo", "side?" }` builds a `folded_corner` region with a contained text glyph and a dashed neutral orthogonal callout (no arrowheads).
- **Validation:** all errors are prefixed `[UDSG StructureMacro]` (invalid/duplicate IDs, unknown relationship/note/port/parent targets, `parent` cycles, `compartments`+`parent` conflict, invalid `kind` / `direction` / `side` / `ports[].position`, ambiguous bare port ids).
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Classifier frame / compartment bands / header row: `reg_node_<id>`, `reg_comp_<id>_header`, `reg_comp_<id>_<n>`, `reg_header_row_<id>`
  - Stereotype / icon / name / compartment glyphs: `glyph_stereo_<id>`, `glyph_icon_<id>`, `glyph_node_<id>`, `glyph_comp_<id>_<n>`
  - Package tab / component tabs: `reg_pkg_tab_<id>`, `reg_comp_tab_<id>_<n>`
  - Ports: `reg_port_<nodeId>_<portId>`, `glyph_port_<nodeId>_<portId>`
  - Relationships: `path_<relId>`, `glyph_rel_<relId>`, `glyph_rel_<relId>_from_mult`, `glyph_rel_<relId>_to_mult`
  - Notes: `reg_note_<id>`, `glyph_note_<id>`, `path_note_<id>_to_<target>`

---

## 6. Built-In Macro: `"usecase"` (UML Use Case Diagrams)

Composes UML **use case** diagrams: actors render as transparent icon stacks (a `person` icon over a name label), use cases as labelled `shape: "ellipse"` regions inside a dashed `zone.boundary` system frame, and `association` / `include` / `extend` / `generalization` relationships as orthogonal paths. Reuses the Tier-2 primitives (hollow markers, `zone.boundary` header band, transparent regions, `person` icon). Default direction is `"LR"` (canonical actor-left / system-center / actor-right reading).

### Schema (`UseCaseMacroInput`)

```json
{
  "macro": "usecase",
  "themeId": "blueprint-light",
  "system": { "id": "shop", "label": "Online Shopping System" },
  "direction": "LR",
  "actors": [
    { "id": "customer", "label": "Customer", "icon": "person" },
    { "id": "payment_gateway", "label": "Payment Gateway", "side": "right", "icon": "globe" }
  ],
  "usecases": [
    { "id": "browse", "label": "Browse Catalog" },
    { "id": "checkout", "label": "Checkout" },
    { "id": "pay", "label": "Pay" },
    { "id": "express_checkout", "label": "Express Checkout" }
  ],
  "relationships": [
    { "from": "customer", "to": "browse", "kind": "association" },
    { "from": "customer", "to": "checkout", "kind": "association" },
    { "from": "customer", "to": "express_checkout", "kind": "association" },
    { "from": "checkout", "to": "pay", "kind": "include" },
    { "from": "pay", "to": "payment_gateway", "kind": "association" },
    { "from": "checkout", "to": "browse", "kind": "extend" },
    { "from": "express_checkout", "to": "checkout", "kind": "generalization", "toPort": "top" }
  ]
}
```

### Options & Semantics

- **`system`** *(optional)*: `string | { "id?", "label", "semanticRole?", "tokenOverrides?" }` — a dashed `zone.boundary` `reg_system` wrapping every use case via a `free` `ContainConstraint` with a `top`-anchored title. A system boundary with **no** use cases is rejected (`[UDSG UseCaseMacro]`); omit `system` to place use cases directly at the root field.
- **`direction`** *(optional)*: `"LR"` (default) | `"TB"` | `"BT"` | `"RL"` — the root `topological` field rank direction.
- **`actors[]`:** `{ "id", "label", "icon?" (default `person`), "side?": "left" | "right" (default `"left"`), "semanticRole?", "maxLabelWidth?", "tokenOverrides?", "meta?" }`. Each actor is a transparent `reg_actor_<id>` (`tokenOverrides: { fill: "none", stroke: "none" }`) holding a `stack_v` of a 28px `glyph_icon_<id>` + a `glyph_actor_<id>` name. `icon` is validated against the renderer's registry (a local allowlist; the compiler does not depend on the renderer).
- **`usecases[]`:** `{ "id", "label", "semanticRole?", "maxLabelWidth?", "tokenOverrides?", "meta?" }`. Each is a `shape: "ellipse"` `reg_uc_<id>` with a centered `glyph_uc_<id>`.
- **`relationships[]`:** `{ "id?", "from", "to", "kind", "label?", "fromPort?", "toPort?", "curveType?", "semanticRole?", "tokenOverrides?", "meta?" }`. `from` / `to` may reference an actor **or** a use case.
  - `association` — solid `none` / `none`.
  - `include` — dashed `none` / `arrow_open`, default label `‹include›` (`from` = base use case).
  - `extend` — dashed `none` / `arrow_open`, default label `‹extend›` (`from` = extension use case).
  - `generalization` — solid `none` / `triangle_hollow`.
  - Directed kinds never reorient; an undirected `association` with a `side: "right"` actor is emitted `usecase -> actor` so Dagre ranks the actor to the right (an explicit directed `from`/`to` form is also supported).
- **Validation:** all errors are prefixed `[UDSG UseCaseMacro]` (invalid/duplicate/cross-collection IDs, unknown `from`/`to`, unknown `kind`, invalid `direction` / `side`, unknown `icon`, empty diagram, and a childless system boundary).
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Root field / system boundary / title: `field_root`, `reg_system`, `glyph_system`
  - Actor region / icon / label: `reg_actor_<id>`, `glyph_icon_<id>`, `glyph_actor_<id>`
  - Use case region / label: `reg_uc_<id>`, `glyph_uc_<id>`
  - Relationship path / label: `path_<relId>`, `glyph_rel_<relId>`

---

## 7. Built-In Macro: `"activity"` (UML Activity Diagrams & Interaction Overviews)

Composes UML **activity** diagrams in a `topological` field: rounded `action`s, `decision` / `merge` diamonds, thin `fork` / `join` bars, an ink `initial` circle, a bullseye `final` and a crossed `finalFlow`, and opaque `ref` frames — a `ref` frame doubles as an **Interaction Overview** node. Optional `partitions[]` swimlanes switch to `track` mode.

### Schema (`ActivityMacroInput`)

```json
{
  "macro": "activity",
  "themeId": "blueprint-light",
  "direction": "TB",
  "nodes": [
    { "id": "start", "kind": "initial" },
    { "id": "receive", "kind": "action", "label": "Receive Order" },
    { "id": "check", "kind": "decision", "label": "In Stock?" },
    { "id": "ship", "kind": "action", "label": "Ship Order" },
    { "id": "fork1", "kind": "fork" },
    { "id": "invoice", "kind": "action", "label": "Send Invoice" },
    { "id": "notify", "kind": "action", "label": "Notify Customer" },
    { "id": "join1", "kind": "join" },
    { "id": "confirm", "kind": "ref", "ref": "Confirm Payment" },
    { "id": "done", "kind": "final" },
    { "id": "aborted", "kind": "finalFlow" }
  ],
  "flows": [
    { "from": "start", "to": "receive" },
    { "from": "receive", "to": "check" },
    { "from": "check", "to": "ship", "label": "[yes]", "fromPort": "bottom" },
    { "from": "ship", "to": "fork1" },
    { "from": "fork1", "to": "invoice" },
    { "from": "fork1", "to": "notify" },
    { "from": "invoice", "to": "join1" },
    { "from": "notify", "to": "join1" },
    { "from": "join1", "to": "confirm" },
    { "from": "confirm", "to": "done" }
  ]
}
```

### Options & Semantics

- **`direction`** *(optional)*: `"LR"` when `partitions` is non-empty, else `"TB"` (mirrors `flowchart`); `"TB"` | `"LR"` | `"BT"` | `"RL"`. In `LR` / `RL` a `fork` / `join` bar is **vertical** (a thin `x`-thickness interval spanning the branch `y` centers).
- **`partitions[]`** *(optional swimlanes)*: `{ "id", "label", "size?": number | "auto", "semanticRole?", "tokenOverrides?" }` → flush `zone.lane` bands (`mode: "track"`). When `partitions` is non-empty, **every** node must declare a `partitionId` (mirroring `flowchart`'s `laneId` requirement). `column` is all-or-none.
- **`nodes[]` — `kind`:** `initial` | `action` | `decision` | `merge` | `fork` | `join` | `final` | `finalFlow` | `ref`. `label` is optional for pseudostates, bars, and unlabeled diamonds.
  - `initial` — an explicit `20×20` ink-filled `circle` (an intrinsic size is required for a compact pseudostate).
  - `action` — a rounded rect (`cornerRadius: {primitives.radius.lg}`); a label-less action emits no `ContainConstraint`.
  - `decision` / `merge` — `shape: "diamond"` (`{ width: 40, height: 40 }` when unlabeled so it stays 1:1, else intrinsic).
  - `fork` / `join` — a thin `derived` bar (a `span` `IntervalConstraint` across the branch refs + a `thickness` token); a `join` spans **incoming** refs, a `fork` **outgoing**. A bar requires `>= 1` incoming **and** outgoing flow. Bar connectors **omit** `start.port` / `end.port` so Pass 4 spreads them across the bar.
  - `final` — a compact `22px` ring hosting a centered ink `dot` icon `Glyph`; `finalFlow` — a compact `22px` ring hosting a centered `cross` icon.
  - `ref` — an opaque `zone.frame` `reg_ref_<id>` + a top-left `cut_corner` tab labelled `ref` with a centered body label (the **Interaction Overview** node). `ref` is required on `ref` and forbidden on other kinds.
- **`flows[]`:** `{ "id?", "from", "to", "label?", "kind?": "sync" | "async", "fromPort?", "toPort?", "curveType?", "semanticRole?", "tokenOverrides?", "meta?" }` — orthogonal `arrow_filled` by default.
- **Validation:** all errors are prefixed `[UDSG ActivityMacro]` (invalid/duplicate IDs, unknown `from`/`to`, `ref` required/forbidden, `column` all-or-none with `partitions`, missing `partitionId`, invalid `kind` / `direction`, and a bar with no incoming or outgoing flow).
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Root field / lane / bar / ref frame: `field_root`, `reg_lane_<partitionId>`, `glyph_lane_<partitionId>`, `reg_<kind>_<id>`, `reg_ref_<id>`, `reg_ref_tab_<id>`
  - Node label / glyph: `glyph_<id>`, `glyph_ref_tab_<id>`
  - Flow path / label: `path_<flowId>`, `glyph_edge_<flowId>`

### Interaction Overview

An **Interaction Overview** diagram is an `activity` graph whose action nodes are **`ref` frames** (each referencing an interaction / sequence diagram) orchestrated by `initial` / `final` pseudostates, `decision` / `merge` diamonds, and `fork` / `join` bars. Compile it with this same `activity` macro — declare each referenced interaction as `{ "id", "kind": "ref", "ref": "<Interaction Name>" }` and connect them with `flows[]` (label branch guards on `decision` outflows, e.g. `[local]` / `[federated]`). No separate macro or golden is needed; see the Interaction Overviews recipe in `references/recipes/interaction-overviews.md`.

---

## 8. Built-In Macro: `"state"` (UML State Machine Diagrams)

Composes UML **statecharts** in a `topological` field: rounded `state`s carrying `entry` / `exit` / `do` action lines, `initial` / `final` / `choice` / `history` (`H` / `H*`) pseudostates, and `composite` states that nest a `permeable` `topological` child field behind a reserved header band. Cross-hierarchy transitions resolve their `Path.fieldId` to the lowest common ancestor field.

### Schema (`StateMacroInput`)

```json
{
  "macro": "state",
  "themeId": "blueprint-light",
  "direction": "TB",
  "nodes": [
    { "id": "start", "kind": "initial" },
    { "id": "idle", "kind": "state", "label": "Idle", "entry": "initialize", "exit": "teardown", "do": ["poll", "ping"] },
    { "id": "check", "kind": "choice" },
    { "id": "resume", "kind": "history" },
    { "id": "resume_deep", "kind": "history", "deep": true },
    {
      "id": "processing",
      "kind": "composite",
      "label": "Processing",
      "entry": "acquire lock",
      "children": [
        { "id": "validate", "kind": "state", "label": "Validate" },
        { "id": "commit", "kind": "state", "label": "Commit", "do": "write" }
      ]
    },
    { "id": "done", "kind": "final" }
  ],
  "transitions": [
    { "from": "start", "to": "idle" },
    { "from": "idle", "to": "check", "label": "ready" },
    { "from": "check", "to": "processing", "label": "[valid]", "fromPort": "bottom" },
    { "from": "check", "to": "resume", "label": "[resume]", "fromPort": "right" },
    { "from": "processing", "to": "done" },
    { "from": "validate", "to": "commit" },
    { "from": "commit", "to": "validate", "label": "retry" },
    { "from": "idle", "to": "idle", "label": "timeout" }
  ]
}
```

### Options & Semantics

- **`direction`** *(optional)*: `"TB"` (default) | `"LR"` | `"BT"` | `"RL"`.
- **`nodes[]` — `kind`:** `state` | `initial` | `final` | `choice` | `history` | `composite`. `label` is optional for pseudostates.
  - `state` — a rounded rect (`cornerRadius: {primitives.radius.lg}`) with a **single** `stack_v` `ContainConstraint` holding a centered name + left-aligned `entry / …` / `exit / …` / `do / …` action lines (`entity.secondary` typography). `entry` / `exit` / `do` accept `string | string[]`.
  - `initial` / `final` — as the `activity` macro (a `20×20` ink circle; a `22px` ring hosting a centered ink `dot` icon).
  - `choice` — `shape: "diamond"` (`{ width: 40, height: 40 }` when unlabeled, else intrinsic).
  - `history` — a compact `circle` holding an `H` glyph (`H*` when `deep: true`).
  - `composite` — a dashed `zone.boundary` `reg_state_<id>` with a `stack_v` header (`glyph_state_<id>`, so the solver shifts the nested field below it and protects the label) + a nested `permeable` `topological` child `Field` (`parentRegionId: reg_state_<id>`). A `composite` with no children emits a header-only boundary. `children` is only valid on `composite`; child ids must be globally unique.
- **`transitions[]`:** `{ "id?", "from", "to", "label?", "fromPort?", "toPort?", "curveType?", "semanticRole?", "tokenOverrides?", "meta?" }` — orthogonal `arrow_filled`. A self-transition (`from === to`) defaults `fromPort: "right"` / `toPort: "right"`.
- **Deferred:** orthogonal composite-state regions (a nested `track` field) are **not** supported — `solveTrackField` sizes a track holding a stretch region from a fixed `64px`, ignoring the nested child field's measured height. Composite states host a single nested `topological` field only.
- **Validation:** all errors are prefixed `[UDSG StateMacro]` (invalid/globally-duplicate IDs, unknown `from`/`to`, invalid `kind` / `direction`, `deep` only on `history`, `children` only on `composite`, and actions on pseudostates).
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Root field / composite boundary + nested field: `field_root`, `reg_state_<id>`, `glyph_state_<id>`, `field_state_<id>`
  - State region / name / actions: `reg_state_<id>`, `glyph_state_<id>`, `glyph_actions_<id>`
  - Pseudostate regions: `reg_init_<id>`, `reg_final_<id>`, `reg_choice_<id>`, `reg_hist_<id>`
  - Transition path / label: `path_<transId>`, `glyph_edge_<transId>`

---

## 9. Built-In Macro: `"communication"` (UML Communication Diagrams)

Composes UML **communication** diagrams in a `topological` field (default `direction: "LR"`). Participants render as transparent `actor` stick-figures (`person` icon + name) or sharp-cornered object rectangles (`underline: true` by default, optional `‹stereotype›` line, and an `[icon, name]` header row when both are present). Messages are grouped by **unordered participant pair** into a single `Path` per link, with every message on that link stacked into one anchored multi-line label pill — so bidirectional request/reply pairs collapse to one undirected link with `→` / `←` directional prefixes (or `↓` / `↑` for `TB` / `BT`) and replies never create Dagre 2-cycles. Self-messages stack onto one right-face self-link.

### Schema (`CommunicationMacroInput`)

```json
{
  "macro": "communication",
  "themeId": "blueprint-light",
  "direction": "LR",
  "participants": [
    { "id": "client", "label": ":Client", "kind": "actor" },
    { "id": "gateway", "label": "gw: ApiGateway", "kind": "object", "stereotype": "boundary", "icon": "globe" },
    { "id": "auth", "label": "auth: AuthService", "kind": "rect", "semanticRole": "entity.accent" }
  ],
  "messages": [
    { "from": "client", "to": "gateway", "label": "login(creds)", "seq": "1" },
    { "from": "gateway", "to": "auth", "label": "verifyToken()", "seq": "2" },
    { "from": "auth", "to": "auth", "label": "decodeJwt()", "seq": "2.1" },
    { "from": "auth", "to": "gateway", "label": "claims", "seq": "3", "kind": "reply" },
    { "from": "gateway", "to": "client", "label": "200 OK", "seq": "4", "kind": "reply" }
  ]
}
```

### Options & Semantics

- **`direction`** *(optional)*: `"LR"` (default) | `"TB"` | `"BT"` | `"RL"` — the root `topological` field rank direction; selects the stacked directional prefixes (`→`/`←`, `↓`/`↑`, etc.).
- **`participants[]`:** `{ "id", "label", "kind?": "object" | "rect" | "actor" (default `"object"`; `"rect"` aliases `"object"`), "stereotype?", "icon?", "underline?", "semanticRole?", "maxLabelWidth?", "tokenOverrides?", "meta?" }`.
  - `object` / `rect` — a sharp object rectangle (`cornerRadius: {primitives.radius.none}`) whose name is underlined (`underline` defaults `true`); an optional `‹stereotype›` line and, when both `stereotype` and `icon` exist, an `[icon, name]` `stack_h` header row.
  - `actor` — a transparent stick-figure (`fill` / `stroke: none`) stacking a `person` (or `icon`) glyph over the name (`underline` defaults `false`). `icon` is validated against the renderer's registry.
- **`messages[]`:** `{ "id?", "from", "to", "label", "seq?", "guard?", "kind?": "sync" | "async" | "reply" (default `"sync"`), "fromPort?", "toPort?", "curveType?", "semanticRole?", "tokenOverrides?", "meta?" }`. `seq` defaults to the 1-based array index; `guard` is auto-bracketed. Each line renders `"<seq>[ <guard>]: <label>"`.
- **Link markers:** a unidirectional all-`sync` link is solid `arrow_filled`; an all-`async` / `reply` link is dashed `arrow_open`; a bidirectional link is an undirected solid line whose stacked lines carry directional prefixes.
- **Validation:** all errors are prefixed `[UDSG CommunicationMacro]` (invalid / duplicate IDs, empty participant list, unknown `from` / `to`, empty message `label` / `seq`, invalid `kind` / `direction`, and unknown `icon`).
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Root field: `field_root`
  - Participant region / stereotype / icon / name: `reg_obj_<id>`, `glyph_stereo_<id>`, `glyph_icon_<id>`, `glyph_obj_<id>`, `reg_header_row_<id>`
  - Link path / stacked label: `path_link_<from>_to_<to>`, `glyph_link_<from>_to_<to>`

---

## 10. Built-In Macro: `"timing"` (UML Timing Diagrams)

Composes UML **timing** diagrams as a `track` field: `x` tracks lay out the lifeline-header and level-label columns followed by one track per `timeSteps[]` tick, while `y` tracks stack each lifeline's state **levels** as flush `zone.lane` bands. State intervals render as rounded pulse bars at their `(tick span, level)` intersection, vertical `linear` transitions connect consecutive states on the same lifeline, dotted `1.5px` tick gridlines span the level lanes, and optional inter-lifeline messages arrow between active pulses. Waveform fidelity is **bar-based** (rounded level bars + vertical transitions), not a continuous step polyline.

### Schema (`TimingMacroInput`)

```json
{
  "macro": "timing",
  "themeId": "blueprint-light",
  "timeSteps": [
    { "id": "t0", "label": "0ms" },
    { "id": "t1", "label": "10ms" },
    { "id": "t2", "label": "25ms" },
    { "id": "t3", "label": "40ms" }
  ],
  "lifelines": [
    {
      "id": "client",
      "label": "HTTP Client",
      "levels": ["Connected", "Idle"],
      "states": [
        { "from": "t0", "to": "t1", "level": "Idle", "label": "Standby" },
        { "from": "t1", "to": "t3", "level": "Connected", "label": "Active", "semanticRole": "entity.status.success" }
      ]
    },
    {
      "id": "gateway",
      "label": "API Gateway",
      "levels": ["Processing", "Ready"],
      "states": [
        { "from": "t0", "to": "t1", "level": "Ready", "label": "Listen" },
        { "from": "t1", "to": "t3", "level": "Processing", "label": "Verify Token", "semanticRole": "entity.accent" }
      ]
    }
  ],
  "messages": [
    { "id": "req", "fromLifeline": "client", "toLifeline": "gateway", "atTime": "t1", "label": "CONNECT" }
  ]
}
```

### Options & Semantics

- **`timeSteps[]`:** `{ "id", "label" }`, `length >= 2` (unique ids) — the ordered tick grid. Each tick gets a `track_t_<id>` (`size >= 64`) plus a `glyph_tick_<id>` top label.
- **`lifelines[]`:** `{ "id", "label", "levels": string[] (>= 1, unique), "states": TimingState[], "semanticRole?", "tokenOverrides?", "meta?" }`. `levels` are ordered top-to-bottom; each level becomes a flush `zone.lane` `y` track (`size >= 48`).
  - `states[]`: `{ "from", "to", "level", "label?", "semanticRole?", "tokenOverrides?", "meta?" }` — `from` must precede `to` in `timeSteps[]`, `level` must exist on the owning lifeline, and states must be ordered and non-overlapping (`prev.toIdx <= next.fromIdx`). Each state renders a pulse bar at the `(from..to, level)` intersection with an optional centered `label`.
  - A vertical transition path is emitted only between consecutive states where `prev.to === next.from && prev.level !== next.level` (same-level adjacency emits no zero-length path).
- **`messages[]`:** `{ "id?", "fromLifeline", "toLifeline", "atTime", "toTime?", "label?", "kind?": "sync" | "async", "semanticRole?", "tokenOverrides?", "meta?" }` — `fromLifeline !== toLifeline`, `toTime` must not precede `atTime`, and an active state must cover each endpoint tick. The message arrows between the covering pulses (dashed for `async`).
- **`pulseThickness`** *(optional)*: pulse bar thickness token or px (default `"space.lg"` = `24px`).
- **Validation:** all errors are prefixed `[UDSG TimingMacro]` (invalid / duplicate IDs, `< 2` ticks, no lifelines, no levels, duplicate levels, non-monotonic / overlapping states, unknown level, same-lifeline messages, and `toTime` before `atTime`).
- **Deterministic Sidecar IDs (for later JSON Patches):**
  - Field / tracks: `field_timing`, `track_x_ll`, `track_x_levels`, `track_t_<tickId>`, `track_ll_<lifelineId>_<lvlIdx>`
  - Lifeline lanes / header / label: `reg_ll_<lifelineId>_<lvlIdx>`, `reg_ll_hdr_<lifelineId>`, `glyph_ll_<lifelineId>`, `reg_lvl_<lifelineId>_<lvlIdx>`, `glyph_lvl_<lifelineId>_<lvlIdx>`
  - Ticks / hairlines: `reg_tick_<tickId>`, `glyph_tick_<tickId>`, `reg_tickline_<tickId>`
  - State pulses / transitions: `reg_pulse_<lifelineId>_<n>`, `glyph_pulse_<lifelineId>_<n>`, `path_trans_<lifelineId>_<n>`
  - Messages: `path_msg_<msgId>`, `glyph_msg_<msgId>`

---

## 11. Atomic Scene Graph Compositions (Non-Macro Domains)

Diagrams outside `"flowchart"`, `"structure"`, `"ring"`, `"tree"`, `"sequence"`, `"usecase"`, `"activity"`, `"state"`, `"communication"`, and `"timing"` are emitted directly as raw `UniversalDiagramSceneGraph` JSON (`version: "1.0.0"`, see `references/udsg-recipes.md` for copy-ready JSON snippets and `references/udsg-spec.md` for full field rules) with zero spatial math:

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

5. **UML Classifiers, Notes & Frames:**
   - Classifier box: one `Region` sized by a `stack_v` `contain` of compartment label lines, with the compartment seams drawn as `linear` divider `Path`s whose same-region endpoints lock `port: "left"` / `port: "right"` at matching `t` fractions (never flush child `Region`s + a seam `Path`, which trips `SEGMENT_ON_BORDER`).
   - Object/reference names: set `content.decoration: "underline"` on the name `Glyph`.
   - Notes: a `"folded_corner"` `Region` (+ optional `foldRatio`) with a contained text stack; a UML frame operator tab is a `"cut_corner"` pentagon (bottom-right cut, **no crease**).
   - Ports/pins/tabs: `mount` constraints pin small `Region`s to a host border (connectable routing targets).
   - Frames/combined fragments: a single `derived` `Region` (`zone.frame`) spanned by dual-axis `interval` constraints with `paddingToken`, plus a guard label anchored `position: "top-left"`; the operator tab is a `"cut_corner"` `Region` whose label sits in a contained stack. Operand dividers are thin `derived` regions (`fill: "none"`, `thickness: 1`) that render as a single SVG `<line>`.
   - Relationships: `orthogonal` or `linear` `Path`s using the hollow/solid marker presets above.
