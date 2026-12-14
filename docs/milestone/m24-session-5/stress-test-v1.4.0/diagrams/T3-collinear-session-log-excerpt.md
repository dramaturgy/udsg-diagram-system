# Draw three parallel connectors between two columns of boxes, cleanly.

**Probe:** `T3-collinear` · **Cell:** `F1·C8` · **Tier:** 3 · **Provenance:** flowchart LR — three parallel connectors

---

## User

Draw three parallel connectors between two columns of boxes, cleanly.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": {
    "macro": "flowchart",
    "themeId": "blueprint-light",
    "direction": "LR",
    "nodes": [
      {
        "id": "a1",
        "label": "Enqueue A"
      },
      {
        "id": "a2",
        "label": "Enqueue B"
      },
      {
        "id": "a3",
        "label": "Enqueue C"
      },
      {
        "id": "b1",
        "label": "Process A"
      },
      {
        "id": "b2",
        "label": "Process B"
      },
      {
        "id": "b3",
        "label": "Process C"
      }
    ],
    "edges": [
      {
        "from": "a1",
        "to": "b1"
      },
      {
        "from": "a2",
        "to": "b2"
      },
      {
        "from": "a3",
        "to": "b3"
      }
    ]
  },
  "outputPath": "T3-collinear",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `324.18×306.4` · fields 1 · regions 6 · paths 3 · glyphs 6
→ paths: path_a1_to_b1 (right→left, bends 0); path_a2_to_b2 (right→left, bends 0); path_a3_to_b3 (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `324.18×306.4`, fields 1 · regions 6 · paths 3 · glyphs 6. Paths: path_a1_to_b1 (right→left, bends 0); path_a2_to_b2 (right→left, bends 0); path_a3_to_b3 (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
