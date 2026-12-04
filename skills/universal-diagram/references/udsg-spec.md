# UDSG Scene Graph Specification (`v1.1.1`)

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
1. **Parametric:** `{ "mode": "parametric", "shape": "rectangle" | "circle" | "ellipse" | "diamond" | "hexagon" | "cylinder" | "trapezoid", "width"?: number, "height"?: number, "topWidthRatio"?: number }` *(omit `width`/`height` when sized by a `contain` constraint; use `"circle"` for 1:1 numbered step/milestone badges; `"topWidthRatio"` applies only to `"trapezoid"`)*.
   - **`"trapezoid"` + `topWidthRatio`:** Sloped pyramid/funnel tiers. `topWidthRatio` (default `0.6`) is the top-edge width as a fraction of `bounds.width`: `0 <= r <= 1` yields an upright frustum with a narrower top (`r = 0` collapses the top edge to a single triangle apex), while `r > 1` yields an inverted funnel whose top edge is `r×` the bottom edge. Pass-1 measurement reserves extra width (and narrow-end clearance for sharp frustums/apexes) so labels stay strictly inside both sloped walls.
2. **Boundary-Driven:** `{ "mode": "boundary_driven", "boundaryPathIds": ["path_a", "path_b"] }` (`minItems: 2`).
3. **Derived:** `{ "mode": "derived", "sourceOperatorId": "bool_or_interval_id" }` *(must match a `BooleanGeometry.id` whose `outputRegionId === region.id` or an `IntervalConstraint.id` whose `targetRegionId === region.id`)*.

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
  - **Prefer `port` over `waypoints`:** `port` is the declarative way to steer a connector—the solver locks the requested cardinal face (or `"center"`) and routes obstacle-aware around siblings. Set `port` on the initial `create_diagram`; reserve `waypoints` for targeted `patch_diagram` overrides once node positions have settled.
- `startMarker` / `endMarker`: `"none"` | `"arrow_open"` | `"arrow_filled"` | `"diamond"` | `"circle"` | `"bar"`
- `waypoints` *(optional)*: `Array<{ "x": number, "y": number }>` — intermediate routing hints; use sparingly and only for settled layouts.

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
1. **Text:** `{ "contentType": "text", "text": string, "maxWidth"?: number, "align"?: "left" | "center" | "right" }`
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
