# Draw a layered approval flow with a yes/no decision branch.

**Probe:** `T1-F1-flow` · **Cell:** `F1·C4` · **Tier:** 1 · **Provenance:** corpus:flowchart (F1)

---

## User

Draw a layered approval flow with a yes/no decision branch.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F1-flow",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `364.94×445.2` · fields 1 · regions 5 · paths 4 · glyphs 7
→ paths: path_auth_to_decision (bottom→top, bends 0); path_decision_to_deny (right→top, bends 1); path_decision_to_grant (bottom→top, bends 0); path_request_to_auth (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `364.94×445.2`, fields 1 · regions 5 · paths 4 · glyphs 7. Paths: path_auth_to_decision (bottom→top, bends 0); path_decision_to_deny (right→top, bends 1); path_decision_to_grant (bottom→top, bends 0); path_request_to_auth (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
