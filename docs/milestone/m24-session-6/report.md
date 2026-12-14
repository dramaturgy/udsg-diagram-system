# M24 — Session 6 Report — `v1.4.0` Release, Docs Hoist & Milestone Collapse (`§6`)

> **Milestone:** M24 — `v1.4.0` External Usage Quality & Discoverability.
> **Session:** `S6` (`PLAN.md` §Execution Split item 6). **Ships `v1.4.0`** (final session).
> **Scope delivered:** version bump `1.3.7` → `1.4.0` across every `AGENTS.md` §4 touchpoint + the 5 stamped skill-doc headers; plugin re-bundle; `docs/architecture-note.md` §9 (external-user contract & shipped knowledge surface) + `AGENTS.md` §2/§4 hoist; S2/S4/S5 reconciliation (F1–F3, F5, harness fixes, Acceptance wording); M24 collapsed into the Completed Milestone Index. **Zero** engine changes, **zero** `examples/` edits.

---

## 1. Startup Context (read, in order)

- `AGENTS.md` — §3.5 (Milestone Completion Bookkeeping), §4 (release version bump + cross-cutting sync checklists), §5 (verification gate), §1 item 5 (**External-User Contract First**).
- `PLAN.md` + `docs/architecture-note.md`.
- `docs/milestone/m24-session-planning/plan.md` — Confirmed Decisions #9 (release target), #13 (corpus lifecycle), the *Corpus Lifecycle* section, and the S6 stop conditions.
- `docs/milestone/m24-session-{1..5}/report.md` + session-3 `corpus/` (visual-review), session-4 `corpus-scorecard.md`, session-5 `stress-test-v1.4.0/insight-v1.4.0.md`.

## 2. Baseline & Final Gate

| Gate | S6 baseline (post-S5) | After S6 (`v1.4.0`) |
| :--- | :--- | :--- |
| `npm run build` | pass | pass |
| `npm run typecheck` | pass | pass |
| `npm test` | **42 files / 413 tests** | **42 files / 413 tests** |
| `npm run test:schema` | **21 tests** | **21 tests** |
| `npm run test:golden` | **12 fixtures** | **12 fixtures** |
| `git status examples/` | clean | **clean** |

All **12 goldens byte-identical** (`git status examples/` empty). The S6 test changes are **in-place assertion updates** (version-header test name + assertion; two reference-map assertions), so the file/test counts are unchanged. `npm run build` ran **before** `npm test` (bundled skill copy byte-identical at `v1.4.0`; plugin-bundle byte-parity green).

## 3. Delivered

### A — Version bump `1.3.7` → `1.4.0` (`AGENTS.md` §4 touchpoints)

Every release touchpoint is synced together; `UniversalDiagramSceneGraph.version` stays `"1.0.0"`.

| Touchpoint | Change |
| :--- | :--- |
| Root `package.json` | `"version": "1.4.0"` |
| `package-lock.json` | **workspace entries only** — root (`:3`), `""` (`:9`), and the 8 `packages/*` entries (`:3231`, `:3246`, `:3254`, `:3268`, `:3285`, `:3296`, `:3301`, `:3312`). **Zero** dependency / `"libc"` / OS churn (verified: the only other `1.4.0` tokens are pre-existing dependency versions `expect-type`/`once`/`tinyexec`, untouched). |
| 8 × `packages/*/package.json` | `cli`, `compiler`, `mcp-server`, `opencode-plugin`, `renderer`, `schema`, `solver`, `tokens` → `1.4.0` |
| `.claude-plugin/plugin.json` | `1.4.0` |
| `packages/cli/udsg.ts` | `CLI_VERSION = "1.4.0"` |
| `packages/mcp-server/index.ts` | `MCP_SERVER_VERSION = "1.4.0"` |
| `packages/renderer/__tests__/skill-recipes.test.ts` | version-header test name + `` expect(doc).toContain("`v1.4.0`") `` (the 5 stamped docs) |
| `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` | `pluginPkg.version` assertion + the CLI `--version` assertion → `1.4.0` |
| 5 stamped skill docs | `SKILL.md`, `references/{udsg-spec,macros-catalog,udsg-recipes,semantic-roles}.md` headers → `` `v1.4.0` `` |

**Never stamped (verified untouched):** `references/quality-playbook.md`, `references/clean-room-eval.md`, `references/recipes/*.md`, `references/corpus/**` (incl. its `README.md`). The version-header test enumerates exactly the 5 stamped docs; the playbook/rubric carry a dedicated ban-list test that forbids any `v…` token.

### B — Plugin re-bundle

`npm run build` (`tsc -b` + `build.mjs`) re-produced `packages/opencode-plugin/dist/{index,mcp-server,cli}.js` and mirrored the updated skill tree (`skills/universal-diagram/**`) at `v1.4.0`. `plugin-bundle.test.ts` (byte-parity of the bundled copies + the CLI `--version` check + the out-of-tree MCP workflow) is green.

### C — Docs hoist (`AGENTS.md` §3.5)

- **`docs/architecture-note.md` → new §9 *External-User Contract & Shipped Knowledge Surface*.** Records the enduring external contract: the shipped surface is only `packages/opencode-plugin/`; the shipped knowledge artifacts (`SKILL.md` + 4 versioned references; unstamped `quality-playbook.md`, `clean-room-eval.md`, `corpus/`, `recipes/*`); the **stamping rule** (5 stamped / the rest intentionally unstamped); the **gating 1:1 skill↔schema parity guard** (10 macros / 10 constraints / 4 field modes / 9 shapes / 9 markers / 10 warning codes / 4 themes, deliberately surface-coupled); and the engine-change obligations (behavioral/constraint sync, corpus/eval **re-baseline** on any solver/routing/diagnostic change, external-path test coverage).
- **`AGENTS.md` §2 repository map** — the `skills/universal-diagram/` listing now names the stamped docs, the unstamped `quality-playbook.md` / `clean-room-eval.md`, `references/corpus/`, and `references/recipes/*` (pointing at `architecture-note.md` §9).
- **`AGENTS.md` §4 sync checklists** — macro/behavioral sync now points at `references/recipes/*`; a new **Skill External-Contract Surface** bullet records the parity-test coupling and the stamped/unstamped split; the Release Version Bump item-5 wording now names the 5 stamped docs and the never-stamp set.

### D — Reconciliation (S2 drift F1–F3/F5, S4/S5 follow-ups)

| Item | Disposition |
| :--- | :--- |
| **F1 — §2 record reconciled** | **Verified.** `PLAN.md` §2 recorded S2 `DONE` at `408` tests (commits `1c83f86` + `5076883`); the split files + index are present (`references/recipes/` = 17 files, `udsg-recipes.md` = stamped index). No change needed beyond this confirmation. |
| **F2 — recipes now live in `references/recipes/*`** | **Noted in `m24-session-planning/plan.md`** (S2 item): the recipes were delivered split (one file per recipe) with `udsg-recipes.md` as the stamped index; the note supersedes the item's "in `references/udsg-recipes.md`" phrasing. |
| **F3 — `SKILL.md` §7 Reference Map** | Fixed: `references/udsg-recipes.md` is now described as the **index** of copy-ready recipes, and a new `references/recipes/` line follows it. The guardrails-test reference-map assertions were updated **in lockstep** (present + ordered after the index). |
| **F5 — stamp only the 5 stamped docs** | Honored (see §3.A). |
| **Corpus promotion gate (Decision 13)** | **All 14 entries promoted** — see §4 (cited from `corpus-scorecard.md`). |
| **S4 note — 1:1 parity test is M25-coupled** | Recorded in `architecture-note.md` §9: the parity check is deliberately coupled to the schema surface, so a future surface addition updates the shipped docs **and** the counts together. |
| **S5 follow-up — fix the repo-only S4 harness `probes.mjs`** | Fixed the malformed `T2-scripted-structure-ports` input: the top-level `kind` was removed and each node now carries `kind: "component"` (matching the `structure` macro contract), with the stale workaround comment in `m24-session-5/harness/run-slice.mjs` updated. |
| **S5 follow-up — widen `prioritizedSlice()`** | Widened to include the full **Tier 2** mechanism/trap matrix (the authored manual mechanism probes are the highest-value trap evidence), not only `T2-scripted*`. Idempotent with the S5 driver's own union, so the S5 captures are unaffected. |
| **S5 follow-up — Acceptance-(a) wording** | Scoped in both `PLAN.md`'s milestone block (now collapsed) and `m24-session-planning/plan.md`: the captures are **mechanism-verified + artifact-reproducible** against the frozen dist; a *blind* external-agent reproduction run remains a follow-up. |

### E — Milestone collapse

`PLAN.md`'s **Current Baseline** now reads `v1.4.0` (commit `1c1801a`) with the `v1.4.0` gate counts; the whole Milestone-24 block was collapsed into a single **M24 row** in the **Completed Milestone Index** linking `m24-session-planning/` + all six session folders. `m24-session-planning/plan.md` is marked `status: DONE` with the per-session commits.

## 4. Corpus Promotion Gate (Decision 13)

Per `docs/milestone/m24-session-4/corpus-scorecard.md` §*Promotion gate* / *Disposition summary*, **every shipped `references/corpus/` entry carries a recorded `S4` rubric pass** — the scorecard's per-entry **Verdict** column is **✅ pass** for all 14 entries (`flowchart`, `swimlane`, `auth-sequence`, `sequence-fragments`, `class-model`, `component-model`, `uml-usecase`, `uml-activity`, `uml-state`, `uml-communication`, `uml-timing`, `org-chart`, `ring`, `radar`), with **0 below-bar entries**. (This cites the scorecard column directly rather than restating the scores.)

Two `corpus v2` follow-up items were **carried forward, not promoted as complete**:
1. **`F8` Quantitative / set** — no corpus entry (an additive `corpus v2` item).
2. **`radar` declarative sizing** — D2 = 1 (the only hand-authored entry; the priority refinement).

Both are recorded in the scorecard and the session-5 insight; neither is a silent hole.

## 5. Deviations (justified)

1. **Two-commit bookkeeping.** The release commit (`1c1801a`) carries the version bump + hoist + collapse + this report; a follow-up `docs(PLAN)` commit (matching the M23/M24 convention) records the release commit hash against the baseline/index/session records. No semantic content differs between the two.
2. **`m24-session-5/harness/run-slice.mjs` touched.** The S6 instruction to fix the S4 harness edge would leave its in-file workaround comment stale; the comment was re-worded to point at the now-fixed `probes.mjs` input (comment-only; no capture changes).
3. **`plan.md` Session Records backfilled.** The per-session commits previously lived in the (now collapsed) `PLAN.md` block; they were preserved in `m24-session-planning/plan.md` §*Session Records* so no history is lost by the collapse.
4. **Ban-list `v1.3.7` entries retained.** The playbook/rubric ban-lists still forbid the pre-release token as well as `v1.4.0` (both already present) — the ban-list is not a "version-header assertion", so it was left as-is.

## 6. Doc-Drift Audit

- **Versions:** all release touchpoints at `1.4.0`; the 5 stamped skill docs at `` `v1.4.0` ``; `UniversalDiagramSceneGraph.version` = `"1.0.0"` (unchanged); unstamped docs verified free of any `v…` token.
- **Warning codes / macros / constraints / field modes / shapes / markers / themes:** unchanged; both hardcoded warning-code allowlists intact; the S4 1:1 parity test still guards all seven surfaces.
- **Engine scope:** zero `packages/{solver,compiler,renderer,mcp-server}` runtime edits; zero `examples/` edits (`git status examples/` clean; all 12 goldens byte-identical, 12/12 re-verified).
- **Bundled skill copy:** `npm run build` ran before `npm test`; `plugin-bundle.test.ts` byte-parity green for the updated tree.
- **Sync-touchpoints:** `AGENTS.md` / `docs/architecture-note.md` hoisted (this is the milestone-close session); `PLAN.md` collapsed.

## 7. Files Changed

- **M** `package.json`, `package-lock.json`, `.claude-plugin/plugin.json`, all 8 `packages/*/package.json`
- **M** `packages/cli/udsg.ts`, `packages/mcp-server/index.ts`
- **M** `packages/renderer/__tests__/skill-recipes.test.ts` (version assertions + reference-map assertions)
- **M** `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (version assertions)
- **M** `skills/universal-diagram/SKILL.md` (header + §7 Reference Map), `references/{udsg-spec,macros-catalog,udsg-recipes,semantic-roles}.md` (headers)
- **M** `docs/architecture-note.md` (§9), `AGENTS.md` (§2 + §4)
- **M** `docs/milestone/m24-session-planning/plan.md` (F2 note + Acceptance-(a) scope + `status: DONE` + Session Records)
- **M** `docs/milestone/m24-session-4/harness/probes.mjs` (structure-ports fix + widened slice)
- **M** `docs/milestone/m24-session-5/harness/run-slice.mjs` (stale comment)
- **M** `PLAN.md` (Current Baseline + M24 row + collapse)
- **+** `docs/milestone/m24-session-6/report.md`
- **build artifacts (gitignored):** `packages/opencode-plugin/dist/**`, `skills/` mirror, `packages/*/dist/**`

## 8. Stop Conditions Honored

Release session only: no solver/compiler/renderer/mcp-server behavior edits, no `examples/` golden edits, no new skill content beyond the §7 index note. `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` ran before `npm test`.

## 9. Commit

- **Release:** `1c1801a` — `chore(release): M24 §6 — v1.4.0 release, docs hoist & milestone collapse`
- **Bookkeeping (this commit):** `docs(PLAN): mark M24 §6 + Milestone-24 DONE — commit 1c1801a` — records the release hash in `PLAN.md`, `m24-session-planning/plan.md`, and this report.

**Session `DONE`** — gate: **42 files / 413 tests** · schema **21** · golden **12** (all byte-identical; `examples/` clean). M24 `DONE`; `v1.4.0` shipped.
