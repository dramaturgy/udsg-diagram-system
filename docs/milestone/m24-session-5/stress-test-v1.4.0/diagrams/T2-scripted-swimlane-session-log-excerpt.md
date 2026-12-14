# T2-scripted-swimlane

**Probe:** `T2-scripted-swimlane` · **Cell:** `F1·C4` · **Tier:** 2 · **Provenance:** S4 scripted: flowchart swimlane + tokenOverrides patch

---

## User

(fixed scripted input)

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": {
    "macro": "flowchart",
    "themeId": "blueprint-light",
    "direction": "LR",
    "lanes": [
      {
        "id": "customer",
        "label": "Customer"
      },
      {
        "id": "fulfilment",
        "label": "Fulfilment"
      }
    ],
    "nodes": [
      {
        "id": "order",
        "label": "Place Order",
        "laneId": "customer",
        "semanticRole": "entity.accent",
        "column": 0
      },
      {
        "id": "validate",
        "label": "Validate Stock",
        "laneId": "fulfilment",
        "column": 1
      },
      {
        "id": "ship",
        "label": "Ship Order",
        "laneId": "fulfilment",
        "column": 2
      },
      {
        "id": "notify",
        "label": "Notify Customer",
        "laneId": "customer",
        "column": 3
      }
    ],
    "edges": [
      {
        "from": "order",
        "to": "validate",
        "label": "submit"
      },
      {
        "from": "validate",
        "to": "ship"
      },
      {
        "from": "ship",
        "to": "notify",
        "label": "tracking"
      }
    ]
  },
  "outputPath": "T2-scripted-swimlane",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `922.84×225.6` · fields 1 · regions 6 · paths 3 · glyphs 8
→ paths: path_order_to_validate (bottom→left, bends 1); path_ship_to_notify (right→bottom, bends 1); path_validate_to_ship (right→left, bends 0)

**Step 2 — `patch_diagram`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-scripted-swimlane.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/entities/regions/reg_ship/tokenOverrides",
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

→ warnings `[]` · canvas `922.84×225.6` · fields 1 · regions 6 · paths 3 · glyphs 8
→ paths: path_order_to_validate (bottom→left, bends 1); path_ship_to_notify (right→bottom, bends 1); path_validate_to_ship (right→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `922.84×225.6`, fields 1 · regions 6 · paths 3 · glyphs 8. Paths: path_order_to_validate (bottom→left, bends 1); path_ship_to_notify (right→bottom, bends 1); path_validate_to_ship (right→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
