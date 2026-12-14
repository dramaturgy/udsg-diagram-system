# Milestone-11 — `v1.2.1` `PATH_CROSSING` Layout Warning | status: DONE

### Delivered (`packages/solver/`, `skills/universal-diagram/`, and `packages/opencode-plugin/`)

#### 1. `PATH_CROSSING` Post-Layout Diagnostic (`packages/solver/diagnostics.ts`, `packages/solver/solver.ts`)
- Added `"PATH_CROSSING"` to the `LayoutWarningCode` union plus a deterministic `detectPathCrossings` post-layout detector alongside `WAYPOINT_STALE` / `SEGMENT_ON_BORDER` / `PATH_COLLINEAR_OVERLAP`, invoked from `detectPostLayoutWarnings` (aggregated by `solveSceneGraph` after Pass 4).
- For each pair of distinct routed `Path`s (`pathA.id < pathB.id`), flags proper interior crossings: the segment intersection must be strictly interior to both segments and must not be a shared endpoint of both paths. Fan-out connectors meeting at one node, T-junctions (a path endpoint landing on another path's interior), and collinear overlaps are intentionally excluded (`PATH_COLLINEAR_OVERLAP` owns collinear cases). Emits `createLayoutWarning("PATH_CROSSING", ..., [pathA.id, pathB.id], segmentIndices)`.

#### 2. Solver Tests (`packages/solver/__tests__/label-avoidance-diagnostics.test.ts`)
- Added a forced 2x2 orthogonal X-crossing scene asserting exactly one `PATH_CROSSING` (referencing both path IDs), a shared-node-endpoint fan-out scene asserting zero `PATH_CROSSING`, and a regression guard confirming collinear duplicates and the golden `examples/auth-sequence.udsg.json` fixture stay free of `PATH_CROSSING` (its message-to-lifeline T-junctions are not proper crossings).

#### 3. Skill Documentation, `v1.2.1` Bump & Standalone Re-bundle (`skills/universal-diagram/`, `packages/opencode-plugin/`)
- Documented `PATH_CROSSING` in `SKILL.md` (Invariant 8 warning list) and `references/udsg-spec.md` (§5 warning table), instructing agents to resolve it by swapping or reassigning `start.port` / `end.port` on the crossing connectors; bumped `SKILL.md` and every reference doc header to `v1.2.1`.
- Bumped release versions `1.2.0` → `1.2.1` across workspace manifests, `package-lock.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`); rebuilt `packages/opencode-plugin/` and ran `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
