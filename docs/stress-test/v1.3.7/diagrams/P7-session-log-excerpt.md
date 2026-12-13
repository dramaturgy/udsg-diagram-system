# Order fulfillment flowchart SVG

**Session ID:** ses_d90712cbaffeI2jcaEeQKDKxqs
**Created:** 12/13/2026, 8:19:20 PM
**Updated:** 12/13/2026, 8:21:56 PM

---

## User

Can you draw our order-fulfillment process as a left-to-right flowchart and save it to `diagrams/P7-flowchart.svg`? I want to paste it into the ops runbook.

Here's how it goes: an order comes in, gets screened by fraud review, then we validate payment and check inventory. If payment fails, we send it back to the start to retry. If we're out of stock, we create a backorder, notify the customer, and wait for restock before rejoining the main flow. If it's in stock, we pick, pack, and ship — and if a shipment fails, we loop back to packing to try again. Separately, any order flagged by fraud review goes to a manual review step that rejoins right before shipping.

---

## Assistant

I'll load the diagramming skill to do this properly.

---

## Assistant

I've got the diagram tooling. This is a multi-branch flow with two rework loops, so let me lay out the structure and build a clean baseline.

Here's the element map I'm compiling from your description:

**Nodes**

| ID | Element | Shape | Role |
|:--|:--|:--|:--|
| N1 | Order Received | rect | accent (entry) |
| N2 | Fraud Review | diamond | decision |
| N3 | Manual Review | rect | primary |
| N4 | Validate Payment | diamond | decision |
| N5 | Check Inventory | diamond | decision |
| N6 | Create Backorder | rect | primary |
| N7 | Notify Customer | rect | primary |
| N8 | Wait for Restock | rect | primary |
| N9 | Pick Items | rect | primary |
| N10 | Pack Order | rect | primary |
| N11 | Ship Order | rect | primary |
| N12 | Shipment OK? | diamond | decision |
| N13 | Order Fulfilled | rect | success (terminal) |

**Connections**

| ID | From → To | Label |
|:--|:--|:--|
| E1 | N1 → N2 | |
| E2 | N2 → N3 | flagged |
| E3 | N2 → N4 | clear |
| E4 | N4 → N1 | payment failed (retry) |
| E5 | N4 → N5 | paid |
| E6 | N5 → N6 | out of stock |
| E7 | N6 → N7 | |
| E8 | N7 → N8 | |
| E9 | N8 → N9 | restocked |
| E10 | N5 → N9 | in stock |
| E11 | N9 → N10 | |
| E12 | N10 → N11 | |
| E13 | N11 → N12 | |
| E14 | N12 → N13 | success |
| E15 | N12 → N10 | failed (retry packing) |
| E16 | N3 → N11 | cleared (rejoins pre-ship) |

Now rendering the baseline.

---

## Assistant

Baseline rendered, but two issues: the entry node got ranked into the middle (cycle-handling quirk from the two rework loops) and there are two collinear-overlap warnings. Let me check the spec for how cycles/ranking are handled before I patch.

---

## Assistant

The baseline flow reads okay but the entry node got ranked into the middle because the two rework loops confuse the cycle handling. The spec says lane/track mode handles cycles deterministically via `column`, so let me lock the left-to-right order explicitly.

---

## Assistant

Good — entry node is now correct, but flattening everything into one lane makes the branches read as a single linear path (misleading). Let me separate the two exception branches into their own swimlane bands so the main line stays visually clean.

---

## Assistant

Much better — main flow is clean and both exception branches sit in their own bands. Only two `SEGMENT_ON_BORDER` warnings remain (the "out of stock" edge runs along a lane divider). Let me inspect the sidecar to patch that port.

---

## Assistant

Done — the flowchart is saved and warning-free. Here's the result:

**Files written**
- `diagrams/P7-flowchart.svg` ← the file you asked for
- `diagrams/P7-flowchart.png` (preview)
- `diagrams/P7-flowchart.udsg.json` (editable sidecar for future tweaks)

**How it reads (left → right)**

- **Main Flow** (middle band): Order Received → Fraud Review → Validate Payment → Check Inventory → *(in stock)* → Pick Items → Pack Order → Ship Order → Shipment OK? → *(success)* → Order Fulfilled
- **Backorder Branch** (top band): Check Inventory → *(out of stock)* → Create Backorder → Notify Customer → Wait for Restock → *(restocked)* rejoins at Pick Items
- **Fraud Review Branch** (bottom band): Fraud Review → *(flagged)* → Manual Review → *(cleared)* rejoins right before Ship Order
- **Rework loops**: Validate Payment → *(payment failed)* → back to Order Received; Shipment OK? → *(failed)* → back to Pack Order

Resolved routing (from solver telemetry, all `bendCount ≤ 2`):

| Edge | From → To | Label | Ports | Bends |
|:--|:--|:--|:--|:--|
| e1 | Order Received → Fraud Review | | R→L | 0 |
| e2 | Fraud Review → Manual Review | flagged | B→L | 1 |
| e3 | Fraud Review → Validate Payment | clear | R→L | 0 |
| e4 | Validate Payment → Order Received | payment failed | T→T | 2 |
| e5 | Validate Payment → Check Inventory | paid | R→L | 0 |
| e6 | Check Inventory → Create Backorder | out of stock | T→L | 1 |
| e7 | Create Backorder → Notify Customer | | R→L | 0 |
| e8 | Notify Customer → Wait for Restock | | R→L | 0 |
| e9 | Wait for Restock → Pick Items | restocked | B→T | 2 |
| e10 | Check Inventory → Pick Items | in stock | R→L | 0 |
| e11 | Pick Items → Pack Order | | R→T | 1 |
| e12 | Pack Order → Ship Order | | R→B | 1 |
| e13 | Ship Order → Shipment OK? | | R→L | 0 |
| e14 | Shipment OK? → Order Fulfilled | success | R→L | 0 |
| e15 | Shipment OK? → Pack Order | failed | T→T | 2 |
| e16 | Manual Review → Ship Order | cleared | R→B | 1 |

**Assumptions I made** (easy to change): "wait for restock" rejoins at **Pick Items**; "manual review" rejoins at **Ship Order** (right before shipping); I added a terminal **Order Fulfilled** node so the success path has an endpoint. I also grouped the two exception paths into swimlane bands so the main line doesn't read as one linear sequence — the layout is otherwise a plain LR flowchart.

A couple of optional polish items if you want them:
1. **Straighten the main line** so Pick → Pack → Ship sit collinear (Pack currently dips below because of the shipment-retry loop) — one alignment constraint fixes it.
2. **Drop the swimlane bands/labels** for a flatter, single-track flowchart if the runbook prefers that.
3. **Re-theme** for print (`monochrome-print`) or swap to dark.

Want me to apply any of those?
