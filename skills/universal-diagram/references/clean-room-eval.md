# Clean-Room Evaluation — A Rubric & Methodology for Diagram Quality

A companion to `SKILL.md` and `references/quality-playbook.md`: how to judge whether a diagram is **correct, clean, and idiomatic**, and how much effort it took to get there. Use it to review your own drafts against a consistent bar, to compare two candidate layouts, or to measure how discoverable the skill's guidance is for a caller who has only the tools and the docs.

> **Clean-room rule.** Evaluate using **only** what a real caller has: the four tools (`create_diagram`, `patch_diagram`, `switch_theme`, `inspect_tokens`) and `SKILL.md` plus its references. Judge geometry from the `layout` summary and `warnings[]` telemetry — **never** by reading or grepping a rendered `.svg`, inspecting tool source, or running external scripts. That constraint is the point: it measures the experience a caller actually has.

---

## 1. What gets measured

Two independent questions, scored separately:

1. **Artifact quality** — is the finished diagram correct, clean, and idiomatic for its family?
2. **Economy & discoverability** — how many turns and edits did it take, and did any *undocumented* pitfall force a guess?

A diagram can be **clean but expensive** (many edits to reach a warning-free state) or **cheap but below bar** (visual defects that raise no warning). Score both; never let a low edit count mask a poor result.

## 2. Scoring dimensions

Each dimension is scored **0 / 1 / 2**.

| # | Dimension | 0 (below bar) | 1 (acceptable) | 2 (exemplary) |
| :--- | :--- | :--- | :--- | :--- |
| **D1** | **Clean baseline** | First render emits warnings, or an avoidable `bendCount >= 2` staircase | Cleans up within the turn budget | First render solves `warnings: []` with legible routing |
| **D2** | **Declarative purity** | Hand-authored `(x, y)`, pixel sizes, or `waypoints` | Minor literal sizing that could be derived | Fully declarative — layout and styling come from the graph, `semanticRole`, and constraints |
| **D3** | **Composition quality** | Overlaps, clipped/colliding labels, or stray title/footer chrome | Minor crowding, readable | Clear labels, no overlaps or clipping, no unsolicited chrome |
| **D4** | **Family fidelity** | Wrong idiom for the requested diagram | Acceptable but not the idiomatic family | The macro/composition a practitioner of that family would expect |
| **D5** | **Iteration economy** | Over-budget edit loops or a stuck warning | Reaches the bar within budget | Reaches the bar in one clean pass, minimal `patch_diagram` calls |

**Meets the bar** when `D1 = 2`, `D2 >= 1`, `D3 >= 1`, and `D4 = 2`. A **`0`** on D1, D2, or D4 — or on D3 — is **below bar** and must be recorded (see §6), never quietly dropped.

- **D5** scores a *run* (turns-to-clean-baseline + `patch_diagram` count). When you score a **static artifact** you did not author live, mark D5 **N/A** and rely on D1–D4.

## 3. The Family × Concern coverage matrix

Quality gaps cluster by **diagram family** crossed with **cross-cutting concern**. The two axes below are the same ones catalogued in `references/quality-playbook.md`; the evaluation suite in §4 fills the grid cell by cell.

### Axis 1 — Diagram family (`family/*`, `F1`–`F9`)

| Key | Family | Idiom |
| :--- | :--- | :--- |
| `F1` | Flow & swimlanes | layered flow; `track` bands with `column` ordering |
| `F2` | Temporal interactions | participant lifelines; combined fragments |
| `F3` | Structural classifiers | class / component / package / deployment compartments |
| `F4` | Behavioral | use case; activity / interaction overview; state machine |
| `F5` | Interaction | communication links; timing state-over-time grid |
| `F6` | Hierarchies | balanced parent-over-children trees |
| `F7` | Cyclic / polar | co-circular rings; radial / angular tracks (radar, mindmap) |
| `F8` | Quantitative / set | set overlaps (Venn), flows (Sankey), matrices, pyramids |
| `F9` | Raw atomic compositions | the four primitives + two operators, no macro |

### Axis 2 — Cross-cutting concern (`concern/*`, `C1`–`C9`)

| Key | Concern |
| :--- | :--- |
| `C1` | Constraint applicability — which constraint applies in which field mode (silent no-ops) |
| `C2` | Evaluation order & interaction — offset before align/wrap; locked axes; pass ordering |
| `C3` | Routing & the warning codes — per-code remedy and collateral chains |
| `C4` | Macro ergonomics & selection — which macro / idiom, and its options |
| `C5` | Theming & tokens — `semanticRole`, `tokenOverrides`, theme swaps, token inspection |
| `C6` | Patch & iteration discipline — sidecar edit shapes, batching, integrity-error recovery |
| `C7` | Scale, density & text — dense graphs, label wrapping / clipping, `maxWidth`, rotated headers |
| `C8` | Quality bar & visual composition — defects that raise no warning (collinear pass-throughs, ranking instability, arrow-at-vertex) |
| `C9` | Discoverability — selecting the right primitive / constraint / shape from a vague ask |

### Coverage grid

Cells show which suite tier in §4 probes that intersection (`T1` family build · `T2` mechanism · `T3` quality bar · `D` discoverability). Blank = not yet probed; treat a blank as **unknown, not safe**.

| Family \ Concern | C1 | C2 | C3 | C4 | C5 | C6 | C7 | C8 | C9 |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **F1** Flow & swimlanes | T2 | T2 | T1 | T1 | T2 | T2 | T3 | T1 | D |
| **F2** Temporal | — | T2 | T1 | T1 | T2 | T2 | T3 | T1 | D |
| **F3** Structural | — | T2 | T1 | T1 | T2 | T2 | T3 | T1 | D |
| **F4** Behavioral | T2 | T2 | T1 | T1 | T2 | T2 | T3 | T1 | D |
| **F5** Interaction | — | T2 | T1 | T1 | T2 | T2 | T3 | T1 | D |
| **F6** Hierarchies | — | T2 | T1 | T1 | T2 | T2 | T3 | T1 | D |
| **F7** Cyclic / polar | T2 | T2 | T1 | T1 | T2 | T2 | T3 | T1 | D |
| **F8** Quantitative / set | — | T2 | T1 | T1 | T2 | T2 | T3 | T1 | D |
| **F9** Raw atomic | T2 | T2 | T1 | — | T2 | T2 | T3 | T1 | D |

`references/quality-playbook.md` lists the combinations that already have a documented entry; every other combination is a **not-yet-documented** cell the suite is meant to fill.

## 4. The evaluation suite (tiered)

A bounded, coverage-driven suite. Run it against a **fresh caller** — a new conversation with no prior context, given only the prompt and the tools. Probes are deliberately grouped by cost so a partial run still yields a defensible picture.

### Tier 1 — Family spine (one canonical build per family)
Produce one representative diagram for each family `F1`–`F9`. For the macro-backed families, start from the natural ask ("draw a request/reply sequence", "draw our org chart"); for `F8`/`F9`, compose from the primitives. Score D1–D4 and record which `C4`/`C8` cells the result fills. Compare the result against the matching `references/corpus/` entry — the corpus is the *"what good looks like"* reference for each family.

### Tier 2 — Mechanism & trap probes
One probe per constraint × field-mode interaction, plus iteration-discipline probes. Each asks for a specific layout and checks whether the constraint took effect:
- a spacing constraint in each field mode (and the mode where it is a **silent no-op**);
- an alignment constraint in each field mode (including the mode where it is inert);
- track pinning outside the field modes that define bands;
- span / hierarchy constraints in the radial mode;
- offset ordering when a later align or container-wrap moves the reference;
- a same-field alignment requirement and the integrity error raised when it is violated;
- a macro-ergonomics workaround (e.g. a component port that needs a specific width);
- a multi-turn refinement, a sidecar edit batch, and recovery from a rejected edit;
- a theme swap and a token inspection.

### Tier 3 — Quality-bar probes (defects that raise no warning)
Deliberately push layouts toward defects the telemetry cannot see:
- collinear pass-throughs between parallel connectors;
- ranking instability on a cyclic / rework-heavy flow;
- an arrow entering a pointed shape off-vertex;
- label clipping / crowding in a dense scene.

### Discoverability probes
Vague, real-user asks with no mention of macros or constraints ("map our deployment", "show the request flow", "chart our org"). These test `C9`: whether a caller picks the right primitive, constraint, and shape from an underspecified request.

### Regression anchor
A small fixed set of prompts kept **stable across releases** so results are comparable over time. Keep the anchor prompts unchanged; change only the code and docs.

## 5. Running an evaluation (methodology)

1. **Isolate.** Give the caller only the tools and the docs — no source, no prior answers.
2. **Fix the prompts.** Use the suite above verbatim; do not coach the caller toward a mechanism.
3. **Let it run free-form.** Do not cap the number of turns — record them. Note every `patch_diagram` call.
4. **Observe, don't steer.** If the caller guesses at an undocumented pitfall, capture the guess as a **blind spot** — it is the most valuable output of the run.
5. **Re-verify objectively.** After the run, independently re-solve the produced scene graph and confirm it still solves with `warnings: []` and re-renders identically. Trust the artifact, not the narration.

## 6. Recording results

For each probe, record a short scorecard row:

| Field | Meaning |
| :--- | :--- |
| **Probe** | Suite id and the `F·C` cell it targets |
| **Result** | The artifacts produced (scene graph + render) |
| **D1–D4** | Dimension scores (D5 for a live run) |
| **Turns / patches** | Turns to a clean baseline and `patch_diagram` count |
| **Blind spots** | Undocumented pitfalls hit (or "none") |

**The cardinal rule:** a below-bar result or a blind spot is a **documented gap**, never a silent hole. Either fix the draft by choosing a better scene / parameters, or record it as a gap for the next revision. When a blind spot turns out to be a repeatable trap, add it to `references/quality-playbook.md` under its `F·C` cell so the next caller does not have to discover it.

## 7. What a good result looks like

The bar is the `references/corpus/` set: canonical, warning-free diagrams, one or more per family, that re-render identically from their scene graph and use no manual coordinates. A run "meets the bar" when its output is comparable in clarity and idiom to the matching corpus entry — and reaches it economically.
