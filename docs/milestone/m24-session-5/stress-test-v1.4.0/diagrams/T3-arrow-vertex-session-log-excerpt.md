# Connect a box to a diamond decision and back.

**Probe:** `T3-arrow-vertex` · **Cell:** `F1·C8` · **Tier:** 3 · **Provenance:** flowchart TB — box → diamond → outcomes

---

## User

Connect a box to a diamond decision and back.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": {
    "macro": "flowchart",
    "themeId": "blueprint-light",
    "direction": "TB",
    "nodes": [
      {
        "id": "start",
        "label": "Receive Request"
      },
      {
        "id": "check",
        "label": "Authorized?",
        "shape": "diamond"
      },
      {
        "id": "grant",
        "label": "Grant"
      },
      {
        "id": "deny",
        "label": "Deny"
      }
    ],
    "edges": [
      {
        "from": "start",
        "to": "check"
      },
      {
        "from": "check",
        "to": "grant",
        "label": "yes"
      },
      {
        "from": "check",
        "to": "deny",
        "label": "no"
      }
    ]
  },
  "outputPath": "T3-arrow-vertex",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `268.97×348.4` · fields 1 · regions 4 · paths 3 · glyphs 6
→ paths: path_check_to_deny (bottom→top, bends 0); path_check_to_grant (bottom→top, bends 0); path_start_to_check (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `268.97×348.4`, fields 1 · regions 4 · paths 3 · glyphs 6. Paths: path_check_to_deny (bottom→top, bends 0); path_check_to_grant (bottom→top, bends 0); path_start_to_check (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
