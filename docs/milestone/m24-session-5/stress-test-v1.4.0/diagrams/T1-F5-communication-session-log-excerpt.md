# Draw a communication diagram for three objects exchanging numbered messages.

**Probe:** `T1-F5-communication` · **Cell:** `F5·C4` · **Tier:** 1 · **Provenance:** corpus:uml-communication (F5)

---

## User

Draw a communication diagram for three objects exchanging numbered messages.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F5-communication",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `969.52×136.8` · fields 1 · regions 4 · paths 3 · glyphs 9
→ paths: path_link_auth_to_auth (bottom→left, bends 2); path_link_client_to_gateway (right→left, bends 0); path_link_gateway_to_auth (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `969.52×136.8`, fields 1 · regions 4 · paths 3 · glyphs 9. Paths: path_link_auth_to_auth (bottom→left, bends 2); path_link_client_to_gateway (right→left, bends 0); path_link_gateway_to_auth (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
