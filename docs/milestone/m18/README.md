# Milestone-18 — `v1.3.2` `structure` — Structural Classifier Macro (Class / Object / Profile / Package / Component / Deployment / Composite Structure) | status: DONE

**Commit:** `2db837c` (Plan refinement) · `d919db4` (Session 4: `class-model` golden, `structure` skill docs, `v1.3.1` → `v1.3.2` release)

### Scope (`packages/solver/`, `packages/compiler/macros/structure.macro.ts`, `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`, `packages/compiler/__tests__/`, `packages/solver/__tests__/`, `skills/universal-diagram/`, `docs/architecture-note.md`, `examples/`, `packages/opencode-plugin/`, manifests, and `PLAN.md`)

**Why:** the structural umbrella (UML *structure* superfamily: one shared classifier-box engine). Reuses: M16 markers (`triangle_hollow`/`diamond_hollow`), `mount` (ports/tabs), `folded_corner` (notes), underline (objects), `EncloseConstraint` (narrow-host tab enclosure), and flush compartment containment. Auditing the live `v1.3.1` solver against compartmented nodes, multi-anchor multiplicities, `component` left tabs, and `package`-to-`package` edges uncovered five general solver interactions that must be hardened in §0 before building the macro in §1.

### Pre-Verified Findings & Probe Gate (executor re-confirms against built `v1.3.1` before editing)

1. **Compartment sub-regions & Pass-4 obstacle inflation:** Modeling compartments as a wrapper `reg_node_<id>` (`ContainConstraint stack_v`, `align: "stretch"`, `paddingToken: "space.none"`, `gapToken: "space.none"`) containing flush `reg_comp_*` children triggers three issues unless fixed generally in §0:
   - **Paint order (`svg-renderer.ts:843`):** `"reg_comp_" < "reg_node_"` alphabetically, so at equal `zIndex` the wrapper's fill hides its children, whereas putting `reg_comp_*` above `reg_node_*` muddies the outer border. **Macro fix:** `reg_comp_*` paints at `zIndex: 10` (inheriting fill + `cornerRadius: 0` + hairline `neutral.400` seam stroke), `reg_node_*` paints at `zIndex: 11` with `fill: "none"` (crisp outer frame on top), and compartment glyphs paint at `zIndex: 12`.
   - **Obstacle inflation (`pass4-routing.ts:827, 1851, 3770`):** `collectObstaclesForPath` and `nonInflatedObstacleBounds` skip `startTargetId` / `endTargetId` (`reg_node_*`) but **not** their `ContainConstraint` child regions (`reg_comp_*`), inflating `reg_comp_*` `10px` outside `reg_node_*`—which breaks the `<= 16px` collinear fast-path and swallows mounted ports. Likewise, `collectLabelObstacles` and `detectSegmentsOnBorder` (`diagnostics.ts:266`) do not exclude contained descendants of `ownTargets`, causing multiplicity `LABEL_OVERLAP` / `SEGMENT_ON_BORDER`. **General fix (§0):** exclude non-free `ContainConstraint` descendants of `ownTargets` (and decorative un-targeted `MountConstraint` sub-regions of `ownTargets`).
2. **Multi-anchor Dagre extent overwrite (`pass2-fields.ts:1038-1049`):** `edgeLabelByPath.set(cst.targetId, ...)` overwrites earlier `AnchorConstraint`s on the same `Path`. With `fromMultiplicity` + `label` + `toMultiplicity`, Dagre reserves space for only one label, leaving `ranksep = 48px` too tight and causing `LABEL_OVERLAP` (plus Y-only nudges in `LR` mode). **General fix (§0):** accumulate `edgeLabelByPath` extents across all `AnchorConstraint`s targeting the same `Path`.
3. **Dagre drops `free` container edges & wraps `freeContainers` in array order (`pass2-fields.ts:814, 1065`):** `solveTopologicalField` skips `g.setEdge` whenever an endpoint resolves to `freeGroupIds`, so `package -> package` or `artifact -> node` edges do not rank in Dagre (packages sit side-by-side in `TB` mode, and notes attached to packages float to rank 0). Also `wrapFreeGroupContainers` iterates in array order, so an outer container listed before an inner container wraps the inner's uninitialized `(fieldPad, fieldPad)` box. **General fix (§0):** resolve `freeGroupIds` endpoints to a deterministic leaf descendant inside `g.setEdge` (skipping same-cluster pairs), and order `freeContainers` bottom-up inside `wrapFreeGroupContainers`.
4. **Package tab shape & `EncloseConstraint` timing (`pass2-fields.ts:1142-1152`):** `folded_corner` draws a sticky-note paper crease; UML package tabs are sharp rectangles (`shape: "rectangle"`, `cornerRadius: "{primitives.radius.none}"`). Furthermore, `MountConstraint(position: "top", at: 0.25)` overhangs the left edge when `tab.width > 0.5 * body.width`, while `OffsetConstraint` + `EncloseConstraint` currently runs **before** `wrapFreeGroupContainers` (`pass2-fields.ts:1142`). **General fix (§0):** run `evaluateFieldEncloses` after `wrapFreeGroupContainers` and `evaluateFieldMounts` in `solveTopologicalField` (matching `solveTrackField`/`solveCartesianField` semantics for post-wrap annotations), and center/align package tabs cleanly without overhang.
5. **Golden safety:** Confirm all 6 existing goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`) remain byte-identical after §0.

### Execution Split (4 Sessions — Stop Conditions for Executor Agents)

Implement Milestone-18 across **four self-contained sessions** (pick up the first session whose sections are still `status: TODO`). Every session must leave the repository green on `v1.3.1` (except Session 4, which ships `v1.3.2`) and stop cleanly without bleeding into later sessions:

1. **Session 1 — Pre-Verified Probes & General Solver Hardening (`§0`):**
   - **Goal:** Re-run read-only probes against built `v1.3.1` to confirm the 4 solver interactions above; implement all `§0` Pass-2 (`pass2-fields.ts`), Pass-4 (`pass4-routing.ts`), and Diagnostics (`diagnostics.ts`) hardening plus solver unit tests (`packages/solver/__tests__/`); confirm all 6 existing goldens stay byte-identical.
   - **Stop here (do NOT implement in Session 1):** `packages/compiler/macros/structure.macro.ts` (`§1`/`§2`), `examples/class-model.*` (`§3`), `skills/universal-diagram/` / `docs/architecture-note.md` (`§3`), or the `1.3.2` version bump (`§4`). Keep all versions at `v1.3.1`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (syncs `packages/opencode-plugin/` and verifies 6-golden byte-parity), mark `§0` `status: DONE` in `PLAN.md` with commit hash and gate counts, and stop.

2. **Session 2 — Core Classifier Macro Engine (`§1` — `class` / `interface` / `enum` / `object` / `stereotype` / `metaclass` / `artifact` / leaf `node`, Compartments, Relationships & Notes):**
   - **Goal:** Implement `packages/compiler/macros/structure.macro.ts` for the 8 non-container classifier kinds, `compartments[]` (`zIndex: 10/11/12` layering), `stereotype` overrides, `icon`+`stereotype` row regions, `object` underline, all 10 `relationships[]` presets + marker overrides + multiplicities (`t = 0.15/0.85`), `notes[]`, and `[UDSG StructureMacro]` validation; wire `"structure"` into `macro-compiler.ts` + `packages/compiler/index.ts`; add core unit tests in `packages/compiler/__tests__/structure.macro.test.ts` and visually inspect `/tmp/opencode/` smoke PNGs.
   - **Stop here (do NOT implement in Session 2):** `package`, `component`, `part`, `tabs`, `ports[]`, or `parent` container nesting (`§2` — omit/reject cleanly until Session 3 so no unimplemented schema options ship), `examples/class-model.*` / docs (`§3`), or the `1.3.2` version bump (`§4`). Keep all versions at `v1.3.1`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (6 existing goldens byte-identical), mark `§1` `status: DONE` in `PLAN.md` with commit hash and gate counts, and stop.

3. **Session 3 — Structural Containers, Tabs, Ports & Composite Structure (`§2` — `package` / `component` / `node` nesting, `part`, `ports[]`):**
   - **Goal:** Extend `packages/compiler/macros/structure.macro.ts` with `package` (sharp `rectangle` tab + solid sharp `zone.boundary` body + `EncloseConstraint`), `component` (`‹component›` + `tabs` dual left-edge `MountConstraint`s), `part`, `ports[]` (`reg_port_<nodeId>_<portId>` + port-targeted relationships), and 2-pass bottom-up `parent` containment (`ContainConstraint(layout: "free")`, rejecting `compartments` + `parent` conflict, self-parenting, and cycles); extend `structure.macro.test.ts` to cover all 11 kinds, nested/out-of-order `parent`s, and `ports[]` + visually inspect `/tmp/opencode/` PNGs for both a Package diagram and a Component/Composite Structure diagram.
   - **Stop here (do NOT implement in Session 3):** `examples/class-model.*` / `examples/__tests__/golden.test.ts`, `skills/universal-diagram/` / `docs/architecture-note.md` docs (`§3`), or the `1.3.2` version bump (`§4`). Keep all versions at `v1.3.1`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (6 existing goldens byte-identical), mark `§2` `status: DONE` in `PLAN.md` with commit hash and gate counts, and stop.

4. **Session 4 — Golden, Skill Docs & `v1.3.2` Release (`§3` + `§4`):**
   - **Goal:** Author and visually inspect `examples/class-model.{macro.json,udsg.json,svg,png}` (`warnings: []`) + add the 7th block to `examples/__tests__/golden.test.ts`; update all 5 `skills/universal-diagram/` docs + `docs/architecture-note.md` §5 (keeping `skill-recipes.test.ts` regex assertions intact and adding a `warnings: []` `structure` recipe); bump `1.3.1` → `1.3.2` across all manifests/tests (`§4`) and rebuild `packages/opencode-plugin/`.
   - **Exit gate:** Run `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**7** goldens; first **6** byte-identical), mark `§3`, `§4`, and Milestone-18 `status: DONE` in `PLAN.md` with commit hash(es) and exact test counts.

### Implementation Plan

#### 0. General Tier-2 Solver Hardening (`packages/solver/pass2-fields.ts`, `packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`, `packages/solver/__tests__/`) [Session 1] | status: DONE

> **Session 1 complete — commit `4a208d4`.** Re-confirmed all 4 Pre-Verified Findings with read-only probes against the built `v1.3.1` `dist/` packages, then implemented §0. Gate: `npm run build` + `npm run typecheck` clean; `npm test` **241 passed / 25 files** (`packages/solver/__tests__/tier2-structure-hardening.test.ts` adds 8, of which 5 fail against the pre-§0 `v1.3.1` solver); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical (`examples/` untouched). All versions stay `v1.3.1`.
> **Deviation (justified):** the contained-descendant exclusion is scoped to `ContainConstraint` children that are **border-flush** with their host (touching a host edge) rather than all non-free descendants. A blanket exclusion changed `examples/mlops-delivery-loop.svg` (its inset `reg_badge_*` circles legitimately keep connectors clear of the node interior); the flush rule confines the fix to inflating compartments (`reg_comp_*`, `paddingToken: "space.none"` + `gapToken: "space.none"` + `align: "stretch"`) while keeping the goldens byte-identical.

- **Pass 2 (`packages/solver/pass2-fields.ts`):**
  - **Accumulate multi-anchor path label extents (`solveTopologicalField`):** when multiple `AnchorConstraint`s target the same `Path`, accumulate `width` and `height` on `edgeLabelByPath` (e.g., sum along the rank axis + `space.xs` gap, `max` across the cross axis—or sum both when direction-agnostic—so Dagre's `ranksep` / `nodesep` clears `fromMultiplicity` + `label` + `toMultiplicity`).
  - **Compound-cluster edge ranking (`solveTopologicalField`):** when `resolveDagreTarget` lands on a `freeGroupId`, recursively pick a deterministic leaf non-group child node inside that cluster for `g.setEdge(...)` ranking (skipping edges whose resolved endpoints share the same leaf or same cluster); Pass 4 routing still targets the container `Region` directly.
  - **Bottom-up `wrapFreeGroupContainers` & post-wrap `EncloseConstraint`:** topologically order `freeContainers` deepest-first inside `wrapFreeGroupContainers` (defending nested `parent` chains regardless of input order), and invoke `evaluateFieldEncloses` **after** `wrapFreeGroupContainers` and `evaluateFieldMounts` in `solveTopologicalField` so enclosed tabs widen narrow containers cleanly.
- **Pass 4 & Diagnostics (`packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`):**
  - **Contained-descendant & decorative-mount exclusion for `ownTargets`:** add a shared pure helper collecting non-free `ContainConstraint` child `Region` descendants (plus un-targeted `MountConstraint` sub-regions—those not targeted by any `Path`) of `startTargetId` / `endTargetId`:
    - Exclude those descendants in `collectObstaclesForPath`, `collectLabelObstacles`, and `detectSegmentsOnBorder` (`diagnostics.ts`) so interior compartments and decorative tabs on a node's own border never inflate past the host face or trigger false `LABEL_OVERLAP` / `SEGMENT_ON_BORDER`.
    - In `runPass4Routing` (`nonInflatedObstacleBounds`), when targeting a `MountConstraint` port, also include its `parentRegionId`'s contained child `Region`s so a `12×12` port on a compartmented node stays un-swallowed.
- **Solver tests:** Add unit tests covering: (a) `<= 16px` collinear straight-line snap between flush-compartmented `ContainConstraint(stack_v, align: "stretch")` regions; (b) `MountConstraint` port on a compartmented host stays collinear-snap eligible; (c) multi-anchor `Path` (`0.15` / `0.5` / `0.85`) clears Dagre ranksep with `warnings: []`; (d) `freeGroupId -> freeGroupId` Dagre ranking + bottom-up nested `freeContainers` regardless of declaration order. Re-confirm all 6 goldens stay byte-identical.

#### 1. Core Classifier Macro Engine (`packages/compiler/macros/structure.macro.ts`, `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`, `packages/compiler/__tests__/structure.macro.test.ts`) [Session 2] | status: DONE

> **Session 2 complete — commit `5d6568b`.** Implemented the 8 leaf classifier kinds (`class` / `interface` / `enum` / `object` / `stereotype` / `metaclass` / `node` / `artifact`) with auto/override/`""`-suppressed stereotypes, `icon`+`stereotype` transparent `stack_h` header rows, and `object` underlines; compartment layering (`reg_node_*` transparent `zIndex: 11` frame over flush `reg_comp_*` `zIndex: 10` seam bands); all 10 `relationships[]` presets + explicit `fromMarker`/`toMarker` overrides + `t = 0.15` / `0.85` multiplicities; `notes[]` folded-corner callouts; and `[UDSG StructureMacro]` validation. Wired `"structure"` into `macro-compiler.ts` / `packages/compiler/index.ts` (plus the MCP server macro unions). Gate: `npm run build` + `npm run typecheck` clean; `npm test` **247 passed / 26 files** (`packages/compiler/__tests__/structure.macro.test.ts` adds 6); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical (`examples/` untouched). All versions stay `v1.3.1`; `/tmp/opencode/` smoke PNGs visually inspected (all 8 kinds, 10 relationships, compartments, multiplicities, folded-corner note).
> **Deferred to Session 3 (`§2`):** `package` / `component` / `part` kinds, `tabs`, `ports[]`, and `parent` nesting — currently rejected cleanly (container kinds as invalid kinds; no `tabs`/`ports`/`parent` schema fields shipped).
> **Follow-up (Session-2 visual review) — hollow-marker rendering fix — commit `1aa4754`.** While inspecting the Session-2 smoke renders, found that `triangle_hollow` / `diamond_hollow` / `circle_hollow` relationship heads rendered visually **filled**. **Root cause:** `renderMarkerDef` anchored each closed hollow head's `refX` at its **outer tip**, and SVG draws the connector stroke all the way to the path endpoint, so the line ran straight through the transparent interior. This predates M18 (introduced with the M16 hollow markers, `2bd35a4`) and affects **any** diagram using them, not just `structure` — a path-only trim cannot fix it, since a marker is positioned by the path endpoint (shortening the path moves the marker with it). **Fix (`packages/renderer/svg-renderer.ts`, renderer-only; no solver/macro change):** anchor each hollow head at its **inner (line-facing) edge** (`refX` = base for `triangle_hollow`/`diamond_hollow`, near rim for `circle_hollow`) **and** trim the connector's visible stroke by the marker depth (`size − 2·pad`, or `2r` for the ball) via `resolveVisibleStrokePathData` / `trimPolylineEndpoints` / `hollowMarkerStrokeTrim`, so the tip still lands exactly on the target border while the stroke stops at the base. Filled/open heads (`arrow_filled` / `arrow_open` / `diamond` / `circle` / `bar`) and non-polyline curves keep exact solved geometry. Added a `packages/renderer/__tests__/renderer.test.ts` regression (inner-edge `refX`, `6.2px` trim on both endpoints, open heads untrimmed). Gate: `npm run build` + `npm run typecheck` clean; `npm test` **248 passed / 26 files**; `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical (none use hollow markers). All versions stay `v1.3.1`.

- Input (`StructureMacroInput` — Session 2 implements leaf classifier fields; `tabs`, `ports`, `parent`, and `package`/`component`/`part` kinds unlock in Session 3 `§2`):
  ```jsonc
  {
    "macro": "structure",
    "themeId": "blueprint-light",
    "direction": "TB",                       // "TB" | "LR" | "BT" | "RL" (default "TB")
    "nodes": [
      {
        "id": "oauth_client",
        "kind": "class",                     // Session 2: class | interface | enum | object | stereotype | metaclass | node | artifact (+ package | component | part in §2)
        "label": "OAuthClient",
        "stereotype": "entity",              // optional override ("" suppresses auto stereotype)
        "icon": "monitor",                   // optional name-compartment icon
        "compartments": [                    // optional (default: none)
          { "items": ["- id: string", "+ redirectUri: URI"] },
          { "items": ["+ authorize(): Redirect"] }
        ],
        "semanticRole": "entity.primary",
        "maxLabelWidth": 200,
        "tokenOverrides": {}
      }
    ],
    "relationships": [
      {
        "id": "rel_gen",                     // optional; defaults to `${from}_to_${to}` (+ `_${idx}` on collision)
        "from": "oauth_client", "to": "abstract_client", // node.id (or port.id in §2)
        "kind": "inheritance",               // association | directed_association | inheritance | realization | aggregation | composition | dependency | include | extend | deploy
        "fromMultiplicity": "1", "toMultiplicity": "1..*",
        "label": "extends",                  // optional
        "fromPort": "auto", "toPort": "auto",
        "fromMarker": "none", "toMarker": "triangle_hollow", // optional overrides
        "curveType": "orthogonal"
      }
    ],
    "notes": [
      { "id": "note_pkce", "text": "PKCE required for public clients", "attachTo": "oauth_client", "side": "left" }
    ]
  }
  ```
- **Leaf kind presets (all kinds use `cornerRadius: "{primitives.radius.none}"` across all 4 themes):**
  - Auto stereotypes (unless `node.stereotype` overrides or is `""`): `interface` → `"‹interface›"`, `enum` → `"‹enumeration›"`, `stereotype` → `"‹stereotype›"`, `metaclass` → `"‹metaclass›"`, `node` → `"‹node›"`, `artifact` → `"‹artifact›"` (plus `component` → `"‹component›"` in `§2`); `class` and `object` have no auto stereotype.
  - `object`: `glyph_node_<id>` sets `content.decoration: "underline"`.
  - `icon` + `stereotype`: when both are present, wrap `[glyph_icon_<id>, glyph_node_<id>]` in a transparent `stack_h` row region (`reg_header_row_<id>`) below `glyph_stereo_<id>` inside `stack_v`.
- **Relationship presets (use `semanticRole: "connector.sync"` + `tokenOverrides: { strokeDash: "{primitives.border.dash.dashed}" }` for dashed UML lines so stroke color stays neutral across themes and bypasses `connector.async`'s satellite keep-out pass):**
  - `association`: solid, `none` / `none`
  - `directed_association`: solid, `none` / `arrow_open`
  - `inheritance`: solid, `none` / `triangle_hollow`
  - `realization`: dashed, `none` / `triangle_hollow`
  - `aggregation`: solid, `diamond_hollow` **start** / `none`
  - `composition`: solid, `diamond` **start** / `none`
  - `dependency`: dashed, `none` / `arrow_open`
  - `include` / `extend`: dashed, `none` / `arrow_open` + default `"‹include›"` / `"‹extend›"` label
  - `deploy`: dashed, `none` / `arrow_open` + default `"‹deploy›"` label
  - Explicit `fromMarker` / `toMarker` override the preset markers; multiplicity labels (`fromMultiplicity` / `toMultiplicity`) anchor at `t = 0.15` / `t = 0.85` (no hardcoded `offset`, preserving Pass-4 avoidance).
- **Compartments:**
  - When `compartments` is omitted/empty, emit a single `reg_node_<id>` (`ContainConstraint`, `paddingToken: "space.md"`).
  - When `compartments.length > 0`, emit wrapper `reg_node_<id>` (`zIndex: 11`, `tokenOverrides: { fill: "none", cornerRadius: "{primitives.radius.none}", ... }`, `ContainConstraint(layout: "stack_v", align: "stretch", paddingToken: "space.none", gapToken: "space.none")`) containing `reg_comp_<id>_header` (`zIndex: 10`, `align: "center"`, `paddingToken: "space.md"`) + `reg_comp_<id>_<n>` (`zIndex: 10`, `align: "start"`, `paddingToken: "space.md"`, `glyph.content.align: "left"`, `items.join("\n")` — empty `items: []` renders a compact blank band). Both inherit the node's fill and use hairline `neutral.400` seam strokes; `reg_node_<id>` paints the crisp outer border on top (`zIndex: 11`), and glyphs paint at `zIndex: 12`.
- **Notes:** `folded_corner` region (`reg_note_<id>`) + contained text (`glyph_note_<id>`) + dashed `orthogonal` anchor `Path` (`path_note_<id>_to_<target>`, `connector.sync` + `strokeDash: "{primitives.border.dash.dashed}"`, `stroke: "{primitives.color.neutral.400}"`, no arrowheads); map `side` to Dagre edge direction (`TB`: `"top"`/`"left"` → `note -> attachTo`, `"bottom"`/`"right"` → `attachTo -> note`; `LR`: `"left"`/`"top"` → `note -> attachTo`, `"right"`/`"bottom"` → `attachTo -> note`) using `"auto"` ports when perpendicular so Dagre never forces wraparound bends.
- **Deterministic IDs (Session 2):** `field_root`, `reg_node_<id>`, `reg_comp_<id>_header`, `reg_comp_<id>_<n>`, `reg_header_row_<id>`, `glyph_stereo_<id>`, `glyph_icon_<id>`, `glyph_node_<id>`, `glyph_comp_<id>_<n>`, `path_<relId>`, `glyph_rel_<relId>`, `glyph_rel_<relId>_from_mult`, `glyph_rel_<relId>_to_mult`, `reg_note_<id>`, `glyph_note_<id>`, `path_note_<id>_to_<target>`, `cst_*`.
- **Validation, wiring & tests:** Reject invalid IDs (`ENTITY_ID_REGEX`), duplicate node/relationship/note IDs, unknown relationship/note targets, and invalid `kind` / `direction` / `side` (`[UDSG StructureMacro]` prefix). Wire `"structure"` into `MacroInput`, `isMacroInput`, `compileMacro`, and `packages/compiler/index.ts`. Add `packages/compiler/__tests__/structure.macro.test.ts` covering all 8 leaf kinds (`object` underline, `icon`+`stereotype`, stereotypes), all 10 relationship presets + marker overrides, flush compartment bounds + single outer border + `warnings: []` with multiplicities, note shape + anchor path, determinism, and validation errors + inspect `/tmp/opencode/` smoke PNGs.

#### 2. Containers, Tabs, Ports & Composite Structure (`packages/compiler/macros/structure.macro.ts`, `packages/compiler/__tests__/structure.macro.test.ts`) [Session 3] | status: DONE

> **Session 3 complete — commit `0b47494`.** Extended the macro with `package` / `component` / `part` kinds, order-independent `parent` nesting (`ContainConstraint(layout: "free")`, compiled bottom-up), `tabs`, and `ports[]` + port-targeted relationships. Gate: `npm run build` + `npm run typecheck` clean; `npm test` **26 files / 255 tests** (`structure.macro.test.ts` grows 6 → 13: all 11 kinds, package empty/populated/nested, component tabs, `part`+`ports[]` composite structure, bare/dotted port endpoints, node+artifact deploy, order-independent nesting, and the new validation errors); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical (`examples/` untouched). All versions stay `v1.3.1`; `/tmp/opencode/` Package + Component/Composite-Structure PNGs visually inspected (`warnings: []`).
> **Design decisions (justified):**
> - **Package tab & nested-tab collision:** the tab is mounted on top (`at: 0.5`) and grown-to-fit via `EncloseConstraint(axis: "x")`; a package's free-container padding is `space.xl` with the tab's inner padding `space.xs`, so `pad >= tabHeight` and stacked nested-package tabs never overlap (verified warning-free at 2- and 3-deep nesting). Empty packages render the sharp `zone.boundary` body + tab (no `ContainConstraint`).
> - **Component decorative tabs:** the two 12×6 left-edge mounts are suppressed when the component declares a `left` port, since a decorative mount and a functional port on the same edge would trigger a `REGION_OVERLAP` that §0's decorative-mount exclusion (scoped to path diagnostics) does not cover.
> - **Port spacing:** a port straddling a host face consumes `6px` of the Dagre rank gap, so a port-to-external-node edge in a tightly-ranked `LR` field can trip `SHORT_SEGMENT`; the composite-structure recipe connects ports to contained `part`s (long, straight runs), which is warning-free. This is a pre-existing mount/rank-spacing characteristic (also present in `mount-constraint.test.ts`), not a macro regression.
> - **Emission order:** classifier nodes emit bottom-up (deepest nesting first) with an id tie-break so output is byte-identical regardless of `parent` declaration order.

- **Schema additions (`StructureMacroInput`):** unlock `"package" | "component" | "part"` in `StructureNodeKind`, plus optional `tabs?: boolean` (`component` default `true`), `ports?: Array<{ id: string; label?: string; position: "top" | "bottom" | "left" | "right"; at?: number; semanticRole?: string }>`, and `parent?: string` on `StructureNode`, plus port-targeted `relationships[].from`/`to` (`nodeId.portId` / unique port id).
- **Container & mount presets:**
  - `component`: auto stereotype `"‹component›"` (unless overridden/suppressed); when `tabs !== false`, emit two compact rectangular `MountConstraint` regions (`reg_comp_tab_<id>_0` / `_1`, `width: 12, height: 6`, `position: "left"`, `at: 0.22` and `0.40`, matching component fill/stroke, excluded as decorative mounts by §0).
  - `package` (empty or populated with `parent` children): sharp-cornered `zone.boundary`-styled body (`cornerRadius: "{primitives.radius.none}"`, `strokeDash: "{primitives.border.dash.solid}"`) + sharp-cornered `rectangle` tab (`reg_pkg_tab_<id>`, `entity.secondary` / matching fill, `cornerRadius: "{primitives.radius.none}"`) holding `glyph_node_<id>`, mounted cleanly on `top` (`MountConstraint` `at: 0.5` with `EncloseConstraint(axis: "x")` or `OffsetConstraint` + `EncloseConstraint` + `space.xl` top padding so tabs never overhang narrow bodies or collide with children).
  - Container nodes (`parent` children targeting a `package`, `component`, `node`, or `class`): 2-pass node/parent registration (order-independent `parent` declarations), compile `ContainConstraint(layout: "free")` **bottom-up** (deepest nested parent first), using `zone.boundary` (solid sharp) for `package` and `entity.primary` (sharp) for composite containers (`class`/`component`/`node`).
  - `part` & `ports[]`: `part` renders as a sharp-cornered internal composite-structure box (no auto stereotype); `ports[]` emit `reg_port_<nodeId>_<portId>` (`MountConstraint` on `reg_node_<nodeId>` with `position`, `at`, optional `label` via `ContainConstraint` `space.xs` or `12×12` bare square), connectable in `relationships[]`.
- **Validation & tests (`structure.macro.test.ts`):** Reject duplicate port IDs, unknown port targets, unknown `parent` targets, self-parenting, `parent` cycles, node with both `compartments` and `parent` children (`containByParent` allows one `ContainConstraint` per parent), and invalid `ports[].position` (`[UDSG StructureMacro]`). Extend `structure.macro.test.ts` with `package` (empty + populated + nested), `component` (`tabs: true`/`false`), `node`+`artifact` deployment, `part`+`ports[]` composite structure, out-of-order `parent` declarations, `warnings: []`, and determinism; render and visually inspect `/tmp/opencode/` PNGs for both a Package diagram and a Component/Composite Structure diagram.

##### Session 3 Iteration-1 — Reverse-Test Defects: Composite-Container Edge/Port Geometry | status: DONE

> **Iteration-1 complete — commit `d842f16`.** Both defects fixed generally in the solver and guarded by two new diagnostics. Gate: `npm run build` + `npm run typecheck` clean; `npm test` **27 files / 260 tests** (`packages/solver/__tests__/path-through-port-label.test.ts` adds 5); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical.
> **F1 fix:** `resolveEndpointPointAndPort` (`packages/solver/pass4-routing.ts`) now nudges a face-centre endpoint (`t = 0.5`, no explicit `t` / slot / Pass-2 axial lock) off the footprint of any decorative (un-targeted) `MountConstraint` on the resolved host (`softFaceAvoidT`), so a connector never lands on a port it does not target. Verified on `examples/stress-container.*`: the realization now attaches at `y = 668.2` (clear of the `http` port's `[672.8, 697.6]`).
> **F2 fix:** the orthogonal router now adds **uncovered** node label-`Glyph` boxes (labels of permeable containers / free wrappers / endpoint-hosting Regions — i.e. Regions excluded as obstacles) to its obstacle set, so a connector routes around a container title instead of through it. Verified: the `deploy` edge detours around `‹component› ApiGateway`.
> **Diagnostics (safety net):** new `PATH_THROUGH_PORT` (a segment through a decorative port on the path's own endpoint host) and `PATH_THROUGH_LABEL` (a segment crossing another node's label; UML lifelines and labels inside a mounted sub-Region are exempt). Synced `diagnostics.ts`, `SKILL.md` (Invariant 8 + Stage 2), `udsg-spec.md` §5, and both `skill-recipes.test.ts` allowlists.
> **Deviation (justified):** F2 is fixed via the router's **obstacle set** rather than an endpoint-`t` nudge — the crossed title belongs to the *container* (not the path's endpoint host), so the endpoint-nudge mechanism could not reach it. The router change is golden-safe (all 6 byte-identical).

**Why:** a read-only reverse test of the untracked `examples/stress-container.*` fixture (vision-read the PNG → compare against the SVG geometry → trace the SVG back to `stress-container.macro.json` and the `stress-container.udsg.json` sidecar) confirmed the fixture renders `warnings: []` and traces faithfully end-to-end, but surfaced **two silent visual/semantic defects** that no existing diagnostic catches. Both are general to composite containers (`ContainConstraint(layout: "free")`), not specific to the fixture. Findings + reproduction notes: `/tmp/stress-container.findings.md` (recreate from the fixture if the sandbox temp is gone).

**Scope (`packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`, `packages/solver/__tests__/`, `skills/universal-diagram/` (only if a new `LayoutWarningCode` is added), and `PLAN.md`).** No macro/schema change is expected.

###### Findings

1. **F1 — an unused port impersonates a live connection (semantic misread).** `reg_port_comp_gateway_http_in` bounds `x[218.18,258.79] y[672.80,697.60]` → centre `(238.49, 685.20)`. The `realization` `path_comp_gateway_to_iface_identity` starts at exactly `(238.49, 685.20)`: the container `reg_node_comp_gateway` spans `y[478,892.4]`, so the edge exits the left face's vertical centre — precisely where `at: 0.5` mounts the port. The port (zIndex 11) paints over the path (zIndex 5), so the connector appears to emanate from the port's left edge. The port is **unwired** (no path references `reg_port_comp_gateway_http_in` — verified in the sidecar). Net effect: the diagram reads as “ApiGateway realizes IIdentity *through the http port*”, which is false.
2. **F2 — an edge strikes through the container's header title (visual defect).** The `deploy` `path_artifact_jar_to_comp_auth` is the vertical line `x = 325.37, y[205.2, 567.6]`. It enters `reg_node_comp_gateway` at `y = 478` (top border) and runs to `comp_auth` at `y = 567.6`. The container's header glyphs — `glyph_stereo_comp_gateway` `x[262.49,356.26] y[502.0,518.8]` and `glyph_node_comp_gateway` `x[262.49,349.56] y[534.8,551.6]` — both contain `x = 325.37`, so the line crosses the `‹component›` and `ApiGateway` text.
3. **Vision self-correction (methodology caveat).** The PNG's arrowhead into `IIdentity` was read as an open arrow; the SVG proves `marker_triangle_hollow` (realization). Low-resolution hollow triangles resemble open arrows — vision review alone is not authoritative for marker discrimination.

###### Root cause

- **F1 (solver; a consequence of §0).** M18 §0 excludes un-targeted `MountConstraint` sub-regions of `ownTargets` from obstacle inflation (`collectObstaclesForPath`, `nonInflatedObstacleBounds`, `collectLabelObstacles`, `detectSegmentsOnBorder`). Consequence: a `Path` whose `start`/`end` target **is** the host `Region` is *not* repelled by an unused decorative port mounted on that host, and Pass-4's exit-point selection for the host face lands on the face centre — identical to the port's `at: 0.5` centre. No diagnostic covers path-vs-region overlap (`REGION_OVERLAP` is region-vs-region; `SEGMENT_ON_BORDER` is collinear-on-border), so the condition is silent.
- **F2 (solver + missing diagnostic).** A composite container's title is emitted as a top **header band** (the container's `glyph_stereo_*` / `glyph_node_*` are direct glyph children of the `layout: "free"` `ContainConstraint`; `wrapFreeGroupContainers` reserves the band and `positionContainedChildren` places it top-left). An edge from an outside node into a child of the container enters through the container's **top border**, i.e. straight across that band. There is no diagnostic for a `Path` crossing a **node** label glyph (`LABEL_OVERLAP` is scoped to edge-label anchors via `collectLabelObstacles`), so it is silent.
- **Both** are invisible to `npm test` / `test:golden`: the fixture is `warnings: []` and all 6 goldens stay byte-identical. **A green gate does not certify visual/semantic correctness of composite-container diagrams.**

###### Plan to fix

1. **Pass-4 soft endpoint avoidance (`packages/solver/pass4-routing.ts`) — fixes F1 + F2 generally.** Keep §0's exclusion for obstacle *inflation* (it protects the `<= 16px` collinear fast-path), but add a distinct **soft-avoidance** step when selecting a path endpoint on a host `Region`: nudge the endpoint `t` along the face away from (a) the footprint of any **un-targeted** `MountConstraint` on that host and (b) the host's own label-glyph bounding boxes. Prefer the nearest free `t` that clears the footprint by a small clearance token; fall back to the current centre when the face is fully occupied. This steers the connector off an unused port and off the header band without hard-inflating the host.
2. **Diagnostics safety net (`packages/solver/diagnostics.ts`).** Add `PATH_THROUGH_PORT` (a routed segment overlapping an un-targeted port mount on the path's own endpoint host) and `PATH_THROUGH_LABEL` (a routed segment crossing a node label-glyph bbox). New `LayoutWarningCode`s ⇒ apply the AGENTS.md sync checklist: `diagnostics.ts`, `skills/universal-diagram/SKILL.md` (Invariant 8 + Stage 2), `references/udsg-spec.md` §5, and **both** allowlists in `packages/renderer/__tests__/skill-recipes.test.ts`.
3. **Regression tests (`packages/solver/__tests__/`).** Reproduce both defects as raw scene graphs (the stress-container scene): assert the pre-fix behaviour is caught, then assert the fixed endpoint clears the port/label footprint with `warnings: []`. Re-confirm all 6 goldens byte-identical (fix routing, never weaken detectors or thresholds).
4. **Re-verify the fixture.** Re-render `examples/stress-container.*` and confirm the realization edge no longer originates from the unused `http` port and the `deploy` edge no longer crosses the ApiGateway title. Keep the stress fixtures untracked unless a milestone scopes them.

**Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (6 existing goldens byte-identical), with both defects reproduced (failing pre-fix) and cleared (passing post-fix); mark this iteration `status: DONE` with commit hash and gate counts.

##### Session 3 Iteration-2 — Composite-Container Visual Polish: Title Gap, Port Clearance & Bend Reduction | status: DONE

> **Iteration-2 complete — commit `3c7b0ac`.** All three findings fixed. Gate: `npm run build` + `npm run typecheck` clean; `npm test` **27 files / 261 tests** (`packages/solver/__tests__/path-through-port-label.test.ts` 5 → 6); `npm run test:schema` **21 passed**; `npm run test:golden` **6 passed** — all 6 goldens byte-identical.
> **D1:** the container's free `ContainConstraint` `gapToken` changed `space.md` → `space.xs`; the container title gap is now `4.0px`, matching leaf classifiers.
> **D2:** the `softFaceAvoidT` clearance changed `space.xs` → `space.sm`; the realization now clears the `http` port by `8.6px`.
> **D3:** a new `shiftStraightLane` helper in the collinear fast-path (gated by label boxes) re-selects the shared lane within the two faces' overlap; the deploy path is now a **0-bend** straight line at `x = 366.4` clearing both title glyphs (was 4 bends). Diagram total bends `5 → 1` (the remaining bend is the realization, already minimal).
> **Deviation (justified):** the lane shift is gated to **label-blocked** lanes only (region-blocked lanes still fall through to the A* channel router), so existing routing is preserved byte-for-byte — all 6 goldens stay byte-identical.

**Why:** a visual review of the untracked `examples/stress-container.*` fixture (post-Iteration-1) surfaced three cosmetic/bend issues: (D1) a composite container's title line spacing is looser than a leaf node's; (D2) the Iteration-1 soft-avoid leaves a connector only ~4.6px off a decorative port; (D3) the Iteration-1 label detour inflates the `deploy` path from 0 → 4 bends where a 0-bend lane exists. All three are general to composite containers / decorative mounts, not fixture-specific.

**Scope (`packages/compiler/macros/structure.macro.ts`, `packages/solver/pass4-routing.ts`, `packages/solver/__tests__/`, and `PLAN.md`).** No schema change and no new `LayoutWarningCode`, so no skill-doc / allowlist sync is required.

###### Findings

Measured on `examples/stress-container.*` (blueprint-light):

1. **D1 — container title gap.** The gap between a container's `‹stereotype›` and name glyphs is `16.0px` (`glyph_stereo_comp_gateway.y = 502.0` → `glyph_node_comp_gateway.y = 534.8`), whereas a leaf node's is `4.0px` (`glyph_stereo_comp_auth` → `glyph_node_comp_auth`). The container's `cst_contain_container_comp_gateway` is `layout: "free"` with `gapToken: "space.md"`; leaf nodes use `layout: "stack_v"` with `gapToken: "space.xs"`.
2. **D2 — decorative-port clearance.** The realization attaches at `y = 668.20`; the decorative `http` port spans `y[672.80, 697.60]` → a `4.60px` clearance. The Iteration-1 `softFaceAvoidT` clearance token is `space.xs` (4px) with a 1px scan step.
3. **D3 — bend count.** `path_artifact_jar_to_comp_auth` (deploy) routes `(325.4,205.2)→(325.4,492)→(359.6,492)→(359.6,551.6)→(325.4,551.6)→(325.4,567.6)` = **4 bends** (0 pre-Iteration-1) because the F2 label detour must return to the endpoint pinned at comp_auth's top-face centre (`x = 325.37`, inside the title's x-range). The realization (`path_comp_gateway_to_iface_identity`) is **1 bend** — already minimal (the exit/entry faces share no axis under the TB rank separation), so it is left as-is. A **0-bend lane exists**: auth.jar's bottom face `x[270.2,380.53]` ∩ comp_auth's top face `x[262.49,388.26]` = `[270.2,380.53]`, and any lane `x > 356.26` clears both title glyphs (right edges `356.26` / `349.56`) — e.g. `x ≈ 360` yields a straight vertical with 0 bends and no label crossing.

###### Root cause

- **D1 (macro).** A free container's title glyphs are laid out as a top header band by `wrapFreeGroupContainers` / `positionContainedChildren` (free branch), which stack glyph children using the **contain's `gapToken`**. `structure.macro.ts` emits `space.md` (16) for the container but `space.xs` (4) for leaf `stack_v` headers — an inconsistency.
- **D2 (solver).** The Iteration-1 `softFaceAvoidT` clearance is a fixed `space.xs` (4px); the scan lands ~4.6px past the port edge.
- **D3 (solver).** The collinear straight-line fast-path in `routeOrthogonalPath` only re-selects the shared lane when the two endpoints differ by ≤ `COLLINEAR_SNAP_THRESHOLD_PX`; when the straight lane is blocked by a label box it falls through to the A* channel router, which detours and returns to the fixed endpoint — adding elbows the geometry does not need.

###### Plan to fix

1. **D1 — container title gap (`packages/compiler/macros/structure.macro.ts`).** Emit the container's `ContainConstraint(layout: "free")` with `gapToken: "space.xs"` so the title line spacing matches leaf nodes. Verified: the gap becomes `4.0px` (the container also tightens ~12px, since the free gap also sets the header→children spacing). No goldens use structure containers; confirm the 6 goldens stay byte-identical.
2. **D2 — decorative-port clearance (`packages/solver/pass4-routing.ts`).** Raise the `softFaceAvoidT` clearance from `space.xs` to `space.sm` (8px) so a nudged endpoint clears a decorative port by ~8.6px. Re-confirm goldens (no golden has a decorative port coinciding with a face centre).
3. **D3 — label-aware lane shift (`packages/solver/pass4-routing.ts`).** In the collinear fast-path, when the candidate straight lane is blocked by a **label** box, shift the shared lane within the two faces' overlapping cross-axis range to the nearest coordinate that clears every blocking box, falling back to the current A* detour only when no clear lane exists. This turns the 4-bend deploy detour into a 0-bend straight line at `x ≈ 360` while keeping `warnings: []`. Guardrails: keep region (obstacle) avoidance unchanged; only label boxes participate in the lane shift; preserve the existing `<= 4px` snap semantics when no label blocks the lane.
4. **Regression tests (`packages/solver/__tests__/path-through-port-label.test.ts`).** Extend with: (a) the container title gap equals the leaf gap; (b) the decorative-port clearance is `>= space.sm`; (c) the deploy path in the container scene is 0-bend and crosses no label box with `warnings: []`. Re-confirm all 6 goldens byte-identical.
5. **Re-verify the fixture.** Re-render `examples/stress-container.*` and visually inspect the tightened container title, the wider port clearance, and the straightened deploy edge. Keep the stress fixtures untracked unless a milestone scopes them.

**Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (6 existing goldens byte-identical); the new assertions fail pre-fix and pass post-fix; mark this iteration `status: DONE` with commit hash and gate counts.

##### Session 3 Insight — The Engine Still Defaults to Unnecessary Bend Complexity | status: DONE

**Why:** while reviewing the untracked `examples/stress-package.*` fixture (M18 `structure` package output), a bend-count audit **verified that the solver still emits avoidable routing complexity** even where the geometry admits straight (0-bend) connectors. This is an engine-wide observation, not an M18 defect — **Milestone-18 is closed as successfully completed**.

###### Evidence (`examples/stress-package.*`, blueprint-light)

`stress-package` solves with **13 total bends**; several are provably unnecessary:

| path | bends | why it is avoidable |
|---|---|---|
| `path_pkg_web_to_pkg_core` | 2 | `pkg_web` left `y[56,567.6]` ∩ `pkg_core` right `y[395.6,963.6]` = `[395.6,567.6]`: a straight horizontal at any y in that band connects them, yet the endpoints sit 197px apart in y. |
| `path_pkg_core_to_pkg_data` | 2 | `pkg_core` bottom `x[69.6,578.6]` ∩ `pkg_data` top `x[337.2,548.8]` = `[337.2,548.8]`: endpoints are 119px apart in x. |
| `path_svc_api_to_iface_handler` | 2 | bottom→top faces overlap; endpoints off-centre. |
| `path_svc_auth_to_svc_token` | 2 | same. |
| `path_note_note_ns_to_pkg_core` | 1 | the note sits beside `pkg_core` (right), but its auto-port picks **bottom** instead of the host-facing **left** face. |

###### Root cause — two independent solver defaults

1. **The collinear fast-path gate is too strict.** `routeOrthogonalPath` aligns two opposing-cardinal endpoints to a shared lane only when their cross-coordinate gap is `<= COLLINEAR_SNAP_THRESHOLD_PX` (**16px**). When the attachment faces **overlap** but the endpoints are further apart, the route falls through to the A* channel router and emits a 2-bend Z instead of a straight line.
2. **The auto-port heuristic ignores face overlap.** `resolveEndpointPointAndPort` picks the face by the larger **centroid delta normalized by the node's own box size**. For a wide/short node (the note: 224.5×48.8) the normalized vertical delta dominates, so it exits **bottom** even though the host is directly lateral.

###### Demonstrated fix directions (prototyped, verified, reverted — no code changed)

- Relaxing the fast-path gate to align **whenever the faces' cross-ranges overlap** (scoped to `topological` fields so the `ring` macro's `connector.async` callouts keep wrapping the ring) reduced `stress-package` from **13 → 5 bends** (the four 2-bend paths above → 0) with `warnings: []` and **all 6 goldens byte-identical**.
- Making the auto-port prefer the **host-facing** face when the node's box overlaps the host on the perpendicular axis would straighten the note connector to 0 bends.

###### Conclusion / follow-up

The engine **still defaults to unnecessary bend complexity**: two general solver defaults (the 16px collinear gate and the box-normalized auto-port heuristic) systematically produce extra elbows where straight orthogonal routes exist. Because this is engine-wide (every macro / field mode) and touches golden routes, it warrants a **dedicated milestone** — see `## Milestone-21 — Orthogonal Route Quality` — rather than another M18 iteration.

#### 3. Golden & Skill Docs (`examples/`, `skills/universal-diagram/`, `docs/architecture-note.md`) [Session 4] | status: DONE

- New 7th golden `examples/class-model.{macro.json,udsg.json,svg,png}`: package containing two classes (with compartments) + one interface (`‹interface›`), inheritance (`triangle_hollow`), composition (`diamond`) with `fromMultiplicity`/`toMultiplicity`, and a `folded_corner` note — `warnings: []`, PNG visually inspected; add 7th block to `examples/__tests__/golden.test.ts` (all 6 existing goldens stay strictly byte-identical).
- Docs (keep all existing `skill-recipes.test.ts` regex assertions intact; bump all **5** skill doc headers to `` `v1.3.2` ``):
  - `skills/universal-diagram/references/macros-catalog.md`: document `"structure"` schema, all 11 kinds, all 10 relationships, `ports[]`, `notes[]`, and deterministic IDs (also add `"structure"` to the §5 intro exclusion list).
  - `skills/universal-diagram/references/udsg-recipes.md`: add `"structure"` to the intro list and add a `"structure"` macro recipe (verified `warnings: []` by `skill-recipes.test.ts`).
  - `skills/universal-diagram/SKILL.md`: add `"structure"` macro routing (`class` = default kind & routing alias for class/object/package/component/deployment/composite-structure diagrams) in Stage 1 / Stage 2 Step 1.
  - `skills/universal-diagram/references/udsg-spec.md` & `references/semantic-roles.md`: bump headers to `v1.3.2` (document §0's general contained-descendant `ownTargets` exclusion and multi-anchor extent accumulation in `udsg-spec.md`).
  - `docs/architecture-note.md` §5: note `(e.g., structure macro)` on the UML Classifiers, Notes & Frames row.

#### 4. Release Version Bump (`1.3.1` → `1.3.2`) & Standalone Re-bundle [Session 4] | status: DONE

- Bump `1.3.1` → `1.3.2` across root `package.json`, `package-lock.json` (workspace entries only — **do not** touch `tinyexec@^1.3.1`), all 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (`v1.3.1` → `v1.3.2` header assertion), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.3.1` assertions → `1.3.2`). Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` and syncs `skills/universal-diagram/`), run the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**7** goldens; first 6 byte-identical), and mark Milestone-18 + all status markers `DONE` in `PLAN.md` with commit hash(es) and exact test counts.

##### Session 4 Insight — The `class-model` Golden Also Captures Unnecessary Bend Complexity

**Why:** the committed 7th golden `examples/class-model.*` (blueprint-light) solves with `warnings: []` but still routes its connectors with avoidable elbows — the same engine-wide defaults (`## Milestone-21`) that the Session-3 `stress-package` Insight recorded, now visible in a **committed** fixture rather than an untracked stress probe.

###### Evidence (`examples/class-model.*`, blueprint-light — read-only probe of the committed macro)

| path | bends | why avoidable |
|---|---|---|
| `path_note_note_pkce_to_oauth_client` | **4** | The note bottom and the OAuthClient top both sit on `x = 259.16`, so a straight vertical is **0 bends**; the router instead detours `±6.25px` (`x = 265.41` out and back) around the decorative package tab `reg_pkg_tab_auth` (`x[221.05, 261.66]`, `y[204.4, 229.2]`), which merely straddles that lane. A clear straight lane exists anywhere in the face overlap `x[133.55, 384.78]` outside the tab (e.g. `x > 261.66`). |
| `path_rel_owns` (composition) | **2** | The OAuthClient bottom face `x[133.55, 384.78]` and the TokenStore top face `x[97.93, 341.42]` overlap on `x[133.55, 341.42]`; the endpoints (`x = 259.16` → `219.68`, `~39.5px` apart) could share any lane in that overlap → **0 bends**. |
| `path_rel_implements` (inheritance) | **1** | Exits the OAuthClient `right` face horizontally then drops vertically into the Authenticator `top`. The two `Region`s share no x/y range (OAuthClient `x[133.55, 384.78] y[248.8, 428.8]` vs Authenticator `x[512.78, 801.57] y[617.6, 736]`), so an orthogonal route needs `>= 1` bend — **already minimal** (not a 0-bend candidate). |

**Verification of the reported finding (executor):** of the three connectors in `class-model`, **two** (`path_note_note_pkce_to_oauth_client` and `path_rel_owns`) can reach **0 bends** along an existing face-overlap lane; the third (`path_rel_implements`) is genuinely minimal at **1 bend** because its endpoint `Region`s share no axis. Diagram total = **7 bends**, of which **6** belong to the two fixable paths.

###### Conclusion / follow-up

Two independent defaults produce the excess: the note callout detours around a decorative `MountConstraint` tab that merely brushes the straight lane, and the composition edge is a face-overlap case the `<= 16px` collinear fast-path does not align. Both are engine-wide and touch golden routes, so the fix belongs to `## Milestone-21 — Orthogonal Route Quality`, not another M18 iteration — and `examples/class-model.*` now supplies a **committed** regression fixture for it (the M21 acceptance target already covers "a connector whose two attachment faces overlap must not be routed as a multi-bend Z when a straight orthogonal lane is clear").
