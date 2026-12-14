# Package diagram layout alignment and translation

_**excerpt:**_

---

## Assistant

Done. The diagram is rendered warning-free.

## What I built

Created via the `structure` macro, then refined with `patch_diagram` (Recipe‑5 pattern: a vertical-order constraint + the requested x‑alignment):

- **`pkg_core`** — package, with a border-mounted **`left` port `api`** (`reg_port_pkg_core_api`, straddling the host's left border).
- **`pkg_internal`** — nested sub-package inside `pkg_core`.
- **`CoreService`**, **`CoreStore`** — the two classes inside `pkg_internal`.
- **`pkg_ui`** — sibling package, centred on `pkg_core`'s x-axis.
- Added constraints: `cst_offset_ui` (places `pkg_ui` below `pkg_core`) + the requested **`cst_align_pkg`** `{ type: "align", entityIds: ["reg_node_pkg_ui","reg_node_pkg_core"], axis: "x", mode: "center" }`.

Artifacts: `diagrams/P2-package.svg`, `diagrams/P2-package.png`, `diagrams/P2-package.udsg.json`

## `layout` AABBs (px)

| Entity | id | x | y | width | height |
|---|---|---|---|---|---|
| pkg_core | `reg_node_pkg_core` | 46.63 | 79.40 | 473.19 | 189.20 |
| pkg_ui | `reg_node_pkg_ui` | 235.22 | 317.00 | 96.00 | 60.00 |
| pkg_internal | `reg_node_pkg_internal` | 78.63 | 123.80 | 409.19 | 112.80 |
| CoreService | `reg_node_CoreService` | 110.63 | 155.80 | 123.15 | 48.80 |
| CoreStore | `reg_node_CoreStore` | 345.77 | 155.80 | 110.04 | 48.80 |
| api port | `reg_port_pkg_core_api` | 32.00 | 161.60 | 29.26 | 24.80 |

**`warnings`: `[]`** ✅

## Rigid-translation check (`pkg_core` subtree)

Deltas from the macro baseline (pre-align):

| Entity | dx | dy |
|---|---|---|
| pkg_core | **−1.375** | 0 |
| pkg_internal | **−1.375** | 0 |
| CoreService | **−1.375** | 0 |
| CoreStore | **−1.375** | 0 |
| api port | **−1.375** | 0 |

The whole `pkg_core` subtree moved as one rigid body by the **same `dx = −1.375`** (nested sub-package, both children, and the port all together), with `dy = 0`. The port stays pinned: `port.x − pkg_core.x = 32.00 − 46.63 = −14.63`, identical to the pre-align `33.37 − 48.00 = −14.63`, so `api` still straddles `pkg_core`'s left border. (`pkg_ui` itself moved `dx = −365.97, dy = +160.60` into the shared column.)

### Two notes worth flagging

1. **A bare `AlignConstraint` overlaps the two packages here.** The `structure` macro emits a `topological` field, so `pkg_core` and `pkg_ui` land in the **same Dagre rank** (side by side); a straight x-center align drives `pkg_ui` inside `pkg_core` and fires `REGION_OVERLAP`. I therefore placed `pkg_ui` *below* `pkg_core` first (offset), then applied the alignment — matching the "under … along x" intent and yielding `warnings: []`.
2. **`DistributeConstraint` is inert in this field** (Dagre owns rank placement); hence the offset rather than a distribute for the vertical order.

Want me to (a) push the two packages apart with extra clearance / re-theme (`blueprint-dark`, `sketch-whiteboard`), (b) instead anchor `pkg_core` (so `pkg_ui` is the mover), or (c) add a dependency arrow between `pkg_core` and `pkg_ui` as the ranking mechanism?
