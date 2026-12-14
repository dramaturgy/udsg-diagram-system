# Draw two components wired by a dependency arrow to a deployment node.

**Probe:** `T1-F3-component` · **Cell:** `F3·C4` · **Tier:** 1 · **Provenance:** corpus:component-model (F3)

---

## User

Draw two components wired by a dependency arrow to a deployment node.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F3-component",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `625.36×133.6` · fields 1 · regions 7 · paths 2 · glyphs 8
→ paths: path_api_to_db (right→left, bends 0); path_web_to_api (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `625.36×133.6`, fields 1 · regions 7 · paths 2 · glyphs 8. Paths: path_api_to_db (right→left, bends 0); path_web_to_api (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
