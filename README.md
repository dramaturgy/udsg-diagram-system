# Universal Diagram Scene Graph (UDSG)

**A deterministic, token-driven diagramming engine and cross-harness AI Agent Skill.**

LLMs are great at understanding system structure and relationships, but notoriously bad at spatial math—calculating `(x, y)` coordinates, avoiding overlapping lines, and maintaining visual consistency across edits.

**UDSG solves this by decoupling semantic intent from geometry.** Instead of asking an AI to write raw SVG or fragile diagram syntax, the agent emits high-level **Macros** or **atomic scene primitives**. A deterministic **4-pass constraint solver** and **Design Token resolver** then compile, lay out, route, and theme the diagram—saving a stateful `.udsg.json` sidecar file so future revisions happen via surgical JSON Patches rather than full redraws.

---

## Why UDSG?

- **Truly Universal Bedrock:** Built on **4 mathematical primitives** (`Field`, `Region`, `Path`, `Glyph`) and **2 relational operators** (`BooleanGeometry`, `SpatialConstraints`). The exact same engine renders flowcharts, swimlanes, UML sequence diagrams, hierarchical statecharts, Venn intersections, Sankey ribbons, and radar charts without special-case hacks.
- **Design System Consistency:** Every node, connector, and zone binds to a `semanticRole` (e.g., `entity.primary`, `connector.async`, `zone.boundary`). Swap themes (`blueprint-light`, `blueprint-dark`, `monochrome-print`, `sketch-whiteboard`) instantly without touching diagram structure.
- **Lossless Iterative Edits:** Every rendered `.svg` or `.png` writes a companion `.udsg.json` file. When you ask an agent to *"highlight the database in red and add a Redis cache before it"*, the agent applies a 3-line RFC 6902 JSON Patch—preserving all existing layout tracks and IDs.
- **Works Across Every AI Harness:** Ships simultaneously as an **Agent Skill (`SKILL.md`)**, a **Model Context Protocol (MCP) server**, **`AGENTS.md` instructions**, and a **standalone CLI**.

---

## Architecture Pipeline

```text
  User Prompt ("Draw an OAuth2 sequence diagram")
       │
       ▼
┌──────────────────────────────────────────────────────────┐
│  AI Agent (Claude Code / OpenCode / Codex / Antigravity) │
│  Emits declarative Macro JSON or RFC 6902 JSON Patch     │
└──────────────────────────┬───────────────────────────────┘
                           │
                           ▼
┌──────────────────────────────────────────────────────────┐
│  Macro Compiler & Patch Engine (packages/compiler)       │
│  Expands domain macros into 4 atomic primitives +        │
│  2 relational operators -> saves <name>.udsg.json        │
└──────────────────────────┬───────────────────────────────┘
                           │
                           ▼
┌──────────────────────────────────────────────────────────┐
│  4-Pass Deterministic Solver (packages/solver)           │
│  1. Bottom-Up Measurement (text wrap & Contain sizing)   │
│  2. Field & Constraint Solve (Cartesian/Polar/Track/DAG) │
│  3. Boolean Geometry (Union, Intersect, Subtract)        │
│  4. Obstacle-Aware Routing & Label Collision Avoidance   │
└──────────────────────────┬───────────────────────────────┘
                           │
                           ▼
┌──────────────────────────────────────────────────────────┐
│  Token Resolver & Renderer (packages/tokens + renderer)  │
│  Applies active theme dictionary -> <name>.svg / .png    │
└──────────────────────────────────────────────────────────┘

```

### The Bedrock Model

- **4 Atomic Primitives:**
  - **`Field`**: Coordinate space (`cartesian`, `polar`, `track`, or `topological`)—can be nested inside any `Region`.
  - **`Region`**: Any closed 2D surface (`parametric` shapes, `boundary_driven` loops like Sankey ribbons, or `derived` shapes).
  - **`Path`**: Zero-thickness 1D trajectory (`linear`, `orthogonal`, `bezier`, `arc`) with ordered fallback anchors.
  - **`Glyph`**: Indivisible visual content (`text`, `vector_icon`, `raster_image`).

- **2 Relational Operators:**
  - **`BooleanGeometry`**: `union`, `intersect`, `subtract` (turns overlapping regions like Venn intersections into first-class styleable regions).
  - **`SpatialConstraints`**: `contain`, `track`, `anchor`, `interval`, `offset`, `distribute`.

---

## Quickstart & Harness Setup

### Prerequisites

- Node.js `>= 20.0.0`
- `npm install && npm run build`

### 1. Claude Code (Plugin + Skill + MCP)

Install directly as a Claude Code plugin to register both the `universal-diagram` skill and the local MCP server:

```bash
claude plugin add /path/to/udsg-diagram-system

```

### 2. OpenCode / Cursor / Antigravity (MCP + `SKILL.md`)

For **OpenCode** (`opencode.json`):

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "udsg": {
      "type": "local",
      "command": ["node", "./packages/mcp-server/dist/index.js"],
      "enabled": true
    }
  }
}
```

For **Cursor / Antigravity** (`mcp.json` / MCP settings):

```json
{
  "mcpServers": {
    "udsg": {
      "command": "node",
      "args": ["/path/to/udsg-diagram-system/packages/mcp-server/dist/index.js"]
    }
  }
}
```

Point your agent's skill directory to `skills/universal-diagram/` (or copy it into `.agents/skills/`).

### 3. OpenAI Codex / Headless Shell Agents

Codex automatically reads `AGENTS.md` at the repository root and uses the `udsg` CLI:

```bash
npm link --workspace=packages/cli

```

---

## CLI Usage

You can compile, patch, and render diagrams directly from your terminal or CI pipelines:

```bash
# 1. Compile a high-level macro into a standardized Scene Graph
udsg compile examples/auth-sequence.macro.json --out docs/auth.udsg.json

# 2. Render to SVG and PNG using a design token theme
udsg render docs/auth.udsg.json --theme blueprint-light --format svg,png

# 3. Apply a surgical JSON Patch revision and re-render
udsg patch docs/auth.udsg.json edits.patch.json --render --format svg,png

# 4. Switch themes without modifying diagram structure
udsg render docs/auth.udsg.json --theme blueprint-dark --format svg

```

---

## Built-in Design Token Themes

Themes live in `packages/tokens/themes/` and map `semanticRole` keys (`entity.primary`, `entity.accent`, `entity.status.danger`, `zone.boundary`, `connector.sync`, `connector.async`, etc.) to concrete visual primitives:

| Theme ID            | Visual Style                                                            | Best For                                         |
| ------------------- | ----------------------------------------------------------------------- | ------------------------------------------------ |
| `blueprint-light`   | Crisp neutral surfaces, high-contrast slate strokes, blue accents       | Technical docs, PRs, architecture specs          |
| `blueprint-dark`    | Deep slate canvas, luminous borders, muted surface fills                | Dark-mode documentation, presentations           |
| `monochrome-print`  | Pure black/white with distinct dash patterns and hatch fills            | Academic papers, PDF exports, grayscale printing |
| `sketch-whiteboard` | Warm off-white canvas, organic stroke weights, hand-lettered font stack | Brainstorming, RFCs, early product flows         |

---

## Repository Structure

```text
udsg-diagram-system/
├── .claude-plugin/            # Claude Code plugin manifest (plugin.json)
├── docs/                      # Canonical architecture & solver specification
├── skills/universal-diagram/  # Open Agent Skill (SKILL.md + reference catalogs + scripts)
├── packages/
│   ├── schema/                # TypeScript types & JSON Schema (Draft 2020-12)
│   ├── tokens/                # Token resolver & JSON theme dictionaries
│   ├── compiler/              # Domain Macros -> UDSG compiler & RFC 6902 patch engine
│   ├── solver/                # 4-pass deterministic layout, boolean & routing engine
│   ├── renderer/              # Deterministic SVG & PNG (Resvg) renderers + bundled OFL fonts
│   ├── mcp-server/            # MCP tools (create_diagram, patch_diagram, switch_theme, inspect_tokens)
│   └── cli/                   # Standalone `udsg` CLI binary
├── examples/                  # Reference macros, compiled .udsg.json graphs & golden SVGs/PNGs
├── opencode.json              # OpenCode local MCP server configuration
├── PLAN.md                    # Engineering roadmap & completed milestone log
└── AGENTS.md                  # Universal instructions for AI coding agents

```

---

## Development & Testing

```bash
# Type-check all packages
npm run typecheck

# Run unit tests (schema validation, token resolution, macro compiler, solver passes)
npm test

# Verify deterministic rendering against golden SVG fixtures
npm run test:golden

```

## License

MIT