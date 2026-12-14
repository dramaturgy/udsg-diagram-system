# Build the flow, then relabel a node and add a highlight in follow-up turns.

**Probe:** `T2-multiturn-refine` · **Cell:** `F1·C6` · **Tier:** 2 · **Provenance:** flowchart + relabel & highlight patches

---

## User

Build the flow, then relabel a node and add a highlight in follow-up turns.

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
  "outputPath": "T2-multiturn-refine",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `245.89×209.6` · fields 1 · regions 3 · paths 2 · glyphs 3
→ paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→top, bends 0)

**Step 2 — `patch_diagram`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-multiturn-refine.udsg.json",
  "patch": [
    {
      "op": "replace",
      "path": "/entities/glyphs/glyph_n2/content/text",
      "value": "Audit Log"
    },
    {
      "op": "add",
      "path": "/entities/regions/reg_n2/tokenOverrides",
      "value": {
        "fill": "{primitives.color.rose.50}"
      }
    }
  ],
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `289.98×209.6` · fields 1 · regions 3 · paths 2 · glyphs 3
→ paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `289.98×209.6`, fields 1 · regions 3 · paths 2 · glyphs 3. Paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
