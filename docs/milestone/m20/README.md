# Milestone-20 — `v1.3.4` `communication` / `timing` Macros & Interaction Overview Polish | status: DONE

**Commit:** `5070a08` (Plan refinement) · `36af6a2` (Session 1 `communication` macro) · `018c941` (Session 2 `timing` macro) · `bc6efa9` (Session 3 goldens, docs & `v1.3.4` release)

> **Hardened (plan review).** Read-only probes against the built `v1.3.3` packages disproved two naive assumptions in the original stub: (1) emitting one `orthogonal` `Path` per message in `communication` fails on bidirectional/multi-message pairs (`PATH_CROSSING` + `LABEL_OVERLAP` + inverted Dagre ranking + self-loop `PATH_COLLINEAR_OVERLAP`), whereas UML 2.5's **one link per unordered pair + stacked directional message labels** solves `warnings: []` with zero solver changes; (2) `timing`'s `x`/`y` track-and-interval grid trips `REGION_OVERLAP` if `x` tick spacers use `zone.lane`, collapses tick hairlines at `thickness: 0` or triggers `SEGMENT_ON_BORDER` at `thickness: 1`, triggers `SHORT_SEGMENT` on same-level consecutive states or `< 48px` level tracks, and clips pulse labels unless tick track widths cover spanned label widths. In addition, M19 already added `ref` to `examples/uml-activity.*` and `SKILL.md`, so §3 scopes a dedicated multi-`ref` **Interaction Overview** recipe + routing/catalog polish (2 new goldens total → 12). Split into **3 self-contained sessions** below.

### Scope (`packages/compiler/macros/{communication,timing}.macro.ts`, compiler wiring (`macro-compiler.ts`, `index.ts`), MCP/CLI macro unions + `Supported macros:` error strings, `packages/compiler/__tests__/`, `skills/universal-diagram/` (all 5 docs), `packages/renderer/__tests__/skill-recipes.test.ts`, `docs/architecture-note.md`, `AGENTS.md`, `examples/` + `examples/__tests__/golden.test.ts`, `packages/opencode-plugin/`, workspace manifests + `package-lock.json`, `PLAN.md`)

### Pre-Verified Findings & Hardened Engineering Notes (read-only probes against built `v1.3.3`; executor must re-confirm before editing)

1. **`communication` — why "one `orthogonal` path per message" breaks (and why one link per unordered pair fixes it with zero solver changes):**
   - **Probed failure (`Comm-1`):** Connecting `{User, Gateway, AuthSvc}` with separate `orthogonal` `Path`s for forward (`m1`, `m2`, `m6`) and reverse (`m4`, `m5`) messages plus a self-message (`m3`) produces **`PATH_CROSSING`** (`m1` × `m5`, `m2` × `m4`) and **`LABEL_OVERLAP`** (`glyph_m5` on `path_m5`). Root causes: (a) `computeMultiPortFaceSlots` (`pass4-routing.ts:833-839`) tie-breaks identical opposite-centroid pairs by `pathId` identically on both faces while A* turns opposite-direction routes at asymmetric x/y coordinates; (b) feeding reverse edges into Dagre (`solveTopologicalField`) creates 2-cycles that invert participant order (`User` placed bottom-right of `Gateway`); (c) multiple self-messages (`from === to`) share the single hardcoded right-face loop (`pass4-routing.ts:2074-2085`), tripping `PATH_COLLINEAR_OVERLAP`.
   - **Probed fix (`Comm-2` & `Comm-3`):** Group `messages[]` by canonical unordered participant pair `{u, v}` (oriented `from -> to` by first message appearance in `messages[]`, or `id -> id` for self-links) into **one `Path` per link**, stacking all messages on that link into one multi-line `glyph.label.edge` (`"→ 1: login()\n← 4: 200 OK"`, anchored at `t = 0.5`). Both the 3-node bidirectional+self-call scene (`Comm-2`) and a 4-node cyclic+star mesh (`Comm-3`) solve cleanly with **`warnings: []`**, `0`-bend links, and Dagre `edgeLabelByPath` automatically reserving `ranksep`/`nodesep` for the full multi-line stack height.
   - **Bundled font glyph check (`Inter` / `Geist` / `JetBrains Mono` / `Geist Mono`):** TTF `cmap` inspection confirms all 4 bundled fonts ship `→` (`U+2192`), `←` (`U+2190`), `↑` (`U+2191`), `↓` (`U+2193`), `▶` (`U+25B6`), `◀` (`U+25C0`), `‹`, `›`, `«`, `»` — safe under `loadSystemFonts: false`.
2. **`timing` — 6 verified `solveTrackField` + `IntervalConstraint` + diagnostics interactions:**
   - **Dual `zone.lane` `REGION_OVERLAP`:** `detectRegionOverlaps` (`diagnostics.ts:728`) exempts `zone.*` only when `isZone(a) !== isZone(b)`. If `x` tick spacers (`reg_tick_*`) also use `zone.lane`, every `(tick, level)` cell emits `REGION_OVERLAP`. **Fix:** `reg_tick_*` uses `semanticRole: "entity.secondary"` with `tokenOverrides: { fill: "none", stroke: "none" }` (and leave `cornerRadius` non-zero, e.g. inherited `radius.md`, so `isLaneLikeRegion` in `pass4-routing.ts:2632` stays `false` for `reg_tick_*`). Only `y` level lanes (`reg_ll_<llId>_<lvlIdx>`) use `zone.lane`.
   - **Stretch tick width & `1.5px` tick hairline rule (`SEGMENT_ON_BORDER` vs `<line>`):** `reg_tick_<tId>` with `alignInTrack: "stretch"` gets `box.width = band.size` (`>= 64px`, NOT `2px`), with its **center** `x` serving as the tick coordinate for `IntervalConstraint`s. Visible vertical dotted tick gridlines must be separate `derived` regions (`reg_tickline_<tId>`, `semanticRole: "zone.frame"`, `fill: "none"`, `strokeDash: "{primitives.border.dash.dotted}"`, `zIndex: 2`) using `x` `IntervalConstraint` (`spanMode: "center"`, `startRefId = endRefId = reg_tick_<tId>`, **`thickness: 1.5`**): `0` collapses to invisible, `1` puts edges at `center ± 0.5px <= BORDER_EPS (0.5)` and trips `SEGMENT_ON_BORDER` against every vertical `path_trans_*`, whereas `1.5` puts edges at `center ± 0.75px` (`> 0.5`, warning-free) while staying `<= HAIRLINE_RULE_MAX_PX (1.5)` so `svg-renderer.ts:446` emits a single `<line>`.
   - **Tick hairline & lifeline header `y` padding:** `reg_ll_<llId>_<lvlIdx>` tracks resolve to height `>= 53.2px` (`>= 64px` empty-track fallback; `53.2px` with `space.xs`-padded level label boxes). Using `paddingToken: "space.xl"` (`32px`) on `y` intervals spanning `[firstLane, lastLane]` pokes `5.4px` past outer lane borders (`32 > 53.2 / 2`), whereas `paddingToken: "space.lg"` (`24px`) keeps tick hairlines and lifeline header boxes cleanly inside `[firstLane.top, lastLane.bottom]` with `warnings: []`.
   - **Dedicated lifeline header + level label columns (no `xStartGutter` hack):** Emit `x` tracks `track_x_ll` (`index: 0`), `track_x_levels` (`index: 1`), then `track_t_<tickId>` (`index: 2..k+1`). Lifeline headers `reg_ll_hdr_<llId>` (`derived`, `entity.secondary`, sharp corners, `ContainConstraint` around `glyph_ll_<llId>`, `TrackConstraint(track_x_ll)`, and `y` `IntervalConstraint` across `[firstLane, lastLane]` with `thickness: "space.none"`, `paddingToken: "space.lg"`) keep `intervalLockedAxes = {"y"}` so `solveTrackField` still measures their Pass-1 `x` width and sizes `track_x_ll` automatically; level labels (`reg_lvl_<llId>_<lvlIdx>`, invisible `fill: "none", stroke: "none"`) sit in `(track_x_levels, track_ll_<llId>_<lvlIdx>)`. Distinct lifelines are separated by `DistributeConstraint(axis: "y", monotonic: true, gapToken: "space.md")` between `[lastLane(ll_i), firstLane(ll_{i+1})]`.
   - **`SHORT_SEGMENT` (`>= 48px`) on `path_trans_*`:** `detectShortSegments` (`diagnostics.ts:559`) flags any non-sequence `linear` polyline `< 48px`. Two rules keep it `warnings: []`: (1) enforce `size: 48` (or `52`) floor on every `track_ll_<llId>_<lvlIdx>` so adjacent-level vertical transitions are `>= 48px`; (2) **only** emit `path_trans_*` between consecutive states when `prev.to === next.from && prev.level !== next.level` (same-level consecutive states have `0px` vertical distance and would fire `SHORT_SEGMENT`!).
   - **Pulse label width (`derived` `reg_pulse_*`):** Because `derived` pulses measure `0px` in Pass 1, `solveTrackField` never widens `track_t_*` for pulse labels. Size `track_t_*` (`TrackDefinition.size`) to at least `max(64, maxRequiredTickSpan)` from estimated `states[].label` widths (distributed across `toIdx - fromIdx` ticks) so centered labels fit inside pulses without triggering `LABEL_OVERLAP` against neighboring pulses.
3. **Interaction Overview status (`§3`):** M19 already included `{ "id": "confirm", "kind": "ref", "ref": "Confirm Payment" }` in `examples/uml-activity.macro.json` and documented `ref` as the Interaction Overview node in `SKILL.md`, `macros-catalog.md`, `udsg-recipes.md` (§13), and `docs/architecture-note.md` (§5). Keep `examples/uml-activity.*` **byte-identical**; §3 adds a dedicated multi-`ref` **Interaction Overview** recipe to `udsg-recipes.md`, explicit `"interaction overview"` Stage-1/Stage-2 routing in `SKILL.md`, and a short Interaction Overview subsection under `activity` in `macros-catalog.md` (no separate `uml-interaction-overview` golden needed — M20 commits **2** new goldens: `uml-communication.*` and `uml-timing.*`, **12** total).
4. **Golden & `package-lock.json` baseline:** At M20 start there are **10** committed goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`, `sequence-fragments`, `class-model`, `uml-usecase`, `uml-activity`, `uml-state`); all **10** must remain **byte-identical**. In `package-lock.json`, `"node_modules/parseurl"` also has `"version": "1.3.3"` (line 2483) — bump workspace entries only!

### Execution Split (3 Sessions — Stop Conditions for Executor Agents)

Pick up the first session whose sections are still `status: TODO`. Every session must leave the repo green on `v1.3.3` (except Session 3, which ships `v1.3.4`) and stop cleanly:

1. **Session 1 — `communication` Macro (`§1`):**
   - **Goal:** Re-confirm Finding 1 (`Comm-2`/`Comm-3`) via read-only probes if needed, implement `packages/compiler/macros/communication.macro.ts`, wire `"communication"` into `macro-compiler.ts`, `packages/compiler/index.ts`, MCP unions/descriptions (`create-diagram.ts`, `shared.ts`), and both `Supported macros:` error strings (`cli/udsg.ts`, `mcp-server/tools/shared.ts`); add `packages/compiler/__tests__/communication.macro.test.ts`; render and visually inspect `/tmp/opencode/` PNGs (including bidirectional + multi-message + self-message + actor + `blueprint-dark`).
   - **Stop here:** no `timing` macro (`§2`), no `examples/` goldens (`§4`), no skill/arch docs (`§3`/`§4`), no version bump (`§5`). Keep all versions at `v1.3.3`.
   - **Exit gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (10-golden byte-parity), mark `§1` `DONE` with commit hash + gate counts, and stop.
2. **Session 2 — `timing` Macro (`§2`):**
   - **Goal:** Implement `packages/compiler/macros/timing.macro.ts`, wire `"timing"` into `macro-compiler.ts`, `packages/compiler/index.ts`, MCP unions/descriptions, and both `Supported macros:` error strings; add `packages/compiler/__tests__/timing.macro.test.ts`; render and visually inspect `/tmp/opencode/` PNGs (multi-lifeline, multi-level, vertical tick hairlines, pulse labels, cross-lifeline messages, same-level adjacent states, `blueprint-dark`).
   - **Stop here:** no `examples/` goldens (`§4`), no skill/arch docs (`§3`/`§4`), no version bump (`§5`). Keep all versions at `v1.3.3`.
   - **Exit gate:** full gate (`10` existing goldens byte-identical), mark `§2` `DONE` with commit hash + gate counts, and stop.
3. **Session 3 — Goldens, Interaction Overview Recipe, Docs & `v1.3.4` Release (`§3` + `§4` + `§5`):**
   - **Goal:** Author and visually inspect `examples/uml-communication.{macro.json,udsg.json,svg,png}` and `examples/uml-timing.{macro.json,udsg.json,svg,png}` (each `warnings: []`) + 2 new blocks in `examples/__tests__/golden.test.ts` (**12** goldens total; first **10** byte-identical); update all 5 skill docs (incl. Recipes 15–17 for `communication`, `timing`, and multi-`ref` Interaction Overview) + `docs/architecture-note.md` §5 + `AGENTS.md` §1/§2/§4; update `skill-recipes.test.ts` (`"macro": "communication" | "timing"` + `v1.3.4`); bump `1.3.3` → `1.3.4` across all touchpoints (keeping `node_modules/parseurl@1.3.3` untouched); rebuild `packages/opencode-plugin/` and run the full gate.
   - **Exit gate:** full gate green (`12` goldens; first `10` byte-identical), mark `§3`–`§5` and Milestone-20 `DONE` with commit hash(es) and exact test counts.

### Implementation Plan

#### 1. `communication` Macro (`packages/compiler/macros/communication.macro.ts`) [Session 1] | status: DONE

> **Session 1 complete — commit `36af6a2`.** Re-confirmed Finding #1 via read-only probes against built `v1.3.3` `dist/` (`Comm-1` inverted Dagre ranking + self-loop `PATH_COLLINEAR_OVERLAP` vs. `Comm-2`/`Comm-3` grouped unordered-pair links solving cleanly with `warnings: []`). Implemented `packages/compiler/macros/communication.macro.ts` and wired `"communication"` into `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`, MCP unions/descriptions (`packages/mcp-server/tools/create-diagram.ts`, `shared.ts`), and both `Supported macros:` error strings (`packages/cli/udsg.ts`, `packages/mcp-server/tools/shared.ts`); added `packages/compiler/__tests__/communication.macro.test.ts` (6 tests) and visually inspected `/tmp/opencode/` PNGs (`blueprint-light` `LR` + `blueprint-dark` `TB`, actors, underlined objects, `‹stereotype›` + icon header rows, bidirectional `→`/`←` and `↓`/`↑` stacked labels, 3-message stack, and multi-message self-calls). Full gate: `npm run build` + `npm run typecheck` clean; `npm test` **33 files / 304 tests** (baseline 32/298); `npm run test:schema` **21 tests**; `npm run test:golden` **10 fixtures** (all 10 byte-identical). All versions stay `v1.3.3`; `timing` (`§2`), `examples/`, docs (`§3`/`§4`), and version bump (`§5`) deferred to Sessions 2–3.

- **Input (`CommunicationMacroInput`):**
  ```ts
  export type CommunicationDirection = "TB" | "LR" | "BT" | "RL";
  export type CommunicationParticipantKind = "object" | "rect" | "actor";
  export type CommunicationMessageKind = "sync" | "async" | "reply";

  export interface CommunicationParticipant {
    id: string;
    label: string;
    kind?: CommunicationParticipantKind; // default "object" ("rect" aliases "object")
    stereotype?: string;                 // optional ‹stereotype› line above name
    icon?: string;                       // defaults to "person" when kind === "actor"
    underline?: boolean;                 // default true for "object"/"rect", false for "actor"
    semanticRole?: string;               // default "entity.primary"
    maxLabelWidth?: number;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface CommunicationMessage {
    id?: string;
    from: string;
    to: string;
    label: string;
    /** Optional UML sequence expression override (e.g. "1a", "1.1", "2"); defaults to 1-based array index ("1", "2", ...). */
    seq?: string;
    guard?: string;                      // optional "[cond]" formatted as "<seq> <guard>: <label>"
    kind?: CommunicationMessageKind;     // default "sync"
    fromPort?: PathEndpoint["port"];
    toPort?: PathEndpoint["port"];
    curveType?: PathCurveType;           // default "orthogonal"
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface CommunicationMacroInput {
    macro: "communication";
    id?: string;
    themeId?: string;
    direction?: CommunicationDirection;  // default "LR"
    participants: CommunicationParticipant[];
    messages?: CommunicationMessage[];   // default []
    meta?: Record<string, unknown>;
  }
  ```
- **Participant rendering:**
  - `kind: "object"` (or `"rect"`): `reg_obj_<id>` (`shape: "rectangle"`, `cornerRadius: "{primitives.radius.none}"`), `ContainConstraint(stack_v, align: "center", paddingToken: "space.md", gapToken: "space.xs")` containing optional `glyph_stereo_<id>` (`‹...›`), optional `glyph_icon_<id>` (or `reg_header_row_<id>` `stack_h` `[icon, name]` when both `icon` and `stereotype` exist, mirroring `structure.macro.ts`), and `glyph_obj_<id>` (`decoration: underline !== false ? "underline" : "none"`).
  - `kind: "actor"`: transparent `reg_obj_<id>` (`tokenOverrides: { fill: "none", stroke: "none" }`) with `ContainConstraint(stack_v, align: "center", paddingToken: "space.xs", gapToken: "space.xs")` over `glyph_icon_<id>` (`icon ?? "person"`, `size: 28`) + `glyph_obj_<id>` (`decoration: underline === true ? "underline" : "none"`). Validate `icon` against `KNOWN_ICON_KEYS` (mirroring `usecase.macro.ts`).
- **Link grouping & message stacking (Finding 1):**
  - Root `topological` `field_root` (`direction: input.direction ?? "LR"`).
  - Group `messages[]` by canonical unordered pair key: `[a, b] = from <= to ? [from, to] : [to, from]` (`pairKey = "${a}__${b}"`).
  - Orient each link `path_link_<linkKey>` (`start -> end`) by the **first** message on that pair (`first.from -> first.to`, or `id -> id` for self-links) so Dagre sees a clean forward edge without 2-cycles from replies (`B -> A`).
  - Format each message line as `seqPart + guardPart + ": " + msg.label` (auto-bracket `guard` only if not already `[...]`).
  - **Markers & directional prefixes:**
    - If **all** messages on a non-self link travel in the same direction (`first.from -> first.to`): emit solid (`sync`) or dashed (`async`/`reply`) `connector.sync` with `endMarker: kind === "sync" ? "arrow_filled" : "arrow_open"` (and keep clean `"1: label"` text — geometric arrowheads match `LR`/`TB`/`BT`/`RL` and bends unambiguously).
    - If a link carries **bidirectional** messages (`from -> to` and `to -> from`): emit solid `connector.sync` (`startMarker: "none"`, `endMarker: "none"`) and prefix each stacked line by direction relative to the link's `start -> end` (`"→ "` when `msg.from === linkStart`, `"← "` when `msg.from === linkEnd`; in `TB`/`BT` use `"↓ "` / `"↑ "` when desired or consistent `"▶ "` / `"◀ "` — keep deterministic and document exact prefix).
    - For self-links (`from === to`): emit one `path_link_<id>_to_<id>` (`endMarker: "arrow_filled"` or `"none"`), stacking multiple self-messages into `glyph_link_<id>_to_<id>` (avoiding `PATH_COLLINEAR_OVERLAP`; note explicit `fromPort`/`toPort` if supplied, else auto right-face loop).
  - Anchor the single `glyph_link_<linkKey>` (`align: "left"` for multi-line stacks, `"center"` for single-line) onto `path_link_<linkKey>` at `position: 0.5`.
- **Deterministic IDs:** `field_root`, `reg_obj_<id>`, `reg_header_row_<id>`, `glyph_stereo_<id>`, `glyph_icon_<id>`, `glyph_obj_<id>`, `path_link_<linkKey>`, `glyph_link_<linkKey>`, `cst_*`; `meta: { sourceMacro: "communication", ... }`.
- **Validation (`[UDSG CommunicationMacro]`):** valid `ENTITY_ID_REGEX` for macro `id` and `participant.id`; `participants.length >= 1`; duplicate `participant.id`; unknown `from`/`to`; non-empty `label` on every message; valid `kind` / `direction` / `message.kind`; valid `icon` (`KNOWN_ICON_KEYS`); optional `seq` non-empty when provided; optional `message.id` valid + unique when provided.
- **Wiring & tests (`packages/compiler/__tests__/communication.macro.test.ts`):** actors + objects (`underline`), bidirectional request/reply links (zero `PATH_CROSSING` / `LABEL_OVERLAP`, `User` stays left of `Gateway` in `LR`), 3-message stack on one link, multiple self-messages on one participant (zero `PATH_COLLINEAR_OVERLAP`), `seq` override + decimal sub-numbering (`1`, `1.1`, `2`), `warnings: []`, byte-identical determinism, and all validation errors.

#### 2. `timing` Macro (`packages/compiler/macros/timing.macro.ts`) [Session 2] | status: DONE

> **Session 2 complete — commit `018c941`.** Re-confirmed Finding #2 via read-only probes against built `v1.3.3` `dist/` (confirming `reg_ll_hdr_*` uses `alignInTrack: "center"` on `track_x_ll` so `solveTrackField` measures Pass-1 header width and avoids stretching `y` across the canvas, and `levelLaneHeight = Math.max(48, Math.ceil(estPulsePx + 34))` preserves `>= 48px` vertical clearance for cross-lifeline messages even with custom `pulseThickness` such as `32px`). Implemented `packages/compiler/macros/timing.macro.ts` (bar-based waveform representation) and wired `"timing"` into `packages/compiler/macro-compiler.ts`, `packages/compiler/index.ts`, MCP unions/descriptions (`packages/mcp-server/tools/create-diagram.ts`, `shared.ts`), and both `Supported macros:` error strings (`packages/cli/udsg.ts`, `packages/mcp-server/tools/shared.ts`); added `packages/compiler/__tests__/timing.macro.test.ts` (4 tests) and visually inspected `/tmp/opencode/` PNGs (`blueprint-light` + `blueprint-dark`, 3 lifelines, multi-level lanes, `1.5px` dotted tick `<line>` hairlines, centered pulse labels, same-level consecutive states, vertical transitions, and cross-lifeline sync/async messages; temp scripts/renders cleaned up). Full gate: `npm run build` + `npm run typecheck` clean; `npm test` **34 files / 308 tests** (baseline 33/304); `npm run test:schema` **21 tests**; `npm run test:golden` **10 fixtures** (all 10 byte-identical). All versions stay `v1.3.3`; `examples/`, docs (`§3`/`§4`), and version bump (`§5`) deferred to Session 3.

- **Input (`TimingMacroInput`):**
  ```ts
  export interface TimingStep {
    id: string;
    label: string;
  }

  export interface TimingState {
    /** Start tick id (must precede `to` in `timeSteps[]`). */
    from: string;
    /** End tick id (`toIdx > fromIdx`). */
    to: string;
    /** Must match an entry in owning lifeline's `levels[]`. */
    level: string;
    /** Optional state label rendered centered inside the pulse bar (defaults to omitted, or level if desired). */
    label?: string;
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface TimingLifeline {
    id: string;
    label: string;
    /** Ordered top-to-bottom state levels (at least 1 level). */
    levels: string[];
    /** Non-overlapping ordered time intervals (`prev.toIdx <= next.fromIdx`). */
    states: TimingState[];
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface TimingMessage {
    id?: string;
    fromLifeline: string;
    toLifeline: string;
    /** Tick id where the message departs `fromLifeline`. */
    atTime: string;
    /** Optional arrival tick id (defaults to `atTime`). */
    toTime?: string;
    label?: string;
    kind?: "sync" | "async";             // default "sync"
    semanticRole?: string;
    tokenOverrides?: Record<string, string | number>;
    meta?: Record<string, unknown>;
  }

  export interface TimingMacroInput {
    macro: "timing";
    id?: string;
    themeId?: string;
    timeSteps: TimingStep[];             // >= 2 ticks
    lifelines: TimingLifeline[];         // >= 1 lifeline
    messages?: TimingMessage[];          // optional inter-lifeline stimuli
    /** Pulse bar thickness token or px (default "space.lg" = 24px). */
    pulseThickness?: string | number;
    meta?: Record<string, unknown>;
  }
  ```
- **Compilation (root `track` `field_timing`, Finding 2):**
  - **`x` tracks:** `track_x_ll` (`index: 0`, `size: "auto"` — lifeline headers), `track_x_levels` (`index: 1`, `size: "auto"` — level labels), followed by `track_t_<tickId>` (`index: 2 + i`, `size: tickStepWidth`). Compute `tickStepWidth = Math.max(64, maxRequiredPerTick)` from `states[].label` widths (distributed across `toIdx - fromIdx`) so centered pulse labels never overflow a 1-tick pulse into adjacent pulses (`LABEL_OVERLAP`).
  - **`y` tracks:** for each lifeline `ll` and level index `lvlIdx` (`0..levels.length - 1`, top-to-bottom), emit `track_ll_<llId>_<lvlIdx>` (`size: 48` floor so adjacent-level vertical transitions always span `>= 48px`, preventing `SHORT_SEGMENT`) + stretch `zone.lane` region `reg_ll_<llId>_<lvlIdx>` (`zIndex: 1`). Emit `DistributeConstraint(axis: "y", monotonic: true, gapToken: "space.md")` between `[reg_ll_<prev>_<lastLvl>, reg_ll_<next>_0]` so distinct lifelines have a crisp `16px` gap.
  - **Lifeline headers & level labels:**
    - `reg_ll_hdr_<llId>`: `derived` (`sourceOperatorId: "cst_iv_hdr_<llId>"`, `semanticRole: "entity.secondary"`, `cornerRadius: "{primitives.radius.none}"`, `zIndex: 5`) with `ContainConstraint(glyph_ll_<llId>)`, `TrackConstraint(track_x_ll)`, and `y` `IntervalConstraint` across `[reg_ll_<llId>_0, reg_ll_<llId>_{L-1}]` (`thickness: "space.none"`, `paddingToken: "space.lg"` — stays strictly within outer lane bounds while `track_x_ll` still measures Pass-1 width).
    - `reg_lvl_<llId>_<lvlIdx>`: invisible `parametric` `rectangle` (`fill: "none", stroke: "none"`, `zIndex: 5`) containing `glyph_lvl_<llId>_<lvlIdx>` (`paddingToken: "space.xs"`), pinned to `(track_x_levels, track_ll_<llId>_<lvlIdx>)`.
  - **Time ticks & vertical dotted tick gridlines:**
    - `reg_tick_<tId>`: invisible `entity.secondary` spacer (`fill: "none", stroke: "none"`, keep non-zero `cornerRadius` so `isLaneLikeRegion` stays `false`, `zIndex: 1`) with `TrackConstraint(track_t_<tId>, alignInTrack: "stretch")` + `glyph_tick_<tId>` anchored `position: "top"` (note `yStartGutter` automatically reserves top margin).
    - `reg_tickline_<tId>`: `derived` (`sourceOperatorId: "cst_iv_tickline_x_<tId>"`, `semanticRole: "zone.frame"`, `tokenOverrides: { fill: "none", strokeDash: "{primitives.border.dash.dotted}", strokeWidth: "{primitives.border.width.hairline}" }`, `zIndex: 2`) with `x` `IntervalConstraint` (`startRefId = endRefId = reg_tick_<tId>`, `spanMode: "center"`, **`thickness: 1.5`** — renders `<line>` while avoiding `SEGMENT_ON_BORDER`) and `y` `IntervalConstraint` spanning `[firstLevelLane, lastLevelLane]` (`thickness: "space.none"`, `paddingToken: "space.lg"`).
  - **State pulses & vertical transitions:**
    - `reg_pulse_<llId>_<n>`: `derived` (`sourceOperatorId: "cst_iv_pulse_<llId>_<n>"`, default `semanticRole: state.semanticRole ?? "entity.primary"`, `tokenOverrides: { cornerRadius: "{primitives.radius.sm}", ...state.tokenOverrides }`, `zIndex: 6`) with `x` `IntervalConstraint(startRefId: reg_tick_<from>, endRefId: reg_tick_<to>, thickness: input.pulseThickness ?? "space.lg")` and `y` `TrackConstraint(track_ll_<llId>_<lvlIdx>, alignInTrack: "center")`. Optional `state.label` emits `glyph_pulse_<llId>_<n>` anchored `position: "center"` (`zIndex: 12`).
    - Vertical transitions `path_trans_<llId>_<n>`: emitted **only** when `states[n]` and `states[n + 1]` satisfy `prev.to === next.from && prev.level !== next.level` (`curveType: "linear"`, `start: { targetIds: [prevPulse], port: "right" }`, `end: { targetIds: [nextPulse], port: "left" }`, `startMarker: "none"`, `endMarker: "none"`, `zIndex: 5`). (Same-level adjacent states emit no zero-length path!)
  - **Optional inter-lifeline `messages[]`:** resolve the active `reg_pulse` covering `atTime` on `fromLifeline` and `toTime ?? atTime` on `toLifeline` (compute exact normalized `t = (tickIdx - pulseFromIdx) / (pulseToIdx - pulseFromIdx)` clamped to `[0.05, 0.95]` or `0.5`), emit `linear` `Path` (`port: fromLifelineIdx < toLifelineIdx ? "bottom" -> "top" : "top" -> "bottom"`, `endMarker: "arrow_filled"`, `zIndex: 7`, dashed if `kind === "async"`), plus optional `glyph_msg_<msgId>` anchored at `position: 0.5`.
- **Deterministic IDs:** `field_timing`, `track_x_ll`, `track_x_levels`, `track_t_<tId>`, `track_ll_<llId>_<lvlIdx>`, `reg_ll_<llId>_<lvlIdx>`, `reg_ll_hdr_<llId>`, `glyph_ll_<llId>`, `reg_lvl_<llId>_<lvlIdx>`, `glyph_lvl_<llId>_<lvlIdx>`, `reg_tick_<tId>`, `glyph_tick_<tId>`, `reg_tickline_<tId>`, `reg_pulse_<llId>_<n>`, `glyph_pulse_<llId>_<n>`, `path_trans_<llId>_<n>`, `path_msg_<msgId>`, `glyph_msg_<msgId>`, `cst_*`; `meta: { sourceMacro: "timing", ... }`.
- **Validation (`[UDSG TimingMacro]`):** `ENTITY_ID_REGEX` for macro `id`, `timeSteps[].id`, `lifelines[].id`, `messages[].id`; `timeSteps.length >= 2`; unique tick IDs; `lifelines.length >= 1`; unique lifeline IDs; `levels.length >= 1` with unique non-empty level names per lifeline; `states`: valid `from`/`to` ticks with `fromIdx < toIdx`, valid `level` in owning lifeline, non-overlapping ordered states (`prev.toIdx <= next.fromIdx`); for `messages[]`: valid `fromLifeline !== toLifeline`, valid `atTime`/`toTime` (`toTimeIdx >= atTimeIdx`), and an active state covering `atTime` on `fromLifeline` and `toTime` on `toLifeline`.
- **Acceptance & tests (`packages/compiler/__tests__/timing.macro.test.ts`):** `warnings: []`, multi-lifeline + multi-level alignment, vertical transitions aligned to ticks (`x` equal), same-level adjacent states emit zero `SHORT_SEGMENT`, tick hairlines emit `<line>` without `SEGMENT_ON_BORDER`, pulse labels fit without `LABEL_OVERLAP`, optional cross-lifeline messages, byte-identical determinism, and validation errors. Document explicitly that waveform fidelity is **bar-based** (compact rounded/chamfered level bars + vertical linear transitions) — a continuous `step` polyline `curveType` remains deferred out of scope (`PLAN.md` Post-Expansion Notes).

#### 3. Interaction Overview Docs & Recipe (`skills/universal-diagram/`) [Session 3] | status: DONE

- M19 already included `{ "id": "confirm", "kind": "ref", "ref": "Confirm Payment" }` in `examples/uml-activity.macro.json` and documented `ref` as the Interaction Overview node (`SKILL.md`, `macros-catalog.md`, `udsg-recipes.md` §13, `docs/architecture-note.md` §5). Keep `examples/uml-activity.*` **byte-identical**.
- Add:
  - A dedicated **Interaction Overview** recipe (Recipe 17) in `skills/universal-diagram/references/udsg-recipes.md` demonstrating multi-`ref` orchestration (`initial` → `decision` → alternative `ref` frames → `merge` → `ref` → `final`, `warnings: []` verified by `skill-recipes.test.ts`).
  - Explicit `"interaction overview"` routing in `SKILL.md` Stage 1 (*Behavioral & Interaction Models*) and Stage 2 Step 1, plus a short Interaction Overview subsection/callout under `## 7. Built-In Macro: "activity"` in `references/macros-catalog.md`.

#### 4. Goldens, Tests & Documentation Sync (`examples/`, `packages/compiler/__tests__/`, `packages/renderer/__tests__/`, `skills/universal-diagram/`, `docs/architecture-note.md`, `AGENTS.md`) [Session 3] | status: DONE

- **New goldens (each `warnings: []`, PNG visually inspected, 2 new blocks in `examples/__tests__/golden.test.ts` → **12** goldens total; all **10** existing goldens stay strictly byte-identical):**
  - `examples/uml-communication.{macro.json,udsg.json,svg,png}` — actor + object rectangles (`decoration: "underline"`), bidirectional request/reply links (`→`/`←` stacked labels), decimal sub-numbering (`1`, `2`, `2.1`, `3`, `4`), self-message, `warnings: []`.
  - `examples/uml-timing.{macro.json,udsg.json,svg,png}` — 2+ lifelines with multiple levels, tick gridlines, labeled state pulses, vertical transitions, and a cross-lifeline message arrow, `warnings: []`.
- **Skill docs (bump all **5** headers `v1.3.3` → `v1.3.4`):**
  - `skills/universal-diagram/SKILL.md`: add `"communication"` and `"timing"` to Stage 1 (*Behavioral & Interaction Models* + `"interaction overview"` routing), Stage 2 Step 1 macro list, and Quick Reference behavioral bullet.
  - `skills/universal-diagram/references/macros-catalog.md`: add `## 9. Built-In Macro: "communication"`, `## 10. Built-In Macro: "timing"`, Interaction Overview note under `## 7` (`activity`), renumber `## 9. Atomic Scene Graph Compositions` → `## 11.` and add `"communication"` / `"timing"` to its intro exclusion list.
  - `skills/universal-diagram/references/udsg-recipes.md`: add `"communication"` and `"timing"` to the intro macro list, and add Recipes 15 (`communication`), 16 (`timing`), and 17 (Interaction Overview via `activity`), all verified `warnings: []` by `skill-recipes.test.ts`.
  - `skills/universal-diagram/references/udsg-spec.md` & `references/semantic-roles.md`: bump headers to `v1.3.4`.
- **Docs & test guardrail sync (`AGENTS.md` §4 checklist):**
  - `docs/architecture-note.md` §5: add rows for **UML Communication Diagrams (`communication` macro)** and **UML Timing Diagrams (`timing` macro)**.
  - `AGENTS.md` §1, §2, §4: add `communication` and `timing` to the macro lists and `uml-communication`, `uml-timing` to the immutable golden lists.
  - `packages/renderer/__tests__/skill-recipes.test.ts`: assert `"macro": "communication"` and `"macro": "timing"` recipes exist in `udsg-recipes.md`, and bump the version-header assertion `v1.3.3` → `v1.3.4`.

#### 5. Release Version Bump (`1.3.3` → `1.3.4`) & Standalone Re-bundle [Session 3] | status: DONE

- Bump `1.3.3` → `1.3.4` across root `package.json`, `package-lock.json` (**workspace entries only** — root, `packages[""]`, and the 8 workspace package entries; **do NOT** touch `node_modules/parseurl` which is also `"1.3.3"`), all 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (`v1.3.3` → `v1.3.4`), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.3.3` assertions → `1.3.4`). Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` and syncs `skills/universal-diagram/`), then run the full gate: `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (**12** goldens; first **10** byte-identical), and mark Milestone-20 + all `status:` markers `DONE` with commit hash(es) and exact test counts. Never weaken goldens to pass.

### Verification (Session 3 executor)

**Commit:** `bc6efa9` (Session 3: `uml-communication` / `uml-timing` goldens, skill/arch docs & `v1.3.4` release)

- **Delivered (`§4` goldens):** authored `examples/uml-communication.{macro.json,udsg.json,svg,png}` (actor + sharp underlined object rectangles with a `‹boundary›` + icon header row, bidirectional `→` / `←` stacked labels, decimal sub-numbering `1` / `2` / `2.1` / `3` / `4`, and a self-message) and `examples/uml-timing.{macro.json,udsg.json,svg,png}` (3 lifelines × multiple levels, `1.5px` dotted tick gridlines, labeled state pulses, vertical transitions, and cross-lifeline `sync` / `async` messages) — each solving `warnings: []` and visually inspected. Added both blocks to `examples/__tests__/golden.test.ts` (**12** goldens total); the first **10** committed goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`, `sequence-fragments.*`, `class-model.*`, `uml-usecase.*`, `uml-activity.*`, `uml-state.*`) stay **strictly byte-identical** (`git diff --stat -- examples/` empty for the first 10).
- **Delivered (`§3` + `§4` docs/tests):** all **5** `skills/universal-diagram/` headers bumped `v1.3.3` → `v1.3.4`; `SKILL.md` (description + Stage 1 *Behavioral & Interaction Models* with explicit `"interaction overview"` routing + Stage 2 Step 1 macro list + Quick Reference behavioral bullet), `references/macros-catalog.md` (new `## 9` `communication`, `## 10` `timing`, Interaction Overview callout under `## 7`, atomic compositions renumbered `## 9` → `## 11` with `"communication"` / `"timing"` added to its exclusion list), `references/udsg-recipes.md` (intro macro list + Recipes **15** `communication`, **16** `timing`, **17** Interaction Overview via multi-`ref` `activity` — all `warnings: []`), `docs/architecture-note.md` §5 (UML Communication + UML Timing rows), `AGENTS.md` §1/§2/§4 (`communication` / `timing` in the macro lists and `uml-communication` / `uml-timing` in the immutable-golden list), and `packages/renderer/__tests__/skill-recipes.test.ts` (`"macro": "communication"` / `"macro": "timing"` + Interaction Overview assertions; version header → `v1.3.4`).
- **Delivered (`§5` release):** bumped `1.3.3` → `1.3.4` across root `package.json`, `package-lock.json` (**workspace entries only** — `node_modules/parseurl@1.3.3` and the four `parseurl: "^1.3.3"` dependency constraints untouched), all **8** `packages/*/package.json`, `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts`, and both `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` assertions. `UniversalDiagramSceneGraph.version` stays `"1.0.0"`. `npm run build` re-bundled `packages/opencode-plugin/` (`dist/*` + `skills/universal-diagram/` synced at `v1.3.4`).
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **34 files / 310 tests** (baseline 34/308; +2 golden blocks), `npm run test:schema` **21 tests**, `npm run test:golden` **12 fixtures** (first **10** byte-identical). No thresholds or warning checks were weakened.
