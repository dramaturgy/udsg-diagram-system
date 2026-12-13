# Decision connectors on locked ports

**Session ID:** ses_d9098fdbaffev8Y1AXFRhDG2HO
**Created:** 12/13/2026, 7:35:51 PM
**Updated:** 12/13/2026, 7:36:08 PM

---

## User

Use the universal-diagram skill to create a flowchart at `diagrams/P4-flowchart.svg` (TB) where a decision diamond `check` has two outgoing edges: `check → backorder` locked to `check`'s **right** port, and `check → proceed` locked to its **bottom** port.
From the `layout` telemetry, report `startPort`/`endPort`/`bendCount` for both connectors and `warnings[]`. Does `check→backorder` stays a **1-bend L-route** (not collapsed into a straight row) and `warnings` empty? 

---

## Assistant

I'll start by loading the universal-diagram skill to understand the UDSG system.



---

## Assistant

I have the skill loaded. Now let me find the UDSG MCP tools.



---

## Assistant

Let me check the flowchart macro schema in the catalog.



---

## Assistant





---

## Assistant

Now I understand the flowchart schema. Let me build the TB flowchart with the port-locked decision branches.



---

## Assistant

Done — the diagram rendered cleanly on the first pass, so no warning-cleanup patches were needed.

## Result: `diagrams/P4-flowchart.svg` (TB)

Decision diamond `check` ("In Stock?") branches to `proceed` (below) and `backorder` (right/below), starting from `Order Received`.

### Connector telemetry (`layout.paths`)

| Connector | Locked port | startPort | endPort | bendCount |
| :--- | :--- | :--- | :--- | :--- |
| `check → backorder` | check **right** | `right` | `top` | **1** |
| `check → proceed` | check **bottom** | `bottom` | `top` | 0 |

- **`warnings[]`: `[]`** (empty — no `PATH_CROSSING`, `PATH_THROUGH_PORT`, `LABEL_OVERLAP`, etc.)

### Answers to your questions
- **Does `check → backorder` stay a 1-bend L-route?** ✅ **Yes.** The lock to `check`'s `right` port resolved as `startPort: "right"` → `endPort: "top"` with `bendCount: 1`. `backorder` sits a rank below and to the right, so the route exits the diamond's right vertex, runs horizontally, then elbows down into the top of `backorder` — a true 1-bend L. It did **not** collapse into a 0-bend straight row (that would require `backorder` to share `check`'s row, which the TB ranking avoided).
- **Are the ports honored?** ✅ Both requested faces were honored: `check → backorder` starts on `right`; `check → proceed` starts on `bottom`.
- **Is `warnings` empty?** ✅ **Yes**, `warnings: []`.

Artifacts written: `diagrams/P4-flowchart.svg`, `diagrams/P4-flowchart.png`, `diagrams/P4-flowchart.udsg.json`.

Optional next steps (all patchable against the sidecar):
1. Style the branches semantically — e.g. make `check → backorder` dashed (`kind: "async"`) to signal the exception path.
2. Add a `Create Backorder → Proceed to Fulfillment` rejoin edge so the out-of-stock path reconverges.
3. Swap the theme via `switch_theme` (e.g. `monochrome-print` for print).
