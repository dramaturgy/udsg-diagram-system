# Draw a request/reply sequence between a client and an API with a self-call.

**Probe:** `T1-F2-sequence` · **Cell:** `F2·C4` · **Tier:** 1 · **Provenance:** corpus:auth-sequence (F2)

---

## User

Draw a request/reply sequence between a client and an API with a self-call.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F2-sequence",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `570.24×365.6` · fields 1 · regions 6 · paths 6 · glyphs 6
→ paths: path_lifeline_api (bottom→center, bends 0); path_lifeline_client (bottom→center, bends 0); path_msg_m1_login (right→left, bends 0); path_msg_m2_self_validate (right→right, bends 2); path_msg_m3_self_done (right→right, bends 2); path_msg_m4_jwt (left→right, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `570.24×365.6`, fields 1 · regions 6 · paths 6 · glyphs 6. Paths: path_lifeline_api (bottom→center, bends 0); path_lifeline_client (bottom→center, bends 0); path_msg_m1_login (right→left, bends 0); path_msg_m2_self_validate (right→right, bends 2); path_msg_m3_self_done (right→right, bends 2); path_msg_m4_jwt (left→right, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
