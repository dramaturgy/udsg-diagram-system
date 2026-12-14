# Border-Mounted Ports & Tabs (`mount`)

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
