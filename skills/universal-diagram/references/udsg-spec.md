# UDSG Scene Graph Specification (`v1.3.7`)

This reference mirrors `packages/schema/udsg.schema.json` (JSON Schema Draft 2020-12) and `packages/compiler/patch-engine.ts` referential integrity invariants. All schemas enforce `"additionalProperties": false` / `"unevaluatedProperties": false`—unknown or misspelled keys are rejected.

---

## 1. Root Document Structure

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_root",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {},
    "regions": {},
    "paths": {},
    "glyphs": {}
  },
  "operators": {
    "booleans": [],
    "constraints": []
  }
}
```

### Global Referential Integrity Rules
1. Every `EntityID` must match `/^[a-zA-Z0-9_-]+$/` and be **globally unique** across `fields`, `regions`, `paths`, `glyphs`, `booleans`, and `constraints`.
2. Every dictionary key in `entities.{fields,regions,paths,glyphs}` must equal its object's `"id"` property.
3. `entities.fields[rootFieldId]` must exist and have `"parentRegionId": null`.
4. All `fieldId`, `parentRegionId`, `targetIds[]`, `childIds[]`, `trackId`, and `sourceOperatorId` references must resolve without dangling IDs or containment cycles.

---

## 2. Common Entity Base Properties (`BaseEntityProps`)

Required on every `Field`, `Region`, `Path`, and `Glyph`:
- `id`: `EntityID` (`string`)
- `zIndex`: `integer` (paint order: `(zIndex ASC, primitiveOrder ASC, id ASC)`)
- `semanticRole`: `string` (see `references/semantic-roles.md`)
- `tokenOverrides` *(optional)*: `Record<string, string | number>`
- `meta` *(optional)*: `Record<string, unknown>`

---

## 3. The 4 Atomic Primitives

### A. `Field` (`entities.fields[id]`)
```json
{
  "id": "field_root",
  "kind": "field",
  "zIndex": 0,
  "semanticRole": "canvas.root",
  "parentRegionId": null,
  "mode": "topological",
  "direction": "TB",
  "collisionPolicy": "permeable"
}
```
- `mode`: `"cartesian"` | `"polar"` | `"track"` | `"topological"`
- `direction` *(optional)*: `"TB"` | `"LR"` | `"BT"` | `"RL"`
- `tracks` *(optional, for `mode: "track"` / `"polar"`)*: `Array<{ "id": string, "index": integer, "axis": "x" | "y" | "angular" | "radial", "size": number | "auto" }>`
- `polarConfig` *(optional, for `mode: "polar"`)*: `{ "startAngleDeg": number, "endAngleDeg": number, "innerRadiusRatio": number }` (`0 <= innerRadiusRatio <= 1`)
- `collisionPolicy`: `"strict"` | `"permeable"`

### B. `Region` (`entities.regions[id]`)
```json
{
  "id": "reg_api",
  "kind": "region",
  "zIndex": 10,
  "semanticRole": "entity.primary",
  "fieldId": "field_root",
  "clipChildren": false,
  "definition": {
    "mode": "parametric",
    "shape": "rectangle"
  }
}
```
`definition` is a strict `oneOf` discriminated by `"mode"`:
1. **Parametric:** `{ "mode": "parametric", "shape": "rectangle" | "circle" | "ellipse" | "diamond" | "hexagon" | "cylinder" | "trapezoid" | "folded_corner" | "cut_corner", "width"?: number, "height"?: number, "topWidthRatio"?: number, "foldRatio"?: number, "cutRatio"?: number, "cutCorner"?: "top-left" | "top-right" | "bottom-left" | "bottom-right" }` *(omit `width`/`height` when sized by a `contain` constraint; use `"circle"` for 1:1 numbered step/milestone badges; `"topWidthRatio"` applies only to `"trapezoid"`; `"foldRatio"` applies only to `"folded_corner"`; `"cutRatio"`/`"cutCorner"` apply only to `"cut_corner"`)*.
   - **`"trapezoid"` + `topWidthRatio`:** Sloped pyramid/funnel tiers. `topWidthRatio` (default `0.6`) is the top-edge width as a fraction of `bounds.width`: `0 <= r <= 1` yields an upright frustum with a narrower top (`r = 0` collapses the top edge to a single triangle apex), while `r > 1` yields an inverted funnel whose top edge is `r×` the bottom edge. Pass-1 measurement reserves extra width (and narrow-end clearance for sharp frustums/apexes) so labels stay strictly inside both sloped walls.
   - **`"folded_corner"` + `foldRatio`:** Note/reference surface whose top-right corner is cut by a fold. `foldRatio` (default `0.18`, clamped to `0.05..0.45`) is the cut size as a fraction of `min(bounds.width, bounds.height)`; the fold renders as an outer 5-vertex pentagon plus an inner crease path. Because the cut is always `< 0.5 * min(w, h)`, all four `t = 0.5` face midpoints stay on flat edges, and Pass-1 measurement clears the fold so contained labels stay inscribed.
   - **`"cut_corner"` + `cutRatio`/`cutCorner`:** Plain pentagon with a single corner cut and **no crease** (e.g. a UML combined-fragment operator tab). `cutRatio` (default `0.4`, clamped to `0.05..0.5`) is the cut size as a fraction of `min(bounds.width, bounds.height)`; `cutCorner` (default `"bottom-right"`) selects which corner is clipped. Because the cut is `<= 0.5 * min(w, h)`, all four `t = 0.5` face midpoints stay on flat edges, and Pass-1 measurement clears the cut so contained labels stay inscribed. Renders as a `<polygon>` (plus a matching `<clipPath>` when `clipChildren: true`).
2. **Boundary-Driven:** `{ "mode": "boundary_driven", "boundaryPathIds": ["path_a", "path_b"] }` (`minItems: 2`).
3. **Derived:** `{ "mode": "derived", "sourceOperatorId": "bool_or_interval_id" }` *(must match a `BooleanGeometry.id` whose `outputRegionId === region.id` or an `IntervalConstraint.id` whose `targetRegionId === region.id`)*. A non-boolean interval-derived `Region` whose short axis is `<= 1.5px` and whose resolved `fill` is `"none"` (e.g. an operand divider) renders as a single centerline SVG `<line>` rather than a 1px `<rect>`; thicker derived bands (activation bars, Gantt spans) keep the `<rect>` surface.

### C. `Path` (`entities.paths[id]`)
```json
{
  "id": "path_api_to_db",
  "kind": "path",
  "zIndex": 5,
  "semanticRole": "connector.sync",
  "fieldId": "field_root",
  "curveType": "orthogonal",
  "start": { "targetIds": ["reg_api"], "port": "auto" },
  "end": { "targetIds": ["reg_db"], "port": "auto" },
  "startMarker": "none",
  "endMarker": "arrow_filled"
}
```
- `curveType`: `"linear"` | `"orthogonal"` | `"bezier"` | `"arc"`
- `start` / `end`: `{ "targetIds": EntityID[], "t"?: number (0..1), "port"?: "auto" | "top" | "bottom" | "left" | "right" | "center" }`
  - **`port` precedence (preferred steering):** An explicit `port` locks the requested cardinal face (or `"center"`) *before* multi-port slot spreading, Pass-2 axial locks, or aspect-ratio auto-selection. When `port` is omitted or `"auto"`, the solver selects the face itself (see *Auto-port selection & route cost* below).
  - **`t` (normalized `0..1` along the target face edge):** For `left`/`right` ports the attachment is `y = bounds.y + bounds.height * t`; for `top`/`bottom` ports it is `x = bounds.x + bounds.width * t`, re-projected onto the actual polygon perimeter for non-rectangular shapes. `t` defaults to `0.5` (face midpoint). When several endpoints share one face and none locks `t` (or a Pass-2 axial coordinate), slots spread deterministically across `[0.2, 0.8]`, ordered by each path's resolved straight-lane cross coordinate (where a face-overlap-aligned path actually lands; otherwise the opposite endpoint's default cross coordinate) so a lateral fan-in stays clear of an aligned sibling lane. A multi-edge `auto` face group on a **vertical** (`top`/`bottom`) face is then re-homed **atomically** onto its adjacent faces when that strictly lowers the group's estimated bends: only vertical face groups carrying **≥ 2** eligible `auto` edges are re-homed (lateral `left`/`right` faces and single-edge faces keep the `[0.2, 0.8]` behaviour above), explicit `endpoint.port` locks and M15 shared-trunk bus groups are never re-homed, and a straight sibling is preserved by retaining its base `t` (non-re-homed members are not re-spread). **Diamonds never spread:** unless `t` is explicit, diamond cardinal ports stay pinned to the sharp rhombus vertices at `t = 0.5`. On a target `Path` (e.g. a lifeline stem), `t` is instead the `0..1` fraction along the routed path.
- `startMarker` / `endMarker`: `"none"` | `"arrow_open"` | `"arrow_filled"` | `"triangle_hollow"` | `"diamond"` | `"diamond_hollow"` | `"circle"` | `"circle_hollow"` | `"bar"`
  - **Hollow relationship markers (UML idiom):** `triangle_hollow` = generalization / realization (closed hollow triangle), `diamond_hollow` = aggregation (hollow diamond, typically `startMarker`), `diamond` = composition (filled diamond, `startMarker`), `circle_hollow` = lollipop ball / interface. Hollow markers are stroked (`fill="none"`) and inset so their stroke never clips the marker viewBox; `triangle_hollow` handles both `start` and `end` orientation.
- `waypoints` *(optional)*: `Array<{ "x": number, "y": number }>` — intermediate routing hints. `waypoints` never move an endpoint off its resolved (locked or auto-selected) port; they override only the *auto-generated route between* the two resolved attachment points (`linear` passes through every waypoint, `orthogonal` inserts axis-aligned elbows around each, `bezier` uses the first/last waypoint as control points). Waypoints outside the resolved start/end union AABB expanded by `space.lg` (default 24px) raise a `WAYPOINT_STALE` warning. **Prefer declarative steering — `port`, `AlignConstraint`, and `FlowchartNode.column` — over raw `waypoints`**, and reserve `waypoints` for targeted `patch_diagram` refinements once node positions have settled.
- **Auto-port selection & route cost (orthogonal curves):** For `port: "auto"`, **face selection** scores each candidate face with a deterministic **analytic face-pair bend estimator** (`0` = the two faces form a clear opposing overlap, `1` = an orthogonal L-quadrant match aiming into each other's half-planes, `2+` = a detour), evaluated against the opposite endpoint's **already-resolved** port, preferring the host-facing face when the two `Region`s overlap perpendicularly and the lower-bend lateral/vertical entry on anisotropic diagonal targets. Precedence is untouched: explicit `endpoint.port` → `overridePort` (mount bias / polar arc / shared-face slot) → Pass-2 `axial` locks are all resolved **before** this auto branch. The legacy box-normalized `normX`/`normY` heuristic survives only as the **equal-bend tie-breaker** (and as the verbatim fallback when no opposite box is available, e.g. a routed-Path opposite endpoint). Routing is then a separate concern: an H/V channel A* that minimizes **Manhattan distance + a 24px penalty per direction change (bend)** while keeping a **10px clearance** around obstacle `Region`s (with `48px` exit/entry stubs that stay clear of unrelated `Region` borders by `BORDER_EPS` (`0.5px`) and otherwise degrade toward the intervening gap; opposing ports within `16px` snap to a single straight 2-point segment when unobstructed, and any opposing cardinal pair in a non-`polar` field whose attachment faces overlap (no Pass-2 axial lock) aligns to a single clear lane — re-projecting one or both endpoints into the overlap and shifting clear of labels / `Region` obstacles / raw borders; when **both** endpoints are pointed shapes (`diamond` tip / `circle`-`ellipse` tangent) the lane aims at a cardinal tip (the target `end` tip when it lies inside the overlap, else the source `start` tip) rather than the clamped bbox midpoint, so it never lands off-center on the narrower shape; the lane is declined when it would cross an already-routed sibling connector). **Border-clear routing:** no exit stub and no intermediate A* segment may run collinear with an unrelated `Region` border — a stub landing within `BORDER_EPS` backs off via the `4px` decrement, and the channel A* rejects border-collinear lanes and nudges border-coincident grid coordinates — so a route never hugs a border stroke (`SEGMENT_ON_BORDER`-free). Polar `arc` endpoints instead choose the outward-biased face (`0.75 * forward tangent + 0.65 * outward radial`). The resolved `startPort` / `endPort` / `bendCount` are reported per path in the MCP `layout` summary.
- **Co-circular `arc` routing in `polar` fields:** When an `arc` `Path` in a `mode: "polar"` field has no explicit `start.port` / `end.port` lock (or `"auto"`), no authored `waypoints[]`, and its `start` / `end` `Region` **centers** sit at the same radius from the polar origin (`|rStart - rEnd| <= 0.01`, `R > 0`), the solver routes it **co-circularly** by default: the shared circle `(cx, cy, R)` is intersected directly against each card's solved perimeter. `P_start` is the **last** boundary crossing encountered while exiting the source card along the sweep direction (its far edge) and `P_end` the **first** crossing while entering the target card (its near edge). The sweep advances in cyclic stage order from the field's `polarConfig` direction (`endAngleDeg >= startAngleDeg` → clockwise/increasing angle), **never** collapsing to the shortest arc; `largeArcFlag = Δθ > π` where `Δθ` is the traversed span, and `sweepFlag` matches the direction. Emitted `curveGeometry` carries the exact `center` / `radius`, so arrowheads auto-orient to the ring tangent. Unequal-radius hub-and-spoke arcs (`rStart != rEnd`) and port-locked arcs keep the legacy chord-bulge route, and a same-ring sibling-card graze falls back to chord-bulge. Angular ring spacing honors the `DistributeConstraint` `gapToken` (fallback `space.lg`) and `spacingMode` (see §4.B — `ring` defaults to `"equal-gap"` for even whitespace between cards).
- **Satellite callouts (universal `ring` macro):** satellite connectors default to `curveType: "orthogonal"` and **omit** `start.port` / `end.port`, so the solver auto-picks the target face looking toward the source (e.g. `bottom → top`) — the conventional annotation look. The macro-level `satelliteCurveType` / `satelliteStartPort` / `satelliteEndPort` and the per-satellite / per-attachment overrides (precedence **attachment > satellite > macro**) restore explicit values; a resolved `"auto"` port is omitted. In a `direction: "ccw"` ring the macro defaults the callout's end port to the target's **outer radial face** so it does not cross the target's own outgoing ring arc. Passing `satelliteCurveType: "arc"` retains the legacy polar outward port selection (inner face → node outer face) and keeps the chord-bulge route. Satellite callouts are routed **after** the flow connectors and treat every already-routed connector as a keep-out obstacle, so a callout that spans non-adjacent stages wraps around the ring exterior instead of crossing a ring `arc` (`PATH_CROSSING`) or a peer callout (`PATH_COLLINEAR_OVERLAP`).
- **Shared-trunk orthogonal bus routing (multi-child fan-outs):** when **two or more** `orthogonal` `connector.sync` paths share the exact same **explicit** start face `(regionId, port)` and every sibling's explicit `end.port` is the opposite face, the solver unifies their stems into a single trunk instead of splitting them with `[0.2, 0.8]` face slots. The bus is emitted only when it **owns the face** (no other orthogonal path attaches there), no sibling has authored `waypoints[]` / an explicit `start.t` / a path-anchored `AnchorConstraint` / a Pass-2 axial lock, every target is at least `48px` strictly forward of the start face, and the stem/crossbar/drops clear every member's obstacle set. The **crossbar** (`busCoord`) is placed by **bisecting the widest divider-free sub-corridor** of `[parentFace, minChildFace]` partitioned at each perpendicular `zone.lane` divider (equal-width sub-corridors tie toward the **parent** side so the end segment — the arrow run into the target — stays long); with no dividers it bisects the full corridor. Emitted points are `[trunkStart, trunkSplit, childTurn, childEnd]` (or a straight 2-point drop when the child shares the trunk's cross coordinate). The shared stem (`index 0`) and crossbar (`index 1`) legitimately overlap within a group, so the `PATH_COLLINEAR_OVERLAP` detector exempts only same-group `(0,0)` / `(1,1)` pairs — cross-group and non-bus collinear overlaps stay strict. A rejected group falls back to the normal per-edge `[0.2, 0.8]` spreading. **Plain auto-port flowcharts never qualify** (an explicit start face is required), so existing macros/goldens are unaffected; the `tree` macro triggers this automatically for every multi-child parent.
- **Own-host contained descendants & multi-anchor labels (composite containers):** a `Path`'s own resolved start/end `Region` is excluded from obstacle inflation and label/border diagnostics; the solver extends that exclusion to the host's **border-flush `ContainConstraint` child `Region`s** (e.g. classifier compartment bands / composite `part`s) and to **decorative un-targeted `MountConstraint` sub-regions**, so interior compartments never inflate past the host face or raise `LABEL_OVERLAP` / `SEGMENT_ON_BORDER`, while a mounted port on a compartmented host stays collinear-snap eligible. When **several `AnchorConstraint`s target the same `Path`** (e.g. `fromMultiplicity` + `label` + `toMultiplicity`), their label extents are **accumulated** so Dagre's rank separation reserves space for the whole stack instead of only the last one (avoiding `LABEL_OVERLAP`).

### D. `Glyph` (`entities.glyphs[id]`)
```json
{
  "id": "glyph_api",
  "kind": "glyph",
  "zIndex": 11,
  "semanticRole": "glyph.label.node",
  "fieldId": "field_root",
  "rotation": -90,
  "content": {
    "contentType": "text",
    "text": "API Gateway",
    "align": "center"
  }
}
```
- `rotation` *(optional)*: `number` — clockwise rotation in degrees (e.g., `-90` for vertical swimlane/matrix row headers; Pass 1 automatically reserves the rotated AABB).
- `content` is a strict `oneOf` discriminated by `"contentType"` (never `"kind"`):
1. **Text:** `{ "contentType": "text", "text": string, "maxWidth"?: number, "align"?: "left" | "center" | "right", "decoration"?: "none" | "underline" }`
   - **`decoration: "underline"`** (default `"none"`): underlines the text, rendered as explicit per-line `<line>` strokes wrapped in `<g data-decoration="underline">` (aligned via the measured run width) because `@resvg/resvg-js` ignores SVG `text-decoration`. Used for UML *object* name compartments. Omitting `decoration` keeps the plain `<text>` markup byte-identical.
2. **Vector Icon:** `{ "contentType": "vector_icon", "iconKey": string, "aspectRatio"?: number }`
3. **Raster Image:** `{ "contentType": "raster_image", "uri": string (valid URI), "aspectRatio": number }`

---

## 4. The 2 Relational Operators

### A. `BooleanGeometry` (`operators.booleans[]`)
```json
{
  "id": "bool_venn_intersect",
  "operation": "intersect",
  "operandRegionIds": ["reg_set_a", "reg_set_b"],
  "outputRegionId": "reg_overlap"
}
```
- `operation`: `"union"` | `"intersect"` | `"subtract"`
- `operandRegionIds`: `minItems: 2`

### B. `SpatialConstraint` (`operators.constraints[]`)
Strict `oneOf` discriminated by `"type"`:

**Field-mode applicability.** Not every `SpatialConstraint` is evaluated in every `Field.mode`. A constraint whose prerequisite field structure is absent is **silently skipped** — it is a no-op and emits **no** `warnings[]` entry, so a scene graph can be valid and yet silently ignore an authored constraint (`✅` = evaluated, `—` = not evaluated / silent no-op):

| Constraint | `cartesian` | `polar` | `track` | `topological` |
| :--- | :---: | :---: | :---: | :---: |
| `contain` | ✅ | ✅ | ✅ | ✅ |
| `track` | — | ✅ | ✅ | — |
| `anchor` | ✅ | ✅ | ✅ | ✅ |
| `interval` | ✅ | — | ✅ | ✅ |
| `offset` | ✅ | ✅ | ✅ | ✅ |
| `distribute` | ✅ | ✅ | ✅ | — |
| `align` | ✅ | — | ✅ | ✅ |
| `hierarchy` | ✅ | — | ✅ | — |
| `mount` | ✅ | ✅ | ✅ | ✅ |
| `enclose` | ✅ | ✅ | ✅ | ✅ |

- `contain` is Pass-1 (bottom-up intrinsic measurement) and `anchor` is deferred to Pass 4, so both are **field-mode-agnostic**.
- `track` needs a track band to pin to (the field's `tracks[]` is only meaningful for `mode: "track"` / `"polar"`).
- The two headline silent no-ops: **`distribute` is never evaluated in `topological`**, and **`align` is never evaluated in `polar`** (an `align` there leaves geometry untouched with no warning).

**`topological` evaluation order (`solveTopologicalField`).** Within a `mode: "topological"` field the constraint pipeline runs in this exact order (steps marked **—** are inert in `topological`; the applicable ones are listed for reference so cross-field behavior is not assumed):

1. `track` / `distribute` placement — **— in `topological`** (no track band; `distribute` is skipped, see the matrix above).
2. `interval` (`evaluateFieldIntervals`)
3. `offset` (`evaluateFieldOffsets`, top-left → top-left)
4. `hierarchy` — **— in `topological`** (evaluated only in `track` / `cartesian`)
5. `align` **Pass A** (`evaluateFieldAlignments`: leaf nodes, `MountConstraint` hosts, and children inside `free` containers, immediately before wrapping)
6. `straightenTopologicalChains` — guarded disjoint-face `1 ↔ 1` cross-rank straightening (see the *Automatic guarded `1 ↔ 1` straightening* note under `align` below)
7. `wrapFreeGroupContainers` — materializes `free`-container wrapper bounds
8. `align` **Pass B** (`evaluateFieldAlignments`: aligns touching a `free`-container wrapper, after wrapping and before `mount` / `enclose`; recursively translates the moved wrapper subtree)
9. `mount` (`evaluateFieldMounts`)
10. `enclose` (`evaluateFieldEncloses`)

> ⚠️ **Transient-reference warning.** Because `offset` (step 3) runs *before* both `align` passes and `wrapFreeGroupContainers`, an `offset` delta resolves against a **transient pre-align / pre-wrap reference position**. A subsequent align or `free`-container wrap can move the reference's top-left *after* the offset target was placed, so the observed relative delta drifts from the authored `{ dx, dy }`. Do not tune an offset against a reference that a later align/wrap moves — derive the relationship from the graph (`Path` edges / `contain` / `track` / `hierarchy`), or re-apply the offset once geometry settles.

1. **`contain`** — Sizes `parentRegionId` around `childIds[]`:
   ```json
   {
     "id": "cst_contain_api",
     "type": "contain",
     "parentRegionId": "reg_api",
     "childIds": ["glyph_icon_api", "glyph_api"],
     "layout": "stack_h",
     "align": "center",
     "paddingToken": "space.md",
     "gapToken": "space.xs"
   }
   ```
   (`layout`: `"stack_v"` | `"stack_h"` | `"grid"` | `"free"`; `align`: `"start"` | `"center"` | `"end"` | `"stretch"`)

2. **`track`** — Pins an entity to a track band in `fieldId`:
   ```json
   {
     "id": "cst_track_api",
     "type": "track",
     "entityId": "reg_api",
     "fieldId": "field_root",
     "trackId": "track_lane_backend",
     "alignInTrack": "center"
   }
   ```

3. **`anchor`** — Attaches a `Glyph` (or badge `Region`) to a `Path` (`0.0`–`1.0`) or `Region` (`"center"` | `"top"` | `"bottom"` | `"left"` | `"right"` | `"top-left"` | `"top-right"` | `"bottom-left"` | `"bottom-right"`):
   ```json
   {
     "id": "cst_anchor_label",
     "type": "anchor",
     "entityId": "glyph_edge_1",
     "targetId": "path_1",
     "position": 0.5,
     "offset": { "dx": 0, "dy": -6 }
   }
   ```
   - **Additive `offset` (`{ "dx", "dy" }`):** applied as a plain nudge *after* the anchor point resolves — preset/`position` fraction plus the inward `space.sm` inset for `Region` targets, or the default/avoided placement for `Path` targets. Negative values are allowed and useful (e.g. `{ "dx": 0, "dy": -6 }` lifts an edge label above its stroke). A non-zero authored offset marks the label as manually placed: automatic label collision avoidance is skipped so the nudge is preserved exactly (`dx` and `dy` both apply unconditionally on either axis).
   - **Vertical-segment label default:** when a `Path`-anchored label resolves onto a **vertical** segment and carries no authored `offset` (and is not a UML sequence message), the pill is placed laterally at exactly `space.xs` (`4px`) from the stroke — the right side when clear, otherwise the left side, chosen clear of neighboring `Region` AABBs and routed connector segments (the label's own host segment is exempt). Horizontal-segment labels keep the legacy centered/above placement.
   - **Collision tolerance & routing clearance:** label collision checks use a `0.5px` interior tolerance (any overlap `> 0.5px` counts, including a pill penetrated by another connector's stroke), and `orthogonal` H/V routing uses a `48px` stub / outer-detour clearance that degrades toward the available gap when the target `Region` is closer, so it never overshoots into the connected node.
   - **Container header clearance:** When a container `Region` has a `ContainConstraint` with child `Region`s **and** an anchored title at `position: "top"` / `"top-left"` / `"top-right"`, Pass 1 reserves a top **header band** (`title height + space.sm`) and Pass 2 pushes child regions below it. Pass 4 then places the title inside that band, so container titles never straddle the top border or collide with children. Corner positions (`"top-left"`, `"top-right"`, `"bottom-left"`, `"bottom-right"`) inset inward by `space.sm` on both axes for non-container regions.

4. **`interval`** — Derives a `Region`'s span along `"x"` or `"y"` between `startRefId` and `endRefId`:
   ```json
   {
     "id": "cst_interval_act",
     "type": "interval",
     "targetRegionId": "reg_act_1",
     "axis": "y",
     "startRefId": "path_msg_call",
     "endRefId": "path_msg_return",
     "thickness": "{primitives.space.sm}"
   }
   ```
   - **`thickness`:** the **cross-axis** size (width for an `"y"` interval, height for an `"x"` interval) under the default `spanMode: "span"`. `number | token string`.
   - **`paddingToken`** *(optional)*: a spacing token applied **along the span axis** — it expands both ends by `pad` under `"span"` (so a frame edge clears the enclosed geometry), or offsets the band outward for `"at-start"` / `"at-end"`. Optional `paddingStartToken` / `paddingEndToken` override the min-coordinate / max-coordinate side respectively (e.g. a fragment frame pads its top `space.xxl` to clear the tab but its bottom only `space.sm`), falling back to `paddingToken`.
   - **`spanMode`** *(optional, default `"span"`)*:
     - `"span"` — `[minCoord − pad, maxCoord + pad]`. When `startRefId === endRefId`, an explicit `paddingToken` expands symmetrically around the shared coordinate (`[c − pad, c + pad]`); omitting `paddingToken` keeps the legacy `minSpan` fallback (UML activation bars stay byte-identical).
     - `"at-start"` — a thin band of along-axis size `thickness` pinned at `minCoord − pad`.
     - `"at-end"` — a thin band of along-axis size `thickness` pinned at `maxCoord + pad − thickness`.
     - `"center"` — a thin band of size `thickness` centered between the refs (keeps a divider cleanly clear of both boundary strokes).
   - **Ref resolution & dual-axis spans:** a `Region` ref resolves to its **solved center** `(x + width/2, y + height/2)`; a `Path` ref resolves to its solved axial coordinate when one is set. Two `IntervalConstraint`s targeting **one** `derived` `Region` (one per axis) compose a full 2-D span — `definition.sourceOperatorId` names either, and evaluation order (intervals → offsets → hierarchy → align) makes it order-independent. Both axes get `intervalLockedAxes`, so a later `OffsetConstraint` will not clobber them.

5. **`offset`** — Places `entityId` at a fixed `{ dx, dy }` delta from `referenceEntityId`:
   ```json
   {
     "id": "cst_offset_b",
     "type": "offset",
     "entityId": "reg_set_b",
     "referenceEntityId": "reg_set_a",
     "delta": { "dx": 110, "dy": 0 }
   }
   ```
   - **Anchor semantics (top-left → top-left):** the target's own top-left corner is placed at the reference entity's top-left corner plus `delta`. `Region` and `Glyph` references resolve to their solved top-left `(x, y)`; a `Path` reference resolves to the path stem's solved axial point and centers the target on it (stem `x` horizontally, stem `y` vertically). Axes already bound by an `IntervalConstraint` are preserved and never clobbered.

6. **`distribute`** — Enforces ordering and `gapToken` spacing across `entityIds[]` (`minItems: 2`):
   ```json
   {
     "id": "cst_dist_flow",
     "type": "distribute",
     "entityIds": ["reg_step_1", "reg_step_2"],
     "axis": "x",
     "monotonic": true,
     "gapToken": "space.xl"
   }
   ```

   - **`spacingMode`** *(optional, `axis: "angular"` only)*: `"equal-angle"` (default — uniform `sweep / n` slices) | `"equal-gap"`. `"equal-gap"` solves the member centre angles so the residual **connector arc spans** between consecutive cards are equal: it measures each card's exact **circle-occlusion coverage** — the slice of the ring circle `(0, 0, R)` the card actually hides, obtained from the circle's intersections with the card's solved bounds and split into an entry ("near") and exit ("far") half-extent (`R` = auto ring radius, sized from the uniform angles) — then fixed-point iterates `rawGap = (sweep − Σspanᵢ) / (fullCircle ? n : n − 1)` and `θᵢ = θᵢ₋₁ + farᵢ₋₁ + rawGap + nearᵢ`, re-measuring coverage each pass until the angles converge (the footprint is angle-dependent, so ~30+ passes). The naive AABB tangential-support proxy (`chord = width·|sin θ| + height·|cos θ|`) is **not** used — it can differ by >2× when the circle clips only a corner of a wide card. If `rawGap < space.xs / R` (including `≤ 0`) it abandons equal-gap for the whole ring and falls back to uniform slices — the gap is **never** clamped upward (which would make `Σspanᵢ + n·gap > sweep` and push the last card past `2π` onto the first). Applies to the primary ring only; per-item satellite angular `track`s are unchanged. The `ring` macro emits `"equal-gap"` by default.

7. **`align`** — Aligns target `Region`s along `"x"` or `"y"` to the `entityIds[0]` reference anchor (`"start"` | `"center"` | `"end"`):
   ```json
   {
     "id": "cst_align_cards",
     "type": "align",
     "entityIds": ["reg_card_wide", "reg_card_narrow"],
     "axis": "x",
     "mode": "center"
   }
   ```
   - **`entityIds[0]` is the anchor.** Alignment is evaluated *after* `track` / `distribute` / `offset` / `interval` placement, so the anchor keeps its solved position and the remaining members snap their `mode` edge to it: `"start"` aligns leading edges, `"center"` aligns centers, `"end"` aligns trailing edges. When the anchor is unresolvable, the movable group's union bounding span becomes the fallback reference.
   - **Evaluated in `topological`, `track`, and `cartesian` fields (`polar` does not evaluate `AlignConstraint`).** In `topological` fields the authoritative snap runs **post-Dagre** in two stages: **Pass A** (leaf nodes, `MountConstraint` hosts, and children inside `free` containers, immediately before `wrapFreeGroupContainers`) and **Pass B** (aligns touching a `free`-container wrapper, after wrapper bounds are materialized and before `MountConstraint` / `EncloseConstraint` evaluation). Pass B recursively translates the moved wrapper's contained `Region` / `Glyph` subtree (walking `ContainConstraint.childIds` across nested `free` wrappers, cycle-guarded) by the wrapper's `(dx, dy)`, so ports and `package` tabs re-pin around the shifted geometry. `nonFreeContainedRegionIds`, `mountedEntityIds`, and regions outside the field are never moved; an explicit `AlignConstraint` is **authoritative** — it always snaps (letting `REGION_OVERLAP` warn naturally if a user forces an overlap) and is never silently dropped.
   - **Same-`fieldId` requirement:** every `entityIds[i]` must reference a `Region` in the **same `Field`** as `entityIds[0]` (`ReferentialIntegrityError` otherwise, mirroring `mount`). `entityIds` requires `minItems: 2` and every ID must reference a `Region` (Glyphs and Paths are positioned in Pass 4). The `id` is optional (`AlignConstraint` never participates in `derived` Region source references) but useful for later JSON patches.
   - Axes already locked by an `IntervalConstraint` are frozen; aligned members are excluded from free `cartesian` grid packing so the alignment is not re-packed away.
   - **Automatic guarded `1 ↔ 1` straightening (`topological` only):** independent of any explicit align, `solveTopologicalField` straightens eligible **disjoint-face** cross-rank `1 ↔ 1` edges (`outDeg(source) === 1 && inDeg(target) === 1`, counting non-self-loop field `Path`s) whose attachment faces are disjoint (`crossOverlap <= 0`): the target center snaps onto the source center along the field cross-axis (the perpendicular of the Dagre rank axis), bounded by `K = 4` deterministic ID-sorted passes so multi-hop `u → v → w` chains propagate, and only when the shifted target keeps `>= 48px` (`baseNodeSep`) cross-axis clearance from every same-rank peer — each footprint expanded by its outward mounted-port overhang (M22). Edges with an explicit non-`auto` `start.port` / `end.port` lock, an explicit `start.t` / `end.t`, `waypoints`, self-loops, mounted-port targets, `free`-container boundary crossings, or a target already locked by an explicit `AlignConstraint` on the cross-axis are never straightened (already-overlapping faces are left untouched).

8. **`hierarchy`** — Centers a parent `Region` over its children and packs sibling subtrees (bottom-up `HierarchyConstraint`):
   ```json
   {
     "id": "cst_hierarchy_ceo",
     "type": "hierarchy",
     "parentId": "reg_node_ceo",
     "childIds": ["reg_node_vp_eng", "reg_node_vp_prod"],
     "axis": "x",
     "gapToken": "space.xxl"
   }
   ```
   - **Bottom-up subtree spans.** Children are laid out first (post-order), then the parent is centered over them: **even fan-out (`k % 2 === 0`)** centers over the children block midpoint `(firstChildSubtreeStart + lastChildSubtreeEnd) / 2`; **odd fan-out (`k % 2 === 1`)** centers directly over the middle child `children[floor(k / 2)]`, so its center connector is a straight run. The subtree envelope is tracked asymmetrically as `leftSpan = max(span/2, parentCenter − blockStart)` and `rightSpan = max(span/2, blockEnd − parentCenter)` (`extent = leftSpan + rightSpan`), so an asymmetric wide parent never overlaps the adjacent sibling subtree. (A single child always shares its parent's center.)
   - **`axis`** (`"x"` | `"y"`) selects the packing axis; the cross-axis stays owned by tier `track`/`distribute` placement. The `id` is optional (like `align`, it never participates in `derived` Region source references).
   - **Roots & cycles:** roots are parents that never appear as a child (sorted by `parentId` ASC) and forests pack roots with the preceding root's `gapToken`. Back edges of a cycle are ignored deterministically, so cyclic nodes keep their `track`/`distribute` position.
   - **Guardrails:** a constraint is skipped when the parent or any direct child is missing, inside a non-`free` `ContainConstraint`, in a different `Field`, or interval-locked on `axis`. `childIds` requires `minItems: 1`; a child may not equal its parent and duplicates are rejected. Hierarchy members are excluded from free `cartesian` grid packing.
   - Evaluated after `track` / `distribute` / `offset` / `interval` placement (and just before `align`). The `tree` macro emits one `HierarchyConstraint` per internal node.

9. **`mount`** — Pins a port/pin/tab `Region` to the border of a host `Region`:
   ```json
   {
     "id": "cst_left_port",
     "type": "mount",
     "entityId": "reg_port",
     "parentRegionId": "reg_component",
     "position": "left",
     "at": 0.5,
     "offset": { "dx": 0, "dy": 0 }
   }
   ```
   - **`position`:** `"top"` | `"bottom"` | `"left"` | `"right"` — the parent edge the mounted entity straddles. **`at`** *(optional, `0..1`, default `0.5`)* slides it along that edge; **`offset`** *(optional)* is an additive nudge. The mounted `Region` is placed centered on the edge point (`box.x = cx − width/2 + dx`, `box.y = cy − height/2 + dy`), skipping any axis locked by an `IntervalConstraint`.
   - **Connectable & exempt:** a mounted `Region` remains a normal routing target; when its `port` is `"auto"`, the resolved face is the outward `mount.position` edge for an **external** target, while a target **internal** to the host (strictly inside the host's solved bounds, or a `ContainConstraint` / nested-`Field` descendant of `parentRegionId`) uses the inward `oppositeCardinalPort(mount.position)` face — so an external connector never enters or runs occluded behind the host body and `auto` never picks a border-parallel face. The declared `parentRegionId → entityId` straddle is registered as containment ancestry, exempting the port↔host overlap from `REGION_OVERLAP` (a port overlapping an **unrelated** card still warns).
   - **Host header hygiene (per-side inward footprint):** a host `Region` reserves each mounted `Region`'s per-face inward intrusion (`mountSize/2 ± offset`) in Pass 1, growing outward by `max(0, maxInwardOnFace + space.xs − declaredPad)` on the intruded faces only (perpendicular faces never bloat); Pass 2 then shifts a `stack_v` / `stack_h` / `grid` host's contained-child inner box per-side by the same reserve. A wide named `left`/`right` port therefore never overlaps the host's own header/name glyphs (the host expands just enough to clear it, keeping the content box where it was), and a mounted port's contained label overlapping a **non-descendant** host label raises `LABEL_OVERLAP` instead of rendering silently.
   - **Same-edge span floor:** when `>= 2` `MountConstraint`s share a host face (`parentRegionId`, `position`), Pass 1 reserves the minimum edge length that keeps their spans `space.xs`-separated — distinct `at` fractions are spread per adjacent pair, each coincident/nearly-equal `at` cluster is spread symmetrically about its mean in Pass 2, and end margins keep the extreme ports from overhanging — so sibling ports on one border never overlap (`REGION_OVERLAP`-free). The floor is re-applied when a `free` container is wrapped.
   - **Outward footprint & Dagre spacing:** a mounted `Region` also extends `mountSize/2 ± offset` **outward**. `wrapFreeGroupContainers` folds each child's outward overhang into the wrapper bounds and expands a `free` container's four edges per-side by `pad + mountInsets` (so a border port clears interior `part`s and child ports); `solveTopologicalField` adds a Dagre node's per-side outward overhang to its `setNode` extent (shifting the body back by `(outLeft − outRight)/2` / `(outTop − outBottom)/2`), so `ranksep` / `nodesep` keeps a full `>= 48px` lane around a straddling port (`SHORT_SEGMENT`-free) while the host border stays where the port straddles it. A `free` compound cluster carries the overhang nominally (its Dagre footprint is child-derived).
   - **`entityId` ≠ `parentRegionId`**, no duplicate `mount.entityId`, no `mount` cycles (`A → B → A`), and both regions must share a `Field`. A `mount.entityId` **may** itself be a `ContainConstraint.parentRegionId` (a port/tab that contains its own label), but it may **not** also be claimed by a `ContainConstraint.childIds`.

10. **`enclose`** — Grows `targetId` along `"x"` or `"y"` so it fully encloses `entityId` (a "host follows its annotation" rule):
    ```json
    { "id": "cst_encloses_tab", "type": "enclose", "entityId": "reg_frag_tab_x", "targetId": "reg_frag_x", "axis": "x" }
    ```
    - Evaluated **after** `offset` placement, so the offset annotation (e.g. a fragment's cut-corner tab pinned to the host's top-left) is already positioned. The target is **never shrunk** — it only extends (leftward/rightward on `x`, or up/down on `y`) to cover `entityId`. This is how a narrow single-participant fragment frame grows to fit its tab. Both ids must reference `Region`s; `entityId` ≠ `targetId`.

### C. Grouping-Zone Label Transparency

Regions whose `semanticRole` starts with `zone.` (`zone.boundary`, `zone.lane`, `zone.overlap.*`, `zone.frame`) are **transparent** to edge labels: a `Path`-anchored label may sit inside a grouping/annotation zone without triggering label-avoidance displacement or a `LABEL_OVERLAP` warning. This mirrors the existing `REGION_OVERLAP` rule that exempts a zone grouped over non-zone content — frames, flowchart groups, and Venn zones all legitimately contain labels. `LABEL_ON_HAIRLINE` (`zone.lane` dividers) and path-routing obstacles are **unchanged**.

## 5. Layout Diagnostics (`SolvedSceneGraph.warnings[]`)

The solver never fails on aesthetics: it emits a deterministically sorted `warnings[]` array (surfaced top-level in every MCP response). Treat warnings as non-fatal diagnostics to resolve with a targeted `patch_diagram` call:

| Code | Meaning | Typical fix |
| ---- | ------- | ----------- |
| `LABEL_OVERLAP` | An anchored label pill overlaps a non-lane `Region`, another anchored label, **or a routed connector segment** (any stroke other than the label's own host segment) after avoidance/nudging; also a mounted port's contained label `Glyph` overlapping a **non-descendant** contained/anchored label `Glyph` of its host `Region`. | Move the anchor `t`/`position`, add an additive `AnchorConstraint.offset`, or shorten the label text. |
| `LABEL_ON_HAIRLINE` | An anchored label straddles a `zone.lane` divider hairline. | Nudge it with `AnchorConstraint.offset` (`dy` for horizontal lanes), or anchor from a different `t`. |
| `WAYPOINT_STALE` | An explicit `waypoints[]` entry lies outside the resolved start/end union bounds expanded by `space.lg`. | Delete the stale waypoint and steer with `port` / `AlignConstraint` / `column` instead. |
| `SEGMENT_ON_BORDER` | A routed path segment runs along another `Region`'s border stroke. | Change `start.port` / `end.port`, or re-anchor the connected nodes. |
| `PATH_COLLINEAR_OVERLAP` | Two paths (or one path) share collinear overlapping axis-aligned segments. | Re-target a `port`, or separate the endpoints so the routes diverge. |
| `PATH_CROSSING` | Two routed paths properly cross: their segments intersect strictly in the interiors of both segments (shared node endpoints, T-junctions, and collinear overlaps are not reported). | Swap or reassign `start.port` / `end.port` on the crossing connectors so the routes diverge. |
| `PATH_THROUGH_PORT` | A routed path segment runs through a **decorative** (un-targeted) `MountConstraint` port on the path's own resolved endpoint host — the port carries no connector, so the route must clear its footprint. Pass-4 nudges the face endpoint off such footprints; this flags any case it cannot clear (e.g. a fully-occupied face). | Move the port (`mount.at`), or change the connector's `start.port` / `end.port` so the route exits a clear part of the face. |
| `PATH_THROUGH_LABEL` | A routed path segment crosses another node's label `Glyph` box. Pass-4 treats uncovered label boxes (permeable containers, free wrappers, endpoint-hosting Regions) as routing obstacles; this flags a path that still crosses one. UML `connector.lifeline` stems and labels inside a mounted sub-Region (port / tab text) are exempt. | Reroute the connector (`start.port` / `end.port`) or move/shorten the label so the route clears it. |
| `SHORT_SEGMENT` | A routed non-UML connector spans `< 48px` between its endpoints (`orthogonal` / `linear` polylines only; UML lifelines, `derived` activation targets, sampled `bezier`/`arc` geometry, and authored `waypoints[]` are exempt). | Widen node/lane spacing, or adjust `start.port` / `end.port` so the route is longer. |
| `REGION_OVERLAP` | Two `Region`s in the same `Field` have a true polygon-intersection area `> 1px²` (AABB overlap `> 0.5px` on both axes). Direct/transitive containment (`ContainConstraint` + nested `Field` hosting), `derived` / `boundary_driven` (Venn) Regions, `zone.overlap.*` roles, and a zone (`zone.*`) grouped over a non-zone are exempt; two zones overlapping still warn. | Widen container padding/gaps, shorten card labels, or switch to a `ring` / polar layout so peer cards separate. |
