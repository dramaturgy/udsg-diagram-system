# Milestone-6 — MCP Server & OpenCode Integration | status: DONE

**Commit:** `4b60734`

### Delivered (`packages/mcp-server` — `@udsg/mcp-server`, `opencode.json`, and `.claude-plugin/plugin.json`)

#### 1. Dependencies & Workspace Setup
- Installed `@modelcontextprotocol/sdk` (`^1.32.2`) and `zod` (`^4.6.7`) via an isolated pure-JS staging install, preserving all cross-platform `darwin-arm64` + `linux-arm64-gnu` native bindings in `node_modules` and zero `"libc"` churn in `package-lock.json`.
- Created `packages/mcp-server/package.json` (`"type": "module"`) and `packages/mcp-server/tsconfig.json`, and registered `@udsg/mcp-server` across `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, root `package.json`, and `node_modules/@udsg/mcp-server`.

#### 2. Stdio MCP Server & 4 Diagram Tools (`packages/mcp-server/index.ts`, `packages/mcp-server/tools/`)
- Implemented `createUdsgMcpServer` and `startStdioMcpServer` (`McpServer` + `StdioServerTransport`) with `#!/usr/bin/env node` shebang, symlink-safe `realpathSync` entrypoint detection, and strict `stdio` JSON-RPC hygiene (routing console stdout methods to `stderr` while keeping `DesignTokenResolver` diagnostics strictly on `stderr`).
- Implemented and registered all 4 MCP tools:
  1. **`create_diagram` (`tools/create-diagram.ts`):** Accepts `{ input, outputPath, themeId?, formats?, scale? }`, compiles Macro (`flowchart`, `sequence`) or raw atomic `UniversalDiagramSceneGraph` inputs, writes `<name>.udsg.json`, `<name>.svg`, and `<name>.png`, and returns structured artifact metadata (`structuredContent` + JSON text block) alongside a base64 `{ type: "image", data, mimeType: "image/png" }` block for immediate visual inspection.
  2. **`patch_diagram` (`tools/patch-diagram.ts`):** Accepts `{ udsgPath, patch, formats?, scale? }`, atomically applies RFC 6902 JSON Patch operations (`Ajv2020` + referential integrity verified before touching disk), re-renders `<name>.svg` and `<name>.png`, and returns updated artifact metadata + a fresh base64 `image/png` block.
  3. **`switch_theme` (`tools/switch-theme.ts`):** Accepts `{ udsgPath, themeId, persistTheme?: boolean, formats?, scale? }`, re-renders `<name>.udsg.json` under `themeId` (persisting `themeId` by default so follow-up patches retain the switched theme, or leaving `<name>.udsg.json` untouched when `persistTheme: false`), and returns updated artifact paths + a fresh base64 `image/png` block.
  4. **`inspect_tokens` (`tools/inspect-tokens.ts`):** Accepts `{ themeId? }`, returning `availableThemes`, `semanticRoles` definitions, `resolvedSemanticRoles` visual styles, and `primitives` token scales.

#### 3. OpenCode & Claude Code Harness Integration (`opencode.json`, `.claude-plugin/plugin.json`)
- Added root `opencode.json` using the direct `"mcp": { "udsg": { "type": "local", "command": ["node", "./packages/mcp-server/dist/index.js"], "enabled": true } }` contract validated against `https://opencode.ai/config.json` (`#/$defs/McpLocalConfig`).
- Added `.claude-plugin/plugin.json` registering the `universal-diagram` plugin and bundling the local stdio MCP server (`${CLAUDE_PLUGIN_ROOT}/packages/mcp-server/dist/index.js`) alongside the auto-discovered `skills/universal-diagram/SKILL.md` skill as documented in `README.md`.

#### 4. End-to-End MCP Test Suite & Verification (`packages/mcp-server/__tests__/mcp-server.test.ts`)
- Verified full `inspect_tokens` $\rightarrow$ `create_diagram` $\rightarrow$ `patch_diagram` $\rightarrow$ `switch_theme` roundtrips across both `InMemoryTransport` and spawned `StdioClientTransport` child processes (`node packages/mcp-server/dist/index.js`), confirming byte-identical PNG base64 visual blocks, atomic patch rollback on broken references, pure JSON-RPC 2.0 `stdout` framing under active `stderr` diagnostics, and schema/README parity for `opencode.json` and `.claude-plugin/plugin.json`.
- Verified `npm run build`, `npm run typecheck`, `npm test`, `npm run test:schema`, and `npm run test:golden` all pass.
