# Milestone-7 — Distributable OpenCode Plugin (`opencode-plugin-udsg`) | status: DONE

### Delivered (`packages/opencode-plugin` — `opencode-plugin-udsg` and root `package.json`)

#### 1. Package & `esbuild` Bundler Setup (`packages/opencode-plugin/`)
- Created `packages/opencode-plugin/package.json` (`"name": "opencode-plugin-udsg"`, `"type": "module"`, `"exports": { ".": "./dist/index.js" }`, `"bin": { "udsg": "./dist/cli.js" }`, `"files": ["dist", "fonts", "skills"]`) with `@resvg/resvg-js` as its sole native runtime dependency and `esbuild` (`^0.28.2`) as a `devDependency` (preserving cross-platform `darwin-arm64` + `linux-arm64` binaries in `node_modules`).
- Wired `packages/opencode-plugin` across `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, root `package.json`, `package-lock.json`, and `node_modules/opencode-plugin-udsg`.

#### 2. Dual OpenCode V2 + V1 Plugin Entry Point (`packages/opencode-plugin/src/index.ts`)
- Implemented `packages/opencode-plugin/src/index.ts` resolving `dist/mcp-server.js`, `dist/cli.js`, `skills/`, and `fonts/` relative to `import.meta.url`.
- Supports both OpenCode V2 (`@opencode/plugin` `setup(ctx)` registering `udsg` via `ctx.mcp.transform` and `universal-diagram` via `ctx.skill.transform`) and OpenCode V1 (`@opencode-ai/plugin` `server()` / `UdsgPlugin` `config` hook injecting `mcp.udsg` and `skills.paths`).

#### 3. Standalone Bundles, Asset Copy & Root GitHub Install (`packages/opencode-plugin/build.mjs`, `package.json`)
- Implemented `packages/opencode-plugin/build.mjs` bundling `packages/mcp-server/index.ts` $\rightarrow$ `dist/mcp-server.js` and `packages/cli/udsg.ts` $\rightarrow$ `dist/cli.js` (with `#!/usr/bin/env node`, ESM `createRequire` shim, and `+x` permissions), inlining all `@udsg/*` workspace packages while keeping `@resvg/resvg-js` external, and copying `packages/renderer/fonts/` $\rightarrow$ `packages/opencode-plugin/fonts/` and `skills/universal-diagram/` $\rightarrow$ `packages/opencode-plugin/skills/universal-diagram/`.
- Exposed `"exports": { ".": "./packages/opencode-plugin/dist/index.js" }` and `"prepare"` in root `package.json` so `opencode plugin add github:<owner>/udsg-diagram-system` works directly.

#### 4. Isolation Verification (`packages/opencode-plugin/__tests__/plugin-bundle.test.ts`)
- Added Vitest suite spawning `node packages/opencode-plugin/dist/mcp-server.js` from isolated `/tmp` working directories (and verifying out-of-tree extracted `node_modules/opencode-plugin-udsg` layouts) to confirm `create_diagram` produces byte-identical golden `.udsg.json`, `.svg`, and `@resvg/resvg-js` `.png` outputs with zero reliance on monorepo source paths.
