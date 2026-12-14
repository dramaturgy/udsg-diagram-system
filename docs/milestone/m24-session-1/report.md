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
Two-axis `Family × Concern` (`F1`–`F9` × `C1`–`C9`) trap index. Each entry is `Symptom → Cause (solver mechanism) → Fix (declarative) → Source (probe id) → Corpus pointer`. **Seeded from `P1`–`P7`: 6 of 81 cells** (`F1·C1`, `F1·C2`, `F1·C3`, `F1·C8`, `F3·C4`, `F4·C1`) across 7 entries; sparsity is explicit and unfilled cells are recorded as an explicit follow-up round (never a silent hole). Corpus pointers target the planned `references/corpus/<family>.*` artifacts (materialized `S3`).

### B — `references/udsg-spec.md` §4.B (Gaps A & B)
- **Field-mode applicability matrix** — all 10 constraints × 4 field modes, calling out the two headline silent no-ops: **`distribute` is never evaluated in `topological`** and **`align` is never evaluated in `polar`**.
- **Explicit `topological` evaluation order** — `track`/`distribute` (inert) → `interval` → `offset` → `hierarchy` (inert) → `align` **Pass A** → `straightenTopologicalChains` → `wrapFreeGroupContainers` → `align` **Pass B** → `mount` → `enclose`, with the **transient pre-align / pre-wrap reference-position** warning (closes the offset/`wrapFreeGroupContainers` ordering gap, `P1.4`/`P2.3`).

### C — `references/macros-catalog.md` §5 (Gap C)
Documents that `StructurePort` has **no macro-level width/size** (`{ id, label?, position, at?, semanticRole? }`): a labeled port sizes to its text, and hitting a target width requires a post-compile `patch_diagram` writing `definition.width` on `reg_port_<nodeId>_<portId>`.

### D — `skills/universal-diagram/SKILL.md` (FULL REWRITE)
Restructured (Invariants → Co-Design Workflow → Roles/Shapes/Idioms → Solver Gotchas → Reference Map → Pre-Delivery Checklist). Every pinned substance survived by design: the 9 invariants, all 10 warning codes + remedies, Stages 0–3, the semantic-role table, shapes/markers/ports/frames/UML notes, and the checklist. Gap closures absorbed:
- **offset/align ordering gotcha** added to Solver Gotchas (+ the mode-scoped constraint no-op note);
- **`REGION_OVERLAP` remedy extended** with align-induced overlap + collateral routing warnings (`PATH_COLLINEAR_OVERLAP`) — Gap D;
- **forward pointers** to `references/quality-playbook.md`, `references/corpus/`, and `references/clean-room-eval.md`.

### E — `packages/renderer/__tests__/skill-recipes.test.ts`
- Version-header alignment test now includes `references/quality-playbook.md`.
- 4 new doc-coverage tests: playbook (exists + `family/*`/`concern/*` axis headers + all `F1–F9`/`C1–C9` keys + `P1–P7` seed markers + explicit `6 of 81` sparsity), spec applicability matrix + `topological` order, catalog port-width idiom, and SKILL.md gap-closure + forward-pointer coverage.
- Existing pinned SKILL.md assertions **re-derived in lockstep**: all ~40 anchors were preserved by the rewrite (verified programmatically, 65/65), and the guardrails test was **strengthened** with a new `(j)` structural block asserting the reorganized section skeleton + the folded-in ordering gotcha. **Nothing deleted or weakened**; both 10-code warning allowlists remain synced and complete.

### F — `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`
`references/quality-playbook.md` added to the byte-parity skill-asset list; `npm run build` copies it into `dist`/`skills/` (byte-identical, verified via `cmp`).

## 5. Deviations (justified)

1. **Playbook entry count (`7` entries across `6` cells) vs. the plan's "≈6".** The taxonomy cells are `F1·C1`, `F1·C2`, `F1·C3`, `F1·C8`, `F3·C4`, `F4·C1`; `F1·C3` and `F1·C1`/`F1·C2` carry more than one insight (`P1`–`P7`), so the natural count is 7 entries / 6 cells. Kept within the plan's named cell set (no new family/concern categories).
2. **`F1·C8` included as a seed cell** (`P7.2` topological ranking instability) — `P7` is a seed probe and `C8`'s own seed content explicitly names "ranking instability". No new taxonomy.
3. **Candidate playbook entries added (code-inspection).** Per the session instruction, undocumented constraint/mode no-ops found beyond Gaps A–D were recorded (not fixed): `track` inert outside `track`/`polar`, `interval` not evaluated in `polar`, `hierarchy` not evaluated in `polar`/`topological`. They are flagged **"pending battery confirmation"** and **not** counted in the `6 of 81` probe-seeded total, so the sparsity statement stays honest (engine feedback stays deferred to M25).
4. **No `SKILL.md` assertion re-pointing was *required*** — the rewrite deliberately kept the safety-critical literals; the lockstep obligation is discharged by (a) programmatic proof that all pinned anchors survive and (b) added/strengthened assertions.

## 6. Doc-Drift Audit

- **Versions:** all skill docs + `SKILL.md` remain `` `v1.3.7` `` (checked by the version-header test); `UniversalDiagramSceneGraph.version` untouched at `"1.0.0"`; `package.json`/workspaces/plugin/CLI/MCP versions untouched.
- **Warning codes:** none added/removed; `SKILL.md` lists all 10 with remedies; `udsg-spec.md` §5 table intact; both test allowlists intact.
- **Macros / constraints / field modes / shapes / markers / themes:** unchanged; the new §4.B matrix references all 10 constraints and all 4 field modes.
- **`examples/`:** zero edits (`git status examples/` clean); all 12 goldens byte-identical.
- **Sync-touchpoints:** only the two intended test files + 3 skill docs changed; `AGENTS.md`/`docs/architecture-note.md` intentionally untouched (hoisting is `S6`).
- **Bundled skill copy:** `npm run build` ran before `npm test`; `plugin-bundle.test.ts` byte-parity green for the new asset.

## 7. Candidate Playbook Entries (recorded, not fixed — M25)

| Candidate | Concern | Evidence |
| :--- | :--- | :--- |
| `track` is inert outside `track`/`polar` fields | `C1` | `solveTopologicalField`/`solveCartesianField` build no track assignments |
| `interval` is not evaluated in `polar` fields | `C1` | `evaluateFieldIntervals` called only in topological/track/cartesian |
| `hierarchy` is not evaluated in `polar`/`topological` fields | `C1` | `evaluateFieldHierarchies` called only in track/cartesian |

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
