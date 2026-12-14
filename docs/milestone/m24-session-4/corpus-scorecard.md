# M24 §4 — Corpus Scorecard (first rubric application to the `S3` corpus)

> **Repo-only.** Records the rubric's **first application** to the shipped reference
> corpus (Decision 13 / Corpus Lifecycle window 2). The corpus itself is **frozen** in
> M24 (no engine changes; no corpus edits — `references/corpus/**` is out of S4 scope),
> so any below-bar or improvable entry is recorded here as a **`corpus v2`** item, never
> silently dropped.

## Method

- **Rubric:** `skills/universal-diagram/references/clean-room-eval.md` §2 (dimensions
  D1–D4; D5 is N/A for a static artifact).
- **Objective inputs:** every entry re-solved against the frozen `v1.3.7` dist — the
  gating reproducibility test already asserts `warnings: []` + `.svg` byte-parity
  (14/14). Added here: bend statistics, explicit-dimension scan, `waypoints` scan.
- **Subjective input:** the `S3` per-entry **visual-verdict** table
  (`m24-session-3/report.md` §5; all ✓) plus a fresh priority re-check of the authored
  `radar` entry.

Pass rule: `D1 = 2`, `D2 >= 1`, `D3 >= 1`, `D4 = 2`. (`D2 = 1` = acceptable but
improvable.)

## Per-entry scores

| Entry | Family | D1 | D2 | D3 | D4 | Verdict | Notes |
| :--- | :--- | :--: | :--: | :--: | :--: | :--- | :--- |
| `flowchart` | F1 | 2 | 2 | 2 | 2 | ✅ pass | Diamond branch, yes/no fan-out, no collisions |
| `swimlane` | F1 | 2 | 2 | 2 | 2 | ✅ pass | Two flush lanes, `column` order, clean handoff |
| `auth-sequence` | F2 | 2 | 2 | 2 | 2 | ✅ pass | Golden-identical; request/reply + self-call |
| `sequence-fragments` | F2 | 2 | 2 | 2 | 2 | ✅ pass | Golden-identical; `alt`/`opt`/`ref` |
| `class-model` | F3 | 2 | 2 | 2 | 2 | ✅ pass | Golden-identical; compartments + note + package |
| `component-model` | F3 | 2 | 2 | 2 | 2 | ✅ pass | Component tabs (macro-emitted) + dependency + node |
| `uml-usecase` | F4 | 2 | 2 | 2 | 2 | ✅ pass | Golden-identical; actors outside a boundary |
| `uml-activity` | F4 | 2 | 2 | 2 | 2 | ✅ pass | Golden-identical; decision + fork/join + `ref` |
| `uml-state` | F4 | 2 | 2 | 2 | 2 | ✅ pass | Golden-identical; composite + self-transition |
| `uml-communication` | F5 | 2 | 2 | 2 | 2 | ✅ pass | Golden-identical; one link per pair |
| `uml-timing` | F5 | 2 | 2 | 2 | 2 | ✅ pass | Golden-identical; state-over-time grid |
| `org-chart` | F6 | 2 | 2 | 2 | 2 | ✅ pass | Shared-trunk fan-outs; tier bands |
| `ring` | F7 | 2 | 2 | 2 | 2 | ✅ pass | Numbered ring + satellite callout |
| `radar` | F7 | 2 | **1** | 2 | 2 | ⚠️ pass (priority) | Authored raw scene; hub + vertex dots use literal pixel sizes — see below |

**Result:** 14/14 meet the bar; **0 below-bar entries**; **1 priority refinement**
(`radar`, D2 = 1).

## Objective metrics (frozen `v1.3.7` dist)

| Entry | regions | paths | glyphs | max bend | avg bend | explicit dims | waypoints |
| :--- | --: | --: | --: | --: | --: | --: | --: |
| `flowchart` | 5 | 4 | 7 | 1 | 0.25 | 0 | 0 |
| `swimlane` | 6 | 3 | 8 | 1 | 0.67 | 0 | 0 |
| `auth-sequence` | 6 | 6 | 6 | 2 | 0.67 | 2¹ | 0 |
| `sequence-fragments` | 14 | 9 | 15 | 0 | 0.00 | 3¹ | 0 |
| `class-model` | 14 | 3 | 14 | 1 | 0.33 | 0 | 0 |
| `component-model` | 7 | 2 | 8 | 0 | 0.00 | 4¹ | 0 |
| `uml-usecase` | 7 | 7 | 11 | 1 | 0.57 | 0 | 0 |
| `uml-activity` | 15 | 15 | 15 | 1 | 0.20 | 4¹ | 0 |
| `uml-state` | 9 | 8 | 15 | 2 | 0.38 | 3¹ | 0 |
| `uml-communication` | 4 | 3 | 9 | 2 | 0.67 | 0 | 0 |
| `uml-timing` | 43 | 11 | 32 | 0 | 0.00 | 0 | 0 |
| `org-chart` | 13 | 9 | 14 | 2 | 1.78 | 0 | 0 |
| `ring` | 7 | 5 | 8 | 2 | 0.80 | 0 | 0 |
| `radar` | 10 | 8 | 5 | 0 | 0.00 | **9²** | 0 |

¹ macro-emitted dimensions (UML lifeline stubs `0×0`, pseudostates, component tabs) — engine defaults, not hand-authored.
² **hand-authored** in the raw scene: hub `46×46`, vertex dots `14×14`, axis dots `4×4`.

## Coverage gap → `corpus v2`

| Gap | Detail | Disposition |
| :--- | :--- | :--- |
| **`F8` Quantitative / set** | No corpus entry (Venn / Sankey / matrix / pyramid). `F1`–`F7` are spanned. | **`corpus v2` item** — add at least one `F8` entry (the `references/recipes/` snippets for these families are the starting point). |
| **`F9` Raw atomic (partial)** | `radar` is a raw no-macro scene but is catalogued under `F7`; no dedicated `F9` composition entry. | Secondary `corpus v2` candidate (lower priority — the recipes + `radar` already exercise raw composition). |

## Priority refinement → `corpus v2`

**`radar`** is the only **authored** entry (every other entry is golden-derived or
macro-compiled), so it carries the highest drift risk and is the priority for a v2
revision:

- **Finding (D2 = 1):** the hub (`reg_hub` 46×46), the four vertex dots
  (`reg_v0..v3` 14×14), and the four axis dots (`reg_ax0..3` 4×4) set
  `definition.width`/`height` literally. Every other entry derives its sizes from
  macros/constraints.
- **Suggested v2 direction:** size the hub from its label (`contain`), and express the
  vertex/axis dots as a documented fixed-badge idiom (or a `contain`-driven size), so
  the scene stays fully declarative. The visual composition itself is clean
  (hub + 4 spokes + `boundary_driven` data polygon + 4 axis labels clear of the
  polygon) and needs no change.
- **Bounded by the engine:** this is a *scene/parameter* refinement, not an engine
  change (M24 freezes engine output).

## Disposition summary

- **Promotion gate (S6):** all 14 entries have a recorded `S4` **pass** → eligible to
  ship. No entry is withheld.
- **Carried to `corpus v2`:** add an `F8` entry; refine `radar` to fully declarative
  sizing (priority); optionally add a dedicated `F9` composition entry.
- **Engine findings:** none. No below-bar output attributable to the engine; the single
  D2 note is a scene-authoring choice, not a solver defect.
