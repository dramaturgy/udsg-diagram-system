# Draw an activity diagram with a decision, a fork/join and a terminal state.

**Probe:** `T1-F4-activity` · **Cell:** `F4·C4` · **Tier:** 1 · **Provenance:** corpus:uml-activity (F4)

---

## User

Draw an activity diagram with a decision, a fork/join and a terminal state.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F4-activity",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `409.5×1020` · fields 1 · regions 15 · paths 15 · glyphs 15
→ paths: path_backorder_to_merge_stock (bottom→top, bends 0); path_check_to_backorder (right→top, bends 1); path_check_to_ship (bottom→top, bends 0); path_confirm_to_delivered (bottom→top, bends 0); path_delivered_to_aborted (right→top, bends 1); path_delivered_to_done (bottom→top, bends 0); path_fork1_to_invoice (bottom→top, bends 0); path_fork1_to_notify (bottom→top, bends 0); path_invoice_to_join1 (bottom→top, bends 0); path_join1_to_confirm (bottom→top, bends 0); path_merge_stock_to_fork1 (bottom→top, bends 0); path_notify_to_join1 (bottom→top, bends 0); path_receive_to_check (bottom→top, bends 0); path_ship_to_merge_stock (bottom→left, bends 1); path_start_to_receive (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `409.5×1020`, fields 1 · regions 15 · paths 15 · glyphs 15. Paths: path_backorder_to_merge_stock (bottom→top, bends 0); path_check_to_backorder (right→top, bends 1); path_check_to_ship (bottom→top, bends 0); path_confirm_to_delivered (bottom→top, bends 0); path_delivered_to_aborted (right→top, bends 1); path_delivered_to_done (bottom→top, bends 0); path_fork1_to_invoice (bottom→top, bends 0); path_fork1_to_notify (bottom→top, bends 0); path_invoice_to_join1 (bottom→top, bends 0); path_join1_to_confirm (bottom→top, bends 0); path_merge_stock_to_fork1 (bottom→top, bends 0); path_notify_to_join1 (bottom→top, bends 0); path_receive_to_check (bottom→top, bends 0); path_ship_to_merge_stock (bottom→left, bends 1); path_start_to_receive (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
