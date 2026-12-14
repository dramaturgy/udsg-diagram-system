# Center-align two cards on a ring.

**Probe:** `T2-align-polar` · **Cell:** `F7·C1` · **Tier:** 2 · **Provenance:** ring (polar) + align constraint

---

## User

Center-align two cards on a ring.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T2-align-polar",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `334.35×438` · fields 1 · regions 7 · paths 5 · glyphs 8
→ paths: path_build_to_verify (bottom→bottom, bends 0); path_guardrail_to_plan (bottom→top, bends 2); path_guardrail_to_verify (bottom→top, bends 2); path_plan_to_build (right→right, bends 0); path_verify_to_plan (left→left, bends 0)

**Step 2 — `patch_diagram`**

```json
{
  "udsgPath": "/tmp/opencode/m24-s4-clean-room-sOfRtM/external-project/T2-align-polar.udsg.json",
  "patch": [
    {
      "op": "add",
      "path": "/operators/constraints/-",
      "value": {
        "id": "cst_align",
        "type": "align",
        "entityIds": [
          "reg_node_plan",
          "reg_node_build"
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

→ warnings `[]` · canvas `334.35×438` · fields 1 · regions 7 · paths 5 · glyphs 8
→ paths: path_build_to_verify (bottom→bottom, bends 0); path_guardrail_to_plan (bottom→top, bends 2); path_guardrail_to_verify (bottom→top, bends 2); path_plan_to_build (right→right, bends 0); path_verify_to_plan (left→left, bends 0)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `334.35×438`, fields 1 · regions 7 · paths 5 · glyphs 8. Paths: path_build_to_verify (bottom→bottom, bends 0); path_guardrail_to_plan (bottom→top, bends 2); path_guardrail_to_verify (bottom→top, bends 2); path_plan_to_build (right→right, bends 0); path_verify_to_plan (left→left, bends 0).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
