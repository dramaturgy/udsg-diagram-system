# `cartesian` Pyramids & Sloped `trapezoid` Tiers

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
