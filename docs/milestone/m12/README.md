# Milestone-12 — `v1.2.2` Collaborative Co-Design Workflow & Per-Turn Tool Budget | status: DONE

### Delivered (`skills/universal-diagram/` and `packages/opencode-plugin/`)

#### 1. Skill Workflow Rewrite (`skills/universal-diagram/SKILL.md`)
- Replaced the `Workflow Decision Tree` (Path A / B / C) with a **Collaborative Co-Design Workflow**: Step 0 complexity triage (Direct Build for simple or fully-specified prompts vs. Co-Design Loop) plus three stages — Stage 1 (shared element table with stable `L1` / `N1` / `E1` IDs and 1–3 focused trade-off questions), Stage 2 (render a clean baseline via `create_diagram`, silently clear `warnings[]` / avoidable `bendCount >= 2` staircases), and Stage 3 (incremental `patch_diagram` / `switch_theme` refinement until sign-off).
- Tightened Invariant 4 to a **per-turn** MCP call budget: at most 2 `patch_diagram` calls per turn normally, up to 3 per turn when resolving reported `warnings[]`.
- Clarified Invariant 3 (patch additive/local edits; re-compile global geometry changes via `create_diagram`), Invariant 8 (resolve warnings silently before presenting), and Invariant 9 (alignment/ports before resorting to `waypoints`); documented the `dx` nudge for `LABEL_ON_HAIRLINE` on vertical lanes; added a "Present Progress & Options" checklist step scoped to Stage 2 / Stage 3.
- Slimmed the `## Quick Reference: Semantic Roles & Shapes` section (~33 → ~20 lines) into a 9-row role table plus three shape/container/solver bullets, with verbose prose and full solver semantics now living only in `references/semantic-roles.md`, `references/udsg-spec.md`, and `references/udsg-recipes.md`.

#### 2. Release Version Bump (`1.2.1` → `1.2.2`) & Standalone Re-bundle
- Bumped `SKILL.md` and every reference doc header to `v1.2.2`; updated the skill guardrail assertions in `packages/renderer/__tests__/skill-recipes.test.ts` to the per-turn budget wording and bumped the version-header test; synced workspace manifests, `package-lock.json` (workspace entries only), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`).
- Rebuilt `packages/opencode-plugin/` and ran `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
