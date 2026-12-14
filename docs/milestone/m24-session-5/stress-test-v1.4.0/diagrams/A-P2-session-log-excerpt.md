# Package diagram: center pkg_ui under pkg_core; the whole subtree must translate rigidly and the port stay pinned.

**Probe:** `A-P2` · **Cell:** `F1·C2` · **Tier:** anchor · **Provenance:** M23 P2-package (v1.3.7)

---

## User

Package diagram: center pkg_ui under pkg_core; the whole subtree must translate rigidly and the port stay pinned.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "A-P2",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `551.82×409` · fields 1 · regions 9 · paths 0 · glyphs 6
→ paths: (none)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `551.82×409`, fields 1 · regions 9 · paths 0 · glyphs 6. Paths: (none).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
