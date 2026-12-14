# T2-scripted-structure-ports

**Probe:** `T2-scripted-structure-ports` · **Cell:** `F3·C4` · **Tier:** 2 · **Provenance:** S4 scripted (corrected): structure components + ports

---

## User

(fixed scripted input)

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
        "id": "api",
        "kind": "component",
        "label": "API",
        "ports": [
          {
            "id": "left",
            "label": "in",
            "position": "left"
          }
        ]
      },
      {
        "id": "web",
        "kind": "component",
        "label": "Web",
        "ports": [
          {
            "id": "right",
            "label": "out",
            "position": "right"
          }
        ]
      }
    ],
    "relationships": [
      {
        "from": "api",
        "to": "web",
        "kind": "dependency"
      }
    ]
  },
  "outputPath": "T2-scripted-structure-ports",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `216.23×251.2` · fields 1 · regions 6 · paths 1 · glyphs 6
→ paths: path_api_to_web (bottom→top, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `216.23×251.2`, fields 1 · regions 6 · paths 1 · glyphs 6. Paths: path_api_to_web (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
