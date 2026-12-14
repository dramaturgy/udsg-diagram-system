# Pin a card to a track band in a plain cartesian scene.

**Probe:** `T2-track-outside` · **Cell:** `F1·C1` · **Tier:** 2 · **Provenance:** pyramid (cartesian) + declared track + track constraint (silent no-op)

---

## User

Pin a card to a track band in a plain cartesian scene.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T2-track-outside",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `459.32×226.4` · fields 1 · regions 4 · paths 0 · glyphs 3
→ paths: (none)

**Step 2 — `patch_diagram`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-track-outside.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/entities/fields/field_pyramid/tracks",
      "value": [
        {
          "id": "t1",
          "index": 0,
          "axis": "x",
          "size": "auto"
        }
      ]
    }
  ],
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `459.32×226.4` · fields 1 · regions 4 · paths 0 · glyphs 3
→ paths: (none)

**Step 3 — `patch_diagram`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-track-outside.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/operators/constraints/-",
      "value": {
        "id": "cst_track",
        "type": "track",
        "entityId": "reg_tier_top",
        "fieldId": "field_pyramid",
        "trackId": "t1",
        "alignInTrack": "center"
      }
    }
  ],
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `459.32×226.4` · fields 1 · regions 4 · paths 0 · glyphs 3
→ paths: (none)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `459.32×226.4`, fields 1 · regions 4 · paths 0 · glyphs 3. Paths: (none).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
