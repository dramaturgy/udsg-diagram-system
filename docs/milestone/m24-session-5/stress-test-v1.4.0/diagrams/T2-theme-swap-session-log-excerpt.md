# Render the flow, then switch it to a dark theme.

**Probe:** `T2-theme-swap` · **Cell:** `F1·C5` · **Tier:** 2 · **Provenance:** flowchart + switch_theme

---

## User

Render the flow, then switch it to a dark theme.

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
        "id": "n1",
        "label": "Start"
      },
      {
        "id": "n2",
        "label": "Log"
      },
      {
        "id": "n3",
        "label": "Cache"
      }
    ],
    "edges": [
      {
        "from": "n1",
        "to": "n2"
      },
      {
        "from": "n1",
        "to": "n3"
      }
    ]
  },
  "outputPath": "T2-theme-swap",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `245.89×209.6` · fields 1 · regions 3 · paths 2 · glyphs 3
→ paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→top, bends 0)

**Step 2 — `switch_theme`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-theme-swap.udsg.json",
  "themeId": "blueprint-dark",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `245.89×209.6` · fields 1 · regions 3 · paths 2 · glyphs 3
→ paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `245.89×209.6`, fields 1 · regions 3 · paths 2 · glyphs 3. Paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
