# Draw a timing diagram of two lifelines changing state over time.

**Probe:** `T1-F5-timing` · **Cell:** `F5·C4` · **Tier:** 1 · **Provenance:** corpus:uml-timing (F5)

---

## User

Draw a timing diagram of two lifelines changing state over time.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F5-timing",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `1381.67×636.8` · fields 1 · regions 43 · paths 11 · glyphs 32
→ paths: path_msg_ack (top→bottom, bends 0); path_msg_dispatch (bottom→top, bends 0); path_msg_req (bottom→top, bends 0); path_trans_client_0 (right→left, bends 0); path_trans_client_1 (right→left, bends 0); path_trans_client_3 (right→left, bends 0); path_trans_gateway_0 (right→left, bends 0); path_trans_gateway_1 (right→left, bends 0); path_trans_gateway_2 (right→left, bends 0); path_trans_worker_0 (right→left, bends 0); path_trans_worker_1 (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `1381.67×636.8`, fields 1 · regions 43 · paths 11 · glyphs 32. Paths: path_msg_ack (top→bottom, bends 0); path_msg_dispatch (bottom→top, bends 0); path_msg_req (bottom→top, bends 0); path_trans_client_0 (right→left, bends 0); path_trans_client_1 (right→left, bends 0); path_trans_client_3 (right→left, bends 0); path_trans_gateway_0 (right→left, bends 0); path_trans_gateway_1 (right→left, bends 0); path_trans_gateway_2 (right→left, bends 0); path_trans_worker_0 (right→left, bends 0); path_trans_worker_1 (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
