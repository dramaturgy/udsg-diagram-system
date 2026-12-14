# Give a component a wide named port that faces a peer across a fixed lane.

**Probe:** `T2-port-width` · **Cell:** `F3·C4` · **Tier:** 2 · **Provenance:** structure components + port-width patch

---

## User

Give a component a wide named port that faces a peer across a fixed lane.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": {
    "macro": "structure",
    "themeId": "blueprint-light",
    "nodes": [
      {
        "id": "u",
        "kind": "component",
        "label": "Upstream",
        "ports": [
          {
            "id": "left",
            "label": "request",
            "position": "left"
          }
        ]
      },
      {
        "id": "v",
        "kind": "component",
        "label": "Downstream",
        "ports": [
          {
            "id": "right",
            "label": "response",
            "position": "right"
          }
        ]
      }
    ],
    "relationships": [
      {
        "from": "u",
        "to": "v",
        "kind": "dependency"
      }
    ]
  },
  "outputPath": "T2-port-width",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `257×251.2` · fields 1 · regions 6 · paths 1 · glyphs 6
→ paths: path_u_to_v (bottom→top, bends 0)

**Step 2 — `patch_diagram`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-port-width.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/entities/regions/reg_port_u_left/definition/width",
      "value": 160
    }
  ],
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `337.77×251.2` · fields 1 · regions 6 · paths 1 · glyphs 6
→ paths: path_u_to_v (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `337.77×251.2`, fields 1 · regions 6 · paths 1 · glyphs 6. Paths: path_u_to_v (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
