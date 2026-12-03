# Universal Diagram Scene Graph (UDSG) System

You are operating inside the **UDSG** repository—a domain-agnostic, token-driven diagramming engine designed for deterministic AI generation and lossless iterative editing.

## 1. Core Architectural Rules (Read First)

1. **Never Calculate Spatial Math:** Never compute raw `(x, y)` coordinates, pixel dimensions, Bézier control points, or line-routing paths manually. Always express layout through declarative **Macros** or **UDSG Spatial Constraints** (`contain`, `track`, `anchor`, `interval`, `offset`, `distribute`).
2. **Never Hardcode Visual Styles:** Never emit raw hex colors (`#3B82F6`), pixel font sizes, or stroke widths directly in entities unless explicitly requested via `tokenOverrides`. Always bind entities to a **`semanticRole`** from the active Design Token Dictionary.
3. **Always Preserve Sidecar State (`.udsg.json`):** Every rendered diagram (`<name>.svg` or `<name>.png`) MUST have a matching `<name>.udsg.json` scene graph file alongside it. Never overwrite an existing diagram from scratch when a user requests a modification—patch its `.udsg.json` instead.

---

## 2. Repository Map & Where to Look

- `PLAN.md` — Engineering roadmap, completed milestones (`DONE`), and active milestone implementation plan.
- `docs/architecture-note.md` — Canonical specification for primitives, operators, domain decompositions, and the 4-pass solver.
- `packages/schema/` — `udsg.types.ts` & `udsg.schema.json` (the 4 atomic primitives & 2 relational operators).
- `packages/tokens/` — `token-resolver.ts` & theme dictionaries (`blueprint-light`, `blueprint-dark`, `monochrome-print`, `sketch-whiteboard`).
- `packages/compiler/` — High-level AI Macros (`flowchart` — including swimlanes & subgraph zones — and `sequence`) and the RFC 6902 JSON Patch engine.
- `packages/solver/` — The 4-pass deterministic layout engine (Measure $\rightarrow$ Field Solve $\rightarrow$ Boolean Geometry $\rightarrow$ Obstacle-Aware Routing).
- `packages/renderer/` — Deterministic SVG & `@resvg/resvg-js` PNG renderers plus bundled OFL static fonts (`packages/renderer/fonts/`).
- `packages/mcp-server/` — MCP tool definitions (`create_diagram`, `patch_diagram`, `switch_theme`, `inspect_tokens`).
- `packages/cli/` — Shell CLI (`udsg compile`, `udsg patch`, `udsg render`, `udsg validate`).
- `packages/opencode-plugin/` — Self-contained distributable `opencode-plugin-udsg` package bundling the MCP server, CLI, OFL fonts, and `universal-diagram` skill.
- `skills/universal-diagram/` — Detailed reference catalogs (`macros-catalog.md`, `semantic-roles.md`, `udsg-recipes.md`, `udsg-spec.md`).

---

## 3. Agent Workflow: Creating vs. Modifying Diagrams

### A. Creating a New Diagram
1. **Choose the Abstraction Level:**
   - **Built-In Macros** (`flowchart` — including topological DAGs, subgraph `groups`, and track `lanes` swimlanes — and `sequence` UML diagrams): Emit a high-level **Macro JSON** payload. The compiler will expand it into atomic UDSG primitives automatically.
   - **Domain & Custom / Hybrid Visuals** (e.g., Venn `BooleanGeometry` overlaps, hierarchical statecharts, Sankey ribbons, polar rings/mindmaps, track matrices, cartesian pyramids, or nested containers): Emit raw **UDSG JSON** using the 4 atomic primitives (`Field`, `Region`, `Path`, `Glyph`) and 2 operators (`BooleanGeometry`, `SpatialConstraint`)—consult `skills/universal-diagram/references/udsg-recipes.md` for compact templates. Use `shape: "circle"` for numbered step/milestone badges, and never add diagram title headers or footers unless explicitly requested.
2. **Compile, Solve & Render:**
   - **If MCP tools are available:** Call `create_diagram` directly with your Macro or UDSG payload and target output path (use MCP tools `inspect_tokens`, `create_diagram`, `switch_theme`, and at most 2 `patch_diagram` calls—do not run ad-hoc `bash`/`node` scripts to construct or edit JSON).
   - **If using CLI / Shell:**
     
     ```bash
     npx udsg compile input.macro.json --out docs/diagram.udsg.json
     npx udsg render docs/diagram.udsg.json --theme blueprint-light --format svg,png
     ```
3. **Visual Self-Verification:** If a `.png` was rendered and your harness supports vision, inspect the rendered PNG before finishing to verify zero text truncation, clean crossings, and clear hierarchy.

### B. Modifying / Revising an Existing Diagram
When a user asks to edit an existing diagram (e.g., *"Add a Redis cache between API and DB"*, *"Highlight the overlap in red"*, *"Switch to dark mode"*):
1. **Read `<name>.udsg.json`** first to inspect existing `EntityID`s, `semanticRole`s, and `SpatialConstraint`s.
2. **For Theme Swaps:** Do not edit entities. Run:
   
   ```bash
   npx udsg render docs/diagram.udsg.json --theme blueprint-dark --format svg,png
   ```

3. For Structural or Style Edits: Generate an RFC 6902 JSON Patch array targeting existing entity IDs:
   - Style tweak: Add/update tokenOverrides on the target entity (e.g., `{ "op": "add", "path": "/entities/regions/reg_db/tokenOverrides", "value": { "fill": "{primitives.color.rose.50}", "stroke": "{primitives.color.rose.500}" } }`).
   - Topology tweak: Insert the new `Region` + `Glyph` + `ContainConstraint` and re-target the `end.targetIds` of the upstream `Path`.
4. Apply & Re-render:
   
   ```bash
   npx udsg patch docs/diagram.udsg.json edits.patch.json --render --format svg,png
   ```

---

## 4. Quick Reference: Primitives, Operators & Semantic Roles

### The 4 Atomic Primitives

| Primitive | Purpose                                                           | Key Fields                                                           |
| --------- | ----------------------------------------------------------------- | -------------------------------------------------------------------- |
| Field     | Coordinate space (`cartesian`, `polar`, `track`, `topological`)   | `parentRegionId`, `mode`, `direction`, `tracks[]`, `collisionPolicy` |
| Region    | Closed 2D surface (`parametric`, `boundary_driven`, `derived`)    | `fieldId`, `definition`, `clipChildren`                              |
| Path      | Zero-thickness 1D curve (`linear`, `orthogonal`, `bezier`, `arc`) | `fieldId`, `curveType`, `start.targetIds[]`, `end.targetIds[]`       |
| Glyph     | Atomic visual mark (`text`, `vector_icon`, `raster_image`)        | `fieldId`, `content`, `rotation`                                     |

### The 2 Relational Operators

- `BooleanGeometry`: `union`, `intersect`, `subtract` (derives a new first-class `Region` from overlapping `Regions`).
- `SpatialConstraint`:
  - `contain`: Expands `parentRegionId` around `childIds[]` using `paddingToken`.
  - `track`: Pins an entity to a discrete row/column/radial band in a `track` Field.
  - `anchor`: Attaches a `Glyph` (e.g., edge label) to a normalized `t` position on a `Path` or `Region`.
  - `interval`: Derives a `Region`'s span between `startRefId` and `endRefId` (e.g., UML activation bars, Gantt spans).
  - `offset`: Maintains a fixed `(dx, dy)` delta from `referenceEntityId` (e.g., recursive self-calls).
  - `distribute`: Enforces monotonic ordering and `gapToken` spacing along an axis.

### Canonical `semanticRole` Keys

- Canvas / Fields: `canvas.root`
- Regions / Containers: `entity.primary`, `entity.secondary`, `entity.accent`, `entity.status.success`, `entity.status.warning`, `entity.status.danger`, `zone.boundary`, `zone.lane`, `zone.overlap.venn_a`, `zone.overlap.venn_b`, `zone.overlap.intersection`
- Paths / Connectors: `connector.sync`, `connector.async`, `connector.lifeline`
- Glyphs: `glyph.label.node`, `glyph.label.edge`, `glyph.icon.default`

---

## 5. Development & Contribution Standards (When Modifying Engine Code)

- **Milestone Tracking (`PLAN.md`):** Consult `PLAN.md` before starting engine work and update milestone statuses (`PLANNED` $\rightarrow$ `DONE`) as milestones are completed.
- **Strict Schema Sync:** Any change to `packages/schema/udsg.types.ts` MUST be mirrored in `packages/schema/udsg.schema.json` and verified with `npm run test:schema`.
- **Skill & Plugin Asset Sync:** Any edit under `skills/universal-diagram/` or `packages/*` MUST be followed by `npm run build` before running `npm test` so `packages/opencode-plugin/` (`dist/` and `skills/universal-diagram/`) stays byte-identical to canonical sources, and any JSON blocks in `udsg-recipes.md` continue passing `skill-recipes.test.ts`.
- **Solver Determinism:** The 4-pass solver in `packages/solver/` must remain pure and deterministic—given the same `.udsg.json` and `TokenDictionary`, it must produce byte-identical SVG output across runs.
- **No Domain Leakage in Core:** Never add diagram-specific hacks (e.g., `if (entity.id.includes("uml"))`) inside `packages/solver/` or `packages/renderer/`. Domain-specific abstractions belong exclusively in `packages/compiler/macros/`.
- **Verification Commands:**
  - `npm run build` — Compile all workspace packages and bundle `packages/opencode-plugin/`.
  - `npm run typecheck` — Verify TypeScript strict mode across all workspaces.
  - `npm run test` — Run unit tests for token resolution, macro compilation, JSON Patch integrity, 4-pass solver invariants, CLI, MCP server, and OpenCode plugin bundle.
  - `npm run test:schema` — Run Draft 2020-12 schema and invariant validation tests.
  - `npm run test:golden` — Re-render `examples/*.macro.json` and `examples/*.udsg.json` and diff against golden SVG/PNG fixtures.