# Draw our order process as a left-to-right swimlane across two teams.

**Probe:** `T1-F1-swimlane` · **Cell:** `F1·C4` · **Tier:** 1 · **Provenance:** corpus:swimlane (F1)

---

## User

Draw our order process as a left-to-right swimlane across two teams.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F1-swimlane",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `922.84×225.6` · fields 1 · regions 6 · paths 3 · glyphs 8
→ paths: path_order_to_validate (bottom→left, bends 1); path_ship_to_notify (right→bottom, bends 1); path_validate_to_ship (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `922.84×225.6`, fields 1 · regions 6 · paths 3 · glyphs 8. Paths: path_order_to_validate (bottom→left, bends 1); path_ship_to_notify (right→bottom, bends 1); path_validate_to_ship (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
