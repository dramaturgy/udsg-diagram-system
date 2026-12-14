# Decision diamond with a branch locked to the right port.

**Probe:** `A-P4` · **Cell:** `F1·C3` · **Tier:** anchor · **Provenance:** M23 P4-flowchart (v1.3.7)

---

## User

Decision diamond with a branch locked to the right port.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "A-P4",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `519.05×373.6` · fields 1 · regions 4 · paths 3 · glyphs 7
→ paths: path_check_to_backorder (right→top, bends 1); path_check_to_proceed (bottom→top, bends 0); path_start_to_check (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `519.05×373.6`, fields 1 · regions 4 · paths 3 · glyphs 7. Paths: path_check_to_backorder (right→top, bends 1); path_check_to_proceed (bottom→top, bends 0); path_start_to_check (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
