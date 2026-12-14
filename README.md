# Universal Diagram Scene Graph (UDSG)

**A deterministic, token-driven diagramming engine and cross-harness AI Agent Skill.**

LLMs are great at understanding system structure and relationships, but notoriously bad at spatial math—calculating `(x, y)` coordinates, avoiding overlapping lines, and maintaining visual consistency across edits.

**UDSG solves this by decoupling semantic intent from geometry.** Instead of asking an AI to write raw SVG or fragile diagram syntax, the agent emits high-level **Macros** or **atomic scene primitives**. A deterministic **4-pass constraint solver** and **Design Token resolver** then compile, lay out, route, and theme the diagram—saving a stateful `.udsg.json` sidecar file so future revisions happen via surgical JSON Patches rather than full redraws.

---

## Why UDSG?

- **Truly Universal Bedrock:** Built on **4 mathematical primitives** (`Field`, `Region`, `Path`, `Glyph`) and **2 relational operators** (`BooleanGeometry`, `SpatialConstraints`). The exact same engine renders flowcharts, swimlanes, UML sequence diagrams, hierarchical statecharts, Venn intersections, Sankey ribbons, and radar charts without special-case hacks.
- **Design System Consistency:** Every node, connector, and zone binds to a `semanticRole` (e.g., `entity.primary`, `connector.async`, `zone.boundary`). Swap themes (`blueprint-light`, `blueprint-dark`, `monochrome-print`, `sketch-whiteboard`) instantly without touching diagram structure.
- **Lossless Iterative Edits:** Every rendered `.svg` or `.png` writes a companion `.udsg.json` file. When you ask an agent to *"highlight the database in red and add a Redis cache before it"*, the agent applies a 3-line RFC 6902 JSON Patch—preserving all existing layout tracks and IDs.
- **Works Across Every AI Harness:** Ships simultaneously as **OpenCode & Claude Code plugins**, an **Agent Skill (`SKILL.md`)**, a **Model Context Protocol (MCP) server**, **`AGENTS.md` instructions**, and a **standalone CLI**.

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
  - **`SpatialConstraints`**: `contain`, `track`, `anchor`, `interval`, `offset`, `distribute`, `align`, `hierarchy`, `mount`, `enclose`.

---

## Quickstart & Harness Setup

### Prerequisites

- **Node.js `>= 20.0.0`** (required at runtime for the stdio MCP server and `@resvg/resvg-js` PNG rasterizer)
- When installing from a local clone: run `npm install && npm run build` once first

### 1. OpenCode (Plugin + Skill + MCP)

`packages/opencode-plugin` (`opencode-plugin-udsg`) is a self-contained OpenCode plugin that bundles the `udsg` stdio MCP server, standalone CLI, OFL static fonts, and the `universal-diagram` skill—requiring zero manual MCP or skill path wiring in target repositories.

#### Option A: Install Globally via OpenCode CLI (Any External Project)

```bash
# Install directly from GitHub:
opencode plugin add github:dramaturgy/udsg-diagram-system

# Or target the plugin workspace subdirectory on a branch:
opencode plugin add 'github:dramaturgy/udsg-diagram-system#master::path:packages/opencode-plugin'

# Or from npm (if published):
opencode plugin add opencode-plugin-udsg
```

Once installed, OpenCode automatically registers:
- **MCP Server (`udsg`):** `create_diagram`, `patch_diagram`, `switch_theme`, and `inspect_tokens`
- **Agent Skill (`universal-diagram`):** `SKILL.md`, reference catalogs (`macros-catalog.md`, `semantic-roles.md`, `udsg-spec.md`, `udsg-recipes.md`), and `validate-and-render.sh`

#### Option B: Configure Per-Project (`opencode.json` / `opencode.jsonc`)

To scope the plugin to a single repository—or point at a local built checkout (`/path/to/udsg-diagram-system` after running `npm install && npm run build`)—add it to `plugins`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    // Published package or local built plugin directory:
    "/path/to/udsg-diagram-system/packages/opencode-plugin"
  ]
}
```

#### Option C: Direct Local MCP Config (Inside This Monorepo)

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

### 2. Claude Code (Plugin + Skill + MCP)

Install directly as a Claude Code plugin to register both the `universal-diagram` skill and the local MCP server:

```bash
claude plugin add /path/to/udsg-diagram-system
```

### 3. Cursor / Antigravity (MCP + `SKILL.md`)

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

### 4. OpenAI Codex / Headless Shell Agents

Codex automatically reads `AGENTS.md` at the repository root and uses the `udsg` CLI:

```bash
npm link --workspace=packages/cli
```

---

## CLI Usage

You can compile, patch, and render diagrams directly from your terminal or CI pipelines:

```bash
# 1. Compile a high-level macro into a standardized Scene Graph (and render SVG + PNG by default)
udsg compile examples/auth-sequence.macro.json --out docs/auth.udsg.json

# 2. Re-render an existing Scene Graph to SVG and PNG using a design token theme
udsg render docs/auth.udsg.json --theme blueprint-light --format svg,png

# 3. Apply a surgical JSON Patch revision and re-render
udsg patch docs/auth.udsg.json edits.patch.json --render --format svg,png

# 4. Switch themes without modifying diagram structure
udsg render docs/auth.udsg.json --theme blueprint-dark --format svg

# 5. Validate a Macro or .udsg.json file against Draft 2020-12 schema & referential integrity
udsg validate docs/auth.udsg.json
```

---

## Built-in Design Token Themes

Themes live in `packages/tokens/themes/` and map `semanticRole` keys (`entity.primary`, `entity.accent`, `entity.status.danger`, `zone.boundary`, `connector.sync`, `connector.async`, etc.) to concrete visual primitives:

| Theme ID            | Visual Style                                                            | Best For                                         |
| ------------------- | ----------------------------------------------------------------------- | ------------------------------------------------ |
| `blueprint-light`   | Crisp neutral surfaces, high-contrast slate strokes, blue accents       | Technical docs, PRs, architecture specs          |
| `blueprint-dark`    | Deep slate canvas, luminous borders, muted surface fills                | Dark-mode documentation, presentations           |
| `monochrome-print`  | Pure white/black ink-saving grayscale with distinct weights and dashes  | Academic papers, PDF exports, grayscale printing |
| `sketch-whiteboard` | Warm `#FAF7F0` paper canvas, organic stroke weights, `Geist` typography | Brainstorming, RFCs, early product flows         |

---

## Repository Structure

```text
udsg-diagram-system/
├── .claude-plugin/            # Claude Code plugin manifest (plugin.json)
├── docs/                      # Canonical architecture spec & per-milestone session archives (`docs/milestone/`)
├── skills/universal-diagram/  # Open Agent Skill (SKILL.md + reference catalogs + scripts)
├── packages/
│   ├── schema/                # TypeScript types & JSON Schema (Draft 2020-12)
│   ├── tokens/                # Token resolver & JSON theme dictionaries
│   ├── compiler/              # Domain Macros -> UDSG compiler & RFC 6902 patch engine
│   ├── solver/                # 4-pass deterministic layout, boolean & routing engine
│   ├── renderer/              # Deterministic SVG & PNG (Resvg) renderers + bundled OFL fonts
│   ├── mcp-server/            # MCP tools (create_diagram, patch_diagram, switch_theme, inspect_tokens)
│   ├── opencode-plugin/       # Distributable `opencode-plugin-udsg` bundle (MCP + CLI + fonts + skill)
│   └── cli/                   # Standalone `udsg` CLI binary
├── examples/                  # Reference macros, compiled .udsg.json graphs & golden SVGs/PNGs
├── opencode.json              # OpenCode local MCP server configuration
├── PLAN.md                    # Engineering roadmap, active milestone splits & completed index
└── AGENTS.md                  # Universal instructions for AI coding agents

```

---

## Development & Testing

```bash
# Build all workspace packages & OpenCode plugin bundle
npm run build

# Type-check all packages & test suites
npm run typecheck

# Run full Vitest suite (schema, tokens, compiler, solver, renderer, CLI, MCP, OpenCode plugin)
npm test

# Validate Draft 2020-12 JSON Schema parity
npm run test:schema

# Verify deterministic rendering against golden SVG & PNG fixtures
npm run test:golden
```

## License

MIT