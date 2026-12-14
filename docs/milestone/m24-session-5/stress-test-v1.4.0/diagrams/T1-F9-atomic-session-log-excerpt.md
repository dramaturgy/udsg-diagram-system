# Compose a custom diagram from raw primitives: a container holding three labelled cards with connectors.

**Probe:** `T1-F9-atomic` · **Cell:** `F9·C4` · **Tier:** 1 · **Provenance:** authored raw composition (F9)

---

## User

Compose a custom diagram from raw primitives: a container holding three labelled cards with connectors.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F9-atomic",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `430.14×144.8` · fields 1 · regions 4 · paths 2 · glyphs 3
→ paths: path_a_b (right→left, bends 0); path_b_c (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `430.14×144.8`, fields 1 · regions 4 · paths 2 · glyphs 3. Paths: path_a_b (right→left, bends 0); path_b_c (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
