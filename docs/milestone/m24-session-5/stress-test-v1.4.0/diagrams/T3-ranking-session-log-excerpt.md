# Draw an order-fulfilment flow with two rework loops, left to right.

**Probe:** `T3-ranking` · **Cell:** `F1·C8` · **Tier:** 3 · **Provenance:** flowchart LR — 13 nodes, two rework loops

---

## User

Draw an order-fulfilment flow with two rework loops, left to right.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": {
    "macro": "flowchart",
    "themeId": "blueprint-light",
    "direction": "LR",
    "nodes": [
      {
        "id": "order_in",
        "label": "Order In"
      },
      {
        "id": "fraud",
        "label": "Fraud Check"
      },
      {
        "id": "manual",
        "label": "Manual Review"
      },
      {
        "id": "pay",
        "label": "Take Payment"
      },
      {
        "id": "stock",
        "label": "Check Stock"
      },
      {
        "id": "backorder",
        "label": "Backorder"
      },
      {
        "id": "notify",
        "label": "Notify Customer"
      },
      {
        "id": "restock",
        "label": "Restock"
      },
      {
        "id": "pick",
        "label": "Pick Items"
      },
      {
        "id": "pack",
        "label": "Pack"
      },
      {
        "id": "ship",
        "label": "Ship"
      },
      {
        "id": "ship_ok",
        "label": "Shipment Confirmed"
      },
      {
        "id": "done",
        "label": "Order Fulfilled"
      }
    ],
    "edges": [
      {
        "from": "order_in",
        "to": "fraud"
      },
      {
        "from": "fraud",
        "to": "manual"
      },
      {
        "from": "fraud",
        "to": "pay"
      },
      {
        "from": "pay",
        "to": "order_in"
      },
      {
        "from": "pay",
        "to": "stock"
      },
      {
        "from": "stock",
        "to": "backorder"
      },
      {
        "from": "backorder",
        "to": "notify"
      },
      {
        "from": "notify",
        "to": "restock"
      },
      {
        "from": "restock",
        "to": "pick"
      },
      {
        "from": "stock",
        "to": "pick"
      },
      {
        "from": "pick",
        "to": "pack"
      },
      {
        "from": "pack",
        "to": "ship"
      },
      {
        "from": "ship",
        "to": "ship_ok"
      },
      {
        "from": "ship_ok",
        "to": "done"
      },
      {
        "from": "ship_ok",
        "to": "pack"
      }
    ]
  },
  "outputPath": "T3-ranking",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `1846.76×302.2` · fields 1 · regions 13 · paths 15 · glyphs 13
→ paths: path_backorder_to_notify (right→left, bends 0); path_fraud_to_manual (right→bottom, bends 1); path_fraud_to_pay (bottom→top, bends 2); path_notify_to_restock (right→left, bends 0); path_order_in_to_fraud (left→right, bends 0); path_pack_to_ship (right→left, bends 0); path_pay_to_order_in (top→left, bends 1); path_pay_to_stock (right→left, bends 0); path_pick_to_pack (right→left, bends 0); path_restock_to_pick (right→left, bends 0); path_ship_ok_to_done (right→left, bends 0); path_ship_ok_to_pack (left→right, bends 0); path_ship_to_ship_ok (right→left, bends 0); path_stock_to_backorder (right→left, bends 0); path_stock_to_pick (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `1846.76×302.2`, fields 1 · regions 13 · paths 15 · glyphs 13. Paths: path_backorder_to_notify (right→left, bends 0); path_fraud_to_manual (right→bottom, bends 1); path_fraud_to_pay (bottom→top, bends 2); path_notify_to_restock (right→left, bends 0); path_order_in_to_fraud (left→right, bends 0); path_pack_to_ship (right→left, bends 0); path_pay_to_order_in (top→left, bends 1); path_pay_to_stock (right→left, bends 0); path_pick_to_pack (right→left, bends 0); path_restock_to_pick (right→left, bends 0); path_ship_ok_to_done (right→left, bends 0); path_ship_ok_to_pack (left→right, bends 0); path_ship_to_ship_ok (right→left, bends 0); path_stock_to_backorder (right→left, bends 0); path_stock_to_pick (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
