# Layered flow N1 -> {N2, N3}; align N2 to N1 on the x-center.

**Probe:** `A-P1` · **Cell:** `F1·C1/C2` · **Tier:** anchor · **Provenance:** M23 P1-flowchart (v1.3.7)

---

## User

Layered flow N1 -> {N2, N3}; align N2 to N1 on the x-center.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "A-P1",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `288.2×209.6` · fields 1 · regions 3 · paths 2 · glyphs 3
→ paths: path_N1_to_N2 (bottom→top, bends 0); path_N1_to_N3 (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `288.2×209.6`, fields 1 · regions 3 · paths 2 · glyphs 3. Paths: path_N1_to_N2 (bottom→top, bends 0); path_N1_to_N3 (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
