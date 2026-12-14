# M24 — Session 5 Report — Stress-Test Battery Execution, Baseline & Playbook Fill (`§5`)

> **Milestone:** M24 — `v1.4.0` External Usage Quality & Discoverability.
> **Session:** `S5` (`PLAN.md` §Execution Split item 5). **Versions held at `v1.3.7`** (release is `S6`).
> **Scope delivered:** ran the prioritized clean-room slice against the **frozen `v1.3.7` dist** via the S4 harness; captured per-probe artifacts + verbatim session-log excerpts + `insight-v1.4.0.md`; appended `F·C`-keyed entries to `references/quality-playbook.md`; recorded unfilled cells as an explicit follow-up round; expanded the playbook-coverage test in lockstep. **Zero** engine changes, **zero** `examples/` edits, **zero** `SKILL.md`/spec/catalog/recipes/corpus edits.
> **Observational / non-gating:** the battery is reported **separately**; nothing is wired into `npm test`.

---

## 1. Startup Context (read, in order)

- `AGENTS.md` — §4 guardrails + §5 verification gate, and §1 item 5 (**External-User Contract First**).
- `PLAN.md` + `docs/architecture-note.md`.
- `docs/milestone/m24-session-planning/plan.md` — Decisions #1 (frozen `v1.3.7`), #2 (observational/non-gating), #3 (ship rubric / keep harness repo-only), #4 (closed parity + open playbook), #11 (coverage-driven battery / prioritized slice), #13 (corpus lifecycle); *Playbook Taxonomy & Coverage-Driven Battery*; Execution Split → S5 stop conditions.
- `docs/milestone/m24-session-4/report.md` + `harness/` (the S4 staging/suite/verify tooling run here) and `docs/milestone/m24-session-1/report.md` §10 (external-user-contract standard).

## 2. Baseline & Final Gate

| Gate | S5 baseline (post-S4) | After S5 |
| :--- | :--- | :--- |
| `npm run build` | pass | pass |
| `npm run typecheck` | pass | pass |
| `npm test` | **42 files / 413 tests** | **42 files / 413 tests** |
| `npm run test:schema` | **21 tests** | **21 tests** |
| `npm run test:golden` | **12 fixtures** | **12 fixtures** |
| `git status examples/` | clean | **clean** |

All **12 goldens byte-identical**. The playbook-coverage `it` in `packages/renderer/__tests__/skill-recipes.test.ts` was **expanded** (11 documented cells + 5 new-content anchors) — an existing test, so the file/test count is unchanged. `npm run build` ran **before** `npm test` (bundled skill copy byte-identical, including the edited playbook). **The battery scorecard + insight are reported separately (§6) and are non-gating.**

## 3. Probes Run (clean-room, staged plugin, external workdir, zero repo access)

`node docs/milestone/m24-session-5/harness/run-slice.mjs` — drives the S4 `prioritizedSlice()` (Tier 1 family spine + Tier 3 quality + the `A-P1`–`A-P7` anchor + the two `T2-scripted` probes) **plus** the eight authored high-value Tier-2 mechanism probes, through the bundled MCP server.

| Stage | Tooling | Result |
| :--- | :--- | :--- |
| Stage + tool surface | S4 `run-battery.mjs --check` | OK — `create_diagram, inspect_tokens, patch_diagram, switch_theme` |
| Slice execution | S5 `harness/run-slice.mjs` | **37 ran · 0 error · 2 deferred** (venn/sankey) |
| In-repo re-verify | S4 `verify.mjs` | **37 captures · 36 clean · 1 intentional** (`A-P6`); **37/37 `.svg` byte-parity** |
| Mechanism analysis | S5 `harness/analyze.mjs`, `harness/check-theme.mjs`, `harness/metrics.mjs` | confirmed the no-op/drift/rejection traps + the theming literal pitfall |

**Two S4 harness defects surfaced and worked around (recorded):**
1. The S4 scripted `T2-scripted-structure-ports` input is **malformed** — it passes a top-level `kind` and per-node nodes without the required per-node `kind`, so the `structure` macro rejects it. (Latent: S4 never executed the battery.) S5 drove a corrected equivalent; the defect is a **knowledge finding** → new playbook entry `F3·C4`.
2. The S4 `prioritizedSlice()` includes only `T2-scripted*` from Tier 2; S5 extended the run with the eight authored Tier-2 mechanism probes (the highest-value trap evidence).

## 4. Delivered

### A — Battery execution + captures (`docs/milestone/m24-session-5/stress-test-v1.4.0/`)

- `diagrams/` — **37 probes ×** `<id>.udsg.json` + `<id>.svg` + `<id>.png` + `<id>-session-log-excerpt.md` (**148 files**). Each log is a verbatim transcript of the clean-room tool calls (`create_diagram` / `patch_diagram` / `switch_theme`) plus the final telemetry and the in-repo re-verification line.
- `slice-results.json` — machine-readable per-probe telemetry (warnings, canvas, paths/bends, artifacts).
- `insight-v1.4.0.md` — the per-probe probe log + per-cell findings + disposition (M23's method).

### B — `skills/universal-diagram/references/quality-playbook.md` (SHIPPED, unstamped)

Coverage grew **7 → 11 documented `F·C` cells** (see insight §*Playbook fill*):

- **New entries:** `F1·C5` (literal override color ignores a theme change), `F1·C6` (refine with patches, not a rebuild; rejected patch is atomic), `F3·C4` (per-node `kind` required), `F8·C4` (no quantitative/set macro), `F9·C4` (container gap < 48px → `SHORT_SEGMENT`).
- **Updated entries:** `F1·C1` (`track` outside a band field — rejection vs. silent no-op nuance, correcting the S1 wording), `F1·C2` (offset-then-align collision symptom).

All new/edited text is **external-user-safe** (no version, repo path, solver symbol, probe id, or process label) and follows the `Symptom → Cause → Fix → Reference → Worked example` shape.

### C — `packages/renderer/__tests__/skill-recipes.test.ts` (lockstep, expand-only)

The playbook-coverage `it` now asserts **11 documented cells** and five new-content anchors (`does not follow a theme change`, `refine with patches, not a rebuild`, `needs a per-node \`kind\``, `no built-in macro for quantitative / set diagrams`, `connectors between tightly-packed cards warn \`SHORT_SEGMENT\``). No existing assertion removed or weakened; the `AGENTS.md` §5 ban-list is unchanged and still green.

### D — Repo-only S5 harness (`docs/milestone/m24-session-5/harness/`)

`run-slice.mjs` (the driver + authored inputs), `finalize.mjs` (fills each log's re-verification section), `analyze.mjs` / `check-theme.mjs` / `metrics.mjs` (mechanism analysis). **Not shipped.**

## 5. Deviations (justified)

1. **Manual probes were executed by the session executor** as a clean-room caller (authored declarative builds derived from each ask), not by a separate external agent. The M23 method's strength — *the artifact is the evidence, re-verified in-repo* — is preserved in full (37/37 re-solved). The free-form *economy* dimension is only partially observable; it is recorded as a follow-up-round item (§6).
2. **The slice is a superset of the S4 `prioritizedSlice()`** — the eight authored Tier-2 mechanism probes were added (the plan's "highest-value Tier 2/3"). Purely additive; the S4 suite definition was not modified.
3. **The S4 scripted `structure`-ports input defect** was **worked around** in the S5 driver (corrected input) rather than editing the S4 harness, to honor the "do not touch S4 scope" guardrail. The defect is recorded here and in the insight.
4. **Tier-1 family-spine probes are driven from canonical reference builds** (the `references/corpus/` scene graphs + the matrix/pyramid `references/recipes/` snippets), not free-form authoring. This exercises the MCP `create_diagram` scene-graph path and re-verifies byte-parity; the provenance is recorded per probe.
5. **`T1-F8-venn` and `T1-F8-sankey` were deferred** — no warning-free raw composition was authored (overlap-region / `boundary_driven` ribbon complexity). Recorded as a follow-up-round item, never a silent hole (Decision 11).
6. **No corpus edits** (`references/corpus/**` is out of S5 scope); the S4 `corpus v2` items (`F8` entry, `radar` declarative sizing) are carried forward unchanged.

## 6. Battery Scorecard (reported separately — NON-GATING)

| Metric | Result |
| :--- | :--- |
| Probes run | **37** (Tier 1 ×16 · Tier 3 ×4 · anchor ×7 · scripted ×2 · Tier 2 mechanism ×8) |
| Deferred | **2** (`T1-F8-venn`, `T1-F8-sankey`) |
| `warnings: []` captures | **36 / 37** |
| Intentional-warning captures | **1** (`A-P6` — the deliberate align→overlap trap) |
| `.svg` byte-parity (in-repo re-solve) | **37 / 37** |
| Manual `waypoints` | **0** |
| Documented `F·C` cells | **11 / 81** (was 7) |
| New playbook cells | **4** (`F1·C5`, `F1·C6`, `F8·C4`, `F9·C4`) + 1 new `F3·C4` entry |
| Engine findings | **0** (all behaviour matches the frozen contract) |
| Doc-drift findings | **1** (`F1·C1` *track* entry corrected) |

**Follow-up round (unfilled cells — explicit backlog, Decision 11):** deferred probes
(`T1-F8-venn`, `T1-F8-sankey`); discoverability probes (`D-deployment`, `D-request-flow`,
`D-org`, all `C9`); the `C5`–`C7` concerns across `F2`–`F9`; `F2·C9`, `F3·C9`, `F6·C9`,
`F7·C4`, `F8·C9`, `F9·C1/C2/C3`; plus the S4 `corpus v2` items. Full list in
`insight-v1.4.0.md` §*Follow-up round*.

## 7. Doc-Drift Audit

- **Versions:** all 5 stamped skill docs + `SKILL.md` remain `` `v1.3.7` `` (version-header test green); `quality-playbook.md` stays **unstamped** (asserted); `UniversalDiagramSceneGraph.version` stays `"1.0.0"` on every captured sidecar; `package.json` / workspaces / plugin / `CLI_VERSION` / `MCP_SERVER_VERSION` untouched.
- **Warning codes / macros / constraints / field modes / shapes / markers / themes:** unchanged; both hardcoded warning-code allowlists in `skill-recipes.test.ts` untouched; the S4 1:1 parity test still guards all seven surfaces.
- **Frozen-scope files:** `SKILL.md`, `udsg-spec.md`, `macros-catalog.md`, `udsg-recipes.md`, `references/recipes/*`, `references/corpus/**`, and `references/clean-room-eval.md` were **not** edited. The only shipped edit is `references/quality-playbook.md`.
- **`examples/`:** zero edits (`git status examples/` clean); all 12 goldens byte-identical.
- **Sync-touchpoints:** only `references/quality-playbook.md` + `packages/renderer/__tests__/skill-recipes.test.ts` changed under the shipped tree; `AGENTS.md` / `docs/architecture-note.md` intentionally untouched (hoisting is `S6`).
- **Bundled skill copy:** `npm run build` ran before `npm test`; `plugin-bundle.test.ts` byte-parity green for the edited playbook.

### External-User-Contract check (`AGENTS.md` §1 item 5)

`references/quality-playbook.md` is **distributed**. Verified (and asserted in the expanded test):

| Rule | Status |
| :--- | :--- |
| No release version (`v1.3.7` / `v1.4.0`) | ✅ none (unstamped; not in the version test) |
| No repo paths (`packages/`, `docs/`, `examples/`) | ✅ none |
| No solver symbols (`Dagre`, `wrapFreeGroup*`, `solveTopological*`, `evaluateField*`, …) | ✅ none |
| No probe ids (`P1`–`P7`) / process labels (`battery`, `stress-test`, `milestone`, `out-of-repo`, `code-inspection`, `seed`, `AGENTS.md`, `architecture-note`, `materialized`, `byte-identical`) | ✅ none |
| Entry shape preserved (`Symptom → Cause → Fix → Reference → Worked example`) | ✅ |

The repo-only harness + captures (`docs/milestone/m24-session-5/`) are **not** shipped.

## 8. Files Changed

- **M** `skills/universal-diagram/references/quality-playbook.md` (5 new entries + 2 updates; 7 → 11 cells)
- **M** `packages/renderer/__tests__/skill-recipes.test.ts` (playbook-coverage expanded)
- **+** `docs/milestone/m24-session-5/report.md`
- **+** `docs/milestone/m24-session-5/stress-test-v1.4.0/insight-v1.4.0.md` + `slice-results.json` + `diagrams/` (37 × 4 files)
- **+** `docs/milestone/m24-session-5/harness/{run-slice,finalize,analyze,check-theme,metrics}.mjs`
- **M** `PLAN.md` (session status)

## 9. Stop Conditions Honored

No version bump (`S6`). All versions stay `v1.3.7`; `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. Zero `packages/solver|compiler|renderer`(runtime)`|mcp-server` edits; zero `examples/` golden edits. No `SKILL.md` / `udsg-spec.md` / `macros-catalog.md` / `udsg-recipes.md` / `references/recipes/*` / `references/corpus/**` / `references/clean-room-eval.md` edits (S1/S2/S3/S4 scope). `npm run build` ran before `npm test`. **Observational only — nothing wired into `npm test`.**

**Session `DONE`** — gate: 42 files / 413 tests · schema 21 · golden 12 (all byte-identical). Battery reported separately: **37 run · 36 clean · 37/37 svg byte-parity · 11/81 playbook cells**.
