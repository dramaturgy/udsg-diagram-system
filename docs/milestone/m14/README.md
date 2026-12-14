# Milestone-14 — `v1.2.4` Co-Circular Polar Arcs, `REGION_OVERLAP` Guardrail & Universal `ring` Macro | status: DONE

**Commit:** `28470c7` (base §§1–7) · `f185df4` (Iteration-2 & Iteration-3) · `ee1dd88` (early-review robustness fix) · `ac39e7e` (Iteration-4 satellite crossing avoidance)

### Verification (executor)

- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **18 files / 144 tests**, `npm run test:schema` **13 tests**, `npm run test:golden` **3 fixtures**.
- **Golden byte-parity:** `examples/auth-sequence.*` and `examples/live-test.*` remain **byte-identical** (`.udsg.json` / `.svg` / `.png`) — never regenerated. `examples/self-improving-loop.{macro.json,udsg.json,svg,png}` is a **newly committed** golden, rendered from the `ring` macro with `warnings: []` and visually verified.
- **Determinism:** co-circular arc tests, the `ring` macro test, and the golden render re-run byte-identically across repeated solves (`JSON.stringify` / `Buffer.compare`).
- **Sanity baseline:** the pre-implementation gate also passed (15 files / 131 tests, 13 schema, 2 golden), confirming no pre-existing breakage was masked.

### Scope (`packages/schema/`, `packages/compiler/`, `packages/solver/`, `packages/mcp-server/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `examples/`, `packages/opencode-plugin/`, workspace manifests, and `PLAN.md`)

> **Renderer is out of scope:** `packages/renderer/` source requires **zero changes** — `svg-renderer.ts` renders the solver-provided `svgPathData` (`M … A …`) verbatim (`svg-renderer.ts:373–383`) and its `<marker>` defs already set `orient="auto"` (`svg-renderer.ts:152–186`), so arc trajectories and arrowhead tangents follow the solved circle automatically. Only `packages/renderer/__tests__/` (recipe/guardrail assertions) changes.

**Why:** Standard `curveType: "arc"` routes each connector using an independent local chord bulge, turning cyclic polar diagrams into scalloped polygons whose arrows miss their siblings' trajectories instead of forming a true circle. In addition, overlapping cards on tight rings ship with `warnings: []`, and agents lack a first-class macro for cyclic rings with outer satellites. Milestone-14 makes same-radius `polar` arcs truly co-circular (clipped dynamically at each card's solved perimeter), adds transitive `REGION_OVERLAP` detection, honors polar `gapToken` / auto-sizing, and introduces the `ring` macro.

### Implementation Plan

#### 1. Co-Circular Polar Arc Routing & Exact Perimeter Clipping (`packages/solver/pass4-routing.ts`, `packages/solver/solver.ts`) | status: DONE
- **Activation criteria (default — no opt-in flag):** When a `Path` has `curveType: "arc"`, lives in a `mode: "polar"` field with solved center $(cx, cy)$, has no explicit `start.port` / `end.port` override (`"auto"` or omitted), has no authored `waypoints[]`, and its `start` and `end` `Region` **centers** sit at the same radius $R$ from $(cx, cy)$ within `1e-2` tolerance (`|rStart - rEnd| <= 0.01`, `R > 0`). This is the default for **every** same-radius auto `arc` in a `polar` field; hub-and-spoke (`rStart != rEnd`) and port-locked arcs keep existing chord-bulge routing.
- **Sweep direction & `largeArcFlag` (cyclic node order — never shortest-arc):** Drive angular progression from the field's `polarConfig` direction (`endAngleDeg >= startAngleDeg` → clockwise in screen coordinates; `<` → counter-clockwise) so ring connectors always follow stage order (N1 → N2 → N3 → N1). Take the **cycle-consistent** angular step $\Delta\theta \in (0, 2\pi)$ from $\theta_{\text{start}}$ to $\theta_{\text{end}}$ (do **not** collapse to the shorter arc) and set `largeArcFlag = Δθ > π ? 1 : 0`.
- **Exact circle-vs-perimeter intersection:** Intersect the circle $C = (cx, cy, R)$ directly against the solved boundary polygon/segments (`pass3.regions[id]`) of the source region $A$ and target region $B$ (accounting for dynamic card width, height, corner radius, or circular shape):
  - $P_{\text{start}}$: the **last** boundary crossing encountered while **exiting** region $A$ along the sweep direction (the far edge of $A$).
  - $P_{\text{end}}$: the **first** boundary crossing encountered while **entering** region $B$ along the sweep direction (the near edge of $B$).
  - Resolve coincident/rounded-corner multi-crossings deterministically by sweep parameter (monotonic, non-decreasing angular order).
- **Emit exact circular arc geometry:** Output `curveGeometry` / SVG arc parameters (`radius: R`, `center: { x: cx, y: cy }`, `largeArcFlag`, `sweepFlag`, `start: P_start`, `end: P_end`) so `formatCurveSvgPath` emits `M P_start.x P_start.y A R R 0 largeArc sweep P_end.x P_end.y`—guaranteeing every arc lies on the exact same circle $(cx, cy, R)$ and arrow tips follow the exact tangent trajectory into the next card.
- **Arc endpoints on the circle:** Set `start`/`end` from $P_{\text{start}}$ / $P_{\text{end}}$ (both on $C$ and on their card's solved perimeter) so `SolvedPath.points`, `SolvedPath.bounds`, and `svgPathData` agree 1:1.
- **No renderer change required:** `svg-renderer.ts` renders the solved `svgPathData` (`M … A …`) verbatim and its `<marker>` defs already use `orient="auto"` (`svg-renderer.ts:152–186`), so arrowheads auto-orient to the arc tangent at $P_{\text{end}}$ with zero renderer source edits.
- **Translate `center` in `shiftCurveGeometry` (`packages/solver/solver.ts`):** `PathCurveGeometry`'s `arc` variant gains `center: { x, y }` (and `radius`); the post-Pass-4 canvas-margin shift (`shiftCurveGeometry`, `solver.ts:119–142`) currently translates only `start`/`end`, so it **must also translate `center`** by `(dx, dy)` to keep the circle consistent with the shifted endpoints. `formatCurveSvgPath` continues to emit from `start`/`end`/`rx`/`ry` (the `center`/`radius` fields are carried for tests/telemetry and future consumers).
- **Overlap / inversion fallback:** If $A$ and $B$ overlap such that the swept arc angle from $P_{\text{start}}$ to $P_{\text{end}}$ inverts ($\le 0$ along the sweep direction), **or** the straight co-circular arc would graze a sibling card in the same ring (verified against adjacent `pass3.regions`), fall back to standard chord-bulge routing while `REGION_OVERLAP` (§2) flags any genuine card collision.
- **Preserve existing non-concentric / port-locked arcs:** Hub-and-spoke arcs (`rStart != rEnd`, e.g. recipe §1B) and arcs with explicit `port` locks continue using existing chord-bulge routing unchanged.

#### 2. `REGION_OVERLAP` Layout-Integrity Diagnostic (`packages/solver/diagnostics.ts`, `packages/solver/solver.ts`, `packages/mcp-server/`) | status: DONE
- Add `"REGION_OVERLAP"` to `LayoutWarningCode`; add `detectRegionOverlaps(sceneGraph, pass3, regionIds)` and invoke it from `detectPostLayoutWarnings`.
- **Detection:** Group `Region`s by `fieldId`; for each id-sorted pair with a `> 0.5px` AABB overlap on both axes, compute true polygon-intersection area via `polygon-clipping` `intersection()` on `pass3.regions[id].polygons`. Flag when intersection area `> 1px²`.
- **Transitive containment exclusion:** Build a parent/ancestor map across all `ContainConstraint.parentRegionId -> childIds` and nested `Field.parentRegionId` links. Exempt any pair where one region is a direct or transitive ancestor of the other (e.g., `zone.boundary -> card -> circular badge` exempts `(zone, badge)`).
- **Non-containment exemptions:** Exempt pairs where either region has `definition.mode` `"derived"` or `"boundary_driven"` (Venn intersections) or `semanticRole` starting with `"zone.overlap."`. Do not exempt `zone.boundary` / `zone.lane` wholesale so genuine zone-vs-zone collisions still warn.
- **Emission:** `createLayoutWarning("REGION_OVERLAP", 'Regions "A" and "B" overlap by ~<area>px².', [A, B])`; verify `examples/auth-sequence.udsg.json` and `examples/live-test.udsg.json` remain at `warnings: []`.
- **Propagate the new code:** `REGION_OVERLAP` must also be added to the `SKILL.md` (Invariant 8) and `references/udsg-spec.md` (§5 warning table) docs **and** to the `skill-recipes.test.ts` warning-code allowlists (see §6); warnings otherwise flow to MCP responses unchanged.

#### 3. Polar Composition Correctness (`packages/solver/pass2-fields.ts`) | status: DONE
- **Honor `DistributeConstraint.gapToken` on `axis: "angular"`:** Replace hardcoded `chordGap` with the angular ring's declared `gapToken` (fallback `space.lg`) across both `circumferenceRadius` and `pairwiseMinRadius`.
- **Fix `"auto"` `radial` track sizing:** When the first radial track has `size: "auto"` and ring-sizing members exist, size it to `max(autoSize, 2 * (baseRingRadius - innerRadius))` — equivalently `max(autoSize, 2 * baseRingRadius * (1 - innerRadiusRatio))` — so a `center`-aligned node's band midpoint (`band.start + band.size / 2`, bands stack from `innerRadius`) lands at `>= baseRingRadius` and cards never collapse into overlap. The naive `2 * baseRingRadius` is only correct when `innerRadius === 0`.
- Keep `radius spread = 0` (true circle) and keep `warnings[]` objective (no subjective hole-ratio warning).

#### 4. `ring` Macro — Universal Polar Cycle Composer (`packages/compiler/macros/ring.macro.ts`, `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`) | status: DONE
- **Input (`RingMacroInput`):**
  ```jsonc
  {
    "macro": "ring",
    "themeId": "blueprint-light",
    "direction": "cw",              // "cw" | "ccw", default "cw"
    "startAngleDeg": -90,           // default top
    "ringRadius": 180,              // optional; omit -> auto tight non-overlapping ring
    "nodes": [
      { "id": "execute", "label": "Execute Task", "badge": "1",
        "semanticRole": "entity.accent", "icon": "activity", "maxLabelWidth": 130,
        "edgeLabel": "run traces + eval" }
    ],
    "satellites": [
      { "id": "guardrail", "label": "Human-in-the-Loop Guardrail",
        "semanticRole": "entity.status.warning",
        "attachedTo": [{ "node": "execute" }, { "node": "validate" }],
        "angleDeg": -90, "ringRadius": 320 }
    ]
  }

  ```

(`attachedTo` accepts bare node IDs `"execute"` or `{ node, label? }` objects.)

- **Tracks & constraints:** Emit `radial` tracks `rad_ring` (index 0) and `rad_satellite` (index 1) plus per-item `angular` tracks and `DistributeConstraint(axis: "angular", gapToken)`. Emit `polarConfig.innerRadiusRatio: 0` so `size: 2 * ringRadius` places ring-node centers exactly on `ringRadius` (bands stack from `innerRadius = 0`). When `ringRadius` is omitted, set `rad_ring` / `rad_satellite` to `size: "auto"`; when `ringRadius` is supplied, set `rad_ring` `size: 2 * ringRadius` and default `rad_satellite` to `2 * (satelliteRadius - ringRadius)` when satellite `ringRadius` is provided, or `"auto"` when omitted. Never emit `AlignConstraint(axis: "radial")` (the schema only supports `"x" | "y"`); radial placement uses `track` constraints exclusively.
- **Co-circular ring arcs & satellite arcs:**
  - Ring connectors (`connector.sync`, `curveType: "arc"`): **omit `start.port` and `end.port`** so §1's co-circular perimeter intersection routes every ring segment along the exact shared circle $(cx, cy, R)$.
  - Satellite connectors (`connector.async`, `curveType: "arc"`): assign angle-driven cardinal ports from the satellite's inner face toward the target ring node's outer face so satellite arrows never bow through the inner ring.
  - Optional `edgeLabel` / attachment `label` compiles to `glyph.label.edge` + `AnchorConstraint(targetId: pathId, position: 0.5)`.
- **Deterministic IDs & wiring:** `field_ring`, `reg_node_<id>`, `reg_badge_<id>`, `glyph_node_<id>`, `glyph_icon_<id>`, `reg_sat_<id>`, `glyph_sat_<id>`, `path_<from>_to_<to>`, `glyph_edge_<from>_<to>`. Wire `"ring"` into `MacroInput`, `isMacroInput`, `compileMacro`, and `packages/compiler/index.ts`.

#### 5. Skill Docs & Recipes (`skills/universal-diagram/`) | status: DONE

- `references/udsg-recipes.md` (`v1.2.4`): Rewrite §1A ("Circular Process Ring & Outer Satellite") to lead with `"macro": "ring"`, followed by a compact raw-UDSG fallback (omitting cardinal ports on same-radius `arc` connectors so they route co-circularly, with `maxWidth` labels and honored `gapToken`). **Keep Recipe §1B (hub-and-spoke) numerically at `warnings: []`** — co-circular routing must not activate there (`rStart != rEnd`).
- `references/macros-catalog.md` (`v1.2.4`): Document the `"ring"` macro schema, co-circular arc behavior, generated IDs, and satellites.
- `references/udsg-spec.md` (`v1.2.4`): Document co-circular `arc` intersection behavior in `polar` fields (cyclic-order sweep, `largeArcFlag = Δθ > π`, exit/enter crossing selection), angular `gapToken`, and the `REGION_OVERLAP` warning row + transitive containment exemptions.
- `SKILL.md` (`v1.2.4`): Add `REGION_OVERLAP` to Invariant 8 and `### Stage 2` silent cleanup; add `ring` macro to `### Stage 1` (Flow & Topology) and `### Stage 2` Step 1; strengthen `## Pre-Delivery Verification Checklist` to verify visual composition alongside `warnings: []`.
- `references/semantic-roles.md`: Version header bump `v1.2.3` → `v1.2.4`.
- **Guardrail:** add `REGION_OVERLAP` to the warning-code allowlists asserted in `skill-recipes.test.ts` for both `SKILL.md` and `udsg-spec.md` (see §6), mirroring the Milestone-13 `SHORT_SEGMENT` pattern.

#### 6. Tests & `self-improving-loop` Demo (`packages/solver/__tests__/`, `packages/compiler/__tests__/`, `packages/renderer/__tests__/`, `examples/`) | status: DONE

- **Co-circular arc geometry tests (`packages/solver/__tests__/`):** Compile a 5-node ring with varying card widths (`width` 110–180px) and assert: (a) every arc's solved start and end points lie on the circle $(cx, cy, R)$ within `0.5px` **and** on each card's solved perimeter; (b) every arc emits circular `curveGeometry` centered at $(cx, cy)$ with radius $R$, `largeArcFlag = Δθ > π`, and a `sweepFlag` matching `polarConfig` cyclic order; (c) ring connectors traverse nodes in **stage order** (N1 → N2 → N3 → N1), never shortest-arc backwards; (d) hub-and-spoke unequal-radius arcs (`rStart != rEnd`) continue using chord-bulge routing.
- **`REGION_OVERLAP` & auto-ring tests (`packages/solver/__tests__/region-overlap-diagnostics.test.ts`):** Overlapping peer cards fire `REGION_OVERLAP`; direct `contain`, transitive `zone -> card -> badge`, `zone.overlap.*`, `derived` regions, and both golden fixtures stay exempt; auto `rad_ring` with 5 wide cards produces zero overlaps and `warnings: []`.
- **`ring` macro & recipe tests (`packages/compiler/__tests__/ring.macro.test.ts`, `packages/renderer/__tests__/skill-recipes.test.ts`):** Verify equidistant node centers, co-circular perimeter-clipped arcs, circular badges (`width == height`), satellite attachments, no `AlignConstraint(axis: "radial")`, and `warnings: []`.
- **Warning-code allowlists (`packages/renderer/__tests__/skill-recipes.test.ts`):** Add `"REGION_OVERLAP"` to **both** hard-coded warning-code assertion lists — the `SKILL.md` guardrail list (Invariant 8, ~lines 208–217) and the `udsg-spec.md` §5 list (~lines 296–305) — so the docs and their tests stay in lockstep (same pattern Milestone-13 used for `SHORT_SEGMENT`).
- **Regenerate `examples/self-improving-loop.{udsg.json,svg,png}`:** Build from the `ring` macro (5 numbered stage cards with co-circular arcs + outer `Human-in-the-Loop Guardrail` satellite attached to `Execute Task` and `Validate on Golden Dataset`), verify `warnings: []`, and visually inspect the PNG.
- **Third golden block (`examples/__tests__/golden.test.ts`):** Add a new `it("compiles, solves, and renders examples/self-improving-loop … byte-identically")` block (mirroring the existing `auth-sequence` / `live-test` blocks) that compiles the `ring` macro, solves, renders `renderSvg`/`renderPng`, and byte-compares against the committed `.svg`/`.png` fixtures.
- **Golden verification (mandatory):** `examples/auth-sequence.*` and `examples/live-test.*` must remain byte-identical; never regenerate those two fixtures — fix the solver change instead.

#### 7. Release Version Bump (`1.2.3` → `1.2.4`) & Standalone Plugin Re-bundle | status: DONE

- Bump `1.2.3` → `1.2.4` across root `package.json`, `package-lock.json` (workspace entries only), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`. Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Mark Milestone-14 and all status markers `DONE` in `PLAN.md` with the commit hash, rebuild `packages/opencode-plugin/`, and run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`. Note `npm run test:golden` now covers **three** fixtures (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`); the first two must stay byte-identical while `self-improving-loop.*` is a newly committed golden.

---

### Iteration-2 Implementation Plan — Tier-3 `polar` Visual Rhythm (Equal-Gap Angular Distribution) | status: DONE

> **Confirmed decisions (do not re-litigate):** (1) stay on **`v1.2.4`** — no version bump; (2) the `ring` macro defaults to `"equal-gap"`; (3) footprint model = **AABB tangential support**; (4) equal-gap applies to the **primary ring only** (satellite angular bands unchanged). This ships under Milestone-14 / `v1.2.4`.

**Why:** Milestone-14 §1 made same-radius `polar` arcs truly co-circular, but the ring still distributes stage cards on **uniform angular slices** (`360° / n`). Because each card subtends an angular footprint that depends on its width *and* its orientation, the residual **arc gaps between neighbours come out uneven**. Measured from the committed `examples/self-improving-loop.svg` (polar origin `(310.25, 545.02)`, `R = 179.78`), the five ring connectors span `27.7° / 45.5° / 14.2° / 45.5° / 27.7°` (~`87 / ~143 / ~45 / ~143 / ~87`px):

| Path | Arc span | ≈ length |
| --- | --- | --- |
| `execute → collect` | 27.7° | ~87px |
| `collect → analyze` | 45.5° | ~143px |
| **`analyze → propose`** | **14.2°** | **~45px** |
| `propose → validate` | 45.5° | ~143px |
| `validate → execute` | 27.7° | ~87px |

All five share `A 179.78 179.78` (same circle), so this is **not** a routing/fallback difference — it is distribution. `analyze + propose` carry the largest combined tangential footprint (~369px), so after both cards eat into their 72° slice they leave only ~14°, whereas `collect + analyze` leave ~45°. Net: a ~3.2× spread and a bottom connector that reads as a stub. `DistributeConstraint(axis: "angular")` has no way to express "equal whitespace between cards". Iteration-2 adds an opt-in **`spacingMode: "equal-gap"`** that solves card centre angles so the *gaps* between consecutive cards are equal, keeping the solver pure, deterministic, and byte-identical across runs.

#### 1. Schema — opt-in `spacingMode` (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`) | status: DONE
- Add `spacingMode?: "equal-angle" | "equal-gap"` to `DistributeConstraint` in `udsg.types.ts` (default `"equal-angle"` preserves today's behaviour exactly).
- Mirror it 1:1 in `udsg.schema.json` (`"enum": ["equal-angle", "equal-gap"]`).
- Verify `npm run test:schema`; add schema fixtures (both valid values accepted, unknown value rejected).

#### 2. Solver — equal-gap angular placement (`packages/solver/pass2-fields.ts`) | status: DONE
- Extract a pure fallback helper `angularFootprintRad(chordPx, R) = 2 * asin(clamp(chordPx / (2R), 0, 1))`, where `chord = m.width * |sin θ| + m.height * |cos θ|` (AABB tangential support).
- **Deviation from the confirmed AABB footprint (executor, after user review):** the AABB tangential-support proxy does **not** match the arc the renderer actually clips. For a wide card the polar circle may clip only a corner, so the true occluded arc can be >2× smaller than the proxy (e.g. the `self-improving-loop` `collect` card: true `~22°` vs proxy `~42°`), which left the rendered connector spans visibly uneven (`27 / 40 / 25 / 47 / 27°`). The implemented footprint is therefore the **exact circle-occlusion coverage**: `ringArcCoverage(w, h, R, θ, sign)` intersects the ring circle `(0,0,R)` with the card's axis-aligned bounds and returns the entry ("near") and exit ("far") half-extents of the arc the card hides, forward along the sweep direction. This matches the Pass-4 co-circular clip 1:1 (verified: model near/far == rendered near/far for all five cards).
- In `solvePolarField`, when an angular `DistributeConstraint` has `spacingMode === "equal-gap"` and `n >= 2` members:
  - **Phase A (radius):** compute `baseRingRadius` exactly as today from the **initial uniform** angles — the tight-radius sizing is unchanged.
  - **Phase B (angles):** deterministic **damped** fixed-point iterate: `{near_i, far_i} = ringArcCoverage(w_i, h_i, R_i, θ_i, sweepSign)` (`R_i` = the member's **actual placement radius**, i.e. its radial-band centre or `singleRingRadius`, resolved after band sizing); `rawGap = (sweepRad − Σ(near_i + far_i)) / (isFullCircle ? n : n − 1)`; `θ_0 = startAngleRad`, `target_i = θ_{i−1} + far_{i−1} + rawGap + near_i`, then relax `θ_i ← θ_i + 0.5 · (target_i − θ_i)` and re-measure coverage. Repeat until the angles converge (`< 1e-3°`, cap `K = 48`, ~16 passes in practice).
  - **Why damped + actual radius (executor, after early-review probes):** (a) measuring the footprint at the auto `baseRingRadius` instead of the placed radius left equal-gap uneven whenever `ringRadius` was explicit (`spread 6.8–13.4°`); resolving each member's true radius fixes it. (b) The raw map oscillates (period-2) when the footprint is highly sensitive to angle (tight rings), so the undamped iterate never converged (`spread 29°`); relaxation `0.5` converges cleanly.
  - **Multi-edge circle clipping:** `ringArcCoverage` derives the occluded slice from the circle-vs-card-boundary crossings using the min/max forward distances from the card centre (the slice containing the centre), so a circle crossing up to 4 card edges still yields the correct near/far extents instead of falling back to the AABB proxy.
  - **Guard — never clamp `gap` upward (avoids `2π` overflow):** compute `minGapRad = resolver.resolveNumericToken("space.xs", 4) / R` and test `rawGap < minGapRad` **before** any clamp. If `rawGap < minGapRad` (including `rawGap <= 0`), abandon equal-gap for the whole ring and **fall back to the uniform slices** (`angle_i = startAngle + sweep · i / denom`; non-fatal, no warning). Clamping `gap` up to `minGapRad` would make `Σ span_i + n · gap > sweepRad`, pushing the last node past `2π` so it overlaps node `0`; the uniform fallback keeps `Σ span_i + n · gap = sweepRad` exactly, so no pair can overlap.
  - **Phase A radius safety:** sizing `baseRingRadius` at the **uniform** angles stays valid under equal-gap, and any auto radial-band drift is absorbed by the outer canvas shift rather than the ring radius.
- Thread the solved angles through the existing `angleDegByRegion` map, multiplied by the `polarConfig` sweep sign so `cw` / `ccw` remain correct.
- Keep `spacingMode: "equal-angle"` (default) **byte-for-byte identical** to the current output. Equal-gap applies to the **primary ring only** (regions placed via the angular `DistributeConstraint`); satellite angular bands continue to use their per-item angular `TrackConstraint`s unchanged.

#### 3. Ring Macro — emit equal-gap by default (`packages/compiler/macros/ring.macro.ts`) | status: DONE
- Add `RingMacroInput.spacingMode?: "equal-angle" | "equal-gap"` (default `"equal-gap"`) and set it on the generated `cst_distribute_ring` `DistributeConstraint`.

#### 4. Tests (`packages/solver/__tests__/`, `packages/schema/__tests__/`, `packages/compiler/__tests__/`) | status: DONE
- New `polar-equal-gap.test.ts`: a 5-node ring with varying widths (110–200px) and `spacingMode: "equal-gap"` → assert the five arc gaps match within `±0.5°` / `±1px`; a control scene with `"equal-angle"` is demonstrably uneven; deterministic byte-identical re-runs; single-member and partial-sweep edge cases.
- `packages/schema/__tests__/`: `spacingMode` enum validation (both valid values + rejection).
- `ring.macro.test.ts`: assert `cst_distribute_ring.spacingMode === "equal-gap"`.
- **Golden:** regenerate `examples/self-improving-loop.{udsg.json,svg,png}` and visually confirm even rhythm; `examples/auth-sequence.*` and `examples/live-test.*` remain byte-identical (both are non-polar).

#### 5. Skill Docs (`skills/universal-diagram/`) | status: DONE
- `references/udsg-spec.md`: document `spacingMode` on `distribute` plus the equal-gap algorithm and negative-gap fallback.
- `references/macros-catalog.md`: note that `ring` emits `spacingMode: "equal-gap"`.
- `SKILL.md`: mention even ring rhythm in the cyclic-ring guidance.
- Keep all reference doc headers at `v1.2.4` (no version bump — confirmed decision 1).

#### 6. Rebuild & Full Verification Gate | status: DONE
- Rebuild `packages/opencode-plugin/` and run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
- Confirm `examples/auth-sequence.*` / `examples/live-test.*` stay byte-identical and **only** `examples/self-improving-loop.*` changed.

#### Verification (executor):
- **Finding (user review of the rendered PNG):** after the first implementation the `path_analyze_to_propose` arc still did not match its siblings' rhythm. Measured rendered connector spans were `27.0° / 40.2° / 25.1° / 46.7° / 27.1°` — the ~3.2× spread the Iteration was meant to remove was only partly closed (the `analyze → propose` arc remained a stub).
- **Root cause:** the plan's confirmed footprint model — AABB tangential support `chordᵢ = width·|sin θᵢ| + height·|cos θᵢ|` with `wᵢ = 2·asin(clamp(chordᵢ / (2R), 0, 1))` — is a poor proxy for the arc the renderer actually clips. The renderer clips the ring circle `(0,0,R)` against each card's *solved perimeter*, and for a wide card the circle frequently clips only a **corner**, so the true occluded arc is far smaller than the proxy: e.g. the `self-improving-loop` `collect` card occludes `≈22°` on the circle while the AABB proxy predicted `≈42°`. Equal-gap was therefore equalizing the wrong quantity. (The model also assumed a symmetric `wᵢ/2` half-extent, but real cards occlude asymmetrically — `analyze` near/far = `15.0° / 24.9°`.)
- **Fix:** replaced the footprint with the **exact circle-occlusion coverage** (`ringArcCoverage(w, h, R, θ, sign)` in `packages/solver/pass2-fields.ts`): intersect the ring circle with the card's axis-aligned bounds and return the entry ("near") and exit ("far") half-extents of the occluded arc, measured forward along the sweep direction. Equal-gap then solves `θᵢ = θᵢ₋₁ + farᵢ₋₁ + rawGap + nearᵢ` with `rawGap = (sweepRad − Σ(nearᵢ + farᵢ)) / (isFullCircle ? n : n−1)`. Because the exact footprint is angle-dependent and the fixed-point map oscillates with a `~0.5` contraction factor, the naive `K = 6` was replaced by iteration to convergence (`< 1e-3°`, cap `K = 48`).
- **Result:** the five rendered connector arcs now measure `35.46 / 35.46 / 35.45 / 35.46 / 35.46°` (equal to `±0.01°`) with `warnings: []`; the AABB proxy is retained only as the degenerate fallback in `angularFootprintRad`.
- **Tests / goldens:** `packages/solver/__tests__/polar-equal-gap.test.ts` was tightened to assert the **rendered** arc spans (`spread ≤ 0.5°` across varying `110–200px` card widths) instead of the proxy; `examples/self-improving-loop.*` was regenerated (only golden changed — `auth-sequence.*` / `live-test.*` byte-identical). Gate: **19 files / 154 tests**, **14** schema, **3** golden.

#### Verification 2 (executor, early-review regression scenarios run at user request) — Commit `ee1dd88`:
- **Scenarios probed** (read-only first, then locked as tests): explicit top-level `ringRadius` (220/260/340), `direction: "ccw"`, and a tight ring (`gapToken: "space.sm"`/`"space.xs"`), plus a randomized width/count property sweep.
- **Bug A — explicit `ringRadius` was uneven** (`spread 6.8°` at `220`, `13.4°` at `340`). Root cause: the coverage footprint used the auto `baseRingRadius`, but cards are placed on the explicit `ringRadius` circle. **Fix:** resolve each member's **actual placement radius** (radial-band centre / `singleRingRadius`) and measure the footprint there; the equal-gap solve now runs **after** radial-band sizing. Result: `spread ≤ 0.002°`.
- **Bug C — tight rings oscillated / stubbed.** With `space.sm` the undamped fixed point entered a period-2 limit cycle and the map never converged (`spread 29°`, a `5.1°` stub) because the footprint is highly angle-sensitive there. **Fix:** damped relaxation (`θ ← θ + 0.5·(target − θ)`), which converges in ~16 passes; plus `ringArcCoverage` now handles a circle crossing up to 4 card edges via min/max forward distances instead of falling back to the AABB proxy.
- **Bug B — `direction: "ccw"` emitted `PATH_CROSSING`.** With the ccw node order the satellite callout's auto (facing) target port sweeps across the target's own ring arc (`path_guardrail_to_validate` × `path_validate_to_execute`). **Fix (macro-level routing tune, per Iteration-3 decision 4):** in a `ccw` ring the satellite callout now enters the target's **outer radial face** (e.g. `right`) instead of the toward-source face; `cw` is byte-identical (still `bottom → top`). An earlier attempted solver fix (excluding co-circular arcs from Pass-4 face-slot spreading) was reverted — it fixed ccw but regressed the 3-node ring recipe, because no single fixed `t` is universally safe.
- **Tests added:** `ring.macro.test.ts` — explicit-`ringRadius` matrix, `ccw` warning-free + even + deterministic, tight `gapToken` even without a stub; `polar-equal-gap.test.ts` — randomized widths/counts (2–10, 6 seeds) property asserting `spread ≤ 0.5°`.
- **Gate:** **19 files / 158 tests**, **14** schema, **3** golden; only `examples/self-improving-loop.*` regenerated; `auth-sequence.*` / `live-test.*` byte-identical.

---

### Iteration-3 Implementation Plan — Standard Satellite Callouts (Configurable `curveType` & Auto Facing Ports) | status: DONE

> **Confirmed decisions (do not re-litigate):** (1) satellite end-port strategy = **C** — omit ports by default and let the solver auto-pick the facing cardinal; (2) keep `"arc"` selectable via `satelliteCurveType`; (3) expose explicit port overrides as an escape hatch; (4) if orthogonal satellites trip a diagnostic, **tune the routing**, never add a detector exemption. Ships under Milestone-14 / `v1.2.4` (no version bump).

**Why:** The `ring` macro hardcodes satellite connectors as `curveType: "arc"` with **angle-driven explicit ports** — the node end port is derived from the node's **outward radial from the polar origin**, so `path_guardrail_to_validate` (Validate at 198°) enters the `left` edge even though `reg_sat_guardrail` sits **above** it. Combined with per-path large-radius arcs (`A 331.81` vs `A 365.11`), the two callouts read inconsistently and non-standard. The conventional annotation look is an **orthogonal H/V callout entering the target face that looks toward the source** (both `top` here); the solver's auto-port already produces exactly `bottom → top` for this layout (normalized `|dy|/height ≫ |dx|/width` for both attachments).

#### 1. Ring macro — configurable satellite `curveType` & ports (`packages/compiler/macros/ring.macro.ts`) | status: DONE
- Add `RingMacroInput.satelliteCurveType?: PathCurveType` — **default `"orthogonal"`**.
- Add `RingMacroInput.satelliteStartPort?` / `satelliteEndPort?` (`"auto" | "top" | "bottom" | "left" | "right" | "center"`, **default `"auto"`**).
- Per-satellite overrides on `RingSatellite` (`curveType?`, `startPort?`, `endPort?`) and per-attachment overrides on the object form `{ node, label?, curveType?, startPort?, endPort? }`; precedence **attachment > satellite > macro default**.
- Satellite connectors: resolve `curveType` + ports by precedence and **omit `start.port` / `end.port` when the resolved value is `"auto"`** so the solver picks the facing cardinal; emit explicit ports otherwise. This turns validate's satellite attachment from `left` to `top` with no manual coordinates.
- **Counter-clockwise rings (executor addendum, decision 4):** in a `ccw` ring the target's own outgoing ring arc sweeps across the toward-source face, so an auto (facing) port makes the callout cross that arc (`PATH_CROSSING`). The macro therefore defaults a `ccw` satellite's **end port** to the target's **outer radial face** (`cardinalPortForDirection(nodeUnit)`); `cw` is unchanged (`"auto"` → both `top`). Explicit `satelliteEndPort` / per-satellite / per-attachment overrides still take precedence.
- Ring connectors remain `curveType: "arc"` (co-circular) — unchanged, preserving the "annotation vs. flow" distinction.
- **Shared start face:** all satellite attachments emit from `guardrail.bottom` with **no pinned start port**, so the macro must not pin it by default — Pass 4's multi-port fan-out owns the slot ordering (see §2), and only an explicit `satelliteStartPort` overrides.
- **No schema change:** `PathCurveType` already includes all four values; these are compiler-input types only.

#### 2. Routing verification & tuning gate (`packages/solver/`, `packages/compiler/`) | status: DONE
- Solve the orthogonal ring and assert `warnings: []`. If `SHORT_SEGMENT` / `PATH_CROSSING` / `PATH_COLLINEAR_OVERLAP` / `SEGMENT_ON_BORDER` fire, **tune the macro** (satellite start-slot spread, `angleDeg`, `ringRadius`) or the solver routing — do **not** add detector exemptions.
- Geometry to watch: guardrail→validate must clear Execute Task (which sits between them), and both callouts share the guardrail bottom face (multi-port slots `t = 0.2 / 0.8` keep their verticals disjoint; a path's own start/end target is already exempt from `SEGMENT_ON_BORDER`). No new solver code expected — orthogonal H/V routing already exists.
- **Verify multi-port ordering on `guardrail.bottom` (`t = 0.2` vs `t = 0.8`):** Guardrail (`-90°`) sits directly above Execute Task (`-90°`) and to the upper-right of Validate (`~198°`). Pass 4 orders shared-face slots by the **opposite endpoint's cross-axis coordinate**, so the **left** slot (`t = 0.2`, x ≈ 259.5) must be assigned to **Validate** (target x ≈ 139) and the **right** slot (`t = 0.8`, x ≈ 361) to **Execute Task** (target x ≈ 310). Confirm (a) the two callouts do **not** cross each other (`PATH_CROSSING` empty), and (b) `path_guardrail_to_execute` is a clean straight / 1-bend vertical drop (guardrail and Execute share `x = 310.25`). If ordering inverts, fix it by tuning the start-slot spread / satellite `angleDeg` — not by pinning ports.

#### 3. Tests (`packages/compiler/__tests__/ring.macro.test.ts`, `packages/solver/__tests__/`, `examples/__tests__/`) | status: DONE
- Satellite connectors default to `curveType: "orthogonal"` with solver-resolved ports `start = bottom`, `end = top`; `warnings: []`; deterministic byte-identical re-runs.
- Multi-port ordering: assert `path_guardrail_to_validate`'s start `x` `<` `path_guardrail_to_execute`'s start `x` (left slot → Validate, right slot → Execute) and that the two satellite callouts do not cross (`PATH_CROSSING` empty).
- Precedence tests for `curveType` + `startPort` / `endPort` across macro < satellite < attachment.
- `satelliteCurveType: "arc"` still compiles/solves warning-free (proves the selectable path).
- **Golden:** regenerate `examples/self-improving-loop.*`; `examples/auth-sequence.*` and `examples/live-test.*` remain byte-identical (non-polar).

#### 4. Skill Docs (`skills/universal-diagram/`) | status: DONE
- `references/macros-catalog.md`: document `satelliteCurveType` + port overrides and the **auto facing-port** default.
- `references/udsg-spec.md`: note satellite connectors omit ports by default (solver resolves the facing cardinal); `"arc"` retains the polar outward port.
- `SKILL.md`: short note on standard orthogonal satellite callouts.
- Keep all reference doc headers at `v1.2.4`.

#### 5. Rebuild & Full Verification Gate | status: DONE
- Rebuild `packages/opencode-plugin/` and run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
- Confirm `examples/auth-sequence.*` / `examples/live-test.*` stay byte-identical and **only** `examples/self-improving-loop.*` changed.

### Verification (Iteration-2 & Iteration-3, executor) — Commit `f185df4`

- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **19 files / 154 tests** (baseline 18/144; +1 file `packages/solver/__tests__/polar-equal-gap.test.ts`, +10 tests), `npm run test:schema` **14 tests** (baseline 13; +1 `spacingMode` enum case), `npm run test:golden` **3 fixtures**.
- **Golden byte-parity:** `examples/auth-sequence.*` and `examples/live-test.*` remain **byte-identical** (`.udsg.json` / `.svg` / `.png`) — never regenerated. **Only** `examples/self-improving-loop.{udsg.json,svg,png}` changed: regenerated from the `ring` macro with `spacingMode: "equal-gap"` and orthogonal satellite callouts, `warnings: []`, visually verified (even ring rhythm, standard H/V dashed callouts, no overlaps/clipping).
- **Iteration-2 equal-gap:** the five **rendered connector arc spans** in `self-improving-loop` now measure `35.46 / 35.46 / 35.45 / 35.46 / 35.46°` (was `27.7 / 45.5 / 14.2 / 45.5 / 27.7°` before, then `27.0 / 40.2 / 25.1 / 46.7 / 27.1°` with the plan's AABB proxy). The `polar-equal-gap` suite measures rendered arc spans directly and asserts `spread ≤ 0.5°` across varying card widths (`110–200px`); the `"equal-angle"` control stays uneven (`spread > 1°`); deterministic byte-identical re-runs; single-member guard and partial-sweep cases pass. `"equal-angle"` (default) output is unchanged.
- **Iteration-3 satellites:** satellite connectors default to `curveType: "orthogonal"` with omitted ports and solve `startPort: "bottom"` / `endPort: "top"`; shared `guardrail.bottom` fan-out puts the **left** slot (`t = 0.2`, x ≈ 255) on Validate and the **right** slot (`t = 0.8`, x ≈ 357) on Execute with **zero** `PATH_CROSSING`; precedence (attachment > satellite > macro) verified; `satelliteCurveType: "arc"` still compiles and solves warning-free. No solver detector exemptions were added.
- **Determinism:** equal-gap solves, the `ring` macro cases, and the golden render re-run byte-identically (`JSON.stringify` / `Buffer.compare`).
- **Sanity baseline:** the pre-implementation gate also passed (18 files / 144 tests, 13 schema, 3 golden), confirming no pre-existing breakage was masked.

---

### Iteration-4 Implementation Plan — Satellite Callout Crossing Avoidance (`mlops-delivery-loop` stress diagram) | status: DONE

> **Why:** the `ring` macro can attach a satellite to **non-adjacent** stages, and when the satellite sits on the opposite side of the ring the orthogonal callout used to cut straight through the ring and cross a ring `arc` (`PATH_CROSSING`), or — with two callouts on the same target face — self-overlap (`PATH_COLLINEAR_OVERLAP`). The Port/Slot retry route is exhausted (no port combination is crossing-free), so the fix is routing-level. Ships under Milestone-14 / `v1.2.4` (no version bump).

#### 1. Solver — avoid already-routed connectors for satellite callouts (`packages/solver/pass4-routing.ts`) | status: DONE
- **Route callouts last (stable partition):** in `runPass4Routing`, reorder `orderedPaths` so `semanticRole === "connector.async"` paths are routed **after** every non-async path (ring arcs, flow connectors). Non-async paths keep their topological order; async paths do not depend on routed paths, so their standalone routes are unchanged except where the new avoidance applies.
- **Connector keep-out obstacles:** for an orthogonal `connector.async` path, append thin AABB boxes around every already-routed connector segment (`routedPathSegmentObstacles`, padded by `space.xs`) to its obstacle set, so the H/V A* routes around the ring arcs and any earlier callout instead of crossing them.
- **Reversal-spike cleanup:** add `removeReversalSpikes` (applied after `dedupeConsecutivePoints`) that drops collinear **reversal** spikes (`A → B → C` where `C` lies back between `A` and `B`) which obstacle detours can introduce and which would otherwise register as `PATH_COLLINEAR_OVERLAP` self-overlaps. Genuine straight runs are preserved.
- **No detector exemption:** the `PATH_CROSSING` / `PATH_COLLINEAR_OVERLAP` detectors are untouched — the routing itself is made clean.

#### 2. Stress Example & Golden (`examples/mlops-delivery-loop.macro.json`) | status: DONE
- New **6-stage, counter-clockwise, explicit `ringRadius: 250`** MLOps loop (`ingest → train → eval → deploy → monitor → rollback`) with two satellites on `ringRadius: 380` — `Human-in-the-Loop Review` (attached to the non-adjacent `eval` + `deploy`) and `Security & Compliance Scan` (attached to `deploy`). Previously this emitted `PATH_CROSSING` **and** `PATH_COLLINEAR_OVERLAP`.
- Committed golden `examples/mlops-delivery-loop.{udsg.json,svg,png}` rendered with `warnings: []` and visually verified (callouts wrap around the ring exterior instead of crossing it).

#### 3. Tests (`packages/compiler/__tests__/ring.macro.test.ts`, `examples/__tests__/golden.test.ts`) | status: DONE
- `ring.macro.test.ts`: a `rule`-level regression asserting the non-adjacent-satellite MLOps scene solves with `warnings: []`, **zero** `PATH_CROSSING`, and byte-identical determinism across repeated solves.
- `examples/__tests__/golden.test.ts`: a fourth golden block compiling/solving/rendering `mlops-delivery-loop` byte-identically, asserting `warnings: []`.

#### Verification (executor) — Commit `ac39e7e`:
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **19 files / 160 tests**, `npm run test:schema` **14 tests**, `npm run test:golden` **4 fixtures**.
- **No regressions:** `examples/auth-sequence.*`, `examples/live-test.*`, and `examples/self-improving-loop.*` remain **byte-identical** (the ordering partition, keep-out obstacles, and spike cleanup do not alter any previously clean route). The two exhaustively-verified clean-route cases (5-node CCW editorial loop, 9-stage tight pipeline) still solve clean; a port brute-force confirmed **no** port-only fix exists, justifying the routing change.
- **Honest scope note:** the routing-level avoidance works for the committed MLOps scene (1 and 2 satellites). Because a satellite placed diametrically opposite its targets must travel around the ring, such callouts are longer than a same-side satellite; placing a satellite near its target stages yields shorter, tidier callouts.
