# M24 — Session 2 Report — Transferable Recipe Rationales (`§2`)

> **Milestone:** M24 — `v1.4.0` External Usage Quality & Discoverability.
> **Session:** `S2` (`PLAN.md` §Execution Split item 2). **Versions held at `v1.3.7`** (release is `S6`).
> **Scope delivered:** a transferable *why* on all 17 recipes + one gating rationale-present assertion. **Zero** engine changes, **zero** recipe-literal (JSON block) changes. **Additional Scope (follow-up, user-directed):** the 17 recipes are split into per-recipe files under `references/recipes/` with `references/udsg-recipes.md` as a stamped index — see §9.

---

## 1. Startup Context (read, in order)

- `AGENTS.md` — §4 guardrails + §5 verification gate, and §1 item 5 (**External-User Contract First**: shipped docs carry no repo paths, solver symbols, probe ids, or milestone/process labels).
- `PLAN.md` + `docs/architecture-note.md`.
- `docs/milestone/m24-session-planning/plan.md` in full — Confirmed Decisions #2 (observational/non-gating), #8 (all 17 recipes), #9 (versions stay `v1.3.7`), and the S2 stop conditions.
- `docs/milestone/m24-session-1/report.md` — §5 (deviations) and §10 (the External-User-Contract pass) as the wording standard.
- `docs/milestone/m23-session-5/stress-test-v1.3.7/insight-v1.3.7.md` (`P1`–`P7`) for the transferable-why substance.

## 2. Baseline & Final Gate

| Gate | S2 baseline (post-S1) | After S2 |
| :--- | :--- | :--- |
| `npm run build` | pass | pass |
| `npm run typecheck` | pass | pass |
| `npm test` | **42 files / 406 tests** | **42 files / 408 tests** |
| `npm run test:schema` | **21 tests** | **21 tests** |
| `npm run test:golden` | **12 fixtures** | **12 fixtures** |
| `git status examples/` | clean | **clean** |

All **12 goldens byte-identical**. `packages/renderer/__tests__/skill-recipes.test.ts` grew **12 → 14 tests** (+1 rationale-present from the rationale pass; +1 index/byte-parity from the Additional Scope split, §9). `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` count is unchanged — its `references/udsg-recipes.md` byte-parity assertion is extended by the split; `npm run build` ran **before** `npm test`.

## 3. Probes Run

None. This is a pure documentation + one gating-assertion session; no layout/routing/macro behavior is touched, so no read-only solver probe was required (`AGENTS.md` §3.3 scope). The de-facto "probe" was structural verification against the source of truth (read-only greps):

| Check | Result |
| :--- | :--- |
| `^## ` recipe headings | **17** |
| ` ```json ` fenced blocks | **19** (unchanged; each still solves `warnings: []`) |
| Pre-existing internal tokens in `udsg-recipes.md` | `MountConstraint` **only** in the Recipe-8 heading (now renamed); `Pass 1` / `Pass 4` remain in pre-existing prose (out of scope — not part of an edited block) |
| `**Why:**` marker count after edit | **17** |
| Banned-token scan of the *new* prose (solver symbols / repo paths / probe ids / process labels / versions) | **0** hits (only pre-existing matches: the `v1.3.7` doc header required by the version-alignment test, and the generic word "milestone" in a pre-existing line) |

## 4. Delivered

### A — `skills/universal-diagram/references/udsg-recipes.md` (17 rationales)

Added exactly one bold **`**Why:**`** line to every recipe `##` section (**17 total**), each stating the *governing rule / the failure the literals avoid* — not a restatement of the literals. Placement is consistent (immediately after each `## N.` heading, before the recipe's descriptive paragraph). The 19 ```` ```json ```` blocks are **byte-for-byte untouched** (verified: `git diff` touches no fence).

| # | Recipe | Transferable why (one-line gist) |
| :--- | :--- | :--- |
| 1 | Polar Rings / radial mindmaps | Cyclic = angular distribution on a radial axis; same-radius stages share one circle, so port-less connectors route *along* it (arrow rides the tangent, not the chord). |
| 2 | Flush `track` swimlanes & matrices | A matrix is a 2-axis `track` field; `zone.lane` marks bands as one grouped surface, so the inter-card gap is dropped between boundary bands. |
| 3 | Pyramids & trapezoid tiers | A taper expressed as a ratio + one centering axis keeps the two slopes collinear — the silhouette is described, not drawn. |
| 4 | Nested `contain` containers | Container size is derived (solved innermost-first); a title is a *reserved header band*, never a child, so it cannot overlap content. |
| 5 | Declarative center alignment | Align is single-axis and does not separate co-linear members → ordering (`distribute`/`offset`) first, align second = "place below and center"; `entityIds[0]` is the anchor. |
| 6 | `tree` hierarchies | Recursive parent-over-subtree centering (keeps the middle-child connector straight); fan-outs share one trunk + crossbar. |
| 7 | Compartment boxes | One opaque region + divider paths sharing the box's own faces → straight chords; stacked sub-regions would run a divider along a sibling border (flagged). |
| 8 | Border-mounted ports (`mount`) | A border-straddling port is neither inside nor outside, so it needs an explicit straddle: reserves the inward footprint *and* keeps it a routing target; the declared straddle is why host↔port overlap is exempt while an unrelated-card overlap still warns. |
| 9 | Padded `zone.frame` overlays | The frame is `derived` from its contents, so padding must push the edge past the frame's own stroke or the border is drawn on top of content. |
| 10 | UML combined fragments | A fragment is a *time range* bound to its messages (hence contiguous lifelines); a `ref` is a timeline slot, not a range, so it never contains messages. |
| 11 | `structure` classifiers | Classifiers are box hierarchies; the relationship *kind* owns the marker grammar (hollow triangle / filled diamond) — semantics, not hand-drawn markers. |
| 12 | `usecase` | Defined by its system boundary: use cases inside, actors outside (which is what ranks a side); an empty boundary is rejected. |
| 13 | `activity` | Control flow over a graph; unset bar ports let the router spread the fan-out, while a *locked* port is honored over the router's own fewer-bends preference. |
| 14 | `state` machines | Hierarchy is the point: a composite is a nested diagram behind a header, and transitions resolve to the nearest shared parent. |
| 15 | `communication` | A graph, not a timeline — order lives in the sequence numbers, so one unordered pair = one link (request/reply collapse to a single link). |
| 16 | `timing` | A state-over-time grid: tracks lay out ticks, flush level bands *are* the y-axis (grouped surface, not spaced cards). |
| 17 | Interaction overviews | An activity whose actions are references; reusing the activity vocabulary is deliberate (the framework is control flow). |

### B — `packages/renderer/__tests__/skill-recipes.test.ts` (+1 gating assertion)

Added one lightweight, test-anchored regression guard (new `it`, one expectation):

```ts
const whyMarkers = (recipesMd.match(/\*\*Why:\*\*/g) ?? []).length;
expect(whyMarkers).toBe(17);
```

**All existing recipe assertions are intact** (nothing deleted or weakened); the existing 19-block solve-all loop still runs unchanged and still asserts `solved.warnings === []` per block.

### C — Soft constraint: Recipe-8 internal token removed

Renamed the Recipe-8 heading `… & Tabs (\`MountConstraint\`)` → `… & Tabs (\`mount\`)` — the user-facing constraint name. The pre-existing `recipesMd).toContain('"type": "mount"')` assertion (and the `toContain("mount")` doc-coverage loop) still pass; `udsg-spec.md` / `macros-catalog.md` were **not** swept (out of S2 scope).

## 5. Deviations (justified)

1. **Exactly-one-marker placement right after each `## N.` heading.** The plan only required a rationale per recipe; the heading-adjacent position was chosen so the marker count is unambiguously one-per-`##`-section (stable under any future edit to the recipe's descriptive paragraph) and so Recipe 1's two sub-blocks (1A ring + 1B raw-polar fallback) still yield exactly one marker for that recipe — matching the plan's "all 17 recipes" count. No new fenced block was added, so no new solve surface was introduced.
2. **Recipe-8 heading rename treated as in-scope for S2.** The plan's soft constraint explicitly authorized it; it is a one-line, user-facing token change confined to `udsg-recipes.md` (S2's file), with the pinned assertions re-verified green. No `udsg-spec.md` / `macros-catalog.md` sweep was performed (deferred, as instructed).

No other deviations. Nothing was cut for time.

## 6. Doc-Drift Audit

- **Versions:** all skill docs + `SKILL.md` remain `` `v1.3.7` `` (version-header test green); `UniversalDiagramSceneGraph.version` untouched at `"1.0.0"`; `package.json` / workspaces / plugin / `CLI_VERSION` / `MCP_SERVER_VERSION` untouched.
- **Warning codes:** none added/removed; both hardcoded allowlists in `skill-recipes.test.ts` untouched; `SKILL.md` / `udsg-spec.md` catalogues untouched.
- **Macros / constraints / field modes / shapes / markers / themes:** unchanged — the rationales reference only already-documented public concepts.
- **Recipe literals:** all 19 ```` ```json ```` blocks are unmodified (diff touches no fence); the per-block `warnings: []` assertion is unchanged and green.
- **`examples/`:** zero edits (`git status examples/` clean); all 12 goldens byte-identical.
- **Sync-touchpoints:** only the two intended files changed; `AGENTS.md` / `docs/architecture-note.md` intentionally untouched (hoisting is `S6`).
- **Bundled skill copy:** `npm run build` ran before `npm test`; `plugin-bundle.test.ts` `references/udsg-recipes.md` byte-parity green.

### External-User-Contract check (`AGENTS.md` §1 item 5)

`references/udsg-recipes.md` is a **distributed** skill reference — an out-of-repo user sees only `skills/universal-diagram/` + the MCP tools. The new prose was written to that standard:

| Rule | Status |
| :--- | :--- |
| No solver symbols (`Dagre`, `wrapFreeGroupContainers`, `solveTopologicalField`, `evaluateField*`) | ✅ none in new prose (phrasing uses "the router" / "the layout") |
| No repo paths (`packages/`, `docs/`, `examples/`) | ✅ none |
| No probe ids (`P1`–`P7`) | ✅ none |
| No process/schedule labels (`S3`/`S5`/`M25`/battery/"follow-up round") | ✅ none |
| No release-version change / new version text | ✅ none (header stays `v1.3.7`) |
| No new internal token | ✅ removed one (`MountConstraint` heading → `mount`) |

## 7. Files Changed

- **M** `skills/universal-diagram/references/udsg-recipes.md` (+17 `**Why:**` rationales; Recipe-8 heading token; +36/−1 lines)
- **M** `packages/renderer/__tests__/skill-recipes.test.ts` (+1 rationale-present test)
- **+** `docs/milestone/m24-session-2/report.md`
- **M** `PLAN.md` (session status — follow-up bookkeeping commit)

## 8. Stop Conditions Honored

No `udsg-spec.md` / `quality-playbook.md` / `SKILL.md` edits (S1 scope) — `macros-catalog.md` receives a single cross-reference line in the Additional Scope (§9); no corpus shipped (S3); no eval suite designed (S4); no battery run (S5); no version bump (S6). Zero `packages/solver|compiler|renderer`(runtime)`|mcp-server` behavior edits; zero `examples/` golden edits. All versions stay `v1.3.7`; `UniversalDiagramSceneGraph.version` stays `"1.0.0"`.

---

## 9. Additional Scope — Per-Recipe File Split & Stamped Index (follow-up, user-directed)

**Origin (user-directed, same session).** After the rationale pass landed, the user asked to push further toward on-demand ("lazy") loading and to make the recipe set **growable over time**. Decisions taken: (1) one file per recipe for max lazy-load; (2) **no** `## N.` numbering in recipe headings, with the 17 one-line "why" gists surfaced in the index; (3) the split files are **unstamped** (only the index is version-stamped); (4) land it inside this S2 session and report it as `Additional Scope`; **`PLAN.md` left untouched**.

### 9.1 Delivered

| Item | Change |
| :--- | :--- |
| `references/recipes/` (**NEW**, 17 files) | each recipe body moved **verbatim** (minus its `## N.` number) into its own **unstamped** file `recipes/<slug>.md`; the 19 JSON blocks and 17 `**Why:**` rationales are preserved |
| `references/udsg-recipes.md` | reduced to the **stamped index** (`v1.3.7` header kept): shared preamble + a 17-row table linking each `recipes/<slug>.md` with a one-line "why" gist |
| `references/macros-catalog.md` | one stale cross-reference fixed: *"see Recipe 17 in `references/udsg-recipes.md`"* → *"see the Interaction Overviews recipe in `references/recipes/interaction-overviews.md`"* (numbering no longer exists) |
| `packages/renderer/__tests__/skill-recipes.test.ts` | reads the **directory** (`readRecipeFileNames` / `readRecipesContent`) for the solve-all loop and every doc-coverage assertion; the rationale test is re-pointed to the split files; **+1** index-sync test (17 files, the index links to every file, and every index link resolves) |
| `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` | **+1** byte-parity loop over `references/recipes/*.md` (expansion-friendly — a newly added recipe file is auto-checked) |

**Why `SKILL.md` needed no change:** its 4 pointers to `references/udsg-recipes.md` still resolve — the index keeps that exact path and now links one hop further into `references/recipes/`.

### 9.2 Migration safety

- The split was **scripted, not transcribed**: the tooling asserted **17** sections were found, rewrote every `## N.` heading (and the `1A.` / `1B.` sub-headings) to drop its number, and verified each file carried exactly **one** `**Why:**` marker before writing.
- Aggregate invariants across the split are identical to the pre-split file: **17** recipe files, **19** ` ```json ` blocks, **17** `**Why:**` markers.
- Only the **index** is version-stamped, so the version-alignment test — and the future `S6` bump — touch **one** file, not 18.

### 9.3 Justified deviations

1. **`macros-catalog.md` one-line edit.** Dropping recipe numbering would otherwise leave a dangling *"Recipe 17"* reference. This is a targeted cross-reference fix, not a sweep (the S2 prohibition on sweeping the catalog is respected — nothing else changed).
2. **`AGENTS.md` intentionally left untouched.** Its only imprecise phrase ("in `udsg-recipes.md`", §4) is deferred to `S6` under the S1 convention (AGENTS.md / `architecture-note.md` are hoisted at milestone close), rather than edited here.
3. **`PLAN.md` untouched**, per the user's instruction; the session status stays as already recorded.

### 9.4 External-User-Contract check (`AGENTS.md` §1 item 5)

- Split recipe files carry **no** version header, repo path, probe id, or process label, and **no** solver symbols — verified: the recipe bodies contain **0** matches for `v1.<n>`, `M<NN>`, `Dagre`, `wrapFreeGroup*`, `solveTopological*`, or `evaluateField*`.
- The only carried-over internal-ish prose is the pre-existing `Pass 1` / `Pass 4` wording already flagged in §3 (unchanged, out of the edited blocks).
- The index introduces only user-facing cross-links and adds no internal vocabulary.

### 9.5 Gate (after Additional Scope)

| Gate | Result |
| :--- | :--- |
| `npm run build` / `npm run typecheck` | pass |
| `npm test` | **42 files / 408 tests** |
| `npm run test:schema` | **21 tests** |
| `npm run test:golden` | **12 fixtures** (byte-identical) |
| `git status examples/` | clean |

**Files Changed (Additional Scope):** `+` `skills/universal-diagram/references/recipes/` (17 files); **M** `references/udsg-recipes.md` (index), `references/macros-catalog.md` (cross-ref), `packages/renderer/__tests__/skill-recipes.test.ts`, `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`, `docs/milestone/m24-session-2/report.md`.

**Stop conditions (Additional Scope):** no `SKILL.md` / `udsg-spec.md` / `quality-playbook.md` edits; no corpus (S3) / eval design (S4) / battery (S5) / version bump (S6); zero engine or `examples/` edits; all versions stay `v1.3.7`.
