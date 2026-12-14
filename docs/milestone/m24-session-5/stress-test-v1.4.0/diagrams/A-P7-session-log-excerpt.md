# Dense order-fulfilment flow, 13 nodes, two rework loops, keep it clean.

**Probe:** `A-P7` · **Cell:** `F1·C8` · **Tier:** anchor · **Provenance:** M23 P7-flowchart (v1.3.7)

---

## User

Dense order-fulfilment flow, 13 nodes, two rework loops, keep it clean.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "A-P7",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `3105.6×388` · fields 1 · regions 16 · paths 16 · glyphs 26
→ paths: path_e1 (right→left, bends 0); path_e10 (right→left, bends 0); path_e11 (right→top, bends 1); path_e12 (right→bottom, bends 1); path_e13 (right→left, bends 0); path_e14 (right→left, bends 0); path_e15 (top→top, bends 2); path_e16 (right→bottom, bends 1); path_e2 (bottom→left, bends 1); path_e3 (right→left, bends 0); path_e4 (top→top, bends 2); path_e5 (right→left, bends 0); path_e6 (top→left, bends 1); path_e7 (right→left, bends 0); path_e8 (right→left, bends 0); path_e9 (bottom→top, bends 2)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `3105.6×388`, fields 1 · regions 16 · paths 16 · glyphs 26. Paths: path_e1 (right→left, bends 0); path_e10 (right→left, bends 0); path_e11 (right→top, bends 1); path_e12 (right→bottom, bends 1); path_e13 (right→left, bends 0); path_e14 (right→left, bends 0); path_e15 (top→top, bends 2); path_e16 (right→bottom, bends 1); path_e2 (bottom→left, bends 1); path_e3 (right→left, bends 0); path_e4 (top→top, bends 2); path_e5 (right→left, bends 0); path_e6 (top→left, bends 1); path_e7 (right→left, bends 0); path_e8 (right→left, bends 0); path_e9 (bottom→top, bends 2).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
