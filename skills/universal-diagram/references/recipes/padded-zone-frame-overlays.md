# Padded `zone.frame` Overlays (UML Combined Fragments & Guards)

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
