# Two components with opposing wide named ports joined by a dependency.

**Probe:** `A-P3` · **Cell:** `F3·C4` · **Tier:** anchor · **Provenance:** M23 P3-component (v1.3.7)

---

## User

Two components with opposing wide named ports joined by a dependency.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "A-P3",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `665.53×133.6` · fields 1 · regions 6 · paths 1 · glyphs 6
→ paths: path_u_to_v (left→right, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `665.53×133.6`, fields 1 · regions 6 · paths 1 · glyphs 6. Paths: path_u_to_v (left→right, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
