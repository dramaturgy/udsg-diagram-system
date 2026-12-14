# Draw a class hierarchy with compartments, multiplicities and a note.

**Probe:** `T1-F3-class` · **Cell:** `F3·C4` · **Tier:** 1 · **Provenance:** corpus:class-model (F3)

---

## User

Draw a class hierarchy with compartments, multiplicities and a note.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F3-class",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `833.57×822.4` · fields 1 · regions 14 · paths 3 · glyphs 14
→ paths: path_note_note_pkce_to_oauth_client (bottom→top, bends 0); path_rel_implements (right→top, bends 1); path_rel_owns (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `833.57×822.4`, fields 1 · regions 14 · paths 3 · glyphs 14. Paths: path_note_note_pkce_to_oauth_client (bottom→top, bends 0); path_rel_implements (right→top, bends 1); path_rel_owns (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
