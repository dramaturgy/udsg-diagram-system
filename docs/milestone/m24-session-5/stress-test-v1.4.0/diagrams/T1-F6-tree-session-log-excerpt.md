# Draw a balanced org chart three levels deep.

**Probe:** `T1-F6-tree` · **Cell:** `F6·C4` · **Tier:** 1 · **Provenance:** corpus:org-chart (F6)

---

## User

Draw a balanced org chart three levels deep.

---

## Clean-room run (staged plugin · external workdir · zero repo access)

**Step 1 — `create_diagram`**

```json
{
  "input": "<< raw scene graph — see <id>.udsg.json >>",
  "outputPath": "T1-F6-tree",
  "formats": [
    "svg",
    "png"
  ]
}
```

→ warnings `[]` · canvas `1301.41×375.2` · fields 1 · regions 13 · paths 9 · glyphs 14
→ paths: path_ceo_to_vp_design (bottom→top, bends 2); path_ceo_to_vp_eng (bottom→top, bends 2); path_ceo_to_vp_prod (bottom→top, bends 0); path_vp_design_to_ds_lead (bottom→top, bends 2); path_vp_design_to_ux_lead (bottom→top, bends 2); path_vp_eng_to_data_lead (bottom→top, bends 2); path_vp_eng_to_platform_lead (bottom→top, bends 2); path_vp_prod_to_ent_pm (bottom→top, bends 2); path_vp_prod_to_growth_pm (bottom→top, bends 2)

---

## Assistant

Clean-room build complete. Final telemetry — warnings `[]`, canvas `1301.41×375.2`, fields 1 · regions 13 · paths 9 · glyphs 14. Paths: path_ceo_to_vp_design (bottom→top, bends 2); path_ceo_to_vp_eng (bottom→top, bends 2); path_ceo_to_vp_prod (bottom→top, bends 0); path_vp_design_to_ds_lead (bottom→top, bends 2); path_vp_design_to_ux_lead (bottom→top, bends 2); path_vp_eng_to_data_lead (bottom→top, bends 2); path_vp_eng_to_platform_lead (bottom→top, bends 2); path_vp_prod_to_ent_pm (bottom→top, bends 2); path_vp_prod_to_growth_pm (bottom→top, bends 2).

---

## In-repo re-verification

- re-solve `warnings: []` ✅ · `.svg` byte-parity ✅
