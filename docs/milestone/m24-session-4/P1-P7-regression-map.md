# M24 §4 — `P1`–`P7` Regression Anchor Mapping

> **Repo-only.** The shipped rubric (`references/clean-room-eval.md`) describes the
> anchor in generic terms; the `P1`–`P7` ids, the M23 source probes, and the `F·C`
> cells below never ship.

The clean-room suite keeps the seven M23 external stress-test probes (`v1.3.7`) as a
**fixed regression anchor** so later runs stay comparable. Each anchor probe
(`A-P1` … `A-P7` in `harness/probes.mjs`) reproduces the original prompt and the trap
it exposed; the battery also probes the surrounding cells (Tier 2/3) so the anchor is
not the only coverage.

## Mapping

| Anchor | M23 source | Scenario (fixed prompt) | Trap / mechanism exercised | `F·C` cell | Battery coverage beyond the anchor |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `A-P1` | §P1 | Layered `flowchart` `N1 → {N2, N3}`; align `N2`→`N1` on x-center | Authoritative align snap; `distribute` no-op in `topological`; `offset` resolves pre-align | `F1·C1`, `F1·C2`, `F1·C3` | `T2-distribute-topological`, `T2-offset-order` |
| `A-P2` | §P2 | `structure` packages: center `pkg_ui` under `pkg_core` | `free`-container wrapper align + rigid subtree translation; `entityIds[0]` anchor; offset-delta drift vs wrap | `F1·C2`, `F3·C4` | `T2-offset-order` |
| `A-P3` | §P3 | Two `structure` components + opposing wide named ports | No macro-level port width (patch the port region); the 48px lane holds the connector clear of `SHORT_SEGMENT` | `F3·C4` | `T2-port-width`, `T2-scripted-structure-ports` |
| `A-P4` | §P4 | `flowchart` decision with a `right`-locked branch | Explicit-port contract honored; perpendicular lock yields a 1-bend L (not collapsed) | `F1·C3` | `T3-collinear` |
| `A-P5` | §P5 | Cross-`fieldId` `AlignConstraint` (`state` composite) | Same-field integrity rejection — atomic, names both field ids | `F4·C1` | `T2-align-same-field` |
| `A-P6` | §P6 | Two same-rank siblings; align one onto the other | Authoritative snap surfaces `REGION_OVERLAP` + collateral `PATH_COLLINEAR_OVERLAP` | `F1·C3` | `T3-collinear` |
| `A-P7` | §P7 | Dense order-fulfilment `flowchart` (13 nodes, 2 rework loops) | Cycle-induced ranking instability; `track` + `column` recovery; cross-lane `SEGMENT_ON_BORDER` | `F1·C8`, `F1·C3` | `T3-ranking`, `T3-arrow-vertex` |

## Disposition

No engine change is implied by any anchor: every behaviour above matches the shipped
contract. The anchor exists to detect **doc/skill drift** (a remedy or applicability
note that silently changes) and to keep the battery comparable across releases. The
M23 dispositions are recorded in
`docs/milestone/m23-session-5/stress-test-v1.3.7/insight-v1.3.7.md`; the M24 knowledge
capture of the same traps is in `references/quality-playbook.md` (`F1·C1`/`C2`/`C3`,
`F3·C4`, `F4·C1`, `F7·C1`, `F1·C8`).

## Coverage notes carried forward (from M23)

- The two §4-targeting probes (`P3`, `P4`) did **not** reach the guarded `1 ↔ 1`
  straightening path — its eligibility gates were not met by the natural scenes. §4
  remains covered only by the in-repo canonical tests; the anchor keeps the prompt
  fixed and records the outcome, it does not force §4.
- `P1`/`P2`/`P6` all land on the same-rank-collision shape (authoritative snap →
  overlap). The anchor preserves that outcome deliberately; a rank-separated chain
  would isolate a clean §2-only snap but is not part of the fixed anchor.
