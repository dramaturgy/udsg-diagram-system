# Draw a four-axis radar chart with a data polygon and axis labels.

**Probe:** `T1-F7-radar` · **Cell:** `F7·C4` · **Tier:** 1 · **Provenance:** corpus:radar (F7)

---

## User

Draw a four-axis radar chart with a data polygon and axis labels.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F7-radar",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `543.93×480.8` · fields 1 · regions 10 · paths 8 · glyphs 5
→ paths: path_d0 (center→center, bends 0); path_d1 (center→center, bends 0); path_d2 (center→center, bends 0); path_d3 (center→center, bends 0); path_spoke0 (center→center, bends 0); path_spoke1 (center→center, bends 0); path_spoke2 (center→center, bends 0); path_spoke3 (center→center, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `543.93×480.8`, fields 1 · regions 10 · paths 8 · glyphs 5. Paths: path_d0 (center→center, bends 0); path_d1 (center→center, bends 0); path_d2 (center→center, bends 0); path_d3 (center→center, bends 0); path_spoke0 (center→center, bends 0); path_spoke1 (center→center, bends 0); path_spoke2 (center→center, bends 0); path_spoke3 (center→center, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
