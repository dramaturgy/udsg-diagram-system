# Two same-rank siblings; align one onto the other (expect the snap and its overlap).

**Probe:** `A-P6` · **Cell:** `F1·C3` · **Tier:** anchor · **Provenance:** M23 P6-flowchart (v1.3.7)

---

## User

Two same-rank siblings; align one onto the other (expect the snap and its overlap).

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "A-P6",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[{"code":"PATH_COLLINEAR_OVERLAP","message":"Paths \"path_root_to_a\" and \"path_root_to_b\" share collinear overlapping segments.","entityIds":["path_root_to_a","path_root_to_b"],"indices":[1,2]},{"code":"REGION_OVERLAP","message":"Regions \"reg_a\" and \"reg_b\" overlap by ~1959.5px².","entityIds":["reg_a","reg_b"]}]` · canvas `160.46×209.6` · fields 1 · regions 3 · paths 2 · glyphs 3
→ paths: path_root_to_a (bottom→top, bends 2); path_root_to_b (bottom→top, bends 2)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[{"code":"PATH_COLLINEAR_OVERLAP","message":"Paths \"path_root_to_a\" and \"path_root_to_b\" share collinear overlapping segments.","entityIds":["path_root_to_a","path_root_to_b"],"indices":[1,2]},{"code":"REGION_OVERLAP","message":"Regions \"reg_a\" and \"reg_b\" overlap by ~1959.5px².","entityIds":["reg_a","reg_b"]}]`, canvas `160.46×209.6`, fields 1 · regions 3 · paths 2 · glyphs 3. Paths: path_root_to_a (bottom→top, bends 2); path_root_to_b (bottom→top, bends 2).

---

## In-repo re-verification

- re-solve `warnings: ["PATH_COLLINEAR_OVERLAP","REGION_OVERLAP"]` (intentional trap evidence) · `.svg` byte-parity ✅
