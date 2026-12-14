# UDSG Atomic Layout Recipes (`v1.3.7` — Non-Macro Snippets)

Use these compact, schema-valid `UniversalDiagramSceneGraph` (`version: "1.0.0"`) templates whenever a diagram falls outside the built-in `"flowchart"`, `"structure"`, `"sequence"`, `"ring"`, `"tree"`, `"usecase"`, `"activity"`, `"state"`, `"communication"`, and `"timing"` macros. Every snippet uses **zero manual `(x, y)` math**, **zero title/footer chrome**, and passes `Ajv2020` + referential integrity validation directly in `create_diagram`.

---

## 1. Polar Rings, Radial Mindmaps & Cyclic Pipelines

**Why:** A cyclic process is an angular distribution wrapped around a radial axis, so the stages belong in one shared `polar` field rather than hand-placed around a circle. Because same-radius stages sit on a single circle, a connector that leaves its ports unset can be routed *along* that circle, so the arrowhead rides the ring's tangent instead of cutting the chord through the middle. Pinning the hub to a zero-radius inner track and the spokes to one outer track is what keeps the hub centered while the spokes stay evenly spaced.

### 1A. Circular Process Ring & Outer Satellite (`ring` macro; raw-`polar` fallback)

**Preferred — the `ring` macro** composes an evenly spaced ring of numbered stage cards joined by **co-circular** connectors (each `arc` is clipped exactly at the shared solved circle, so arrowheads follow the ring tangent straight into the next card) plus optional outer **satellite** zones attached to one or more stages. Omit `ringRadius` for an auto tight non-overlapping ring; supply it for a fixed radius. See `references/macros-catalog.md` for the full schema.

```json
{
  "macro": "ring",
  "themeId": "blueprint-light",
  "startAngleDeg": -90,
  "nodes": [
    { "id": "plan", "label": "Plan", "badge": "1", "semanticRole": "entity.accent", "maxLabelWidth": 120, "edgeLabel": "scope" },
    { "id": "build", "label": "Build", "badge": "2", "maxLabelWidth": 120 },
    { "id": "verify", "label": "Verify", "badge": "3", "semanticRole": "entity.status.success", "maxLabelWidth": 120 }
  ],
  "satellites": [
    { "id": "guardrail", "label": "Human Review", "semanticRole": "entity.status.warning", "attachedTo": [{ "node": "plan" }, { "node": "verify" }], "angleDeg": -90, "ringRadius": 300, "maxLabelWidth": 140 }
  ]
}
```

#### Raw UDSG fallback

For full manual control, emit a raw `polar` field. **Omit `start.port` / `end.port`** on same-radius `arc` connectors so the solver routes them co-circularly, bound labels with `maxWidth`, and honor the angular ring `gapToken`:

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_polar",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_polar": {
        "id": "field_polar",
        "kind": "field",
        "zIndex": 0,
        "semanticRole": "canvas.root",
        "parentRegionId": null,
        "mode": "polar",
        "polarConfig": { "startAngleDeg": -90, "endAngleDeg": 270, "innerRadiusRatio": 0 },
        "collisionPolicy": "permeable"
      }
    },
    "regions": {
      "reg_s1": {
        "id": "reg_s1",
        "kind": "region",
        "zIndex": 10,
        "semanticRole": "entity.accent",
        "fieldId": "field_polar",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "rectangle" }
      },
      "reg_b1": {
        "id": "reg_b1",
        "kind": "region",
        "zIndex": 11,
        "semanticRole": "entity.accent",
        "fieldId": "field_polar",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "circle" }
      },
      "reg_s2": {
        "id": "reg_s2",
        "kind": "region",
        "zIndex": 10,
        "semanticRole": "entity.primary",
        "fieldId": "field_polar",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "rectangle" }
      },
      "reg_b2": {
        "id": "reg_b2",
        "kind": "region",
        "zIndex": 11,
        "semanticRole": "entity.secondary",
        "fieldId": "field_polar",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "circle" }
      },
      "reg_s3": {
        "id": "reg_s3",
        "kind": "region",
        "zIndex": 10,
        "semanticRole": "entity.status.success",
        "fieldId": "field_polar",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "rectangle" }
      },
      "reg_b3": {
        "id": "reg_b3",
        "kind": "region",
        "zIndex": 11,
        "semanticRole": "entity.status.success",
        "fieldId": "field_polar",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "circle" }
      }
    },
    "paths": {
      "path_1_2": {
        "id": "path_1_2",
        "kind": "path",
        "zIndex": 5,
        "semanticRole": "connector.sync",
        "fieldId": "field_polar",
        "curveType": "arc",
        "start": { "targetIds": ["reg_s1"] },
        "end": { "targetIds": ["reg_s2"] },
        "startMarker": "none",
        "endMarker": "arrow_filled"
      },
      "path_2_3": {
        "id": "path_2_3",
        "kind": "path",
        "zIndex": 5,
        "semanticRole": "connector.sync",
        "fieldId": "field_polar",
        "curveType": "arc",
        "start": { "targetIds": ["reg_s2"] },
        "end": { "targetIds": ["reg_s3"] },
        "startMarker": "none",
        "endMarker": "arrow_filled"
      },
      "path_3_1": {
        "id": "path_3_1",
        "kind": "path",
        "zIndex": 5,
        "semanticRole": "connector.async",
        "fieldId": "field_polar",
        "curveType": "arc",
        "start": { "targetIds": ["reg_s3"] },
        "end": { "targetIds": ["reg_s1"] },
        "startMarker": "none",
        "endMarker": "arrow_open"
      }
    },
    "glyphs": {
      "g_num1": { "id": "g_num1", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_polar", "content": { "contentType": "text", "text": "1", "align": "center" } },
      "g_lbl1": { "id": "g_lbl1", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_polar", "content": { "contentType": "text", "text": "Plan", "align": "center" } },
      "g_num2": { "id": "g_num2", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_polar", "content": { "contentType": "text", "text": "2", "align": "center" } },
      "g_lbl2": { "id": "g_lbl2", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_polar", "content": { "contentType": "text", "text": "Build", "align": "center" } },
      "g_num3": { "id": "g_num3", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_polar", "content": { "contentType": "text", "text": "3", "align": "center" } },
      "g_lbl3": { "id": "g_lbl3", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_polar", "content": { "contentType": "text", "text": "Verify", "align": "center" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "c_b1", "type": "contain", "parentRegionId": "reg_b1", "childIds": ["g_num1"], "layout": "stack_v", "align": "center", "paddingToken": "space.xs" },
      { "id": "c_s1", "type": "contain", "parentRegionId": "reg_s1", "childIds": ["reg_b1", "g_lbl1"], "layout": "stack_h", "align": "center", "paddingToken": "space.sm", "gapToken": "space.xs" },
      { "id": "c_b2", "type": "contain", "parentRegionId": "reg_b2", "childIds": ["g_num2"], "layout": "stack_v", "align": "center", "paddingToken": "space.xs" },
      { "id": "c_s2", "type": "contain", "parentRegionId": "reg_s2", "childIds": ["reg_b2", "g_lbl2"], "layout": "stack_h", "align": "center", "paddingToken": "space.sm", "gapToken": "space.xs" },
      { "id": "c_b3", "type": "contain", "parentRegionId": "reg_b3", "childIds": ["g_num3"], "layout": "stack_v", "align": "center", "paddingToken": "space.xs" },
      { "id": "c_s3", "type": "contain", "parentRegionId": "reg_s3", "childIds": ["reg_b3", "g_lbl3"], "layout": "stack_h", "align": "center", "paddingToken": "space.sm", "gapToken": "space.xs" },
      { "id": "c_ring", "type": "distribute", "entityIds": ["reg_s1", "reg_s2", "reg_s3"], "axis": "angular", "monotonic": true, "gapToken": "space.lg" }
    ]
  }
}
```

### 1B. Hub-and-Spoke Radial Mindmap (`polar` + `radial` & `angular` Tracks)

Pin the central hub to a zero-radius inner track (`size: 0`, `alignInTrack: "start"`) and spoke topics to an outer radial track:

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_mindmap",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_mindmap": {
        "id": "field_mindmap",
        "kind": "field",
        "zIndex": 0,
        "semanticRole": "canvas.root",
        "parentRegionId": null,
        "mode": "polar",
        "polarConfig": { "startAngleDeg": -90, "endAngleDeg": 270, "innerRadiusRatio": 0 },
        "tracks": [
          { "id": "rad_hub", "index": 0, "axis": "radial", "size": 0 },
          { "id": "rad_spokes", "index": 1, "axis": "radial", "size": 140 },
          { "id": "ang_0", "index": 0, "axis": "angular", "size": "auto" },
          { "id": "ang_1", "index": 1, "axis": "angular", "size": "auto" },
          { "id": "ang_2", "index": 2, "axis": "angular", "size": "auto" }
        ],
        "collisionPolicy": "permeable"
      }
    },
    "regions": {
      "reg_hub": { "id": "reg_hub", "kind": "region", "zIndex": 10, "semanticRole": "entity.accent", "fieldId": "field_mindmap", "clipChildren": false, "definition": { "mode": "parametric", "shape": "ellipse" } },
      "reg_sp0": { "id": "reg_sp0", "kind": "region", "zIndex": 10, "semanticRole": "entity.primary", "fieldId": "field_mindmap", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_sp1": { "id": "reg_sp1", "kind": "region", "zIndex": 10, "semanticRole": "entity.primary", "fieldId": "field_mindmap", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_sp2": { "id": "reg_sp2", "kind": "region", "zIndex": 10, "semanticRole": "entity.primary", "fieldId": "field_mindmap", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } }
    },
    "paths": {
      "p_sp0": { "id": "p_sp0", "kind": "path", "zIndex": 4, "semanticRole": "connector.sync", "fieldId": "field_mindmap", "curveType": "bezier", "start": { "targetIds": ["reg_hub"] }, "end": { "targetIds": ["reg_sp0"] }, "startMarker": "none", "endMarker": "arrow_filled" },
      "p_sp1": { "id": "p_sp1", "kind": "path", "zIndex": 4, "semanticRole": "connector.sync", "fieldId": "field_mindmap", "curveType": "bezier", "start": { "targetIds": ["reg_hub"] }, "end": { "targetIds": ["reg_sp1"] }, "startMarker": "none", "endMarker": "arrow_filled" },
      "p_sp2": { "id": "p_sp2", "kind": "path", "zIndex": 4, "semanticRole": "connector.sync", "fieldId": "field_mindmap", "curveType": "bezier", "start": { "targetIds": ["reg_hub"] }, "end": { "targetIds": ["reg_sp2"] }, "startMarker": "none", "endMarker": "arrow_filled" }
    },
    "glyphs": {
      "g_hub": { "id": "g_hub", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_mindmap", "content": { "contentType": "text", "text": "Core Platform", "align": "center" } },
      "g_sp0": { "id": "g_sp0", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_mindmap", "content": { "contentType": "text", "text": "Identity", "align": "center" } },
      "g_sp1": { "id": "g_sp1", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_mindmap", "content": { "contentType": "text", "text": "Billing", "align": "center" } },
      "g_sp2": { "id": "g_sp2", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_mindmap", "content": { "contentType": "text", "text": "Observability", "align": "center" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "c_hub", "type": "contain", "parentRegionId": "reg_hub", "childIds": ["g_hub"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_sp0", "type": "contain", "parentRegionId": "reg_sp0", "childIds": ["g_sp0"], "layout": "stack_v", "align": "center", "paddingToken": "space.sm" },
      { "id": "c_sp1", "type": "contain", "parentRegionId": "reg_sp1", "childIds": ["g_sp1"], "layout": "stack_v", "align": "center", "paddingToken": "space.sm" },
      { "id": "c_sp2", "type": "contain", "parentRegionId": "reg_sp2", "childIds": ["g_sp2"], "layout": "stack_v", "align": "center", "paddingToken": "space.sm" },
      { "id": "t_hub_r", "type": "track", "entityId": "reg_hub", "fieldId": "field_mindmap", "trackId": "rad_hub", "alignInTrack": "start" },
      { "id": "t_hub_a", "type": "track", "entityId": "reg_hub", "fieldId": "field_mindmap", "trackId": "ang_0", "alignInTrack": "start" },
      { "id": "t_sp0_r", "type": "track", "entityId": "reg_sp0", "fieldId": "field_mindmap", "trackId": "rad_spokes", "alignInTrack": "end" },
      { "id": "t_sp0_a", "type": "track", "entityId": "reg_sp0", "fieldId": "field_mindmap", "trackId": "ang_0", "alignInTrack": "start" },
      { "id": "t_sp1_r", "type": "track", "entityId": "reg_sp1", "fieldId": "field_mindmap", "trackId": "rad_spokes", "alignInTrack": "end" },
      { "id": "t_sp1_a", "type": "track", "entityId": "reg_sp1", "fieldId": "field_mindmap", "trackId": "ang_1", "alignInTrack": "start" },
      { "id": "t_sp2_r", "type": "track", "entityId": "reg_sp2", "fieldId": "field_mindmap", "trackId": "rad_spokes", "alignInTrack": "end" },
      { "id": "t_sp2_a", "type": "track", "entityId": "reg_sp2", "fieldId": "field_mindmap", "trackId": "ang_2", "alignInTrack": "start" }
    ]
  }
}
```

---

## 2. Flush `track` Swimlanes & 2D Matrices

**Why:** A matrix is a `track` field read on two axes, so a cell is placed by its row and column track instead of by coordinates. Two bands may share an edge because the `zone.lane` role marks them as one grouped surface rather than free-standing cards, so the gap that normally separates cards is dropped between boundary bands; a rotated header is attached to its band (not contained by it) so it stays clear of the band's own content.

Pin row/column bands with `semanticRole: "zone.lane"` and `alignInTrack: "stretch"` (which stacks adjacent bands flush with zero gap), attach rotated vertical row headers (`rotation: -90`), and place items at `(x, y)` track intersections:

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_matrix",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_matrix": {
        "id": "field_matrix",
        "kind": "field",
        "zIndex": 0,
        "semanticRole": "canvas.root",
        "parentRegionId": null,
        "mode": "track",
        "tracks": [
          { "id": "col_low", "index": 0, "axis": "x", "size": "auto" },
          { "id": "col_high", "index": 1, "axis": "x", "size": "auto" },
          { "id": "row_high", "index": 0, "axis": "y", "size": "auto" },
          { "id": "row_low", "index": 1, "axis": "y", "size": "auto" }
        ],
        "collisionPolicy": "permeable"
      }
    },
    "regions": {
      "reg_band_top": {
        "id": "reg_band_top",
        "kind": "region",
        "zIndex": 1,
        "semanticRole": "zone.lane",
        "fieldId": "field_matrix",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "rectangle" }
      },
      "reg_band_bot": {
        "id": "reg_band_bot",
        "kind": "region",
        "zIndex": 1,
        "semanticRole": "zone.lane",
        "fieldId": "field_matrix",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "rectangle" }
      },
      "reg_q1": { "id": "reg_q1", "kind": "region", "zIndex": 10, "semanticRole": "entity.status.success", "fieldId": "field_matrix", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_q2": { "id": "reg_q2", "kind": "region", "zIndex": 10, "semanticRole": "entity.accent", "fieldId": "field_matrix", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_q3": { "id": "reg_q3", "kind": "region", "zIndex": 10, "semanticRole": "entity.secondary", "fieldId": "field_matrix", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_q4": { "id": "reg_q4", "kind": "region", "zIndex": 10, "semanticRole": "entity.status.warning", "fieldId": "field_matrix", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } }
    },
    "paths": {},
    "glyphs": {
      "g_row_hi": { "id": "g_row_hi", "kind": "glyph", "zIndex": 3, "semanticRole": "glyph.label.node", "fieldId": "field_matrix", "rotation": -90, "content": { "contentType": "text", "text": "High Impact", "align": "center" } },
      "g_row_lo": { "id": "g_row_lo", "kind": "glyph", "zIndex": 3, "semanticRole": "glyph.label.node", "fieldId": "field_matrix", "rotation": -90, "content": { "contentType": "text", "text": "Low Impact", "align": "center" } },
      "g_q1": { "id": "g_q1", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_matrix", "content": { "contentType": "text", "text": "Quick Wins", "align": "center" } },
      "g_q2": { "id": "g_q2", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_matrix", "content": { "contentType": "text", "text": "Strategic Bets", "align": "center" } },
      "g_q3": { "id": "g_q3", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_matrix", "content": { "contentType": "text", "text": "Fill-Ins", "align": "center" } },
      "g_q4": { "id": "g_q4", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_matrix", "content": { "contentType": "text", "text": "Defer", "align": "center" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "t_band_top", "type": "track", "entityId": "reg_band_top", "fieldId": "field_matrix", "trackId": "row_high", "alignInTrack": "stretch" },
      { "id": "t_band_bot", "type": "track", "entityId": "reg_band_bot", "fieldId": "field_matrix", "trackId": "row_low", "alignInTrack": "stretch" },
      { "id": "a_row_hi", "type": "anchor", "entityId": "g_row_hi", "targetId": "reg_band_top", "position": "left" },
      { "id": "a_row_lo", "type": "anchor", "entityId": "g_row_lo", "targetId": "reg_band_bot", "position": "left" },
      { "id": "c_q1", "type": "contain", "parentRegionId": "reg_q1", "childIds": ["g_q1"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_q2", "type": "contain", "parentRegionId": "reg_q2", "childIds": ["g_q2"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_q3", "type": "contain", "parentRegionId": "reg_q3", "childIds": ["g_q3"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_q4", "type": "contain", "parentRegionId": "reg_q4", "childIds": ["g_q4"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "t_q1_x", "type": "track", "entityId": "reg_q1", "fieldId": "field_matrix", "trackId": "col_low", "alignInTrack": "center" },
      { "id": "t_q1_y", "type": "track", "entityId": "reg_q1", "fieldId": "field_matrix", "trackId": "row_high", "alignInTrack": "center" },
      { "id": "t_q2_x", "type": "track", "entityId": "reg_q2", "fieldId": "field_matrix", "trackId": "col_high", "alignInTrack": "center" },
      { "id": "t_q2_y", "type": "track", "entityId": "reg_q2", "fieldId": "field_matrix", "trackId": "row_high", "alignInTrack": "center" },
      { "id": "t_q3_x", "type": "track", "entityId": "reg_q3", "fieldId": "field_matrix", "trackId": "col_low", "alignInTrack": "center" },
      { "id": "t_q3_y", "type": "track", "entityId": "reg_q3", "fieldId": "field_matrix", "trackId": "row_low", "alignInTrack": "center" },
      { "id": "t_q4_x", "type": "track", "entityId": "reg_q4", "fieldId": "field_matrix", "trackId": "col_high", "alignInTrack": "center" },
      { "id": "t_q4_y", "type": "track", "entityId": "reg_q4", "fieldId": "field_matrix", "trackId": "row_low", "alignInTrack": "center" }
    ]
  }
}
```

---

## 3. `cartesian` Pyramids & Sloped `trapezoid` Tiers

**Why:** A pyramid is one silhouette whose width shrinks tier by tier. Expressing each tier's taper as a ratio makes its sloped edges meet the tier above, and centering the whole stack on one axis is what keeps the left and right slopes collinear — so the shape is described by its proportions, not by drawing its outline.

Stack progressive `"trapezoid"` tiers inside an invisible `stack_v` (`align: "center"`) frame. Each tier uses `topWidthRatio` so its sloped sides line up with the tier above (narrow top → wide bottom), yielding a continuous pyramid with zero coordinate math:

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_pyramid",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_pyramid": {
        "id": "field_pyramid",
        "kind": "field",
        "zIndex": 0,
        "semanticRole": "canvas.root",
        "parentRegionId": null,
        "mode": "cartesian",
        "collisionPolicy": "permeable"
      }
    },
    "regions": {
      "reg_frame": {
        "id": "reg_frame",
        "kind": "region",
        "zIndex": 1,
        "semanticRole": "zone.boundary",
        "fieldId": "field_pyramid",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "rectangle" },
        "tokenOverrides": { "fill": "none", "stroke": "none" }
      },
      "reg_tier_top": {
        "id": "reg_tier_top",
        "kind": "region",
        "zIndex": 10,
        "semanticRole": "entity.accent",
        "fieldId": "field_pyramid",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "trapezoid", "topWidthRatio": 0.5, "width": 180 }
      },
      "reg_tier_mid": {
        "id": "reg_tier_mid",
        "kind": "region",
        "zIndex": 10,
        "semanticRole": "entity.primary",
        "fieldId": "field_pyramid",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "trapezoid", "topWidthRatio": 0.64, "width": 280 }
      },
      "reg_tier_base": {
        "id": "reg_tier_base",
        "kind": "region",
        "zIndex": 10,
        "semanticRole": "entity.secondary",
        "fieldId": "field_pyramid",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "trapezoid", "topWidthRatio": 0.74, "width": 380 }
      }
    },
    "paths": {},
    "glyphs": {
      "g_top": { "id": "g_top", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_pyramid", "content": { "contentType": "text", "text": "E2E Smoke Tests", "align": "center" } },
      "g_mid": { "id": "g_mid", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_pyramid", "content": { "contentType": "text", "text": "Service Integration Tests", "align": "center" } },
      "g_base": { "id": "g_base", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_pyramid", "content": { "contentType": "text", "text": "Deterministic Unit & Schema Tests", "align": "center" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "c_top", "type": "contain", "parentRegionId": "reg_tier_top", "childIds": ["g_top"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_mid", "type": "contain", "parentRegionId": "reg_tier_mid", "childIds": ["g_mid"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_base", "type": "contain", "parentRegionId": "reg_tier_base", "childIds": ["g_base"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_pyramid", "type": "contain", "parentRegionId": "reg_frame", "childIds": ["reg_tier_top", "reg_tier_mid", "reg_tier_base"], "layout": "stack_v", "align": "center", "paddingToken": "space.none", "gapToken": "space.sm" }
    ]
  }
}
```

---

## 4. Nested `contain` Containers (Composite Architecture Cards)

**Why:** A container's size is derived from what it holds, never declared: the outer zone grows to fit its inner sub-containers, and the layout is solved innermost-first so nested frames self-size outward. A container title is a reserved header band rather than a child, which is what lets the title sit above the content without ever overlapping it.

Compose multi-level `ContainConstraint` trees (`stack_v` $\rightarrow$ `stack_h` / `grid`) where outer zones size bottom-up around inner sub-containers and circular milestone badges.

> **Container header clearance:** To give a container a title that never overlaps its children, anchor the title `Glyph` to the container `Region` with `position: "top"` / `"top-left"` / `"top-right"`. Pass 1 reserves a top header band (title height + `space.sm`) and pushes child regions below it. The example below instead keeps its title inside the `stack_v` flow for brevity:

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_root",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_root": {
        "id": "field_root",
        "kind": "field",
        "zIndex": 0,
        "semanticRole": "canvas.root",
        "parentRegionId": null,
        "mode": "cartesian",
        "collisionPolicy": "permeable"
      }
    },
    "regions": {
      "reg_cluster": { "id": "reg_cluster", "kind": "region", "zIndex": 1, "semanticRole": "zone.boundary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_row": { "id": "reg_row", "kind": "region", "zIndex": 2, "semanticRole": "zone.boundary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" }, "tokenOverrides": { "fill": "none", "stroke": "none" } },
      "reg_pod_a": { "id": "reg_pod_a", "kind": "region", "zIndex": 10, "semanticRole": "entity.primary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_pod_b": { "id": "reg_pod_b", "kind": "region", "zIndex": 10, "semanticRole": "entity.primary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_store": { "id": "reg_store", "kind": "region", "zIndex": 10, "semanticRole": "entity.secondary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "cylinder" } }
    },
    "paths": {
      "p_a_store": { "id": "p_a_store", "kind": "path", "zIndex": 12, "semanticRole": "connector.sync", "fieldId": "field_root", "curveType": "orthogonal", "start": { "targetIds": ["reg_pod_a"], "port": "bottom" }, "end": { "targetIds": ["reg_store"], "port": "top" }, "startMarker": "none", "endMarker": "arrow_filled" },
      "p_b_store": { "id": "p_b_store", "kind": "path", "zIndex": 12, "semanticRole": "connector.sync", "fieldId": "field_root", "curveType": "orthogonal", "start": { "targetIds": ["reg_pod_b"], "port": "bottom" }, "end": { "targetIds": ["reg_store"], "port": "top" }, "startMarker": "none", "endMarker": "arrow_filled" }
    },
    "glyphs": {
      "g_cluster": { "id": "g_cluster", "kind": "glyph", "zIndex": 3, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "VPC Compute Cell", "align": "left" } },
      "g_pod_a": { "id": "g_pod_a", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "Worker A", "align": "center" } },
      "g_pod_b": { "id": "g_pod_b", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "Worker B", "align": "center" } },
      "g_store": { "id": "g_store", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "Shared State DB", "align": "center" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "c_pod_a", "type": "contain", "parentRegionId": "reg_pod_a", "childIds": ["g_pod_a"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_pod_b", "type": "contain", "parentRegionId": "reg_pod_b", "childIds": ["g_pod_b"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_row", "type": "contain", "parentRegionId": "reg_row", "childIds": ["reg_pod_a", "reg_pod_b"], "layout": "stack_h", "align": "center", "paddingToken": "space.none", "gapToken": "space.lg" },
      { "id": "c_store", "type": "contain", "parentRegionId": "reg_store", "childIds": ["g_store"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_cluster", "type": "contain", "parentRegionId": "reg_cluster", "childIds": ["g_cluster", "reg_row", "reg_store"], "layout": "stack_v", "align": "center", "paddingToken": "space.lg", "gapToken": "space.xl" }
    ]
  }
}
```

---

## 5. Declarative Center Alignment (`AlignConstraint`)

**Why:** Alignment is a single-axis constraint: it slides a member onto the anchor's axis but does not separate members that already share a row. That is why a non-overlapping ordering (a `distribute` or an `offset`) is applied first and the align is applied second — together they express *"place below and center"*. `entityIds[0]` is the fixed anchor, so list it first and let the others move.

Align stacked cards of different widths on a shared vertical axis with zero coordinate math. A single `DistributeConstraint` gives the Regions a non-overlapping vertical order, then one `AlignConstraint` centers every member on the `entityIds[0]` anchor (`axis: "x"`, `mode: "center"`) — no `{ "dx", "dy" }` deltas and no manual `(x, y)` values. Swap `mode` to `"start"` or `"end"` to align leading or trailing edges instead, or point `axis` at `"y"` to align rows:

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_align",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_align": {
        "id": "field_align",
        "kind": "field",
        "zIndex": 0,
        "semanticRole": "canvas.root",
        "parentRegionId": null,
        "mode": "cartesian",
        "collisionPolicy": "permeable"
      }
    },
    "regions": {
      "reg_card_wide": {
        "id": "reg_card_wide",
        "kind": "region",
        "zIndex": 10,
        "semanticRole": "entity.accent",
        "fieldId": "field_align",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "rectangle", "width": 320 }
      },
      "reg_card_narrow": {
        "id": "reg_card_narrow",
        "kind": "region",
        "zIndex": 10,
        "semanticRole": "entity.primary",
        "fieldId": "field_align",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "rectangle", "width": 200 }
      },
      "reg_badge": {
        "id": "reg_badge",
        "kind": "region",
        "zIndex": 11,
        "semanticRole": "entity.status.success",
        "fieldId": "field_align",
        "clipChildren": false,
        "definition": { "mode": "parametric", "shape": "circle" }
      }
    },
    "paths": {},
    "glyphs": {
      "g_card_wide": { "id": "g_card_wide", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_align", "content": { "contentType": "text", "text": "Primary Rollout Ring", "align": "center" } },
      "g_card_narrow": { "id": "g_card_narrow", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_align", "content": { "contentType": "text", "text": "Canary Rollout", "align": "center" } },
      "g_badge": { "id": "g_badge", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_align", "content": { "contentType": "text", "text": "2", "align": "center" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "c_wide", "type": "contain", "parentRegionId": "reg_card_wide", "childIds": ["g_card_wide"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_narrow", "type": "contain", "parentRegionId": "reg_card_narrow", "childIds": ["g_card_narrow"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_badge", "type": "contain", "parentRegionId": "reg_badge", "childIds": ["g_badge"], "layout": "stack_v", "align": "center", "paddingToken": "space.xs" },
      { "id": "c_order", "type": "distribute", "entityIds": ["reg_card_wide", "reg_card_narrow", "reg_badge"], "axis": "y", "monotonic": true, "gapToken": "space.lg" },
      { "id": "cst_align_cards", "type": "align", "entityIds": ["reg_card_wide", "reg_card_narrow", "reg_badge"], "axis": "x", "mode": "center" }
    ]
  }
}
```

> **Notes:** `entityIds[0]` (`reg_card_wide`) is the reference anchor and keeps its solved position; every other member snaps its `mode` edge to the anchor's (`"start"` leading, `"center"` midpoint, `"end"` trailing). Alignment runs *after* `track` / `distribute` / `offset` / `interval` placement, so it composes cleanly with ordering constraints, and axes locked by an `IntervalConstraint` are preserved (never overwritten). `AlignConstraint` targets `Region`s only, and its `id` is optional.

---

## 6. Hierarchical Org Charts & Decision Trees (`tree` macro)

**Why:** A hierarchy is a recursive centering problem: each parent is centered over its own subtree (which is what keeps the connector to a middle child straight), and sibling subtrees pack tightly against each other. A multi-child fan-out is drawn as one shared trunk with a single crossbar rather than one stem per edge, which is why a balanced tree stays readable as it widens.

The `tree` macro composes a **balanced hierarchy** in one call: each parent is centered by a bottom-up `HierarchyConstraint` (over the **middle child** for an odd fan-out, so its center connector is a straight run; over the children block midpoint for an even fan-out) while sibling subtrees pack with `gapToken` spacing, optional `tiers[]` become `zone.lane` depth bands with margin badges, and every multi-child fan-out automatically routes as a **unified shared trunk** (one stem + one crossbar) instead of split per-edge stems. Per-branch styling (`branchSemanticRole` / `branchTokenOverrides`) is inherited by every descendant, and `orientation: "LR"` flips the whole layout left-to-right.

```json
{
  "macro": "tree",
  "themeId": "blueprint-light",
  "orientation": "TB",
  "tiers": [
    { "id": "lead", "label": "Leadership", "size": "auto" },
    { "id": "managers", "label": "Managers" },
    { "id": "ic", "label": "Individual Contributors" }
  ],
  "root": {
    "id": "cto",
    "label": "CTO",
    "semanticRole": "entity.accent",
    "branchSemanticRole": "entity.primary",
    "branchTokenOverrides": { "stroke": "{primitives.color.blue.500}" },
    "children": [
      {
        "id": "eng_mgr",
        "label": "Engineering Manager",
        "children": [
          { "id": "be_dev", "label": "Backend Engineer" },
          { "id": "fe_dev", "label": "Frontend Engineer" }
        ]
      },
      {
        "id": "ops_mgr",
        "label": "Operations Manager",
        "children": [
          { "id": "sre", "label": "Site Reliability Engineer" },
          { "id": "sec", "label": "Security Engineer" }
        ]
      }
    ]
  }
}
```

> **Notes:** Omit `tiers` to place depths by the per-edge depth `DistributeConstraint` alone (no lane bands/badges). `branchTokenOverrides` on a node restyle that node's **outgoing connectors and all descendant regions** (own `tokenOverrides` apply to the node's own region only). A node may set `tier` (0-based band index `>=` its tree depth) for **skip-level reports** — e.g. a lead reporting directly to the root while sitting on a deeper band. See `references/macros-catalog.md` for the full `tree` schema and generated IDs.

---

## 7. Compartment Boxes with Divider `Path`s (Class / Object / Reference)

**Why:** A compartmented box is a single opaque surface with internal dividers, not a stack of boxes. Drawing the seams as paths that share the box's own two edges keeps each one a straight, warning-free chord; splitting the box into flush sub-regions would run a divider along a sibling's border, which the layout flags.

Model a classifier/reference box as **one** `Region` sized bottom-up by a `stack_v` `ContainConstraint` of its compartment label lines, then draw the horizontal compartment seams as `linear` `Path`s whose **same-region** endpoints lock `port: "left"` / `port: "right"` at a matching `t` face fraction. A `linear` chord between a region's own opposing faces solves to a straight seam with `warnings: []`.

> **Do not** stack flush child `Region`s *and* a seam `Path` — a divider that runs along a sibling child's border trips `SEGMENT_ON_BORDER`. Keep the box a single `Region` with `Path` dividers instead.

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_root",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_root": { "id": "field_root", "kind": "field", "zIndex": 0, "semanticRole": "canvas.root", "parentRegionId": null, "mode": "cartesian", "collisionPolicy": "permeable" }
    },
    "regions": {
      "reg_class": { "id": "reg_class", "kind": "region", "zIndex": 10, "semanticRole": "entity.primary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } }
    },
    "paths": {
      "div_attrs": { "id": "div_attrs", "kind": "path", "zIndex": 12, "semanticRole": "connector.sync", "fieldId": "field_root", "curveType": "linear", "start": { "targetIds": ["reg_class"], "port": "left", "t": 0.34 }, "end": { "targetIds": ["reg_class"], "port": "right", "t": 0.34 }, "startMarker": "none", "endMarker": "none", "tokenOverrides": { "stroke": "{primitives.color.neutral.400}", "strokeWidth": "{primitives.border.width.hairline}" } },
      "div_ops": { "id": "div_ops", "kind": "path", "zIndex": 12, "semanticRole": "connector.sync", "fieldId": "field_root", "curveType": "linear", "start": { "targetIds": ["reg_class"], "port": "left", "t": 0.7 }, "end": { "targetIds": ["reg_class"], "port": "right", "t": 0.7 }, "startMarker": "none", "endMarker": "none", "tokenOverrides": { "stroke": "{primitives.color.neutral.400}", "strokeWidth": "{primitives.border.width.hairline}" } }
    },
    "glyphs": {
      "g_name": { "id": "g_name", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "Account", "align": "center" } },
      "g_attrs": { "id": "g_attrs", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "- id: string\n- balance: decimal", "align": "left" } },
      "g_ops": { "id": "g_ops", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "+ debit(amount)\n+ credit(amount)", "align": "left", "decoration": "none" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "c_class", "type": "contain", "parentRegionId": "reg_class", "childIds": ["g_name", "g_attrs", "g_ops"], "layout": "stack_v", "align": "center", "paddingToken": "space.md", "gapToken": "space.md" }
    ]
  }
}
```

> **Object names are underlined.** For an *object* box (rather than a class), set `"decoration": "underline"` on the name `Glyph`'s `text` content — the renderer emits explicit per-line `<line>` underline strokes (`@resvg/resvg-js` ignores `text-decoration`). The `g_ops` line above shows the default `"decoration": "none"`.

---

## 8. Border-Mounted Ports & Tabs (`mount`)

**Why:** A port that straddles a border is neither fully inside nor fully outside its host, so it cannot be an ordinary child. Declaring the straddle does two things at once: it reserves the port's inward footprint on the host so the port's label never collides with the host's own text, and it keeps the port a connectable routing target. The declared straddle is also why the host and its own port are allowed to overlap — a port over an *unrelated* card is still flagged.

Pin a port/pin/tab `Region` to a host component's border with a `mount` constraint: `position` selects the parent edge, `at` (`0..1`) slides it along that edge (default `0.5`), and an optional additive `offset` nudges it. The mounted `Region` **straddles** the border and remains a fully connectable routing target (an `"auto"` port on a mounted `Region` attaches on `mount.position` for external targets; the inward opposite face is reserved for internal `part -> port` wiring). A wide labeled port's per-face inward footprint is reserved by the host (which grows outward on that face only), so a port label never overlaps the host's own header/name text; multiple ports sharing one edge reserve enough edge length to stay separated, and the port's outward half is reserved in the surrounding spacing so a straddling port keeps a full clear lane to the next rank. The declared parent↔port straddle is exempt from `REGION_OVERLAP` via containment ancestry — a port overlapping an **unrelated** card still warns. `mount.entityId` may itself be a `ContainConstraint.parentRegionId` (e.g. a `folded_corner` tab that contains its own label).

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_root",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_root": { "id": "field_root", "kind": "field", "zIndex": 0, "semanticRole": "canvas.root", "parentRegionId": null, "mode": "cartesian", "collisionPolicy": "permeable" }
    },
    "regions": {
      "reg_component": { "id": "reg_component", "kind": "region", "zIndex": 10, "semanticRole": "entity.accent", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_port_in": { "id": "reg_port_in", "kind": "region", "zIndex": 10, "semanticRole": "entity.secondary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_port_out": { "id": "reg_port_out", "kind": "region", "zIndex": 10, "semanticRole": "entity.secondary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_tab": { "id": "reg_tab", "kind": "region", "zIndex": 10, "semanticRole": "entity.status.warning", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "folded_corner", "foldRatio": 0.22 } }
    },
    "paths": {},
    "glyphs": {
      "g_component": { "id": "g_component", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "Order Service", "align": "center" } },
      "g_port_in": { "id": "g_port_in", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "in", "align": "center" } },
      "g_port_out": { "id": "g_port_out", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "out", "align": "center" } },
      "g_tab": { "id": "g_tab", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "‹component›", "align": "center" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "c_component", "type": "contain", "parentRegionId": "reg_component", "childIds": ["g_component"], "layout": "stack_v", "align": "center", "paddingToken": "space.lg" },
      { "id": "c_port_in", "type": "contain", "parentRegionId": "reg_port_in", "childIds": ["g_port_in"], "layout": "stack_v", "align": "center", "paddingToken": "space.xs" },
      { "id": "c_port_out", "type": "contain", "parentRegionId": "reg_port_out", "childIds": ["g_port_out"], "layout": "stack_v", "align": "center", "paddingToken": "space.xs" },
      { "id": "c_tab", "type": "contain", "parentRegionId": "reg_tab", "childIds": ["g_tab"], "layout": "stack_v", "align": "center", "paddingToken": "space.xs" },
      { "id": "cst_mount_in", "type": "mount", "entityId": "reg_port_in", "parentRegionId": "reg_component", "position": "left", "at": 0.6 },
      { "id": "cst_mount_out", "type": "mount", "entityId": "reg_port_out", "parentRegionId": "reg_component", "position": "right", "at": 0.6 },
      { "id": "cst_mount_tab", "type": "mount", "entityId": "reg_tab", "parentRegionId": "reg_component", "position": "top", "at": 0.3 }
    ]
  }
}
```

---

## 9. Padded `zone.frame` Overlays (UML Combined Fragments & Guards)

**Why:** A frame is a `derived` region whose bounds are computed from the things it encloses, so its padding has to push the frame edge past the frame's own stroke. A margin measured outward from the enclosed geometry is what guarantees the border sits clear of the content; padding that is too small leaves the edge drawn on top of what it frames.

Build a fragment/region frame as a **single `derived`** `Region` (`semanticRole: "zone.frame"` — fill `none`, hairline solid border, sharp corners) spanned on **both axes** by one `IntervalConstraint` each. Set `paddingToken` so the frame edges sit well clear of the enclosed geometry (`> 4px`), and reference the enclosed `Region`s (their solved centers). Because the frame is a `zone.*` grouping surface, its guard label (anchored `position: "top"` or `"top-left"`) and any labels inside it are exempt from `LABEL_OVERLAP` — grouping-zone label transparency (see `references/udsg-spec.md`).

```json
{
  "version": "1.0.0",
  "rootFieldId": "field_root",
  "themeId": "blueprint-light",
  "entities": {
    "fields": {
      "field_root": { "id": "field_root", "kind": "field", "zIndex": 0, "semanticRole": "canvas.root", "parentRegionId": null, "mode": "cartesian", "collisionPolicy": "permeable" }
    },
    "regions": {
      "reg_step_a": { "id": "reg_step_a", "kind": "region", "zIndex": 10, "semanticRole": "entity.primary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_step_b": { "id": "reg_step_b", "kind": "region", "zIndex": 10, "semanticRole": "entity.primary", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "parametric", "shape": "rectangle" } },
      "reg_frame": { "id": "reg_frame", "kind": "region", "zIndex": 5, "semanticRole": "zone.frame", "fieldId": "field_root", "clipChildren": false, "definition": { "mode": "derived", "sourceOperatorId": "cst_frame_x" } }
    },
    "paths": {},
    "glyphs": {
      "g_step_a": { "id": "g_step_a", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "Validate", "align": "center" } },
      "g_step_b": { "id": "g_step_b", "kind": "glyph", "zIndex": 11, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "Commit", "align": "center" } },
      "g_guard": { "id": "g_guard", "kind": "glyph", "zIndex": 12, "semanticRole": "glyph.label.node", "fieldId": "field_root", "content": { "contentType": "text", "text": "[valid]", "align": "left" } }
    }
  },
  "operators": {
    "booleans": [],
    "constraints": [
      { "id": "c_a", "type": "contain", "parentRegionId": "reg_step_a", "childIds": ["g_step_a"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "c_b", "type": "contain", "parentRegionId": "reg_step_b", "childIds": ["g_step_b"], "layout": "stack_v", "align": "center", "paddingToken": "space.md" },
      { "id": "cst_dist_x", "type": "distribute", "entityIds": ["reg_step_a", "reg_step_b"], "axis": "x", "monotonic": true, "gapToken": "space.xxl" },
      { "id": "cst_dist_y", "type": "distribute", "entityIds": ["reg_step_a", "reg_step_b"], "axis": "y", "monotonic": true, "gapToken": "space.xxl" },
      { "id": "cst_frame_x", "type": "interval", "targetRegionId": "reg_frame", "axis": "x", "startRefId": "reg_step_a", "endRefId": "reg_step_b", "thickness": "space.none", "paddingToken": "space.xl" },
      { "id": "cst_frame_y", "type": "interval", "targetRegionId": "reg_frame", "axis": "y", "startRefId": "reg_step_a", "endRefId": "reg_step_b", "thickness": "space.none", "paddingToken": "space.xl" },
      { "id": "cst_guard", "type": "anchor", "entityId": "g_guard", "targetId": "reg_frame", "position": "top" }
    ]
  }
}
```

> **Divider bands.** Add operand separators as thin `derived` bands: an `x`-`interval` spanning the operands plus a `y`-`interval` with `"spanMode": "center"` (between the boundary messages) and `"thickness": 1` — a `fill: "none"` band whose short axis is `<= 1.5px` renders as a single SVG `<line>` rather than a doubled-edge `<rect>`. The positional span modes (`"at-start"` / `"at-end"` / `"center"`) keep a divider band cleanly clear of both boundary strokes so `SEGMENT_ON_BORDER` never fires; see `references/udsg-spec.md` → *interval*.


---

## 10. UML Combined Fragments (`sequence` macro)

**Why:** A combined fragment is a *time range* bound to the messages it wraps, not a box with coordinates: the frame is laid out around those messages. Because a fragment is a range, it can only span contiguous lifelines, and a message that skips the lifeline in between crosses it — which is why connections are kept between adjacent participants. A `ref` is different: it is a slot on the timeline, not a range, so it never contains messages.

Lead with the `sequence` macro's `fragments[]` for `alt` / `opt` / `loop` / `par` / `critical` / `break` / `ref` frames. Fragments emit a `zone.frame` box with a `cut_corner` pentagon tab (bottom-right cut, no crease), dashed operand dividers with guard labels, and an opaque centered `ref` label — all with deterministic IDs and **zero manual coordinates**. Connect **adjacent** participants only (a message that skips an intermediate lifeline emits `PATH_CROSSING`).

```json
{
  "macro": "sequence",
  "themeId": "blueprint-light",
  "participants": [
    { "id": "client", "label": "SPA Client" },
    { "id": "api", "label": "API Gateway" },
    { "id": "db", "label": "User Store" }
  ],
  "messages": [
    { "id": "m1_post", "from": "client", "to": "api", "label": "POST /oauth/token" },
    { "id": "m2_select", "from": "api", "to": "db", "label": "SELECT user" },
    { "id": "m3_row", "from": "db", "to": "api", "label": "user record", "kind": "return" },
    { "id": "m4_ok", "from": "api", "to": "client", "label": "200 OK", "kind": "return" },
    { "id": "m5_audit", "from": "api", "to": "db", "label": "INSERT audit_log" },
    { "id": "m6_ack", "from": "db", "to": "api", "label": "1 row written", "kind": "return" }
  ],
  "fragments": [
    {
      "id": "alt_auth",
      "kind": "alt",
      "over": ["client", "api", "db"],
      "fromMessageId": "m1_post",
      "toMessageId": "m4_ok",
      "operands": [
        { "condition": "[invalid token]", "fromMessageId": "m1_post", "toMessageId": "m2_select" },
        { "condition": "[valid]", "fromMessageId": "m3_row", "toMessageId": "m4_ok" }
      ]
    },
    {
      "id": "opt_cache",
      "kind": "opt",
      "over": ["api"],
      "fromMessageId": "m4_ok",
      "toMessageId": "m4_ok",
      "condition": "[cache miss]"
    },
    {
      "id": "ref_verify",
      "kind": "ref",
      "over": ["client", "api", "db"],
      "afterMessageId": "m4_ok",
      "ref": "Verify Token"
    }
  ]
}
```

> **`ref` is a black-box placeholder.** Unlike `alt`/`opt`, a `ref` is not a range container: it occupies a timeline slot (placed after `"afterMessageId"`) and **never contains enclosing-interaction messages** — it is an opaque box with a centered interaction name. Messages before/after it stay outside its borders.
>
> **Nesting.** Fragments compose by containment (an `opt` on a sub-range inside an `alt`); a partially overlapping pair is rejected. A single-participant container fragment (`"over": ["api"]`) still gets a bordered frame; a single-ref `interval` with `paddingToken` expands symmetrically around the lifeline, and an `enclose` constraint grows the narrow frame to fit its cut-corner tab.

---

## 11. UML Structural Classifiers (`structure` macro)

**Why:** A classifier is a hierarchy of boxes: compartments are flush bands inside one border, nested nodes are held by their parent, and ports are mounted on the border. The relationship kind owns the visual grammar (a hollow triangle for inheritance, a filled diamond for composition), so the diagram is described by its semantics rather than by drawing each marker by hand.

Lead with the `structure` macro for UML **structure** diagrams — the *class / interface / enum / object / package / component / deployment / profile / composite-structure* superfamily (`class` is the default `kind` and the routing alias for "class diagram"). Leaf classifiers become sharp compartmented boxes; `parent` nests node children inside a `package` / `component` / composite `class` / `node`; `ports[]` mount connectable sub-regions on a host border; `notes[]` attach folded-corner callouts. The ten relationship presets cover all UML structural links (`inheritance` → end `triangle_hollow`, `composition` → start `diamond`, `aggregation` → start `diamond_hollow`, `realization` / `dependency` / `deploy` → dashed), with optional multiplicities anchored at `t = 0.15` / `0.85`.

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
      "compartments": [
        { "items": ["- clientId: string", "- redirectUri: URI"] },
        { "items": ["+ authorize(scopes): Redirect", "+ refresh(): Token"] }
      ]
    },
    {
      "id": "token_store",
      "kind": "class",
      "label": "TokenStore",
      "parent": "auth",
      "compartments": [
        { "items": ["- cache: Map<String, Token>"] },
        { "items": ["+ get(key): Token", "+ put(key, token): void"] }
      ]
    },
    {
      "id": "authenticator",
      "kind": "interface",
      "label": "Authenticator",
      "compartments": [
        { "items": ["+ authenticate(credentials): Token"] }
      ]
    },
    { "id": "auth", "kind": "package", "label": "auth" }
  ],
  "relationships": [
    {
      "id": "rel_implements",
      "from": "oauth_client",
      "to": "authenticator",
      "kind": "inheritance",
      "label": "implements",
      "fromPort": "right"
    },
    {
      "id": "rel_owns",
      "from": "oauth_client",
      "to": "token_store",
      "kind": "composition",
      "fromMultiplicity": "1",
      "toMultiplicity": "0..*"
    }
  ],
  "notes": [
    {
      "id": "note_pkce",
      "text": "PKCE required for public clients",
      "attachTo": "oauth_client",
      "side": "left"
    }
  ]
}
```

> **Notes:** `compartments[]` entries are flush `stack_v` bands under a transparent `reg_node_<id>` frame that paints the crisp outer border on top; omit `compartments` for a single name compartment. `stereotype` overrides the auto `‹kind›` line (`""` suppresses it), and an `icon` + stereotype compose an icon+name header row. A node may not declare both `compartments` and `parent` children. Use `fromPort` / `toPort` to steer relationship faces (e.g. exit a right face when the target ranks laterally). See `references/macros-catalog.md` for the full `structure` schema, all 11 kinds, all 10 relationship presets, `ports[]`, `tabs`, `notes[]`, and deterministic IDs.

---

## 12. UML Use Case Diagrams (`usecase` macro)

**Why:** A use case diagram is defined by its system boundary: use cases live inside it and actors sit outside it, which is what ranks an actor to a side of the boundary. An empty boundary is rejected because a frame with nothing inside it is not a diagram.

Lead with the `usecase` macro for UML **use case** diagrams. Actors render as transparent icon stacks (a `person` icon over a name), use cases as labelled `shape: "ellipse"` regions inside a dashed `zone.boundary` system frame, and relationships as orthogonal paths. Default direction is `"LR"` (actor-left / system-center / actor-right). A `side: "right"` actor is ranked to the right via an `usecase -> actor` edge.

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

> **Notes:** `include` / `extend` are dashed `arrow_open` with default `‹include›` / `‹extend›` labels; `generalization` is a solid `triangle_hollow`. A system boundary with no use cases is rejected — omit `system` to place use cases at the root field. See `references/macros-catalog.md` for the full `usecase` schema and deterministic IDs.

---

## 13. UML Activity Diagrams & Interaction Overviews (`activity` macro)

**Why:** An activity is control flow over a graph, so it is described with flow nodes — a decision fans out, a merge rejoins, and a fork/join stays balanced. When a bar's ports are left unset the router is free to spread its fan-out across the bar, so the bar reads as one departure point rather than a bundle collapsed onto a single spot; locking a port is a request that is *honored* rather than weighed against the router's own preference for fewer bends.

Lead with the `activity` macro for UML **activity** diagrams. It emits rounded `action`s, `decision` / `merge` diamonds, thin `fork` / `join` bars, an ink `initial` circle, a bullseye `final` and a crossed `finalFlow`, and opaque `ref` frames — a `ref` frame is the **Interaction Overview** node. Omit `start.port` / `end.port` on bar connectors so Pass 4 spreads them across the bar.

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

> **Notes:** `label` is optional for pseudostates, bars, and unlabeled diamonds. A bar requires `>= 1` incoming **and** outgoing flow. Add `partitions[]` (with a `partitionId` on every node) to switch to `track` swimlanes. See `references/macros-catalog.md` for the full `activity` schema, all 9 kinds, and deterministic IDs.

---

## 14. UML State Machine Diagrams (`state` macro)

**Why:** A statechart's power is hierarchy: a composite state is a nested diagram in its own right, shown behind a reserved header, and a transition resolves to the nearest shared parent so it can cross between levels without leaving the hierarchy. The same state shape is reused for pseudostates, with the `kind` carrying the difference.

Lead with the `state` macro for UML **statecharts**. `state` nodes render rounded rects with `entry` / `exit` / `do` action lines; `initial` / `final` / `choice` / `history` (`H` / `H*`) are pseudostates; `composite` states nest a `permeable` `topological` child field behind a reserved header band. A self-transition defaults a right-face loop.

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

> **Notes:** `entry` / `exit` / `do` accept `string | string[]` and are valid on `state` / `composite` only. Cross-hierarchy transitions (root ↔ nested child) resolve their `Path.fieldId` to the lowest common ancestor field. **Deferred:** orthogonal composite-state regions (a nested `track` field) are not supported — a composite hosts a single nested `topological` field. See `references/macros-catalog.md` for the full `state` schema and deterministic IDs.

---

## 15. UML Communication Diagrams (`communication` macro)

**Why:** A communication diagram is a graph, not a timeline: ordering comes from the numbered sequence labels, not from position, so every message on one unordered pair collapses into a single link's stacked label. The two directions of a request/reply pair therefore render as one link, not two.

Lead with the `communication` macro for UML **communication** diagrams. Participants render as transparent `actor` stick-figures or sharp underlined object rectangles (`‹stereotype›` + icon header rows), and every message on an unordered participant pair stacks into one link's multi-line label. Bidirectional request/reply pairs collapse to a single undirected link with `→` / `←` directional prefixes; a self-message stacks onto one right-face self-link.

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

> **Notes:** `seq` defaults to the message index and `guard` auto-brackets; an all-`async` / `reply` link renders dashed `arrow_open`, while a mixed-direction pair renders one undirected link. See `references/macros-catalog.md` for the full `communication` schema and deterministic IDs.

---

## 16. UML Timing Diagrams (`timing` macro)

**Why:** A timing diagram is a state-over-time grid: a horizontal track lays out the ticks, and a stack of flush level bands gives each state a lane; a state is then a pulse bar spanning its tick interval at its level. The bands are flush because they *are* the y-axis — one grouped surface rather than cards that need space between them.

Lead with the `timing` macro for UML **timing** diagrams. Each lifeline's `levels` stack as flush `zone.lane` bands; `states` render as rounded pulse bars spanning their `timeSteps[]` interval at the chosen level, vertical transitions join consecutive states, dotted tick gridlines span the lanes, and inter-lifeline `messages[]` arrow between the active pulses.

```json
{
  "macro": "timing",
  "themeId": "blueprint-light",
  "timeSteps": [
    { "id": "t0", "label": "0ms" },
    { "id": "t1", "label": "10ms" },
    { "id": "t2", "label": "25ms" },
    { "id": "t3", "label": "40ms" },
    { "id": "t4", "label": "60ms" },
    { "id": "t5", "label": "80ms" }
  ],
  "lifelines": [
    {
      "id": "client",
      "label": "HTTP Client",
      "levels": ["Connected", "Idle"],
      "states": [
        { "from": "t0", "to": "t1", "level": "Idle", "label": "Standby" },
        { "from": "t1", "to": "t3", "level": "Connected", "label": "Active", "semanticRole": "entity.status.success" },
        { "from": "t3", "to": "t5", "level": "Idle", "label": "Closed" }
      ]
    },
    {
      "id": "gateway",
      "label": "API Gateway",
      "levels": ["Processing", "Ready"],
      "states": [
        { "from": "t0", "to": "t1", "level": "Ready", "label": "Listen" },
        { "from": "t1", "to": "t3", "level": "Processing", "label": "Verify Token", "semanticRole": "entity.accent" },
        { "from": "t3", "to": "t5", "level": "Ready", "label": "Idle" }
      ]
    }
  ],
  "messages": [
    { "id": "req", "fromLifeline": "client", "toLifeline": "gateway", "atTime": "t1", "label": "CONNECT" }
  ]
}
```

> **Notes:** `from` must precede `to`, `level` must exist on the owning lifeline, and states must be ordered and non-overlapping. A vertical transition is emitted only between consecutive states where `prev.to === next.from && prev.level !== next.level` (same-level adjacency emits no zero-length path). Waveform fidelity is **bar-based** (rounded level bars + vertical transitions). See `references/macros-catalog.md` for the full `timing` schema and deterministic IDs.

---

## 17. Interaction Overviews (`activity` macro with multiple `ref` frames)

**Why:** An interaction overview is an activity whose actions are references to other interactions. Reusing the activity graph is deliberate: the framework is control flow, so the same decision/merge/fork/join vocabulary applies, and the `ref` frames only mark which steps are detailed elsewhere.

An **Interaction Overview** is an `activity` graph whose action nodes are `ref` frames. Orchestrate the referenced interactions with `initial` / `final` pseudostates, `decision` / `merge` diamonds, and `fork` / `join` bars — label the `decision` outflows with branch guards. This reuses the `activity` macro (there is no separate macro).

```json
{
  "macro": "activity",
  "themeId": "blueprint-light",
  "direction": "TB",
  "nodes": [
    { "id": "start", "kind": "initial" },
    { "id": "route", "kind": "decision", "label": "Auth Method?" },
    { "id": "ref_password", "kind": "ref", "ref": "Password Login" },
    { "id": "ref_sso", "kind": "ref", "ref": "SSO Handshake" },
    { "id": "merge_auth", "kind": "merge" },
    { "id": "ref_mfa", "kind": "ref", "ref": "Verify MFA" },
    { "id": "done", "kind": "final" }
  ],
  "flows": [
    { "from": "start", "to": "route" },
    { "from": "route", "to": "ref_password", "label": "[local]", "fromPort": "bottom" },
    { "from": "route", "to": "ref_sso", "label": "[federated]", "fromPort": "right" },
    { "from": "ref_password", "to": "merge_auth" },
    { "from": "ref_sso", "to": "merge_auth" },
    { "from": "merge_auth", "to": "ref_mfa" },
    { "from": "ref_mfa", "to": "done" }
  ]
}
```

> **Notes:** each `{ "kind": "ref", "ref": "<Interaction Name>" }` node is an opaque Interaction Overview reference (its `ref` string is the body label). Use `fromPort` to steer `decision` branches and let `merge` recombine them. See `references/macros-catalog.md` §7 for the full `activity` schema and the Interaction Overview callout.
