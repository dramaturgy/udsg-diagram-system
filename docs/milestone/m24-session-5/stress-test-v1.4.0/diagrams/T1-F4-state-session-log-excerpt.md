# Draw a state machine with a composite state and a self-transition.

**Probe:** `T1-F4-state` · **Cell:** `F4·C4` · **Tier:** 1 · **Provenance:** corpus:uml-state (F4)

---

## User

Draw a state machine with a composite state and a self-transition.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F4-state",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `354.57×856.29` · fields 2 · regions 9 · paths 8 · glyphs 15
→ paths: path_check_to_processing (bottom→top, bends 0); path_check_to_resume (right→top, bends 1); path_commit_to_validate (bottom→top, bends 0); path_idle_to_check (bottom→top, bends 0); path_idle_to_idle (right→right, bends 2); path_processing_to_done (bottom→top, bends 0); path_start_to_idle (bottom→top, bends 0); path_validate_to_commit (top→bottom, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `354.57×856.29`, fields 2 · regions 9 · paths 8 · glyphs 15. Paths: path_check_to_processing (bottom→top, bends 0); path_check_to_resume (right→top, bends 1); path_commit_to_validate (bottom→top, bends 0); path_idle_to_check (bottom→top, bends 0); path_idle_to_idle (right→right, bends 2); path_processing_to_done (bottom→top, bends 0); path_start_to_idle (bottom→top, bends 0); path_validate_to_commit (top→bottom, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
