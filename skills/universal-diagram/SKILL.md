---
name: universal-diagram
description: Generate, modify, and re-theme standardized diagrams (flowcharts, swimlanes, UML sequence diagrams, statecharts, Venn diagrams, Sankey flows, radar charts, mindmaps, matrices, pyramids, and custom hybrid visuals) using the Universal Diagram Scene Graph (UDSG) system. Trigger whenever the user asks to draw, visualize, map out, diagram, update, or restyle an architecture, workflow, timeline, state machine, or data relationship.
---

# Universal Diagram Skill (UDSG) (`v1.2.1`)

You generate diagrams by emitting **declarative semantic intent**—never raw pixel coordinates, manual SVG paths, or hardcoded hex colors. The UDSG compiler and 4-pass constraint solver handle all spatial math, routing, and theme styling deterministically.

## Core Invariants & Execution Guardrails

1. **Zero Spatial Math:** Never compute `(x, y)` coordinates, widths, heights, or Bézier control points. Use high-level **Macros** for standard diagrams, or **Spatial Constraints** (`contain`, `track`, `anchor`, `interval`, `offset`, `distribute`, `align`) for custom layouts.
2. **Token-Driven Styling Only:** Assign every element a canonical `semanticRole` (e.g., `entity.primary`, `connector.async`). Only use `tokenOverrides` when the user explicitly requests a custom color or emphasis on a specific item.
3. **Sidecar State Preservation (`.udsg.json`):** Every rendered diagram (`<path>.svg` / `<path>.png`) relies on its companion `<path>.udsg.json` file. When modifying an existing diagram, **always patch the existing `.udsg.json`** rather than regenerating from scratch.
4. **Strict MCP Tool & Repo Hygiene (Zero Script / Source Exploration):**
   - **NEVER** read repository source code (`packages/`, `src/`, `node_modules/`), **NEVER** inspect `.opencode/`, and **NEVER** run `bash`, `node`, or `python` scripts to build, validate, or edit JSON payloads.
   - Use **only** the UDSG MCP tools: `inspect_tokens` (if checking custom theme tokens), `create_diagram` (once to generate), `switch_theme` (for theme swaps), and `patch_diagram` for post-render refinements—**at most 2 calls** normally, and **up to 3 calls total** when resolving reported `warnings[]` (batch related RFC 6902 operations into a single `patch` array).
5. **No Unsolicited Titles or Footers:** **NEVER** generate diagram title headers, subtitles, captions, or legend footers unless the user explicitly asks for them in the prompt.
6. **Circular Step & Milestone Badges:** Always use `shape: 'circle'` (`"shape": "circle"`) for numbered step or milestone badges (e.g., `"1"`, `"2"`, `"3"`) so badges render with a clean 1:1 circular aspect ratio instead of stretched pills or rectangles.
7. **Prefer `port` Over `waypoints`:** On the initial `create_diagram` call, steer connectors declaratively with `start.port` / `end.port` (`"top"` | `"bottom"` | `"left"` | `"right"` | `"center"` | `"auto"`)—the solver selects deterministic, obstacle-aware cardinal ports. `waypoints` only override the auto-generated route *between* the resolved ports; they never move an endpoint off its port. Prefer `port`, `AlignConstraint`, and `FlowchartNode.column` steering; reserve `waypoints` for targeted `patch_diagram` overrides **only after** node positions have settled and you must pin an exact elbow. Never hand-author pixel routes.
8. **Inspect MCP `layout` & `warnings[]` Telemetry (Never Read `.svg`):** Every `create_diagram` / `patch_diagram` / `switch_theme` response includes a compact `layout` summary (`regions` / `glyphs` AABBs and per-path `startPort` / `endPort` / `bendCount`) plus a top-level `warnings[]` array. Verify geometry, detect stale waypoints, and target patches from that telemetry **instead of reading or grepping the rendered `.svg` file**. Warnings are non-fatal diagnostics—resolve them with a targeted patch (see codes below), not by regenerating from scratch.
   - `LABEL_OVERLAP` — an anchored label overlaps a region or another label; move its anchor `t`/`position`, add an additive `AnchorConstraint.offset` (`{dx, dy}`), or shorten the text.
   - `LABEL_ON_HAIRLINE` — a label straddles a `zone.lane` divider hairline; nudge it with `AnchorConstraint.offset` (`dy` for horizontal lanes).
   - `WAYPOINT_STALE` — an explicit `waypoints[]` entry is outside the resolved endpoint union (+`space.lg`); remove it and steer with `port` / `AlignConstraint` / `column`.
   - `SEGMENT_ON_BORDER` — a routed path runs along a region border; change `start.port` / `end.port` or re-anchor the connected nodes.
   - `PATH_COLLINEAR_OVERLAP` — paths share collinear overlapping segments; re-target a port so the routes diverge.
   - `PATH_CROSSING` — two connectors properly cross (their segments intersect in their interiors); swap or reassign `start.port` / `end.port` on the crossing connectors so the routes diverge.
9. **Straighten `bendCount >= 2` staircases with alignment and ports first:** Prefer adding/adjusting `AlignConstraint`s and explicit `start.port` / `end.port` locks in `patch_diagram`.

---

## Workflow Decision Tree

Determine which operation the user is asking for and follow the corresponding path:

### Path A: Create a New Diagram
1. **Select the Input Format:**
   - **Built-In Macro Diagram** (`flowchart` — including topological graphs, subgraph `groups`, and `lanes` swimlanes — or `sequence` UML timelines): Construct a **Macro JSON** payload. Consult `references/macros-catalog.md` for exact macro schemas and options.
   - **Non-Macro / Custom Layout** (e.g., raw `polar` rings/mindmaps, flush `track` swimlanes/matrices, `cartesian` pyramids/layered layouts, nested `contain` containers, Venn `BooleanGeometry` overlaps, Sankey ribbons, or hierarchical statecharts): Consult `references/udsg-recipes.md` first for compact, copy-ready JSON templates, and `references/udsg-spec.md` for exact primitive/operator field rules.
2. **Assign Shapes & Semantic Roles:**
   - Map every node, container, connector, and label to a role in `references/semantic-roles.md`.
   - Use `entity.primary` for **neutral surface cards** (clean white/slate surface, neutral border) and `entity.accent` when a node should take on the **theme's highlight color** (entry points, decision gates, focal steps).
   - Use `shape: 'circle'` for numbered step/milestone badges; omit diagram title headers and footers unless explicitly requested.
3. **Compile, Solve & Render:**
   - Call `create_diagram` directly with `{ input, outputPath, themeId: "blueprint-light", formats: ["svg", "png"] }` (do not write temporary files or invoke `bash`/`node` scripts).
   - Steer connector attachment with `start.port` / `end.port` on each `Path`; leave `waypoints` for later `patch_diagram` refinements once node positions are settled.

### Path B: Modify or Revise an Existing Diagram
When the user asks to add/remove elements, change connections, or highlight specific nodes:
1. **Inspect Sidecar Only:** Read the existing target `<name>.udsg.json` sidecar file (never engine source files or `.opencode/`) to locate target `EntityID`s, `fieldId`s, and `SpatialConstraint`s.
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
3. **Apply Patch & Re-Render (2 Calls Normal, Up to 3 When Fixing Warnings):**
   - Call `patch_diagram` with `{ udsgPath, patch }` and batch related RFC 6902 operations into a single `patch` array. Never exceed **2 `patch_diagram` calls** for ordinary refinements; when the response reports `warnings[]`, you may make **up to 3 calls total** to resolve them (re-check the returned `layout` + `warnings[]` after each call).

### Path C: Switch Visual Theme
When the user asks for dark mode, print-friendly monochrome, or a whiteboard sketch look:
- Call `switch_theme` with `{ udsgPath, themeId }` (`blueprint-light` | `blueprint-dark` | `monochrome-print` | `sketch-whiteboard`).

---

## Quick Reference: Semantic Roles & Shapes

Load `references/semantic-roles.md` for full token definitions and `references/udsg-recipes.md` for non-macro JSON snippets. Use these canonical defaults:

- **Regions & Nodes:**
  - `entity.primary` — **Neutral surface card** (clean white/slate surface with a neutral border) for standard services, steps, states, and participant headers
  - `entity.secondary` — Supporting metadata, passive store, or sub-component
  - `entity.accent` — **Theme highlight color** (accent fill, border, and text) for focal nodes, entry points, and decision gates
  - `entity.status.success` | `entity.status.warning` | `entity.status.danger` — State/health indicators
  - `zone.boundary` — Subgraph clusters, composite state containers, network/VPC boundaries
  - `zone.lane` — Zero-gap flush swimlane & matrix bands (sharp corners, solid hairline border)
  - `zone.overlap.venn_a` | `zone.overlap.venn_b` | `zone.overlap.intersection` — Set overlaps
  - **Sloped Pyramid / Funnel Tiers:** Use `"shape": "trapezoid"` with an optional `"topWidthRatio"` (`0 <= r <= 1` → upright frustum with a narrower top, `r = 0` → triangle apex; `r > 1` → inverted funnel). Omit it to get the default `0.6`.
  - **Container Titles:** Anchor a container's title `Glyph` with `position: "top"` / `"top-left"` / `"top-right"` — the solver reserves a top header band so the title never straddles the border or overlaps child regions.
  - **Numbered Step / Milestone Badges:** Always set `shape: 'circle'` (`"definition": { "mode": "parametric", "shape": "circle" }` in raw UDSG or `"shape": "circle"` on macro nodes).

- **Paths & Connectors:**
  - `connector.sync` — Solid directional flow, synchronous call, or state transition
  - `connector.async` — Dashed event stream, async message, or optional dependency
  - `connector.lifeline` — Vertical UML participant stem

- **Glyphs:**
  - `glyph.label.node` — Primary text inside a Region
  - `glyph.label.edge` — Text anchored along a Path (`t = 0.5`)
  - `glyph.icon.default` — Vector icon from the icon registry

- **Solver Semantics (how constraints resolve):**
  - **`OffsetConstraint` anchor:** top-left → top-left — the target's top-left is placed at the reference entity's solved top-left plus `{dx, dy}` (Path references center on the stem). Axes locked by an `IntervalConstraint` are never overwritten.
  - **Port vs. `waypoints` precedence:** explicit `port` locks the face → auto-port face selection → authored `waypoints` override only the route between the resolved ports. Prefer `port` / `AlignConstraint` / `column` over raw `waypoints`.
  - **`PathEndpoint.t`:** normalized `0..1` along the target face edge (default `0.5`; multi-port fan-in spreads across `[0.2, 0.8]`); diamond cardinal ports pin to the sharp vertex at `t = 0.5` unless `t` is explicit.
  - **Auto-port route cost:** direction-normalized face pick, then Manhattan distance + 24px per bend with 10px border clearance and a 16px straight-line snap. Read `startPort` / `endPort` / `bendCount` from the MCP `layout` summary.
  - **`AnchorConstraint.offset` is additive:** applied after the resolved anchor point; a non-zero authored offset preserves your exact manual placement (auto-avoidance is skipped).
  - **`AlignConstraint`:** `entityIds[0]` is the anchor; remaining Regions align `"start"` / `"center"` / `"end"` on `"x"` / `"y"`. In swimlanes, `FlowchartNode.column` is all-or-none (every node must set it when any does) and groups shared columns via center alignment plus one ordered column `DistributeConstraint`.

---

## Pre-Delivery Verification Checklist

Before concluding your response:

1. **Confirm Artifacts Exist:** Verify `create_diagram` / `patch_diagram` succeeded without schema validation errors and wrote `<name>.svg`, `<name>.png`, and `<name>.udsg.json`.
2. **Telemetry First, PNG Second:** Inspect the returned `layout` summary and top-level `warnings[]` (Invariant 8) to verify geometry and catch stale routes—never read or grep the rendered `.svg` file. Then confirm the `image/png` block shows zero text clipping, clean connector routing, no unsolicited title/footer chrome, and `shape: 'circle'` on numbered badges. Fix issues in a single batched `patch_diagram` call (max 2 calls normally; up to 3 total when resolving reported `warnings[]`).
3. **Summarize Concisely:** Present the rendered diagram path clearly and note how the user can request targeted follow-up edits.
