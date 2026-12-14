# Space these three flow steps evenly with a distribute constraint (layered flow).

**Probe:** `T2-distribute-topological` · **Cell:** `F1·C1` · **Tier:** 2 · **Provenance:** flowchart (topological) + distribute constraint

---

## User

Space these three flow steps evenly with a distribute constraint (layered flow).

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
  "outputPath": "T2-distribute-topological",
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
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-distribute-topological.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/operators/constraints/-",
      "value": {
        "id": "cst_dist",
        "type": "distribute",
        "entityIds": [
          "reg_n2",
          "reg_n3"
        ],
        "axis": "x",
        "monotonic": false,
        "gapToken": "space.lg"
      }
    }
  ],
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
