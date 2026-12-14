# Declarative Center Alignment (`AlignConstraint`)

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
