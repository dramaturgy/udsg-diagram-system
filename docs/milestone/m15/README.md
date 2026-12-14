# Milestone-15 — `v1.2.5` Shared-Trunk Orthogonal Bus Routing, `HierarchyConstraint` & Universal `tree` Macro | status: DONE

**Commit:** `932140a` (base §§1–7) · `c488f9d` (flush tier lanes) · `7c24491` (long arrow run) · `ba33ca9` (odd-fan-out middle-child centering) · `0b6892f` (skip-level `tier` override)

### Verification (executor)

- **Pre-verified findings re-confirmed** against the built `v1.2.4` packages (read-only probes): (1) `AlignConstraint` collapses every member to `entityIds[0]` (all three centers solved to the same `x`); (2) a 3-child explicit-port `bottom → top` fan-out routes with split per-path stems (`x = 178.6 / 203.5 / 228.5`) and per-path Z-jogs; (3) no committed golden contains a `connector.sync` multi-path **opposite-explicit-port** face (auth `path_msg_m2_self_validate` is `right → right`, `path_msg_m3_self_done` and the MLOps callouts are `connector.async`), so bus grouping cannot alter them; (4) same-group bus collinear overlaps are exactly `(0,0)` shared stems and `(1,1)` crossbars; (5) flush `zone.lane` bands sized to `maxMember + 2 × space.md` give `32px` clearance, while a per-edge depth `DistributeConstraint(gapToken: "space.xxl")` forces `≥48px` between tier bands — the tiered corridor contains the `48px` band gap between two lane dividers, and the widest-sub-corridor bisection lands `busCoord` in it.
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **22 files / 180 tests** (baseline 19/160), `npm run test:schema` **15 tests** (baseline 14), `npm run test:golden` **5 fixtures** (baseline 4).
- **Golden byte-parity:** `examples/auth-sequence.*`, `examples/live-test.*`, `examples/self-improving-loop.*`, and `examples/mlops-delivery-loop.*` remain **byte-identical** — never regenerated. `examples/org-chart.{macro.json,udsg.json,svg,png}` is the **newly committed** 5th golden, rendered from the `tree` macro with `warnings: []` and visually verified (three **flush** `zone.lane` tier bands sharing borders, with margin badges; unified fan-out trunks with a single stem + crossbar per parent; branch-colored connectors; no overlaps/clipping; no title/footer chrome).
- **Follow-up (odd-fan-out centering):** `evaluateFieldHierarchies` now centers an **odd**-child parent directly over its middle child (`children[floor(k / 2)]`) — so its center connector is a straight 2-point run with zero horizontal jog — while **even**-child parents keep the children block midpoint. The subtree envelope is tracked asymmetrically (`leftSpan` / `rightSpan`) so an asymmetric wide parent never overlaps an adjacent sibling subtree. `examples/org-chart.*` was regenerated (CEO now centers over VP Product; `path_ceo_to_vp_prod` is a straight vertical); the other **4** goldens stay byte-identical. New regression tests cover a `1 → 3` asymmetric odd fan-out (`110px` vs. `210px` outer children) and a wide-parent envelope in both the `tree` macro and solver suites.
- **Follow-up (skip-level `tier` override):** the `tree` macro gained an optional per-node `tier` (0-based band index `>=` the node's natural tree depth) so a node can sit on a deeper tier band while its connector still targets its real parent (skip-level reports). Invalid values (non-integer or `<` tree depth) are rejected. Docs updated in `references/macros-catalog.md` / `references/udsg-recipes.md`.
- **Determinism:** hierarchy solves, bus routes, the `tree` macro, and the golden render re-run byte-identically (`JSON.stringify` / `Buffer.compare`).
- **Follow-up (flush tier lanes + arrow run):** the `tree` macro's tier bands now stack **flush** (shared borders) via a `space.none` depth `DistributeConstraint`; the inter-tier clearance is carried by the `space.lg` lane inner padding (`2 × 24 = 48px`), and the bus-eligibility gate compares the `1e-2`-rounded forward clearance so the exact-48 shared-border case stays eligible. **Deviation from §3's "ties toward the child side":** equal-width sub-corridors now tie toward the **parent** side, so the end segment (the arrow run into the target) stays long instead of collapsing to a quarter of the corridor — the org-chart's `36 / 12` split becomes `12 / 36`. Both `TB` and `LR` variants solve with `warnings: []` and unified trunks.
- **Note (test triage):** the pre-existing `geometry-routing-determinism` "multi-port face slots" fixture was made bus-ineligible (auto start ports) so it keeps exercising the legacy `[0.2, 0.8]` spreading; its explicit-port sibling test (auto end ports) is unchanged and still covers explicit face locking. No golden or detector was weakened.

### Scope (`packages/schema/`, `packages/compiler/`, `packages/solver/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `examples/`, `packages/opencode-plugin/`, workspace manifests, and `PLAN.md`)

**Why:** Multi-child fan-outs in org charts and decision trees currently route every parent→child connector independently — Pass 4's multi-port slot spreading splits the shared stem into parallel vertical segments with a visible gap at the T-junction, and a naive corridor midpoint can straddle `zone.lane` divider hairlines in tiered hierarchies. Separately, `AlignConstraint` anchors every member to `entityIds[0]` and cannot center a parent over its children, so no existing declarative primitive can compose balanced hierarchies. Milestone-15 adds (a) a new `HierarchyConstraint` with deterministic bottom-up subtree-span layout (parent-over-children centering + sibling packing), (b) shared-trunk orthogonal bus routing with hairline-aware crossbar placement and a `PATH_COLLINEAR_OVERLAP` shared-trunk exemption, and (c) a first-class `tree` macro built on both. Ships as one unified `v1.2.5` milestone.

### Pre-Verified Findings (read-only probes against the built `v1.2.4` packages; the executor must re-confirm each)

1. **`AlignConstraint` cannot express parent-over-children centering.** `evaluateFieldAlignments` (`packages/solver/pass2-fields.ts:317-378`) snaps every member — including `entityIds[0]` — to `entityIds[0]`'s anchor. Empirically, `AlignConstraint { entityIds: ["r_parent","r_c1","r_c2"], axis: "x", mode: "center" }` solved all three centers to the same x (`83.9`), and `["r_c1","r_parent","r_c2"]` gave the identical collapse. Hence the new `HierarchyConstraint` (§1–§2).
2. **Current fan-out geometry confirms the problem.** A 3-child explicit-port flowchart fan-out (`bottom → top`) routes with per-path stems at `x = 180.1 / 205.1 / 230.0` and per-path Z-jogs — exactly the split-stem T-junction the bus unifies.
3. **Golden safety.** None of the 4 committed goldens contains a multi-path **explicit-port** face, so bus routing (explicit-start-port + `connector.sync` only) cannot alter them. The only multi-orthogonal-path start regions in goldens are `connector.async` satellite callouts with **auto** ports, which must stay outside bus grouping because M14's crossing-free satellite routing depends on the existing `t = 0.2/0.8` spreading.
4. **Exemption indices are complete.** For same-group bus pairs the only possible collinear overlaps are `(0,0)` shared trunk stems and `(1,1)` crossbars; everything else is perpendicular or meets at a shared endpoint (already excluded from `PATH_CROSSING`), so the `(0,0)/(1,1)` exemption with everything else strict is sufficient.
5. **Tier corridor math.** Flush `zone.lane` bands size to `maxMember + 2 × space.md` (`pass2-fields.ts:1006-1119`), giving ≥32px parent.bottom→child.top clearance — below the 48px bus threshold. A per-edge depth-axis `DistributeConstraint { entityIds: [parent, child], gapToken: "space.xxl" }` maps to track DAG nodes in Subcase B (`pass2-fields.ts:1224-1313`) and forces ≥48px between tier bands, so the `tree` macro emits them in both tiers and no-tiers modes.
6. **Reusable machinery.** `collectLaneDividers` (`pass4-routing.ts:2255`) already dedupes coincident flush boundaries; `collectObstaclesForPath` (`:799-858`) implements own-target/strict-field/permeable exclusions; excluding bus members from `computeMultiPortFaceSlots` (`:626-764`) yields the `t = 0.5` default via `resolveEndpointPointAndPort` (`:488-508`); connector strokes are opaque solid in all 4 themes so overlapping trunk strokes render identically; `entity.secondary` carries full glyph text properties for margin badges.

### Implementation Plan

#### 1. `HierarchyConstraint` — Schema & Referential Integrity (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`, `packages/compiler/patch-engine.ts`) | status: DONE

- **Types (`udsg.types.ts`):** add `HierarchyConstraint` (`id?: ConstraintID` — optional, does not participate in `derived` Region source references; `type: "hierarchy"`; `parentId: EntityID`; `childIds: EntityID[]`; `axis: "x" | "y"`; `gapToken: string`) and add it to the `SpatialConstraint` union.
- **Schema (`udsg.schema.json`):** mirror 1:1 as a new `SpatialConstraint.oneOf` branch — `required: ["type", "parentId", "childIds", "axis", "gapToken"]`, `additionalProperties: false`, optional `id` (`#/$defs/EntityID`), `childIds` `minItems: 1`, `axis` enum, `gapToken` `minLength: 1`.
- **Referential integrity (`patch-engine.ts`, constraint switch ~line 335):** new `case "hierarchy"` — `parentId` must exist in `entities.regions`; every `childIds[i]` must exist in `entities.regions`; reject `parentId ∈ childIds` and duplicate `childIds` entries with actionable `location`/`reason` diagnostics (mirror the `align`/`offset` style).
- Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"` (purely additive).

#### 2. Bottom-Up Hierarchy Layout (`packages/solver/pass2-fields.ts`) | status: DONE

- **New private evaluator `evaluateFieldHierarchies(hierarchies, regionBounds, intervalLockedAxes, skipRegionIds, startOrigin)`** called in `solveTrackField` immediately before `evaluateFieldAlignments` (~line 1400, before `wrapFreeGroupContainers`) and in `solveCartesianField` immediately before its `evaluateFieldAlignments` call (~line 1619); in the cartesian solver also add every hierarchy member region to `constrainedIds` so the free grid-pack never repositions them. `startOrigin = fieldPad + (axis === "x" ? xStartGutter : yStartGutter)` in `solveTrackField` (the cartesian solver has no gutter machinery — pass `fieldPad` there).
- **Graph build (per field):** collect constraints whose `parentId` resolves to a region of this field, in array order; build `childrenOf` (first parent wins on duplicate child claims); roots = parents never appearing as a child, sorted by `parentId` ASC; guard cycles with a visited set (back edges ignored deterministically; cyclic nodes keep their track/distribute position).
- **No-op guards (mirror the AlignConstraint guardrails):** skip a constraint when the parent or any direct child is missing from `regionBounds`, in `skipRegionIds` (non-free contained), in a different field, or interval-locked on `axis` (Guardrail #2).
- **Recursive subtree-span layout** (per root; forests pack roots left-to-right with the preceding root's `gapToken` as the gap):

  ```
  layout(node, left) -> extent:
    if leaf/visited: center(node, axis) = left + span(node)/2; return span(node)
    gap = resolveNumericToken(node.constraint.gapToken, 24)
    childrenTotal = Σ extent(childᵢ) + gap × (k − 1)
    extent = max(span(node), childrenTotal)        // wide parents never overlap adjacent subtrees
    childLeft = left + (extent − childrenTotal)/2  // children block centered in the extent
    for childᵢ: layout(childᵢ, childLeft); childLeft += extent(childᵢ) + gap
    center(node, axis) = left + extent/2           // parent centered over the children block
    return extent
  ```

  `span(n)` = box width (`axis: "x"`) / height (`axis: "y"`); `center()` moves only the `axis` coordinate (the cross-axis stays owned by tier tracks). Post-order guarantees children are final before the parent moves; the parent and children block always share one center, and `extent = max(span, childrenTotal)` guarantees sibling subtrees cannot overlap.
- **Determinism:** pure arithmetic over solved boxes + resolved tokens; fixed iteration orders (constraint array order, roots id-sorted, `childIds` order preserved); no randomness; no mutation of `pathAxialCoords`/glyph bounds; byte-identical repeated solves. Fields without hierarchy constraints are unchanged.

#### 3. Shared-Trunk Orthogonal Bus Routing (`packages/solver/pass4-routing.ts`, `packages/solver/diagnostics.ts`) | status: DONE

- **Fan-out group detection (pre-routing, per `fieldId`; new `computeSharedTrunkGroups` helper called from `runPass4Routing` before `computeMultiPortFaceSlots`):** group `orthogonal` `connector.sync` paths sharing the exact same `(resolvedStartRegionId, explicit startPort)` where **all** of:
  - `path.start.port` is an explicit cardinal face (`top|bottom|left|right`) and every sibling's `path.end.port` is the explicit opposite face;
  - group size ≥ 2;
  - **bus owns the face:** no other orthogonal path in the field (any role) resolves to that same `(regionId, port)` face as a start *or* end attachment (via the existing preliminary `resolveEndpointPointAndPort` hints);
  - no sibling has authored `waypoints[]`, an explicit `start.t`, a `Path`-anchored `AnchorConstraint` (`targetId === path.id`), or a Pass-2 `pathAxialCoords` lock;
  - every target region lies at least `MIN_CONNECTOR_SEGMENT_PX` (48px, imported from `./diagnostics.js` — no runtime cycle: diagnostics imports Pass 4 types only) strictly forward of the start face along the port normal (e.g. `child.top >= parent.bottom + 48` for `"bottom"`).
  Groups keyed `(fieldId, startRegionId, startPort)`; members sorted by `(oppositeCrossCoord, path.id)`. **Plain auto-port flowcharts (no explicit `fromPort`/`toPort`) never qualify** — existing macros/goldens are unaffected; document this.
- **Trunk, crossbar & `busCoord`:** `trunkStart` = the `t = 0.5` polygon-intersected point on `startPort`; `childEnd` = each child's resolved entry point; `childTurn = (childEnd.x, busCoord)` so drops stay strictly vertical even if end-slot assignment moves `childEnd`. Corridor = `[parentEdge, minChildEdge]` along the port normal. Collect dividers via `collectLaneDividers` filtered to the same `fieldId`, perpendicular orientation, coordinates strictly inside the corridor, and a span covering the crossbar/trunk cross-range; partition the corridor at every distinct divider and **bisect the widest sub-corridor** (ties toward the child side); no dividers → bisect the full corridor. (Generalizes the 0/1-divider rule: tiered trees with the 48px band gap legitimately produce **two** dividers, and the plain corridor midpoint can coincide with one when tier slacks are asymmetric — bisecting the widest sub-corridor never lands on a hairline.)
- **Obstacle validation before slot assignment (fallback = re-spread):** for each candidate group, build per-member `collectObstaclesForPath(...)` sets (same exclusions as per-edge routing) and reject the group if the shared stem (checked against every member's set) or any member's crossbar/drop intersects an inflated (`space.xs`) obstacle AABB. Validation runs **before** `computeMultiPortFaceSlots`, so rejected groups simply re-enter the existing `t ∈ [0.2, 0.8]` spreading (per-edge stems restored, no collinear overlap); validated groups' start candidates are excluded (new optional `excludedBusStartPathIds` parameter on `computeMultiPortFaceSlots`) so their `t = 0.5` default applies.
- **Emission:** bypass `routeOrthogonalPath` for validated groups; emit `[trunkStart, trunkSplit, childTurn, childEnd]` (3-bend) or the 2-point `[trunkStart, childEnd]` shortcut when `|childEnd.cross − trunkStart.cross| ≤ 0.5px`; `trunkSplit = (trunkStart.x, busCoord)`; `curveGeometry = { kind: "polyline" }`. The shared `[trunkStart, trunkSplit]` stem is byte-identical across siblings (continuous T-junction); the standard `dedupeConsecutivePoints`/`removeReversalSpikes` hygiene is a no-op on these polylines so segment indices stay `0/1/2`.
- **`Pass4State.sharedTrunkGroups: Map<EntityID, string>`** (pathId → group key) recording only **emitted** bus paths; returned from `runPass4Routing`.
- **`PATH_COLLINEAR_OVERLAP` exemption (`diagnostics.ts`):** in `detectPathCollinearOverlap`, skip a segment pair when both paths share the same `sharedTrunkGroups` group and `(a.index === 0 && b.index === 0) || (a.index === 1 && b.index === 1)`. `PATH_CROSSING`, `SEGMENT_ON_BORDER`, `SHORT_SEGMENT`, and cross-group collinear overlaps stay strict.

#### 4. `tree` Macro — Universal Hierarchy & Org-Chart Composer (`packages/compiler/macros/tree.macro.ts`, `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`) | status: DONE

- **Input (`TreeMacroInput`):**

  ```jsonc
  {
    "macro": "tree",
    "themeId": "blueprint-light",
    "orientation": "TB",              // "TB" | "LR", default "TB"
    "gapToken": "space.xxl",          // optional sibling-subtree gap (default "space.xxl")
    "tiers": [                        // optional; exactly one entry per depth level
      { "id": "exec", "label": "Executive", "size": "auto" },
      { "id": "directors", "label": "Directors" },
      { "id": "leads", "label": "Squad Leads" }
    ],
    "root": {
      "id": "ceo",
      "label": "CEO",
      "subtitle": "Chief Executive Officer",
      "semanticRole": "entity.accent",
      "branchSemanticRole": "entity.primary",
      "branchTokenOverrides": { "stroke": "{primitives.color.blue.500}" },
      "children": [
        {
          "id": "vp_eng",
          "label": "VP Engineering",
          "branchTokenOverrides": { "stroke": "{primitives.color.blue.500}" },
          "children": [
            { "id": "core_lead", "label": "Core Engine Lead" },
            { "id": "ds_lead", "label": "Design Systems Lead" }
          ]
        },
        {
          "id": "vp_prod",
          "label": "VP Product",
          "branchTokenOverrides": { "stroke": "{primitives.color.violet.500}" },
          "children": [
            { "id": "growth_pm", "label": "Growth PM" },
            { "id": "ent_pm", "label": "Enterprise PM" }
          ]
        }
      ]
    }
  }
  ```

- **Branch style inheritance (deterministic):** each node's *effective* branch style = own declared `branchSemanticRole`/`branchTokenOverrides` merged over the inherited parent style. It is applied to (a) every **descendant** node region — semanticRole fallback `node.semanticRole ?? inherited.branchSemanticRole ?? "entity.primary"`, tokenOverrides `{ ...inherited.branchTokenOverrides, ...node.tokenOverrides }`, where `inherited` is the *parent node's effective style* — and (b) the node's **outgoing branch paths** (each edge is styled by its parent node's effective style; paths keep `semanticRole: "connector.sync"`). A node's own region uses node-level style plus the *inherited* (parent) branch style — not its own declaration.
- **Layout wiring (`orientation` sets `field_tree.direction`; mirror all axes for `"LR"`):**
  - Node regions `reg_node_<id>` (rectangle, zIndex 10) each get a `TrackConstraint` (`alignInTrack: "center"`) onto their depth track.
  - With `tiers[]`: one `zone.lane` region per tier (`reg_tier_<id>`, zIndex 1) + `TrackConstraint alignInTrack: "stretch"` + margin badge `glyph_tier_<id>` when `label` is provided (`entity.secondary`, `AnchorConstraint { position: "left" (TB) / "top" (LR) }`, using the existing `xStartGutter`/`yStartGutter` reservation); `tiers[].size` (`number | "auto"`, default `"auto"`) forwards onto the tier `TrackDefinition`. Without `tiers[]`: no tracks/lanes/badges — depths are placed by the per-edge distribute chains alone.
  - **One depth-axis `DistributeConstraint` per parent→child edge** (`cst_distribute_depth_<parent>_<child>`, `entityIds: [reg_node_parent, reg_node_child]`, `monotonic: true`, `gapToken: "space.xxl"`) — guarantees ≥48px inter-tier corridor clearance in both modes (tiers: Subcase-B track DAG gap; no-tiers: Subcase-A longest-path gap), keeping bus grouping eligible and `SHORT_SEGMENT` clean.
  - **One `HierarchyConstraint` per internal node** (`cst_hierarchy_<parentId>`, `parentId: reg_node_<parent>`, `childIds: [reg_node_<child>…]` in input order, `axis: "x" (TB) / "y" (LR)`, `gapToken: input.gapToken ?? "space.xxl"`) — owns sibling packing/centering (§2).
- **Connectors:** `path_<parent>_to_<child>`, `connector.sync`, `curveType: "orthogonal"`, explicit `start.port: "bottom"` / `end.port: "top"` (`"right"`/`"left"` for LR), `startMarker: "none"`, `endMarker: "arrow_filled"`, branch `tokenOverrides` — every multi-child parent automatically triggers §3.
- **Node content:** `glyph_node_<id>` (`glyph.label.node`, center) plus optional `subtitle` → `glyph_sub_<id>`, wrapped in `cst_contain_node_<id>` (`stack_v`, `align: "center"`, `paddingToken: "space.md"`, `gapToken: "space.xs"`).
- **Validation & deterministic IDs:** root required; duplicate node ids throw; `orientation ∈ {TB, LR}`; `tiers` (when present) must provide exactly one entry per depth level (`maxDepth + 1`) with unique ids and `size` number|`"auto"`; errors prefixed `[UDSG TreeMacro]`. IDs: `field_tree`, `track_tier_<tierId>`, `reg_tier_<tierId>`, `glyph_tier_<tierId>`, `reg_node_<id>`, `glyph_node_<id>`, `glyph_sub_<id>`, `path_<parent>_to_<child>`, `cst_*` as above; `meta: { sourceMacro: "tree", … }` throughout. Wire `"tree"` into `MacroInput`, `isMacroInput`, `compileMacro`, and `packages/compiler/index.ts`.

#### 5. Skill Docs & Recipes (`skills/universal-diagram/`) | status: DONE

- `references/macros-catalog.md` (`v1.2.5`): document the `tree` macro schema (`orientation`, `gapToken`, `tiers[].size`, `branchSemanticRole`/`branchTokenOverrides`, `subtitle`), generated IDs, and the shared-trunk bus behavior.
- `references/udsg-spec.md` (`v1.2.5`): document `HierarchyConstraint` (bottom-up subtree spans, centering + packing, guardrails) and shared-trunk bus routing (face ownership, `busCoord` sub-corridor bisection, 48px threshold, fallback re-spread, the `(0,0)/(1,1)` `PATH_COLLINEAR_OVERLAP` exemption, and the explicit note that plain auto-port flowcharts are unaffected).
- `references/udsg-recipes.md` (`v1.2.5`): add the hierarchical org-chart & decision-tree recipe leading with `"macro": "tree"`.
- `SKILL.md` (`v1.2.5`): add `"tree"` to `### Stage 1` (structured hierarchies) and `### Stage 2` Step 1; short note on unified fan-out trunks.
- `references/semantic-roles.md`: version header bump `v1.2.4` → `v1.2.5`.

#### 6. Tests & `org-chart` Demo (`packages/schema/__tests__/`, `packages/solver/__tests__/`, `packages/compiler/__tests__/`, `packages/renderer/__tests__/`, `examples/`) | status: DONE

- **Schema tests (`packages/schema/__tests__/udsg.schema.test.ts`):** valid `hierarchy` constraint accepted; rejected: missing `gapToken`, empty `childIds`, unknown `type`, `additionalProperties` violation.
- **Hierarchy solver tests (`packages/solver/__tests__/hierarchy-layout.test.ts`):** bottom-up centering (parent center == children subtree-span midpoint); wide-parent packing (a parent wider than its children span never overlaps the adjacent sibling subtree); single-child chains; LR (`axis: "y"`); cycle guard; interval-locked/skip no-op; byte-identical repeated solves.
- **Bus routing tests (`packages/solver/__tests__/bus-routing.test.ts`):**
  1. 1-to-3 `"TB"` fan-out without lanes: all 3 paths share identical `[p0, p1]` trunk coordinates at `parent.bottom` (`t = 0.5`), crossbar sits at `(parent.bottom + minChildTop) / 2`, `warnings: []`.
  2. 1-to-2 `"TB"` fan-out across one `zone.lane` divider: crossbar bisects the larger sub-corridor; **symmetric-slack variant** (equal rooms → tie toward the child side); zero `SEGMENT_ON_BORDER` / `PATH_COLLINEAR_OVERLAP`.
  3. `"LR"` fan-out across a vertical `zone.lane` divider: `busX` bisects `(x_lane, minChildLeft)`.
  4. **Multi-divider corridor** (two `zone.lane` hairlines): crossbar bisects the widest sub-corridor (typically the band gap) and clears both hairlines.
  5. Obstructed stem/crossbar/drop → **fallback re-spread**: start slots return to the `[0.2, 0.8]` spread (distinct start x), no collinear overlap.
  6. **Mixed-face**: bus children plus an extra orthogonal path on the same face → group ineligible, all paths spread normally.
  7. **Explicit `start.t`** sibling → group ineligible; forward distance `< 48px` → group ineligible.
  8. Exemption scoping: same-group `(0,0)/(1,1)` overlaps suppressed; non-bus / cross-group collinear overlaps still emit `PATH_COLLINEAR_OVERLAP`.
- **`tree` macro tests (`packages/compiler/__tests__/tree.macro.test.ts`):** compile a 3-tier org chart (`Executive`/`Directors`/`Squad Leads`) with subtree `branchTokenOverrides`; assert parent centers align with children subtree-span midpoints; a deliberately wide parent label does not overlap adjacent subtrees (`REGION_OVERLAP` empty); tier badges sit in the margin without overlapping nodes; inter-tier corridors `>= 48px`; T-junction trunks unified (shared `[p0, p1]`); `warnings: []`; byte-identical repeated solves; `tiers` depth-mismatch throws. Add an `orientation: "LR"` variant (vertical trunks unified, vertical lane bisection) and a single-child-chain branch (parent with exactly one child → non-bus route stays `warnings: []`; if the stub-48 run coincides with a tier hairline, adjust the routing/stub choice — never weaken `SEGMENT_ON_BORDER`).
- **`packages/renderer/__tests__/skill-recipes.test.ts`:** add the `expect(recipesMd).toContain('"macro": "tree"')` assertion; the new recipe block is automatically validated warning-free by the existing loop.
- **New `examples/org-chart.{macro.json,udsg.json,svg,png}` & 5th golden block (`examples/__tests__/golden.test.ts`):** generate from the `tree` macro, verify `warnings: []`, visually inspect the PNG for continuous T-junctions and clean lane clearance, and keep the existing 4 goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`) strictly byte-identical.

#### 7. Release Version Bump (`1.2.4` → `1.2.5`) & Standalone Plugin Re-bundle | status: DONE

- Bump `1.2.4` → `1.2.5` across root `package.json`, `package-lock.json` (workspace entries only), all 8 `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts`. Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Rebuild `packages/opencode-plugin/` (`npm run build` re-bundles `dist/mcp-server.js` / `dist/cli.js` and re-copies `fonts/` + `skills/universal-diagram/`), run the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (`npm run test:golden` now covers **five** fixtures), then mark Milestone-15 and all status markers `DONE` in `PLAN.md` with the commit hash and record the verification results. Never weaken goldens to pass.
