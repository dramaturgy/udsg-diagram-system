# Place card B a fixed offset below card A, then center B on A.

**Probe:** `T2-offset-order` · **Cell:** `F1·C2` · **Tier:** 2 · **Provenance:** flowchart + offset then align

---

## User

Place card B a fixed offset below card A, then center B on A.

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
  "outputPath": "T2-offset-order",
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
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-offset-order.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/operators/constraints/-",
      "value": {
        "id": "cst_offset",
        "type": "offset",
        "entityId": "reg_n3",
        "referenceEntityId": "reg_n2",
        "delta": {
          "dx": 26,
          "dy": 0
        }
      }
    }
  ],
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[{"code":"PATH_CROSSING","message":"Paths \"path_n1_to_n2\" and \"path_n1_to_n3\" cross at 1 interior segment intersection(s).","entityIds":["path_n1_to_n2","path_n1_to_n3"],"indices":[0,1]},{"code":"PATH_THROUGH_LABEL","message":"Path \"path_n1_to_n3\" crosses the label of node \"reg_n2\".","entityIds":["path_n1_to_n3","reg_n2"],"indices":[3]},{"code":"REGION_OVERLAP","message":"Regions \"reg_n2\" and \"reg_n3\" overlap by ~1600.17px².","entityIds":["reg_n2","reg_n3"]}]` · canvas `288.2×209.6` · fields 1 · regions 3 · paths 2 · glyphs 3
→ paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→left, bends 3)

**Step 3 — `patch_diagram`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-offset-order.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/operators/constraints/-",
      "value": {
        "id": "cst_align",
        "type": "align",
        "entityIds": [
          "reg_n1",
          "reg_n2"
        ],
        "axis": "x",
        "mode": "center"
      }
    }
  ],
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `288.2×209.6` · fields 1 · regions 3 · paths 2 · glyphs 3
→ paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→left, bends 3)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `288.2×209.6`, fields 1 · regions 3 · paths 2 · glyphs 3. Paths: path_n1_to_n2 (bottom→top, bends 0); path_n1_to_n3 (bottom→left, bends 3).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
