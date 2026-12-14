# UDSG Reference Corpus

A set of **canonical, ready-to-reuse** examples of a well-formed UDSG diagram. Each entry ships as a pair:

- `<slug>.udsg.json` — the scene graph (`version: "1.0.0"`) accepted by `create_diagram` / `patch_diagram`.
- `<slug>.svg` — the deterministic render of that scene graph.

Every entry solves with **no layout warnings** (`warnings: []`) and re-renders identically from its `.udsg.json`, so you can treat the `.svg` as *"what good looks like"* and open the `.udsg.json` to see the declarative structure behind it. None of them use manual `(x, y)` coordinates.

Use these as starting points: lift the `.udsg.json` structure into your own `create_diagram` call, or compare your own output against them. `references/quality-playbook.md` points here for worked examples by family.

## Entries

| Entry | Family | What it shows | Built from |
| :--- | :--- | :--- | :--- |
| [`flowchart`](flowchart.udsg.json) | `F1` Flow & swimlanes | A layered decision flow: a diamond branch with a yes/no fan-out to two outcomes. | `flowchart` macro (layered flow) |
| [`swimlane`](swimlane.udsg.json) | `F1` Flow & swimlanes | Two cross-functional lanes with `column`-ordered steps and a cross-lane handoff. | `flowchart` macro (`lanes[]` → swimlane bands) |
| [`auth-sequence`](auth-sequence.udsg.json) | `F2` Temporal interactions | A request/reply exchange with a self-call activation. | `sequence` macro |
| [`sequence-fragments`](sequence-fragments.udsg.json) | `F2` Temporal interactions | `alt` / `opt` / `ref` combined fragments spanning three lifelines. | `sequence` macro (`fragments[]`) |
| [`class-model`](class-model.udsg.json) | `F3` Structural classifiers | A class hierarchy with compartments, a package, multiplicities, and a note. | `structure` macro (`class`) |
| [`component-model`](component-model.udsg.json) | `F3` Structural classifiers | Component boxes wired by dependency arrows to a deployment node. | `structure` macro (`component`) |
| [`uml-usecase`](uml-usecase.udsg.json) | `F4` Behavioral | Actors outside a dashed system boundary, use cases inside, include/extend relationships. | `usecase` macro |
| [`uml-activity`](uml-activity.udsg.json) | `F4` Behavioral | Actions, a decision, fork/join bars, a `ref` frame, and terminal pseudostates. | `activity` macro |
| [`uml-state`](uml-state.udsg.json) | `F4` Behavioral | A state machine with a composite state, pseudostates, and a self-transition. | `state` macro |
| [`uml-communication`](uml-communication.udsg.json) | `F5` Interaction | One link per participant pair with stacked, direction-prefixed messages. | `communication` macro |
| [`uml-timing`](uml-timing.udsg.json) | `F5` Interaction | A state-over-time grid with flush level bands and inter-lifeline messages. | `timing` macro |
| [`org-chart`](org-chart.udsg.json) | `F6` Hierarchies | A balanced org tree with unified shared-trunk fan-outs. | `tree` macro |
| [`ring`](ring.udsg.json) | `F7` Cyclic / polar | A numbered cyclic pipeline on a shared circle, with an outer satellite callout. | `ring` macro |
| [`radar`](radar.udsg.json) | `F7` Cyclic / polar | A four-axis radar: a center hub, radial spokes, and a `boundary_driven` data polygon. | raw `polar` field (no macro) |

## Family coverage

- **`F1` Flow & swimlanes** — [`flowchart`](flowchart.udsg.json), [`swimlane`](swimlane.udsg.json)
- **`F2` Temporal interactions** — [`auth-sequence`](auth-sequence.udsg.json), [`sequence-fragments`](sequence-fragments.udsg.json)
- **`F3` Structural classifiers** — [`class-model`](class-model.udsg.json), [`component-model`](component-model.udsg.json)
- **`F4` Behavioral** — [`uml-usecase`](uml-usecase.udsg.json), [`uml-activity`](uml-activity.udsg.json), [`uml-state`](uml-state.udsg.json)
- **`F5` Interaction** — [`uml-communication`](uml-communication.udsg.json), [`uml-timing`](uml-timing.udsg.json)
- **`F6` Hierarchies** — [`org-chart`](org-chart.udsg.json)
- **`F7` Cyclic / polar** — [`ring`](ring.udsg.json), [`radar`](radar.udsg.json)

For non-macro domains not represented here (Venn sets, Sankey flows, matrices, pyramids), start from the copy-ready snippets in `references/recipes/`.
