# Milestone-23 (Session 1) — Same-`fieldId` `AlignConstraint` Integrity (`packages/compiler/patch-engine.ts`, `packages/compiler/__tests__/patch-engine.test.ts`) [Session 1] | status: DONE

> **Parent Milestone:** [`../m23-session-planning/plan.md`](../m23-session-planning/plan.md)

**Commit:** `789e890` (implementation + tests)

**Probe:** `/tmp/opencode/m23-probe-align-fieldid.mjs` (read-only, against built `v1.3.6` `packages/*/dist/`) re-confirms **Finding A2** — `applySceneGraphPatch` accepts an `AlignConstraint` referencing `reg_a` in `field_root` and `reg_b` in a nested `field_sub` (`validateReferentialIntegrity(...).valid === true`), whereas the contrast `MountConstraint` already rejects the same cross-`fieldId` pairing with `ReferentialIntegrityError`.

**Delivered:** `case "align"` in `assertReferentialIntegrity` (`packages/compiler/patch-engine.ts`) now derives `expectedFieldId = regions[constraint.entityIds[0]]?.fieldId` and emits an actionable `ReferentialIntegrityError` (`location: "${loc}/entityIds/${entIdx}"`) for any subsequent `entityIds[i]` whose `fieldId !== expectedFieldId`, mirroring the `MountConstraint` fieldId check. A dangling anchor (`entityIds[0]` not in `entities.regions`) leaves `expectedFieldId` undefined so the existing dangling/non-Region diagnostics carry the constraint alone. No solver, macro, golden, docs, or version changes (all versions stay `v1.3.6`).

**Tests (`packages/compiler/__tests__/patch-engine.test.ts`, +1 test, 11 total in the `patch-engine` suite):** same-`fieldId` `AlignConstraint` accepted in a `topological` field and inside a nested `Field`; cross-`fieldId` `AlignConstraint` throws `ReferentialIntegrityError` (reproducing Finding A2 pre-fix); a direct-validator assertion of the exact `location` (`/operators/constraints/0/entityIds/1`) and the fieldId-mismatch `reason`.

**Gate (`v1.3.6`, all 12 goldens byte-identical):** `npm run build` ✅ · `npm run typecheck` ✅ · `npm test` **41 files / 373 tests** ✅ · `npm run test:schema` **1 file / 21 tests** ✅ · `npm run test:golden` **1 file / 12 tests** ✅ (`git status examples/` clean — all **12** goldens byte-identical).

- **Same-`fieldId` check (`packages/compiler/patch-engine.ts` `case "align"`):** Mirror `MountConstraint` field validation — derive `expectedFieldId = regions[constraint.entityIds[0]]?.fieldId` and emit an actionable `ReferentialIntegrityError` (`location: "${loc}/entityIds/${entIdx}"`, `reason: ...`) for any subsequent `entityIds[i]` in `regions` whose `fieldId !== expectedFieldId`.
- **Tests (`packages/compiler/__tests__/patch-engine.test.ts`):** Extend the `AlignConstraint` test block (or add a dedicated test) verifying same-`fieldId` `AlignConstraint`s in `topological` and nested `Field`s pass, while cross-`fieldId` `AlignConstraint`s throw `ReferentialIntegrityError` (reproducing Finding A2 pre-fix).
