# M24 — Session 1 Report — Knowledge Base, Constraint-Semantics Gap Closure & `SKILL.md` Full Rewrite (`§1`)

> **Milestone:** M24 — `v1.4.0` External Usage Quality & Discoverability.
> **Session:** `S1` (`PLAN.md` §Execution Split item 1). **Versions held at `v1.3.7`** (release is `S6`).
> **Scope delivered:** shipped knowledge base (`references/quality-playbook.md`) + Gap A/B/C/D closure + full `SKILL.md` rewrite + gating doc-coverage tests. **Zero** engine changes.

---

## 1. Startup Context (read, in order)

- `AGENTS.md` (§4 guardrails + §5 verification gate).
- `PLAN.md` + `docs/architecture-note.md`.
- `docs/milestone/m24-session-planning/plan.md` in full (Confirmed Decisions 1–12 — note #3/#4/#6/#10/#11/#12; Pre-Verified Findings §1–5; Playbook Taxonomy; Coverage-Driven Battery; SKILL.md Rewrite Contract; Execution Split → S1 stop conditions).
- `docs/milestone/m23-session-5/stress-test-v1.3.7/insight-v1.3.7.md` (`P1`–`P7`).

## 2. Baseline & Final Gate

| Gate | Baseline (`v1.3.7`) | After S1 |
| :--- | :--- | :--- |
| `npm run build` | pass | pass |
| `npm run typecheck` | pass | pass |
| `npm test` | **42 files / 402 tests** | **42 files / 406 tests** |
| `npm run test:schema` | **21 tests** | **21 tests** |
| `npm run test:golden` | **12 fixtures** | **12 fixtures** |
| `git status examples/` | clean | **clean** |

All 12 goldens byte-identical. `packages/renderer/__tests__/skill-recipes.test.ts` grew 8 → 12 tests (+4 doc-coverage). `plugin-bundle.test.ts` unchanged in count (asset list extended).

## 3. Probes Run (read-only, against the frozen built `dist/`, before editing)

Per `AGENTS.md` §3.3, the plan's Pre-Verified Findings §2 were re-confirmed against `packages/solver/pass2-fields.ts` call sites, plus a runtime probe (`/tmp/opencode/m24s1-probe.mjs`, `/tmp/opencode/m24s1-polar-align.mjs`):

| Cell | Mechanism | Runtime result |
| :--- | :--- | :--- |
| `distribute` × `topological` | No distribute filter/dissect in `solveTopologicalField` (1300–2008); only track (2095) / cartesian (2883) / polar (3301). | **no-op** — `n2/n3 centerX 200/72` unchanged with/without the constraint; `warnings: []`. Re-confirms `P1.3`. |
| `distribute` × `cartesian` (control) | `solveCartesianField` distributes. | **evaluated** — `b centerX 184 → 200`. |
| `align` × `polar` | `evaluateFieldAlignments` call sites: 1806/1895 (topological), 2750 (track), 2991 (cartesian) — none in `solvePolarField`. | **no-op** — ring scene `s2 centerX 185.82` unchanged after `align([s1,s2], x, center)`; `warnings: []`. |
| `align` × `cartesian` (control) | evaluated. | **snaps** — `b centerX 184 → 72`. |
| `interval` × `polar` | `evaluateFieldIntervals` call sites: 1759 / 2710 / 2961 only. | `span` bounds degenerate `0×0` vs `0×6` in cartesian — consistent with not evaluated. |
| `hierarchy` × `topological`/`polar` | `evaluateFieldHierarchies` call sites: 2738 (track), 3010 (cartesian) only. | topological result distinct from cartesian packing. |
| `track` × `cartesian`/`topological` | `trackByEntityAxis` built only in track (2043+) / polar (3269+). | no track band → no-op. |

Probe evidence corroborates the `constraint × field-mode` matrix; the matrix itself is derived from definitive call-site inspection.

## 4. Delivered

### A — `skills/universal-diagram/references/quality-playbook.md` (NEW)
Two-axis `Family × Concern` (`F1`–`F9` × `C1`–`C9`) index of common pitfalls. Each entry is `Symptom → Cause → Fix → Reference → Worked example`. **7 documented cells** (`F1·C1`, `F1·C2`, `F1·C3`, `F1·C8`, `F3·C4`, `F4·C1`, `F7·C1`) across 9 entries; the doc states plainly that any other combination is *"not yet documented"* (gaps explicit, never a silent hole). Corpus pointers target the planned `references/corpus/<family>.*` artifacts. Written as a **pure external-user artifact** per `AGENTS.md` §5 (see §10): no release version in the headline, no probe ids, no internal repo paths/solver symbols, no session/milestone/process labels.

### B — `references/udsg-spec.md` §4.B (Gaps A & B)
- **Field-mode applicability matrix** — all 10 constraints × 4 field modes, calling out the two headline silent no-ops: **`distribute` is never evaluated in `topological`** and **`align` is never evaluated in `polar`**.
- **Explicit `topological` evaluation order** — `track`/`distribute` (inert) → `interval` → `offset` → `hierarchy` (inert) → `align` **Pass A** → `straightenTopologicalChains` → `wrapFreeGroupContainers` → `align` **Pass B** → `mount` → `enclose`, with the **transient pre-align / pre-wrap reference-position** warning (closes the offset/`wrapFreeGroupContainers` ordering gap, `P1.4`/`P2.3`).

### C — `references/macros-catalog.md` §5 (Gap C)
Documents that `StructurePort` has **no macro-level width/size** (`{ id, label?, position, at?, semanticRole? }`): a labeled port sizes to its text, and hitting a target width requires a post-compile `patch_diagram` writing `definition.width` on `reg_port_<nodeId>_<portId>`.

### D — `skills/universal-diagram/SKILL.md` (FULL REWRITE)
Genuinely consolidated, not merely re-sectioned:
- **Deduplicated** the family/macro guidance that previously appeared twice (verbose Stage 1 trade-off bullets **and** the Quick Reference idiom list) into a single **§3 *Family → macro*** list;
- **Relocated the warning catalog out of the invariants.** The full 10-code catalog was embedded inside the telemetry invariant (then #8, **#5** after the review reorder below), which mis-signals priority (invariants are high-level rules; the catalog is on-demand remediation lookup). That invariant is now a crisp rule that defers the catalog to a dedicated **§5 *Layout Warnings & Remedies*** table (placed after the authoring guidance). Cross-refs + the `AGENTS.md` §4 sync checklist updated to name the section.
- **Removed** the Stage-2 re-listing of the warning codes (now points at §5);
- **Compacted** the RFC 6902 examples to one-liners and tightened every invariant / idiom / gotcha.
- **Grouped and strength-labelled the invariants** (review follow-up): three priority buckets (**Foundations** / **Connector & layout quality** / **Output hygiene**) and an explicit `(ALWAYS)` / `(NEVER)` / `(PREFER)` tag per rule, so an agent calibrates weight instead of treating all 9 as equal.
- **Bounded the cleanup loop** (review follow-up): Stage 2 + §5 now say that if the 2–3-call turn budget can't clear a warning, **present the draft and report it** rather than looping past budget.
- **Added `§6 Anti-Patterns`** (review follow-up): a consolidated "don't" list (read the `.svg`; hand-author `waypoints`; regenerate instead of patch; unsolicited chrome; constraint-in-wrong-mode; silencing a warning by deleting its cause; over-patching; unbounded labels).
- **Scannability pass** (review follow-up): turned the `Family → macro` prose into a three-column table (`Family · Macro · Key options`); ordered the §5 warning table **most-common-first** and the §7 Reference Map **most-used-first**; added a canonical `create_diagram` argument example in Stage 2; made the bucket-label blank-line spacing uniform.
- **Token efficiency:** `22,912 → 19,036` chars (`128 → 156` lines), a **−16.9%** reduction vs. the pre-S1 baseline — still better than the shipped baseline despite adding the Anti-Patterns section, strength labels, the macro table, and the call example (the leanest intermediate state was `17,361` chars / −24.2%, before those review-requested additions).

Structure: Invariants → Co-Design Workflow → Roles/Shapes/Idioms → Solver Gotchas → Reference Map → Pre-Delivery Checklist. Every pinned substance survived by design: the 9 invariants, all 10 warning codes + remedies, Stages 0–3, the semantic-role table, shapes/markers/ports/frames/UML notes, and the checklist. Gap closures absorbed:
- **offset/align ordering gotcha** added to Solver Gotchas (+ the mode-scoped constraint no-op note);
- **`REGION_OVERLAP` remedy extended** with align-induced overlap + collateral routing warnings (`PATH_COLLINEAR_OVERLAP`) — Gap D;
- **forward pointers** to `references/quality-playbook.md`, `references/corpus/`, and `references/clean-room-eval.md`.

### E — `packages/renderer/__tests__/skill-recipes.test.ts`
- Version-header alignment test covers the **5 version-stamped docs**. **`references/quality-playbook.md` was removed from it** (the playbook intentionally carries no version — see §10) and replaced by a stronger §5 regression guard.
- 4 new doc-coverage tests: **(1)** playbook — axis headers `family/*` / `concern/*`, all `F1–F9` / `C1–C9` keys, the `Symptom → Cause → Fix → Reference → Worked example` shape, the 7 documented `F·C` cells, an explicit "not yet documented" statement, **and an `AGENTS.md` §5 ban-list** (no version, repo path, solver symbol, probe id, or process label); **(2)** spec applicability matrix + `topological` order; **(3)** catalog port-width idiom; **(4)** SKILL.md gap-closure + forward-pointer coverage.
- Pinned SKILL.md assertions **re-derived in lockstep**: all 65 anchors re-verified present through the full rewrite except one deliberately re-pointed heading (`## 3. Semantic Roles…` → `## 3. Roles, Shapes & Visual Idioms`); the guardrails test gained a `(j)` structural block asserting the section skeleton, the priority buckets (**Foundations** / **Connector & layout quality** / **Output hygiene**), the `(ALWAYS)`/`(NEVER)`/`(PREFER)` strength tokens, the telemetry-invariant → §5 deferral, the bounded cleanup-loop wording, the `Family → macro` table, the warning-table frequency ordering, the `create_diagram` example, and the reference-map ordering. **Nothing deleted or weakened**; both 10-code warning allowlists remain synced and complete.

### F — `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`
`references/quality-playbook.md` added to the byte-parity skill-asset list; `npm run build` copies it into `dist`/`skills/` (byte-identical, verified via `cmp`).

## 5. Deviations (justified)

1. **Playbook entry count (`7` entries across `6` cells) vs. the plan's "≈6".** The taxonomy cells are `F1·C1`, `F1·C2`, `F1·C3`, `F1·C8`, `F3·C4`, `F4·C1`; `F1·C3` and `F1·C1`/`F1·C2` carry more than one insight (`P1`–`P7`), so the natural count is 7 entries / 6 cells. Kept within the plan's named cell set (no new family/concern categories).
2. **`F1·C8` included as a seed cell** (`P7.2` topological ranking instability) — `P7` is a seed probe and `C8`'s own seed content explicitly names "ranking instability". No new taxonomy.
3. **Candidate playbook entries added (code-inspection).** Per the session instruction, undocumented constraint/mode no-ops found beyond Gaps A–D were recorded (not fixed): `track` inert outside `track`/`polar`, `interval` not evaluated in `polar`, `hierarchy` not evaluated in `polar`/`topological`. They are flagged **"pending battery confirmation"** and **not** counted in the `6 of 81` probe-seeded total, so the sparsity statement stays honest (engine feedback stays deferred to M25).
4. **First `SKILL.md` pass was under-ambitious (fixed on review, user-directed).** The initial rewrite was conservative — it re-sectioned and added the Reference Map but carried prose over almost verbatim and, worse, *grew* the file (`22,912 → 23,347` chars), missing the Rewrite Contract's token-efficiency target. Root cause: I over-weighted keeping the ~40 pinned literals intact even though the contract explicitly authorizes **re-deriving them in lockstep**. The corrected pass performs real consolidation (single family/macro list, no redundant warning re-list, compact examples) and **re-points** the now-changed §3 heading assertion (`## 3. Semantic Roles…` → `## 3. Roles, Shapes & Visual Idioms`); all ~65 other anchors still hold. Net result: **−23.5%** chars with substance preserved.
5. **Post-review `AGENTS.md` §5 cleanup (user-directed).** The first draft of `quality-playbook.md` leaked internal context — a release version in the headline (`v1.3.7`), `P1`–`P7` probe ids, `packages/solver/pass2-fields.ts`, solver function names, `S3`/`S5`/`M25`/battery/seed/"follow-up round" process labels, and "out-of-repo agent" framing. It was **rewritten as a pure external-user artifact** (see §10). My new `udsg-spec.md` §4.B section and the `SKILL.md` forward pointers were stripped of internal solver symbols and schedule wording too. Consequence: the playbook intentionally carries **no version header**, so it was dropped from the `v1.3.7` version-alignment test and a **stronger §5 regression guard** was added in its place. **`S6` must not add a version header to `quality-playbook.md` / `clean-room-eval.md`** (this supersedes the `m24-session-planning/plan.md` S6 note "quality-playbook.md + clean-room-eval.md → v1.4.0").
6. **Reviewer reorder of the §1 invariants (user-directed).** The list was reordered so the output-**quality/routing** rules (inspect `layout`/`warnings[]`; prefer `port` over `waypoints`; straighten staircases) sit at **#5–#7** — immediately after the foundational rules (#1–#4) — while the **cosmetic/hygiene** rules (`shape: 'circle'` badges; no unsolicited titles/footers) drop to **#8–#9**. This matches the top-down priority weighting an agent applies and groups the related connector-quality rules together. A now-stale numeric cross-ref in Stage 2 (`Invariant 8`) was made **name-based** (`fixes per §5`) so a future reorder cannot break it. No assertion depended on invariant numbering; gate stayed green.
7. **Review follow-up structural improvements (user-directed).** Added (a) priority-bucket grouping + explicit `(ALWAYS)` / `(NEVER)` / `(PREFER)` strength labels on the invariants; (b) a **bounded cleanup-loop fallback** (present the draft + report the warning instead of over-patching past budget); (c) a consolidated **`§6 Anti-Patterns`** section (renumbering Reference Map → §7, Checklist → §8); (d) a **`Family → macro` table** replacing the prose bullets; (e) the §5 warning table reordered **most-common-first**; (f) a canonical `create_diagram` argument example in Stage 2; and (g) the §7 Reference Map ordered **most-used-first**. All pinned assertions preserved; the guardrails test gained assertions for the three buckets, the strength tokens, the bounded-loop wording, the new section, the macro table, the warning ordering, the call example, and the reference-map ordering. Net size `17,361 → 19,036` chars (still **−16.9%** vs. the `22,912` baseline).
8. **Reviewer Stage-0 triage tightening + in-review clarification (user-directed).** The reviewer made the direct-build gate objective (`simple or fully-specified` → `fully-specified`, dropping the fuzzy "simple"), bounded it with `≤ ~6 nodes`, and generalized `underspecified structure/data` → `underspecified request`. In review I then (a) **concretely defined** "fully-specified" (`all nodes/lanes/labels/values given`) so the criterion is checkable rather than abstract; (b) made the size condition **explicitly conjunctive** (`and small (≤ ~6 nodes)`) to remove the AND/illustration ambiguity; and (c) standardized the noun to **"request"** across both bullets. The guardrails test now locks both Stage-0 criteria.

## 6. Doc-Drift Audit

- **Versions:** all skill docs + `SKILL.md` remain `` `v1.3.7` `` (checked by the version-header test); `UniversalDiagramSceneGraph.version` untouched at `"1.0.0"`; `package.json`/workspaces/plugin/CLI/MCP versions untouched.
- **Warning codes:** none added/removed; `SKILL.md` lists all 10 with remedies; `udsg-spec.md` §5 table intact; both test allowlists intact.
- **Macros / constraints / field modes / shapes / markers / themes:** unchanged; the new §4.B matrix references all 10 constraints and all 4 field modes.
- **`examples/`:** zero edits (`git status examples/` clean); all 12 goldens byte-identical.
- **Sync-touchpoints:** only the two intended test files + 3 skill docs changed; `AGENTS.md`/`docs/architecture-note.md` intentionally untouched (hoisting is `S6`).
- **Bundled skill copy:** `npm run build` ran before `npm test`; `plugin-bundle.test.ts` byte-parity green for the new asset.

## 7. Candidate Playbook Entries → recorded as shipped entries

The three undocumented constraint/mode no-ops found via code inspection beyond Gaps A–D were **recorded as first-class playbook entries** (worded for external readers), not left as internal candidates:

| Entry | Cell | Evidence |
| :--- | :--- | :--- |
| `track` has no effect outside `track`/`polar` fields | `F1·C1` | code: `solveTopologicalField`/`solveCartesianField` never build track-band assignments |
| `interval` – no effect in `polar` fields | `F7·C1` | code: `evaluateFieldIntervals` not called in `solvePolarField` |
| `hierarchy` – no effect in `polar`/`topological` fields | `F7·C1` | code: `evaluateFieldHierarchies` called only in track/cartesian |

(Probe ids and solver symbols appear **only here in this in-repo report**; the shipped playbook carries none of them — see §10.)

## 8. Files Changed

- **+** `skills/universal-diagram/references/quality-playbook.md`
- **M** `skills/universal-diagram/SKILL.md`
- **M** `skills/universal-diagram/references/udsg-spec.md`
- **M** `skills/universal-diagram/references/macros-catalog.md`
- **M** `packages/renderer/__tests__/skill-recipes.test.ts`
- **M** `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`
- **+** `docs/milestone/m24-session-1/report.md`
- **M** `PLAN.md` (session status)

## 9. Stop Conditions Honored

No recipes annotated (`S2`), no corpus shipped (`S3`), no eval suite designed (`S4`), no battery run (`S5`), no version bump (`S6`). No `packages/solver|compiler|renderer`(runtime)`|mcp-server` edits. `examples/` untouched.

## 10. `AGENTS.md` §5 External-User Contract Pass (post-review)

`quality-playbook.md` is a **distributed** skill reference: an out-of-repo user sees only `skills/universal-diagram/` + the MCP tools, with **zero** access to `packages/*`, `docs/`, or the milestone process. The first draft violated §5 by exposing development-only context. Fixed:

| Leak (removed) | Replacement (external-safe) |
| :--- | :--- |
| Headline `Trap Index (v1.3.7)` | No version in the title (release version is unknown to the reader) |
| `external stress-test battery`, `eval-discovered trap`, `out-of-repo agent can read it` | Plain purpose statement (the reader *is* the user) |
| `v1.3.7` seed (`P1`–`P7`), `6 of 81 cells`, `follow-up round` | `Coverage so far:` list + "not yet documented" statement |
| `Source: P1.3 (re-confirmed P2.4)` (probe ids) | `Reference:` → the shipped doc section (§4.B / §5 / macro catalog) |
| `packages/solver/pass2-fields.ts`, `solveTopologicalField`, `evaluateFieldIntervals`, `evaluateFieldHierarchies`, `straightenTopologicalChains`, `wrapFreeGroupContainers` | Mechanism described in prose ("a layered layout engine…", "free-container wrapping") |
| `S3`/`S5`/`M25`, `materialized in a later session`, "code-inspection; pending battery confirmation", "deferred to a later milestone" | Removed; the entries are stated as plain, current guidance |
| `Dagre`, `ReferentialIntegrityError`, `assertReferentialIntegrity`, `byte-identical`, `Pass-4` | "layered layout engine", "a referential-integrity error", "no effect" |

Also stripped: the new `udsg-spec.md` §4.B steps' `evaluateField*` parentheticals and the `SKILL.md` "(shipped in a later session)" pointers.

**Net test change (lockstep, not weakened):** the playbook left the version-alignment list (it intentionally has no version) and was replaced by a **stronger §5 guard** asserting the shipped playbook contains **none** of 32 banned identifiers (versions, repo paths, solver symbols, probe ids, process/schedule labels). All other pinned assertions were re-pointed to the new external-safe wording.

**Flagged for a later session (out of S1 scope):** the pre-existing `udsg-spec.md` / `macros-catalog.md` / `udsg-recipes.md` still contain some solver-internal vocabulary (e.g. `Dagre`, `wrapFreeGroupContainers`, `MountConstraint`) that predates M24; a broader §5 sweep of all shipped references may be warranted but was not requested here.
