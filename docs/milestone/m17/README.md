# Milestone-17 — `v1.3.1` `sequence` Combined Fragments (alt / opt / loop / par / ref) | status: DONE

**Commit:** `777f342` (Implementation: §0–§4 + `v1.3.1` release)

### Verification (executor)

- **Pre-verified findings re-confirmed** against the built `v1.3.0` packages (read-only probes): (1) a single-ref `IntervalConstraint` (`startRefId === endRefId`) ignored `paddingToken` and collapsed to `minSpan` (`16px`); (2) a non-adjacent `a → c` message emitted `PATH_CROSSING` + `LABEL_OVERLAP` against `b`'s lifeline while adjacent messages solved clean; (3) a `thickness: 1` `derived` `zone.frame` band rendered as a crisp `1px` dashed rule.
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **24 files / 220 tests** (baseline 24/213; +7: 2 in `interval-span.test.ts`, 5 in `sequence.macro.test.ts`), `npm run test:schema` **19 tests**, `npm run test:golden` **6 fixtures**.
- **Golden byte-parity:** all 5 existing `examples/` goldens (`auth-sequence.*`, `live-test.*`, `self-improving-loop.*`, `mlops-delivery-loop.*`, `org-chart.*`) remain **byte-identical** — none regenerated. `examples/sequence-fragments.{macro.json,udsg.json,svg,png}` is a **newly committed** 6th golden (`alt` with two operands + nested `opt` + `ref`), `warnings: []` and visually verified (crisp dashed divider, tab/guard clearance, nested frame strictly inside the outer frame, opaque `ref` box hiding dashed lifelines, no overlapping frames).
- **Determinism:** fragment compilation, solves, and the golden render re-run byte-identically (`JSON.stringify` / `Buffer.compare`); `fragments` omitted/empty compiles byte-identically to the pre-M17 output.
- **Guardrail preservation:** no `LayoutWarningCode` or `packages/solver/diagnostics.ts` change; the divider uses `semanticRole: "zone.frame"` (never `zone.lane`, never a `Path`) and `thickness: 1`; `evaluateFieldIntervals` keeps the legacy single-ref `minSpan` byte-for-byte when `paddingToken` is omitted (activation bars untouched).

### Scope (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/`, `packages/compiler/macros/sequence.macro.ts`, `packages/compiler/__tests__/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `examples/`, `packages/opencode-plugin/`, manifests, and `PLAN.md`)

**Why:** the flagship behavioral gap. Probe E proved the frame/divider/guard composition is geometrically achievable with existing primitives plus M16 §3–§4; this milestone makes it first-class in the `sequence` macro with deterministic IDs and `warnings: []`, and fixes the single-ref `IntervalConstraint` padding edge case in Pass 2 so single-participant and single-message fragments never collapse onto lifelines/messages.

### Pre-Verified Findings & Hardened Engineering Notes (executor must re-confirm each against built `v1.3.0`)

1. **Single-ref `IntervalConstraint` `paddingToken` gap (`packages/solver/pass2-fields.ts:285-291`):** Under `spanMode: "span"`, `evaluateFieldIntervals` currently hits `else if (cst.startRefId === cst.endRefId)` and returns `{ pos = minCoord, dim = minSpan (16px) }`, **ignoring `paddingToken`**. That collapses 1-participant (`over: ["api"]`) or 1-message (`fromMessageId === toMessageId`) fragments onto the lifeline/message (`SEGMENT_ON_BORDER`). Fix in §0: preserve `minSpan` when `paddingToken` is omitted (byte-identical for activation bars), and expand `{ pos = minCoord - pad, dim = 2 * pad }` when `paddingToken` is provided.
2. **Timeline & Tab Y-Clearance Math:** `cst_distribute_timeline` spaces messages by `space.lg` (`24px`) + `vLabel.height + 8` (`~25px`) = `~49px` (only `24px` when `msg.label === ""`), while `glyph_msg_<from>` sits at `[Y_from - 22.2, Y_from - 5]` and `reg_lifeline_end_*` sits at `Y_last + 24`. With `paddingToken: "space.xl"` (`32px`), `reg_frag_tab` (`folded_corner`, height `~21–33px`) overlaps `glyph_msg_<from>` (`LABEL_OVERLAP`, since `reg_frag_tab` is not `zone.*` and `isUmlSequenceMessagePath` disables label avoidance), and trailing fragments extend past `reg_lifeline_end_*`. Fix in §1: emit targeted `DistributeConstraint`s (`gapToken: "space.xxl"` = `48px` → `~73px` message gap) before fragment openings, between operand boundary messages, and after trailing fragments, and size frame `y` padding + compact tab styling (`11px` + `space.xs`) so `tab.bottom < glyph_msg_<from>.top`.
3. **Divider Rendering & Zone/Crossing Discipline:**
   - Do **not** use a `Path` for operand dividers — `detectPathCrossings` (`diagnostics.ts:428`) flags interior crossings against `path_lifeline_*`.
   - Do **not** set `semanticRole: "zone.lane"` on `reg_frag_div` — `isLaneLikeRegion` (`pass4-routing.ts:2271`) treats any `zone.lane` Region as a hairline divider (`LABEL_ON_HAIRLINE`). Use `semanticRole: "zone.frame"` + `tokenOverrides` instead (`isGroupingZoneRegion` = true, `isLaneLikeRegion` = false, `REGION_OVERLAP` = exempt).
   - `svg-renderer.ts:401-407` renders non-boolean `derived` Regions as `<rect .../>` (so a `4px` `space.xs` rect with `strokeDash` draws a 4px-tall dashed box rather than a single rule). Use `thickness: 1` (or `0.5` / `0.01`, or `1px` solid hairline fill) and verify visually in PNG.
4. **Pre-existing non-adjacent lifeline crossing (`diagnostics.ts:428`):** `detectPathCrossings` flags any `path_msg` skipping an intermediate participant's `path_lifeline_*`. Keep `examples/sequence-fragments` and `warnings: []` tests connecting adjacent participants (never add ad-hoc detector exemptions).
5. **Right-side self-call loops (`pass4-routing.ts:1754`):** A self-call on the rightmost `over` participant extends to `lifelineX + 4 (half act) + 8 (selfCallDx) + 28 (loopOutset) = lifelineX + 40` (+ label). When a fragment's rightmost `over` participant has a self-call inside the fragment, use `space.xxl` (`48px`) for `cst_frag_x` so the frame clears `+40`.

### Implementation Plan

#### 0. Single-Ref `IntervalConstraint` Padding Fix (`packages/solver/pass2-fields.ts`, `packages/solver/__tests__/interval-span.test.ts`) | status: DONE

- In `evaluateFieldIntervals` (`pass2-fields.ts:285-291`), when `spanMode === "span"` and `cst.startRefId === cst.endRefId`:
  - If `cst.paddingToken` is **omitted**, preserve the legacy `pos = minCoord; dim = minSpan;` branch unchanged (all activation bars and `examples/auth-sequence.*` remain byte-identical).
  - If `cst.paddingToken` **is** provided, resolve `pad` and emit `{ pos = minCoord - pad, dim = 2 * pad }` (matching `minCoord === maxCoord` when start/end differ).
- Add regression cases in `packages/solver/__tests__/interval-span.test.ts`: single-ref `"span"` with `paddingToken` expands symmetrically `[c - pad, c + pad]` on both axes, while omitted `paddingToken` keeps `minSpan` (`16px`).

#### 1. Fragment Input & Compilation (`packages/compiler/macros/sequence.macro.ts`, `packages/compiler/index.ts`) | status: DONE

- Export `SequenceFragmentKind`, `SequenceFragmentOperand`, and `SequenceFragment` from `sequence.macro.ts` (re-exported automatically by `packages/compiler/index.ts`), and add `fragments?: SequenceFragment[]` to `SequenceMacroInput`:
  ```jsonc
  "fragments": [
    {
      "id": "alt_auth",
      "kind": "alt",                    // alt | opt | loop | par | critical | break | ref | seq | strict | ignore | assert
      "over": ["client", "api"],        // participant range (normalized to [minIdx..maxIdx] in declared order)
      "fromMessageId": "m1",
      "toMessageId": "m4",
      "condition": "[invalid token]",   // single-operand kinds (`opt`, `loop`, `break`, ...) or fallback guard
      "operands": [                     // multi-operand kinds (`alt`, `par`, `critical`)
        { "condition": "[expired]", "fromMessageId": "m1", "toMessageId": "m2" },
        { "condition": "[valid]",   "fromMessageId": "m3", "toMessageId": "m4" }
      ],
      "ref": "Verify Token"             // `kind: "ref"` only
    }
  ]
  ```
- **Guard / `ref` / Tab Text Rules (no ambiguity):**
  - `kind: "ref"`: forbids `operands`; requires non-empty `ref`. Tab displays `"ref"` and `glyph_frag_ref_<fragId>` displays `ref` centered inside `reg_frag_<fragId>` (`AnchorConstraint` `position: "center"`), while `reg_frag_<fragId>` sets opaque background `tokenOverrides` (`fill: "{primitives.color.neutral.0}"` or `"entity.primary"`-matched surface fill) so dashed lifelines do not bleed through an opaque `ref` box.
  - Multi-operand (`alt` / `par` / `critical`): use `operands[]`; operand `0`'s condition (`operands[0]?.condition ?? frag.condition`) appends to the tab or renders as operand `0`'s guard (never duplicate both `frag.condition` and `operands[0].condition`); operands `1..k` emit dividers + `glyph_frag_guard_<fragId>_<n>` (1-based `n = 1` for the separator before `operands[1]`).
  - Single-operand (`opt` / `loop` / `break` / `seq` / `strict` / `ignore` / `assert`): use `frag.condition` (optional); tab text is `kind` or `kind ${normalizedCondition}` (plain keyword without literal guillemets `‹ ›`, and never double-bracketed if caller already wrote `[...]`).
- **Generated entities (deterministic IDs, `meta: { sourceMacro: "sequence", fragmentId, ... }`, byte-identical when `fragments` is omitted/empty):**
  - **Timeline clearance `DistributeConstraint`s (`axis: "y"`, `monotonic: true`, `gapToken: "space.xxl"`):**
    - Pre-fragment gap `[prevTimelineEntity, path_msg_<from>]` (using `reg_part_<firstPid>` when `fromIdx === 0`) so frame top + tab clear `m_prev` and `reg_part_*`.
    - Inter-operand gap `[path_msg_<op[k-1].to>, path_msg_<op[k].from>]` so divider + guard clear both adjacent messages.
    - Trailing footer gap `[path_msg_<to>, reg_lifeline_end_<firstPid>]` whenever `toIdx === messages.length - 1` so `reg_frag` does not extend past the lifeline footers.
  - **Frame region `reg_frag_<fragId>`:** `derived`, `sourceOperatorId: "cst_frag_x_<fragId>"`, `zIndex: 3` (above lifelines `2`, below activations `6` & messages `8`), `semanticRole: "zone.frame"`, `clipChildren: false` (plus opaque fill override for `kind: "ref"`).
  - **Frame dual intervals (`thickness: "space.none"` required by schema!):**
    - `cst_frag_x_<fragId>`: `axis: "x"` between `reg_part_<firstOver>` and `reg_part_<lastOver>`, `paddingToken`: `"space.xxl"` when outer or when the rightmost `over` participant hosts a self-call inside the fragment, `"space.xl"` when inner nested (`space.xxl` for single-level default if clear of adjacent fragments).
    - `cst_frag_y_<fragId>`: `axis: "y"` between `path_msg_<from>` and `path_msg_<to>`, `paddingToken`: `"space.xxl"` (`48px` for single-level/outer so `tab.bottom < glyph_msg_<from>.top`; `"space.xl"` `32px` for inner nested frames whose `tab` stays horizontally clear of `glyph_msg_<from>`).
  - **Tab region `reg_frag_tab_<fragId>`:** `parametric`, `shape: "folded_corner"`, `zIndex: 4`, opaque `semanticRole: "entity.secondary"` (not `zone.frame`, so lifelines do not bleed through), `ContainConstraint` (`cst_contain_frag_tab_<fragId>`, `stack_v`, `paddingToken: "space.xs"`) around `glyph_frag_tab_<fragId>` (`zIndex: 5`, compact `11px` styling via `glyph.label.edge` or `tokenOverrides` so tab height stays `~21px` and never wraps), positioned at `reg_frag_<fragId>`'s top-left via `OffsetConstraint` (`cst_offset_frag_tab_<fragId>`, `delta: { dx: 0, dy: 0 }`). Overlap with `reg_frag` is exempt (`derived` + `zone.*`); nested fragments must not collide on `reg_frag_tab` (`REGION_OVERLAP`).
  - **Operand dividers & guards (for `n = 1 .. operands.length - 1`):**
    - `reg_frag_div_<fragId>_<n>`: `derived`, `sourceOperatorId: "cst_frag_div_x_<fragId>_<n>"`, `zIndex: 3`, `semanticRole: "zone.frame"` (never `"zone.lane"`!) with dashed hairline `tokenOverrides` (`strokeDash: "{primitives.border.dash.dashed}"`, `strokeWidth: "{primitives.border.width.hairline}"`, `fill: "none"`).
    - `cst_frag_div_x_<fragId>_<n>`: `axis: "x"` matching `reg_frag_<fragId>` (`startRefId`/`endRefId`/`paddingToken`, `thickness: "space.none"`).
    - `cst_frag_div_y_<fragId>_<n>`: `axis: "y"`, `spanMode: "center"` between `path_msg_<op[n-1].toMessageId>` and `path_msg_<op[n].fromMessageId>`, `thickness: 1` (renders as a crisp `1px` dashed rule rather than a `4px` hollow box).
    - When `operands[n].condition` is present: `glyph_frag_guard_<fragId>_<n>` (`zIndex: 12`, compact `11px` styling) anchored via `cst_anchor_frag_guard_<fragId>_<n>` to `reg_frag_div_<fragId>_<n>` with `position: "top-left"` and `offset: { dx: 0, dy: 5 }` (never `"bottom-left"`, which places the glyph above the divider).
- **Validation (all errors prefixed `[UDSG SequenceMacro]`):**
  - Valid `ENTITY_ID_REGEX` & no duplicate fragment `id`s.
  - Reject non-empty `fragments` when `messages` is empty; unknown participant IDs in `over`; empty `over`; unknown `fromMessageId` / `toMessageId`; `toIdx < fromIdx`.
  - Valid `kind` enum; `ref` required (and `operands` forbidden) for `kind: "ref"`; reject `operands` on non-multi-operand kinds (`operands.length >= 2` required when `operands` is provided on `alt` / `par` / `critical`).
  - Operand invariants: `op[k].fromIdx <= op[k].toIdx`, **strict** `op[k].fromIdx > op[k - 1].toIdx` (`===` collapses divider onto message → `SEGMENT_ON_BORDER`), contiguous/bounded `op[0].fromIdx === frag.fromIdx`, `op[last].toIdx === frag.toIdx`, `op[k].fromIdx === op[k - 1].toIdx + 1`.
  - Nesting validation: fragments compose by containment; reject improperly crossing fragments (overlapping message ranges AND intersecting participant ranges where neither contains the other).

#### 2. Acceptance Bar (`packages/compiler/__tests__/sequence.macro.test.ts`) | status: DONE

- Compile and solve a scene with `alt` (2 operands) + nested `opt` (on an interior sub-range / message) + `ref` + single-participant/single-message `opt`; assert:
  - Solved frame, divider, tab, and guard bounds (`frame` encloses target lifelines/messages + padding; `dividers` sit strictly between operand boundary messages; `tab` sits at frame top-left clear of `glyph_msg_<from>`; nested `opt` sits strictly inside outer `alt` with disjoint borders/tabs; trailing fragment does not extend past `reg_lifeline_end`).
  - **`warnings: []`** (zero `SEGMENT_ON_BORDER` / `LABEL_OVERLAP` / `REGION_OVERLAP` / `PATH_CROSSING` / `LABEL_ON_HAIRLINE` / `SHORT_SEGMENT`).
  - Byte-identical repeated solves (`JSON.stringify` / `Buffer.compare`) and byte-identical compilation when `fragments` is omitted/empty.
  - Validation tests covering every error rule above (`[UDSG SequenceMacro]` prefix), plus `examples/auth-sequence.*` untouched & byte-identical.

#### 3. Golden, Skill Docs & Recipes | status: DONE

- New golden `examples/sequence-fragments.{macro.json,udsg.json,svg,png}` (`alt` with two operands + nested `opt` + `ref` frame; adjacent-lifeline messages so `warnings: []`), PNG visually verified + new 6th golden block in `examples/__tests__/golden.test.ts` (all 5 existing goldens `auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart` remain strictly byte-identical).
- Skill doc updates + bump **all 5** doc headers (`SKILL.md`, `references/udsg-spec.md`, `references/macros-catalog.md`, `references/udsg-recipes.md`, `references/semantic-roles.md`) from `v1.3.0` → `v1.3.1` (required by `skill-recipes.test.ts`):
  - `references/macros-catalog.md`: `sequence` `fragments[]` schema (`kind`, `over`, `fromMessageId`, `toMessageId`, `condition`, `operands`, `ref`), generated IDs, nesting & adjacent-lifeline guidance.
  - `references/udsg-recipes.md`: "Combined fragments" `sequence` macro recipe (`warnings: []` verified by `skill-recipes.test.ts`).
  - `SKILL.md`: fragments bullet in Stage 1 (`Temporal Interactions`) + Quick Reference note.
  - `references/udsg-spec.md` & `references/semantic-roles.md`: `v1.3.1` header bump (plus note on single-ref `interval` `paddingToken` expansion in `udsg-spec.md`).

#### 4. Release Version Bump (`1.3.0` → `1.3.1`) & Re-bundle | status: DONE

- Bump `1.3.0` → `1.3.1` across root `package.json`, `package-lock.json` (workspace entries only), all 8 `packages/*/package.json` (including `packages/opencode-plugin/package.json`), `.claude-plugin/plugin.json`, `packages/cli/udsg.ts` (`CLI_VERSION`), `packages/mcp-server/index.ts` (`MCP_SERVER_VERSION`), `packages/renderer/__tests__/skill-recipes.test.ts` (`v1.3.0` → `v1.3.1` header assertion), and `packages/opencode-plugin/__tests__/plugin-bundle.test.ts` (both `1.3.0` assertions → `1.3.1`). Keep `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` and syncs `skills/universal-diagram/`), run the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` (`6` goldens), then mark Milestone-17 and all `status:` markers `DONE` with commit hash and exact test counts.

### Iteration-1 — Post-Release Review Fixes (A/B/C/D) & Learnings | status: DONE

**Commit:** `670a2bd` (Iteration-1 fixes) — kept on `v1.3.1` (no version bump; a post-release review of the committed `examples/sequence-fragments.png`).

#### Why

A manual review of the rendered `sequence-fragments` golden (and the user's correction of the reviewer's mistaken "Observation D") surfaced four real defects in the M17 fragment rendering, only partly visible because the opaque `ref` box masks geometry behind it:

- **A — adjacent fragment frames overlapped.** Every fragment frame padded its message range symmetrically by `space.xxl` (48px), so two adjacent outer frames needed `96px` of separation while the `m4 → m5` timeline gap is only ~73px. `alt.bottom` (418.4) sat 22.8px *below* `ref.top` (395.6); the `opt` bottom (402.4) was also inside the ref frame. `warnings: []` because `derived` frames are `REGION_OVERLAP`-exempt.
- **B — the api activation bar painted over the `opt` tab.** Fragment tabs were `zIndex 4`, activations `6`, messages `8`, so the bar split the `opt [cache miss]` label.
- **C — the `opt` tab overhung its frame.** The frame is interval-derived (`over: ["api"]` → `2 × space.xl = 64px`) while the tab is text-sized (~120px); nothing tied them.
- **D — the `ref` frame contained enclosing-interaction messages.** `ref` was modeled like a range container, so `INSERT audit_log` / `1 row written` were drawn *inside* the opaque box — which is invalid UML: a `ref` is an opaque black-box placeholder that **never** contains the enclosing interaction's messages, and participating lifelines stop/resume at its edges.

#### Fixes

- **A — per-end `IntervalConstraint` padding (`packages/schema/`, `pass2-fields.ts`, `sequence.macro.ts`).** Added optional `paddingStartToken` / `paddingEndToken` (fall back to `paddingToken`); frames now pad the **top** `space.xxl` (clears the tab above the first message label) and the **bottom** `space.sm`. `alt.bottom`/`opt.bottom` move to `m4 + 8 = 378.4 < ref.top`, eliminating the overlap without wasting vertical space. Omitted per-end fields keep legacy behavior byte-for-byte.
- **B — fragment tabs above lifeline artifacts.** Tab region + tab glyph `zIndex` raised `4`/`5` → `9`. Because `primitiveOrder` is regions `<` paths `<` glyphs, the tab text now paints above activations and messages.
- **C — new general `EncloseConstraint` (`packages/schema/`, `patch-engine.ts`, `pass2-fields.ts`, `sequence.macro.ts`).** `{ type: "enclose", entityId, targetId, axis }` grows `targetId` along `axis` to enclose `entityId`, evaluated **after** `offset` placement and never shrinking the host. The macro emits `cst_enclose_frag_tab_<fragId>` so a narrow frame grows to fit its tab (the `opt` frame is now exactly `120px` wide).
- **D — `ref` remodeled as a placeholder (`sequence.macro.ts`).** `SequenceFragment` for `kind: "ref"` now takes `afterMessageId` (not `fromMessageId`/`toMessageId`) and forbids `operands`; it emits a **parametric** opaque `zone.frame` box whose height is content-driven (`ContainConstraint` around the centered `ref` label), placed in its own `cst_distribute_timeline` slot. No `path_msg_*` lies inside it. Added a companion solver rule (**a zero cross-axis `thickness` never clobbers an intrinsic Pass-1 extent**) so an x-only interval leaves the content height intact.

#### Learnings

1. **OPAQUE ≠ CORRECT.** The ref box hid the `alt`/`ref` overlap (Bug A) behind its white fill and hid the enclosed messages (Bug D) — a "looks fine" render can still be geometrically/semantically wrong. Acceptance checks must assert **numeric frame disjointness** and **message/placeholder containment**, not just `warnings: []` (which cannot see `derived`-region overlaps).
2. **Symmetric span padding is the wrong default for annotation frames.** The tab only needs top clearance; the bottom needs almost none. Asymmetric `paddingStart`/`paddingEnd` is the general fix (and useful for Gantt lead/trail spans).
3. **A "host fits its annotation" relationship is a missing primitive.** Independent interval-sized hosts and text-sized corner tabs need an explicit `enclose` link; otherwise any wide annotation overhangs.
4. **`ref` is a placeholder, not a container.** Its slot, opacity, and message-exclusion semantics differ fundamentally from `alt`/`opt`.

#### Verification (executor)

- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **24 files / 228 tests** (baseline 24/213 at M17 release; +15 across M17 + Iteration-1: 5 sequence-macro fragment, 2 single-ref interval, 3 per-end interval, 1 schema `enclose`/per-end, 3 solver `enclose`, 1 patch-engine `enclose`), `npm run test:schema` **20 tests**, `npm run test:golden` **6 fixtures**.
- **Golden:** only `examples/sequence-fragments.*` regenerated (opaque `ref` placeholder between `m4`/`m5`, disjoint frames, tab fitting the frame, intact `opt` tab) and visually re-verified; the other **5** goldens remain byte-identical (`git diff --stat` shows only `sequence-fragments.*`).
- **Determinism:** fragment compile/solve/render re-run byte-identically; `fragments` omitted/empty still byte-identical to pre-M17 output. Fragment tabs paint after activations/messages (SVG order: `reg_act_*` → `path_msg_*` → `reg_frag_tab_*`).

### Iteration-2 — Divider Hairline Rendering (`<line>`) & Cut-Corner Operator Tab (`cut_corner`) | status: DONE

**Commit:** `81b641c` — kept on `v1.3.1` (no version bump; post-review polish of the M17 fragment rendering, following Iteration-1).

#### Why

Two rendering-polish defects remain in the M17 `sequence` combined-fragment output (visible in `examples/sequence-fragments.png`):

1. **The operand divider renders as a 1px `<rect>`, which glitches against adjacent dashes.** Every non-boolean interval-derived `Region` is painted as a `<rect>`, so a `thickness: 1` divider produces two stroked edges 1px apart; with `stroke-dasharray` they antialias into a doubled/offset dashed rule. It should be a single SVG `<line>` on the centerline.
2. **The operator tab uses the `folded_corner` note shape** (top-right cut **plus an inner crease `<path>`**). The UML frame operator pentagon is a plain rectangle whose **bottom-right** corner is cut and has **no crease**.

#### Scope (`packages/schema/`, `packages/solver/`, `packages/renderer/`, `packages/compiler/`, `skills/universal-diagram/`, `packages/renderer/__tests__/`, `examples/`, `docs/`, `README.md`, `AGENTS.md`, and `PLAN.md`)

#### Confirmed Decisions (do not re-litigate)

1. **Divider:** render as a single SVG `<line>` via a **general renderer hairline rule** (not a `Path`, not a new `Region` shape). Keep the divider a `derived` `Region` so diagnostics (`PATH_CROSSING`, `PATH_COLLINEAR_OVERLAP`, `SEGMENT_ON_BORDER`) are unaffected.
2. **Hairline threshold:** `Math.min(width, height) <= 1.5px` (covers the 1px divider; 2px+ bands stay `<rect>`), gated on `style.fill === "none"`.
3. **Tab shape:** a new general `parametric` shape **`cut_corner`** with `cutRatio?: number` (default `0.4`, clamped to `[0.05, 0.5]` of `min(w, h)`) and `cutCorner?: "top-left" | "top-right" | "bottom-left" | "bottom-right"` (default `"bottom-right"`). Keep `folded_corner` for M16 notes.
4. **Release:** stay on **`v1.3.1`**; `UniversalDiagramSceneGraph.version` stays `"1.0.0"`; record as `### Iteration-2`.

#### Pre-Verified Findings (read-only against built `v1.3.1`; the executor MUST re-confirm)

1. **Divider rect branch (`packages/renderer/svg-renderer.ts`, `renderRegionElement`, ~L400–407):** the `derived` non-boolean interval branch returns a `<rect …>` using `styleAttrs`. `renderClipPathDef` is only called for `clipChildren: true` (main render loop ~L714–722); the divider sets `clipChildren: false`, so no clip def is emitted for it.
2. **Divider geometry (Iteration-1):** `reg_frag_div_<fragId>_<n>` is a `derived` region, `thickness: 1`, `tokenOverrides: { fill: "none", strokeDash: "{primitives.border.dash.dashed}", strokeWidth: "{primitives.border.width.hairline}" }`, `semanticRole: "zone.frame"`, `zIndex: 3`. Activation bars (`reg_act_*`) are `thickness` 8 → must stay `<rect>`.
3. **Tab shape today:** `reg_frag_tab_<fragId>` is `parametric` `{ shape: "folded_corner", foldRatio: 0.22 }`. `discretizeParametricShape("folded_corner", …)` (`geometry.ts` ~L190–205) cuts the **top-right** corner; `svg-renderer.ts` `case "folded_corner"` (~L380–396) adds an inner **crease** `<path>`. Pass-1 `expandForInscribedShape`/`computeInscribedInnerBox` and Pass-4 `hasFlatFace` special-case `folded_corner`.
4. **No test asserts the divider markup** (`reg_frag_div` appears only in `sequence.macro.test.ts` for bounds). The four `folded_corner` tests (schema/renderer/geometry/flowchart) must stay unchanged.
5. **Iteration-1 `enclose` coupling:** the tab's measured width feeds `cst_enclose_frag_tab_<fragId>` (grows a narrow frame to fit the tab). Changing the tab's measured size shifts the `opt` frame width — re-verify `examples/sequence-fragments.*`.

#### Implementation Plan

##### 1. Divider → SVG `<line>` (`packages/renderer/svg-renderer.ts`, `packages/renderer/__tests__/renderer.test.ts`) | status: DONE

- In `renderRegionElement`, in the interval-derived branch, **before** the `<rect>` fallback:
  - Add a module constant `const HAIRLINE_RULE_MAX_PX = 1.5;`.
  - When `style.fill === "none"` **and** `style.stroke !== "none"` **and** `style.strokeWidth > 0` **and** `Math.min(w, h) <= HAIRLINE_RULE_MAX_PX`, emit a `<line>` on the centerline:
    - horizontal (`h <= w`): `x1 = x`, `y1 = y2 = y + h/2`, `x2 = x + w`;
    - vertical (`w < h`): `y1 = y`, `y2 = y + h`, `x1 = x2 = x + w/2`;
    - attributes: `id`, `stroke`, `stroke-width`, optional `stroke-dasharray` (from `style.strokeDash`), `stroke-linecap="round"`; **no `fill`** (do not reuse `styleAttrs`).
  - Otherwise emit the existing `<rect>` (byte-identical).
- `renderClipPathDef`: defensive — return `null` for hairline rules (not exercised by the divider, which is `clipChildren: false`).
- Tests (`renderer.test.ts`): a `derived`/`interval` region with `thickness: 1`, `fill: "none"`, dashed → SVG contains `<line id="…"` and **not** `<rect id="…"`; an activation-bar-like `thickness: 8` derived region still renders `<rect`; a plain scene is unchanged.
- Guardrail: do **not** emit a `Path` divider (M17 finding #3: a path across the frame trips `PATH_CROSSING`/`PATH_COLLINEAR_OVERLAP` against the lifelines).

##### 2. `cut_corner` parametric shape (`packages/schema/`, `packages/solver/`, `packages/renderer/`) | status: DONE

- **Schema parity (`packages/schema/udsg.types.ts` + `udsg.schema.json`, 1:1):**
  - `RegionDefinition` parametric shape enum += `"cut_corner"`.
  - `cutRatio?: number` (`"minimum": 0.05`, `"maximum": 0.5`), `cutCorner?: "top-left" | "top-right" | "bottom-left" | "bottom-right"` (default `"bottom-right"`).
- **Geometry (`packages/solver/geometry.ts`):**
  - `discretizeParametricShape` shape union += `"cut_corner"`; options += `{ cutRatio?: number; cutCorner?: CutCorner }` (export a `CutCorner` union type).
  - `export function cutCornerCutSize(cutRatio, width, height) = clamp(cutRatio ?? 0.4, 0.05, 0.5) * Math.min(width, height)` (mirror `foldedCornerFoldSize`).
  - Case `"cut_corner"` → 5-vertex pentagon per `cutCorner` (bottom-right: `[x,y] → [x+w,y] → [x+w,y+h−f] → [x+w−f,y+h] → [x,y+h] → [x,y]`; mirror for the other three).
- **Pass-1 (`packages/solver/pass1-measure.ts`):**
  - `expandForInscribedShape`: add `"cut_corner"` + `cutRatio`/`cutCorner` params (threaded from `region.definition`); conservatively reserve the cut (grow the axis on the cut's horizontal/vertical side) so a centered label never clips. Over-reserve is acceptable for this annotation.
  - `computeInscribedInnerBox`: add `"cut_corner"`; inset the box away from the cut corner and reduce the affected axes by `f` plus `2 * padding`.
  - Keep `folded_corner` behavior **byte-identical**.
- **Pass-4 (`packages/solver/pass4-routing.ts`):** `hasFlatFace` add `case "cut_corner": return true;` (same rationale as `folded_corner`: `f <= 0.5 * min(w, h)` keeps all four `t = 0.5` face midpoints on flat edges).
- **Renderer (`packages/renderer/svg-renderer.ts`):**
  - `renderRegionElement` parametric switch: `case "cut_corner":` → `<polygon id=… points=… ${styleAttrs} stroke-linejoin="round"/>` (mirror `trapezoid`); **no crease**.
  - `renderClipPathDef` parametric: `if (def.shape === "cut_corner") { <polygon points=… /> }`.
- **Flowchart parity (`packages/compiler/macros/flowchart.macro.ts`):** add `"cut_corner"` to `FlowchartNodeShape`; `cutRatio?`/`cutCorner?` to `FlowchartNode`; forward onto `Region.definition` (mirrors the M16 `folded_corner`/`foldRatio` parity). Recommended, low cost.

##### 3. Sequence tab switch, golden, docs, tests | status: DONE

- `packages/compiler/macros/sequence.macro.ts` `emitFragmentTab`: tab `definition` → `{ mode: "parametric", shape: "cut_corner", cutRatio: 0.4, cutCorner: "bottom-right" }` (drop `foldRatio`).
- Regenerate `examples/sequence-fragments.{udsg.json,svg,png}` from the macro and **visually inspect the PNG**: crisp single-line divider; pentagon tab with a clean bottom-right cut and **no crease**; operator label clear of the cut; `opt` tab still encloses cleanly; `warnings: []`. The other **5** goldens must stay **byte-identical**.
- Tests:
  - `packages/compiler/__tests__/sequence.macro.test.ts`: assert `reg_frag_tab_<id>.definition` is `{ mode: "parametric", shape: "cut_corner", cutRatio: 0.4, cutCorner: "bottom-right" }`; keep the Iteration-1 geometry assertions.
  - `packages/schema/__tests__/udsg.schema.test.ts`: accept `cut_corner` with/without `cutRatio`/`cutCorner`; reject unknown `cutCorner`, out-of-range `cutRatio`, and unknown extra props.
  - `packages/solver/__tests__/geometry-routing-determinism.test.ts`: `cut_corner` discretizes to a 5-vertex pentagon with the cut at the requested corner; a centered label stays inscribed; port projection stays on flat edges.
  - `packages/renderer/__tests__/renderer.test.ts`: `cut_corner` renders a `<polygon>` + matching `<clipPath>` (and **no** crease `<path>`); plus the §1 `<line>` divider case.
  - `packages/compiler/__tests__/flowchart.macro.test.ts` (if parity added): `cutRatio`/`cutCorner` forwarding.
- Docs (all headers stay `v1.3.1`):
  - `references/udsg-spec.md`: add `cut_corner` (`cutRatio`/`cutCorner`) to the parametric shapes; note the `derived` hairline rule renders as a single SVG `<line>`.
  - `references/macros-catalog.md`: sequence tab is a `cut_corner` pentagon (bottom-right cut).
  - `SKILL.md`: shape list + fragment-tab wording.
  - `docs/architecture-note.md`: §4 parametric shapes list (`cut_corner`), §8 renderer note (hairline rule → `<line>`).
  - `README.md` / `AGENTS.md`: shape/marker lists if they enumerate shapes.
  - `packages/renderer/__tests__/skill-recipes.test.ts`: keep the `folded_corner` guardrail; optionally assert `cut_corner` is documented.

##### 4. Iteration-2 bookkeeping (`PLAN.md`) | status: DONE

- Keep `v1.3.1` (no version bump) and `UniversalDiagramSceneGraph.version` at `"1.0.0"`.
- Run `npm run build` before `npm test` (re-bundles `packages/opencode-plugin/` and syncs `skills/universal-diagram/`), then the full gate `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden`.
- Mark §1–§4 and this Iteration-2 heading `DONE` with the commit hash and exact test counts, and regenerate only `examples/sequence-fragments.*`.

#### Acceptance Criteria

- The operand divider renders as a single SVG `<line>` (no doubled/dashed-edge glitch); activation bars and every other region render unchanged.
- The fragment operator tab is a `cut_corner` pentagon (bottom-right cut, **no crease**); the label stays inside; the `opt` frame still enclose-fits the tab; `warnings: []`.
- `cut_corner` is schema-valid, discretized, inscribed, port-projected, and rendered end-to-end (schema + solver + renderer suites).
- Only `examples/sequence-fragments.*` changes; the other 5 goldens are byte-identical.
- Full gate green; determinism preserved (`JSON.stringify` / `Buffer.compare`).

#### Guardrails

- Never add ad-hoc exemptions to `packages/solver/diagnostics.ts`; never emit a `Path` divider; never regenerate or weaken the other 5 goldens.
- Keep `folded_corner` for M16 notes (recipes/tests) byte-identical.
- No domain-specific conditionals in `packages/solver/` or `packages/renderer/` — the `<line>` rule and `cut_corner` are geometric/general.

#### Verification (executor)

- **Pre-verified findings re-confirmed** against the built `v1.3.1` packages (read-only probes): (1) the operand divider solved to `bounds { width: 433.39, height: 1 }`, `fill: "none"`, `strokeDash [6,4]`, and rendered as `<rect … height="1" …/>`; (2) the activation bar (`thickness: 8`) rendered as `<rect … rx="2"/>`; (3) `reg_frag_tab_*` was `{ mode: "parametric", shape: "folded_corner", foldRatio: 0.22 }` rendering a `<g data-shape="folded_corner">` (outer pentagon + inner crease); (4) no test asserted the divider markup (`reg_frag_div` appeared only for bounds); (5) the tab's measured width fed `cst_enclose_frag_tab_*` (the `opt` frame grew to fit the tab).
- **Full gate:** `npm run build && npm run typecheck && npm test && npm run test:schema && npm run test:golden` all pass — `npm test` **24 files / 233 tests** (baseline 24/228 at Iteration-1; +5: 1 schema `cut_corner`, 2 renderer `<line>`/`cut_corner`, 1 solver `cut_corner`, 1 flowchart `cut_corner` forwarding), `npm run test:schema` **21 tests**, `npm run test:golden` **6 fixtures**.
- **Golden byte-parity:** only `examples/sequence-fragments.*` regenerated — the divider is now a single `<line … stroke-linecap="round"/>`, the tabs are `<polygon>` pentagons (bottom-right cut, no crease), and the `opt` frame widened to enclose-fit the tab; the other **5** goldens (`auth-sequence`, `live-test`, `self-improving-loop`, `mlops-delivery-loop`, `org-chart`) remain **byte-identical**. PNG visually verified (`warnings: []`).
- **Determinism & guardrails:** fragment compile/solve/render re-run byte-identically; `folded_corner` output is byte-identical; no `LayoutWarningCode` or `packages/solver/diagnostics.ts` change; the divider stays a `derived` `Region` (never a `Path`); `cut_corner` is geometric/general (no domain conditionals).
