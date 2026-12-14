# Compartment Boxes with Divider `Path`s (Class / Object / Reference)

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
