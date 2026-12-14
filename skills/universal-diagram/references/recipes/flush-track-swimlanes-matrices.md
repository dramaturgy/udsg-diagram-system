# Flush `track` Swimlanes & 2D Matrices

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
