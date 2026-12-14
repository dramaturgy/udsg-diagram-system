# M24 — Session 4 Report — Clean-Room Suite Design, Harness & Rubric (`§4`)

> **Milestone:** M24 — `v1.4.0` External Usage Quality & Discoverability.
> **Session:** `S4` (`PLAN.md` §Execution Split item 4). **Versions held at `v1.3.7`** (release is `S6`).
> **Scope delivered:** shipped harness-agnostic rubric (`references/clean-room-eval.md`) + a repo-only runnable harness & `P1`–`P7` regression map + the first rubric application to the `S3` corpus (scorecard) + the gating 1:1 skill↔schema parity test + `clean-room-eval.md` registration. **Zero** engine changes, **zero** `examples/` edits, **zero** `SKILL.md`/spec/catalog/playbook/recipes/corpus edits.

---

## 1. Startup Context (read, in order)

- `AGENTS.md` — §4 guardrails + §5 verification gate, and §1 item 5 (**External-User Contract First**).
- `PLAN.md` + `docs/architecture-note.md`.
- `docs/milestone/m24-session-planning/plan.md` — Decisions #2 (observational/non-gating), #3 (ship rubric / keep harness repo-only), #4 (closed parity + open playbook), #11 (coverage-driven battery), #13 (two-window corpus validation); *Playbook Taxonomy & Coverage-Driven Battery*; *Corpus Lifecycle*; Execution Split → S4 stop conditions.
- `docs/milestone/m24-session-1/report.md` §10 (external-user-contract standard) and `docs/milestone/m24-session-3/report.md` + `visual-review/` (the corpus scored here).

## 2. Baseline & Final Gate

| Gate | S4 baseline (post-S3) | After S4 |
| :--- | :--- | :--- |
| `npm run build` | pass | pass |
| `npm run typecheck` | pass | pass |
| `npm test` | **42 files / 411 tests** | **42 files / 413 tests** |
| `npm run test:schema` | **21 tests** | **21 tests** |
| `npm run test:golden` | **12 fixtures** | **12 fixtures** |
| `git status examples/` | clean | **clean** |

All **12 goldens byte-identical**. `packages/renderer/__tests__/skill-recipes.test.ts` grew **16 → 18 tests** (+2: the parity test + the clean-room-eval doc test). `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` count unchanged (asset list extended). `npm run build` ran **before** `npm test` (bundled skill copy byte-identical, including the new doc).

## 3. Probes Run (read-only, against the frozen built `dist/`, before/while editing)

| Probe | Purpose | Result |
| :--- | :--- | :--- |
| `/tmp/opencode/m24s4-coverage.mjs` | Confirm every closed-surface member is already referenced across the shipped markdown docs before wiring the parity test | **all present** (macros 10, constraints 10, modes 4, shapes 9, markers 9, warnings 10, themes 4) |
| `/tmp/opencode/m24s4-enum.mjs` | Prototype the source-of-truth enumeration (regex over the TS/compiler/token sources) used by the gating parity test | extracted **10/10/4/9/9/10/4** exactly |
| `/tmp/opencode/m24s4-corpus-metrics.mjs` | Re-solve all 14 corpus entries; collect warnings / bend stats / explicit-dim / waypoint scans | **14/14 `warnings: []` + `.svg` byte-parity**; no `waypoints`; only `radar` carries hand-authored dims |
| `harness/run-battery.mjs --check` | Validate the staged clean-room harness end-to-end (isolated `/tmp` install → spawn server → tool surface) | **OK** — `create_diagram, inspect_tokens, patch_diagram, switch_theme` |
| `harness/run-battery.mjs --list` | Print the prioritized slice (Tier 1 + Tier 3 + anchor + scripted) | 31 probes listed |

No battery execution (per the S4 stop condition). `--check` only stages + lists tools.

## 4. Delivered

### A — `skills/universal-diagram/references/clean-room-eval.md` (NEW; SHIPPED, UNSTAMPED)

A harness-agnostic rubric + methodology for judging diagram quality and discoverability:

- **§1 what gets measured** — *artifact quality* vs *economy & discoverability*.
- **§2 scoring dimensions** — `D1` clean baseline · `D2` declarative purity · `D3` composition quality · `D4` family fidelity · `D5` iteration economy (turns-to-clean-baseline + `patch_diagram` count); each `0/1/2`; pass rule + "below bar must be recorded".
- **§3 the two-axis coverage matrix** — `F1`–`F9` (`family/*`) × `C1`–`C9` (`concern/*`) with a suite→cell grid; states blanks are **unknown, not safe**.
- **§4 the tiered suite** — Tier 1 family spine · Tier 2 mechanism/trap matrix · Tier 3 quality-bar · discoverability probes · a fixed **regression anchor**; interface = the 4 MCP tools + `SKILL.md` only.
- **§5–§7** — running an evaluation, recording results (`blind spots` → catalogue), and what a good result looks like (`references/corpus/`).

**Written as a pure external-user artifact** (`AGENTS.md` §1 item 5 / §5, mirroring `quality-playbook.md`): no release version, no repo paths, no solver symbols, no `P1`–`P7` ids, no `S*`/`M*`/process labels. **Intentionally unstamped** — it is **not** in the version-alignment test.

### B — Repo-only harness + `P1`–`P7` regression map (`docs/milestone/m24-session-4/`)

- `harness/probes.mjs` — the coverage-driven suite (Tier 1/2/3 + discoverability + the `A-P1`…`A-P7` anchor), keyed to `F·C` cells; `prioritizedSlice()` marks what `S5` runs first.
- `harness/stage.mjs` — extracts the **built** plugin bundle (`package.json`, `dist/`, `fonts/`, `skills/` + the `@resvg` binding) into an isolated `<tmp>/node_modules/opencode-plugin-udsg` layout (zero repo access at run time).
- `harness/run-battery.mjs` — `--check` (stage + tool surface), `--list`, and scripted-probe execution capturing telemetry + artifacts; **no battery run in S4**.
- `harness/verify.mjs` — in-repo re-verification: re-solve every captured `.udsg.json`, assert `warnings: []` + `.svg` byte-parity.
- `harness/README.md` — usage + isolation contract + non-gating note.
- `P1-P7-regression-map.md` — maps M23 `P1`–`P7` → anchor probes → the trap/mechanism → the `F·C` cell → surrounding battery coverage; records the carried-forward coverage notes (§4 gates never reached by the natural scenes).

### C — Corpus scorecard (`docs/milestone/m24-session-4/corpus-scorecard.md`)

The rubric's **first application** to the 14-entry `S3` corpus (Decision 13): **14/14 meet the bar, 0 below-bar**, **1 priority refinement** (`radar`, D2=1). Objective metrics (bends, explicit dims, waypoints) + the `S3` visual verdicts + a fresh priority re-check of `radar` (viewed). **`corpus v2` items recorded:** add an `F8` quantitative/set entry (coverage gap) and refine `radar` to fully declarative sizing (priority). No corpus edits (frozen, out of S4 scope). See §5.

### D — Gating 1:1 skill↔schema parity test (`packages/renderer/__tests__/skill-recipes.test.ts`)

Enumerates the closed surface **programmatically from the source of truth** — `packages/schema/udsg.types.ts` (field modes, markers, parametric shapes, constraint discriminants), `packages/solver/diagnostics.ts` (warning codes), `packages/compiler/macro-compiler.ts` (macros), `packages/tokens/theme-catalog.ts` (themes) — and asserts every member is referenced as a standalone token across the shipped skill markdown. Counts are asserted (`10/10/4/9/9/10/4`) so a silent enumeration failure cannot pass. Reading the sources directly means a new engine member fails the gate until it is documented (and a doc-only member cannot drift).

### E — `clean-room-eval.md` registration

- `skill-recipes.test.ts` — a doc-coverage test (dimensions `D1`–`D5` + economy dims + the `F1`–`F9`/`C1`–`C9` matrix + tiers + discoverability + anchor + the 4 tools + "never a silent hole") **and** an `AGENTS.md` §5 ban-list (31 banned identifiers). **Not** added to the version-alignment test (intentionally unstamped).
- `plugin-bundle.test.ts` — `references/clean-room-eval.md` added to the byte-parity asset list.

## 5. Corpus Scorecard Summary (Decision 13)

| Metric | Result |
| :--- | :--- |
| Entries meeting the bar | **14 / 14** |
| Below-bar entries | **0** |
| Priority refinement | **1** — `radar` (D2=1: hand-authored hub/vertex/axis pixel sizes) |
| `corpus v2` coverage gap | **`F8` Quantitative / set** (no entry; `F1`–`F7` spanned) |
| Secondary `corpus v2` candidate | dedicated `F9` raw-composition entry (`radar` is raw but catalogued `F7`) |
| Promotion gate (`S6`) | all 14 entries **pass** → eligible to ship |

Full table + metrics in `corpus-scorecard.md`. The single D2 note is a **scene-authoring choice**, not a solver defect (no engine finding).

## 6. Deviations (justified)

1. **The gating parity test lives in `skill-recipes.test.ts`** (alongside the other skill-doc coverage tests) rather than a new file — consistent with S1's approach and the `AGENTS.md` §4 sync checklist, which already names that file. Purely additive; no existing assertion touched.
2. **`harness/run-battery.mjs` includes a `--check` mode** that stages + spawns the server + lists tools. This is **not** a battery run (no probe is executed) and was used to prove the harness works before `S5`; the stop condition ("no battery execution") is honored.
3. **`radar` scored D2=1, not D2=2** — it is the only *authored* corpus entry and sets hub/vertex/axis sizes literally. Recorded as the **priority `corpus v2`** refinement (per the plan) rather than re-parameterized, because `references/corpus/**` is **out of S4 scope** (frozen). Consistent with "engine output is frozen; below-bar entries recorded".
4. **`F9` noted alongside `F8`** as a secondary coverage observation. The plan names `F8` explicitly; `F9` is added only as a lower-priority note (its coverage is partial via the raw `radar` scene).
5. **The shipped rubric's tiered suite is written in generic external terms** (e.g. "the mode where the spacing constraint is a silent no-op") while the repo-only `probes.mjs` uses the concrete ids — exactly the Decision 3 split (rubric ships; runnable harness + `P1`–`P7` mapping stay repo-only).

## 7. Doc-Drift Audit

- **Versions:** all 5 stamped skill docs + `SKILL.md` remain `` `v1.3.7` `` (version-header test green); `clean-room-eval.md` is **unstamped** (asserted); `UniversalDiagramSceneGraph.version` stays `"1.0.0"` on every corpus sidecar; `package.json` / workspaces / plugin / `CLI_VERSION` / `MCP_SERVER_VERSION` untouched.
- **Warning codes / macros / constraints / field modes / shapes / markers / themes:** unchanged; both hardcoded warning-code allowlists in `skill-recipes.test.ts` untouched; the new parity test now **guards** all seven surfaces against silent drift.
- **Frozen-scope files:** `SKILL.md`, `udsg-spec.md`, `macros-catalog.md`, `quality-playbook.md`, `udsg-recipes.md`, `references/recipes/*`, and `references/corpus/**` were **not** edited. `SKILL.md` §7 already points at `references/clean-room-eval.md` (added in S1) — no edit needed.
- **`examples/`:** zero edits (`git status examples/` clean); all 12 goldens byte-identical.
- **Sync-touchpoints:** only the two intended test files changed under `packages/*`; `AGENTS.md` / `docs/architecture-note.md` intentionally untouched (hoisting is `S6`).
- **Bundled skill copy:** `npm run build` ran before `npm test`; `plugin-bundle.test.ts` byte-parity green for the new doc.

### External-User-Contract check (`AGENTS.md` §1 item 5)

`references/clean-room-eval.md` is **distributed**. Verified (and asserted in the new test):

| Rule | Status |
| :--- | :--- |
| No release version (`v1.3.7` / `v1.4.0`) | ✅ none (unstamped; not in the version test) |
| No repo paths (`packages/`, `docs/`, `examples/`) | ✅ none |
| No solver symbols (`Dagre`, `wrapFreeGroup*`, `solveTopological*`, `evaluateField*`, …) | ✅ none |
| No probe ids (`P1`–`P7`) / process labels (`battery`, `stress-test`, `milestone`, `out-of-repo`, `seed`, `code-inspection`, `AGENTS.md`, `architecture-note`, `materialized`) | ✅ none |
| Interface stated as the 4 tools + `SKILL.md` only | ✅ |

The repo-only harness (`docs/milestone/m24-session-4/`) is **not** shipped (it lives under `docs/`).

## 8. Files Changed

- **+** `skills/universal-diagram/references/clean-room-eval.md` (shipped rubric; unstamped)
- **M** `packages/renderer/__tests__/skill-recipes.test.ts` (parity test + clean-room-eval doc/ban-list test)
- **M** `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (asset list)
- **+** `docs/milestone/m24-session-4/report.md`
- **+** `docs/milestone/m24-session-4/corpus-scorecard.md`
- **+** `docs/milestone/m24-session-4/P1-P7-regression-map.md`
- **+** `docs/milestone/m24-session-4/harness/{probes,stage,run-battery,verify}.mjs` + `README.md`
- **M** `PLAN.md` (session status)

## 9. Stop Conditions Honored

No battery execution (`S5`), no playbook fill from it (`S5`), no version bump (`S6`). No `SKILL.md` / `udsg-spec.md` / `macros-catalog.md` / `quality-playbook.md` / `udsg-recipes.md` / `references/recipes/*` / `references/corpus/**` edits (S1/S2/S3 scope). Zero `packages/solver|compiler|renderer`(runtime)`|mcp-server` edits; zero `examples/` golden edits. All versions stay `v1.3.7`; `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` ran before `npm test`. **Observational only — nothing wired into `npm test`.**

**Session `DONE`** — gate: 42 files / 413 tests · schema 21 · golden 12 (all byte-identical). Corpus scorecard reported separately (14/14 pass; `F8` + `radar` → `corpus v2`).
