# Milestone-5 — Standalone `udsg` CLI | status: DONE

**Commit:** `4ed0974`

### Delivered (`packages/cli` — `@udsg/cli` and `skills/universal-diagram/scripts/`)

#### 1. CLI Package & Workspace Wiring (`packages/cli/`)
- Created `packages/cli/package.json` (`"type": "module"`, `"bin": { "udsg": "./dist/udsg.js" }`, `"postbuild": "chmod +x dist/udsg.js"`, depending on `@udsg/schema`, `@udsg/tokens`, `@udsg/compiler`, `@udsg/solver`, and `@udsg/renderer`), `packages/cli/tsconfig.json`, and `packages/cli/index.ts`.
- Registered `@udsg/cli` across `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, root `package.json` (`"build": "tsc -b && chmod +x packages/cli/dist/udsg.js"`), `package-lock.json` (preserving cross-platform `darwin-arm64` + `linux-arm64-gnu` native bindings with zero churn), `node_modules/@udsg/cli`, and `node_modules/.bin/udsg`.
- Preserved `#!/usr/bin/env node` on line 1 of `packages/cli/dist/udsg.js` with `+x` executable permissions and symlink-safe `realpathSync` entrypoint detection so direct `./packages/cli/dist/udsg.js`, `node packages/cli/dist/udsg.js`, `npx udsg`, and `npm link` execute natively under Node.js.

#### 2. Subcommands & Skill Script (`packages/cli/udsg.ts`, `skills/universal-diagram/scripts/validate-and-render.sh`)
- Implemented zero-dependency typed argument parsing (`--out`, `--theme`, `--format svg,png`, `--scale`, `--render`, `--no-render`, `--help`, `--version`) and all 4 subcommands:
  1. **`udsg compile <input.json>`:** Validates & compiles Macro or raw UDSG JSON, writes `<name>.udsg.json`, and by default solves & renders `<name>.svg` and `<name>.png` alongside it (unless `--no-render` is passed).
  2. **`udsg patch <target.udsg.json> <patch.json>`:** Applies atomic RFC 6902 JSON Patch operations via `applySceneGraphPatch`, updates `<name>.udsg.json`, and re-renders `<name>.svg` and `<name>.png` by default (accepting explicit `--render` or `--no-render`).
  3. **`udsg render <input.udsg.json>`:** Solves `<name>.udsg.json` under its `themeId` or `--theme <themeId>` override and writes `<name>.svg` and/or `<name>.png` without mutating the `.udsg.json` sidecar.
  4. **`udsg validate <input.json>`:** Validates Macro or `.udsg.json` inputs (`Ajv2020` + referential integrity), exiting `0` on valid inputs and `1` with actionable `stderr` diagnostics on invalid inputs.
- Added executable `skills/universal-diagram/scripts/validate-and-render.sh` wrapping `udsg validate` + `udsg compile` as referenced by `skills/universal-diagram/SKILL.md`.

#### 3. End-to-End CLI Test Suite & Verification
- Added `packages/cli/__tests__/cli.test.ts` verifying shebang & executable permissions, byte-identical golden compilation (`examples/auth-sequence.{udsg.json,svg,png}`), `--no-render` / `--format` / `--scale` / `--theme` flags, lossless RFC 6902 patching and rollback on broken references, non-mutating theme swaps, `validate` exit codes, and `validate-and-render.sh` execution.
- Verified `npm run build`, `npm run typecheck`, `npm test`, `npm run test:golden`, and live `npx udsg` smoke renders across themes.
