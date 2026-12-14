# Nested `contain` Containers (Composite Architecture Cards)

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
