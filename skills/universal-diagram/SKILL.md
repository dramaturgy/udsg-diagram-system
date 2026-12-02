---
name: universal-diagram
description: Generate, modify, and re-theme standardized diagrams (flowcharts, swimlanes, UML sequence diagrams, statecharts, Venn diagrams, Sankey flows, radar charts, and custom hybrid visuals) using the Universal Diagram Scene Graph (UDSG) system. Trigger whenever the user asks to draw, visualize, map out, diagram, update, or restyle an architecture, workflow, timeline, state machine, or data relationship.
---

# Universal Diagram Skill (UDSG)

You generate diagrams by emitting **declarative semantic intent**—never raw pixel coordinates, manual SVG paths, or hardcoded hex colors. The UDSG compiler and 4-pass constraint solver handle all spatial math, routing, and theme styling deterministically.

## Core Invariants

1. **Zero Spatial Math:** Never compute `(x, y)` coordinates, widths, heights, or Bézier control points. Use high-level **Macros** for standard diagrams, or **Spatial Constraints** (`contain`, `track`, `anchor`, `interval`, `offset`, `distribute`) for custom layouts.
2. **Token-Driven Styling Only:** Assign every element a canonical `semanticRole` (e.g., `entity.primary`, `connector.async`). Only use `tokenOverrides` when the user explicitly requests a custom color or emphasis on a specific item.
3. **Sidecar State Preservation (`.udsg.json`):** Every rendered diagram (`<path>.svg` / `<path>.png`) relies on its companion `<path>.udsg.json` file. When modifying an existing diagram, **always patch the existing `.udsg.json`** rather than regenerating from scratch.

---

## Workflow Decision Tree

Determine which operation the user is asking for and follow the corresponding path:

### Path A: Create a New Diagram
1. **Select the Input Format:**
   - **Built-In Macro Diagram** (`flowchart` — including topological graphs, subgraph `groups`, and `lanes` swimlanes — or `sequence` UML timelines): Construct a **Macro JSON** payload. Consult `references/macros-catalog.md` for exact macro schemas and options.
   - **Atomic Domain or Custom / Hybrid Visual** (e.g., Venn `BooleanGeometry` overlaps, hierarchical statecharts, Sankey ribbons, polar radar charts, or hybrid spatial layouts): Construct a raw **UDSG Scene Graph JSON** using the 4 atomic primitives (`Field`, `Region`, `Path`, `Glyph`) and 2 operators (`BooleanGeometry`, `SpatialConstraint`). Consult `references/udsg-spec.md` and `references/macros-catalog.md` §3.
2. **Assign Semantic Roles:** Map every node, container, connector, and label to a role in `references/semantic-roles.md`.
3. **Compile, Solve & Render:**
   - **MCP Harness:** Call `create_diagram` with `{ input, outputPath, themeId: "blueprint-light", formats: ["svg", "png"] }`.
   - **CLI / Shell Harness:** Write the JSON to a temp file and run `scripts/validate-and-render.sh` from this skill's base directory (e.g., `skills/universal-diagram/scripts/validate-and-render.sh` inside the UDSG repo):
     ```bash
     bash <skill-dir>/scripts/validate-and-render.sh /tmp/diagram.input.json docs/output-name blueprint-light
     ```
     *(This validates the schema, compiles macros to `docs/output-name.udsg.json`, runs the 4-pass solver, and outputs `docs/output-name.svg` + `docs/output-name.png`.)*

### Path B: Modify or Revise an Existing Diagram
When the user asks to add/remove elements, change connections, or highlight specific nodes:
1. **Inspect State:** Read the existing `<name>.udsg.json` sidecar file to locate target `EntityID`s, `fieldId`s, and existing `SpatialConstraint`s.
2. **Author an RFC 6902 JSON Patch:**
   - *Highlight / Restyle an entity:*
     
     ```json
     [
       {
         "op": "add",
         "path": "/entities/regions/reg_db/tokenOverrides",
         "value": { "fill": "{primitives.color.rose.50}", "stroke": "{primitives.color.rose.500}" }
       }
     ]
     ```

   - *Rename a label:*
     
     ```json
     [
       { "op": "replace", "path": "/entities/glyphs/glyph_api/content/text", "value": "API Gateway v2" }
     ]
     ```

   - *Insert a node between two connected nodes:* Add the new `Region`, `Glyph`, and `ContainConstraint`, update the existing `Path`'s `end.targetIds` to point to the new `Region`, and add a second `Path` from the new `Region` to the original target.
3. **Apply Patch & Re-Render:**
   - **MCP Harness:** Call `patch_diagram` with `{ udsgPath, patch }`.
   - **CLI / Shell Harness:**
     
     ```bash
     npx udsg patch docs/output-name.udsg.json /tmp/edits.patch.json --render --format svg,png
     ```


### Path C: Switch Visual Theme
When the user asks for dark mode, print-friendly monochrome, or a whiteboard sketch look:
- **MCP Harness:** Call `switch_theme` with `{ udsgPath, themeId }` (`blueprint-light` | `blueprint-dark` | `monochrome-print` | `sketch-whiteboard`).
- **CLI / Shell Harness:**
  
  ```bash
  npx udsg render docs/output-name.udsg.json --theme blueprint-dark --format svg,png
  ```
  

---

## Quick Reference: Semantic Roles

Load `references/semantic-roles.md` for full token definitions. Use these canonical defaults:

- **Regions & Nodes:**
  - `entity.primary` — Standard service, step, state, or participant
  - `entity.secondary` — Supporting metadata, passive store, or sub-component
  - `entity.accent` — Entry point, decision gate, or primary focus node
  - `entity.status.success` | `entity.status.warning` | `entity.status.danger` — State/health indicators
  - `zone.boundary` — Swimlanes, composite state containers, network/VPC boundaries
  - `zone.overlap.venn_a` | `zone.overlap.venn_b` | `zone.overlap.intersection` — Set overlaps

- **Paths & Connectors:**
  - `connector.sync` — Solid directional flow, synchronous call, or state transition
  - `connector.async` — Dashed event stream, async message, or optional dependency
  - `connector.lifeline` — Vertical UML participant stem

- **Glyphs:**
  - `glyph.label.node` — Primary text inside a Region
  - `glyph.label.edge` — Text anchored along a Path (`t = 0.5`)
  - `glyph.icon.default` — Vector icon from the icon registry

---

## Pre-Delivery Verification Checklist

Before concluding your response:

1. **Confirm Artifacts Exist:** Verify both `<name>.svg` (or `.png`) and `<name>.udsg.json` were written without schema validation errors.
2. **Visual Inspection (If Vision-Enabled):** View the rendered `<name>.png` to ensure labels do not clip, arrowheads connect cleanly, and hierarchy matches the user's intent. If layout looks cramped, adjust `direction` (`TB` vs `LR`) or `gapToken` via a quick patch.
3. **Summarize & Offer Next Edits:** Present the rendered diagram path clearly and briefly note how the user can request targeted follow-up edits (e.g., theme changes, highlighting paths, or adding steps).