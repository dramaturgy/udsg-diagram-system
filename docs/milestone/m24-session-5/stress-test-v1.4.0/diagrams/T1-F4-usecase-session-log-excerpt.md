# Draw a use case diagram with actors outside a system boundary.

**Probe:** `T1-F4-usecase` · **Cell:** `F4·C4` · **Tier:** 1 · **Provenance:** corpus:uml-usecase (F4)

---

## User

Draw a use case diagram with actors outside a system boundary.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F4-usecase",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `1527.65×386.03` · fields 1 · regions 7 · paths 7 · glyphs 11
→ paths: path_checkout_to_browse (right→top, bends 1); path_checkout_to_pay (right→left, bends 0); path_customer_to_browse (right→left, bends 0); path_customer_to_checkout (right→bottom, bends 1); path_customer_to_express_checkout (right→bottom, bends 1); path_express_checkout_to_checkout (right→top, bends 1); path_pay_to_payment_gateway (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `1527.65×386.03`, fields 1 · regions 7 · paths 7 · glyphs 11. Paths: path_checkout_to_browse (right→top, bends 1); path_checkout_to_pay (right→left, bends 0); path_customer_to_browse (right→left, bends 0); path_customer_to_checkout (right→bottom, bends 1); path_customer_to_express_checkout (right→bottom, bends 1); path_express_checkout_to_checkout (right→top, bends 1); path_pay_to_payment_gateway (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
