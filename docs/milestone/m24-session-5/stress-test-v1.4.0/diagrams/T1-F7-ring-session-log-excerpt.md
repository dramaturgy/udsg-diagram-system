# Draw a numbered cyclic pipeline on a shared circle with a satellite callout.

**Probe:** `T1-F7-ring` · **Cell:** `F7·C4` · **Tier:** 1 · **Provenance:** corpus:ring (F7)

---

## User

Draw a numbered cyclic pipeline on a shared circle with a satellite callout.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F7-ring",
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
