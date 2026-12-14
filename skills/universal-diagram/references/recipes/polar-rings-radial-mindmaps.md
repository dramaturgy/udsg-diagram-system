# Polar Rings, Radial Mindmaps & Cyclic Pipelines

**Why:** A cyclic process is an angular distribution wrapped around a radial axis, so the stages belong in one shared `polar` field rather than hand-placed around a circle. Because same-radius stages sit on a single circle, a connector that leaves its ports unset can be routed *along* that circle, so the arrowhead rides the ring's tangent instead of cutting the chord through the middle. Pinning the hub to a zero-radius inner track and the spokes to one outer track is what keeps the hub centered while the spokes stay evenly spaced.

### Circular Process Ring & Outer Satellite (`ring` macro; raw-`polar` fallback)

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

### Hub-and-Spoke Radial Mindmap (`polar` + `radial` & `angular` Tracks)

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
