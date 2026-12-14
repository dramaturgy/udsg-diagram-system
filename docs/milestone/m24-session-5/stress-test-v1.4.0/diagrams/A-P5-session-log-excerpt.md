# Align a top-level state with a state nested in a composite (expect rejection).

**Probe:** `A-P5` · **Cell:** `F4·C1` · **Tier:** anchor · **Provenance:** M23 P5-state (v1.3.7) + cross-field align (expected rejection)

---

## User

Align a top-level state with a state nested in a composite (expect rejection).

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "A-P5",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `253.15×326.4` · fields 2 · regions 3 · paths 1 · glyphs 3
→ paths: path_idle_to_processing (bottom→top, bends 0)

**Step 2 — `patch_diagram`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/A-P5.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/operators/constraints/-",
      "value": {
        "id": "cst_align_xfield",
        "type": "align",
        "entityIds": [
          "reg_state_idle",
          "reg_state_validate"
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

→ **rejected**: `[UDSG ReferentialIntegrity] /operators/constraints/3/entityIds/1 -> "reg_state_validate" (AlignConstraint entityId fieldId "field_state_processing" does not match anchor entityId "reg_state_idle" fieldId "field_root")`

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `253.15×326.4`, fields 2 · regions 3 · paths 1 · glyphs 3. Paths: path_idle_to_processing (bottom→top, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
