# Milestone-10 — `v1.2.0` Declarative Alignment, Label Avoidance & MCP Layout Telemetry | status: DONE

### Implementation Plan (`packages/schema/`, `packages/compiler/`, `packages/solver/`, `packages/mcp-server/`, `skills/universal-diagram/`, and `packages/opencode-plugin/`)

#### 1. Declarative `AlignConstraint` & Swimlane Column Grouping (`packages/schema/`, `packages/solver/pass2-fields.ts`, `packages/compiler/macros/flowchart.macro.ts`) | status: DONE
- **Schema Parity (`packages/schema/udsg.types.ts`, `packages/schema/udsg.schema.json`):**
  - Add `AlignConstraint` (`{ type: "align", id?: ConstraintID, entityIds: EntityID[], axis: "x" | "y", mode: "center" | "start" | "end" }`) to `SpatialConstraint` (`minItems: 2` on `entityIds`), plus referential integrity verification in `packages/compiler/macro-compiler.ts` and `packages/compiler/patch-engine.ts`.
- **Pass-2 Alignment Solve (`packages/solver/pass2-fields.ts`):**
  - Evaluate `AlignConstraint`s after `TrackConstraint` / `DistributeConstraint` placement in `cartesian` and `track` fields (respecting `intervalLockedAxes`), aligning target `Region`s on `axis` (`"x"` or `"y"`) to the reference anchor (`"start"`, `"center"`, or `"end"` of the anchor entity or group bounding span) without requiring manual `dx`/`dy` coordinate math.
- **Swimlane Column Grouping (`packages/compiler/macros/flowchart.macro.ts`):**
  - Add optional `column?: number` to `FlowchartNode`. In swimlane (`mode: "track"`) flowcharts, group nodes sharing the same `column` index under an `AlignConstraint` (`axis: "x"`, `mode: "center"`) and emit `DistributeConstraint`s across ordered columns rather than every node linearly, so cross-lane loops stack cleanly above/below each other on the first render.

#### 2. Pass-4 Polyline Hygiene, Label Collision & Hairline Avoidance (`packages/solver/pass4-routing.ts`) | status: DONE
- **Deduplicate Zero-Length Polyline Segments:**
  - Strip consecutive duplicate points (`Math.hypot(p.x - prev.x, p.y - prev.y) < 1e-3`) in `pass4-routing.ts` before emitting `SolvedPath.points` and `svgPathData` so output SVGs never contain zero-length `L` commands.
- **Edge-Label Region & Lane-Hairline Collision Avoidance:**
  - After resolving `Path`-anchored `AnchorConstraint` label pills, check each label's `BoundingBox` against non-lane `Region` AABBs (excluding the path's own `start`/`end` regions when close to endpoints) and `zone.lane` divider lines (`y` boundaries of horizontal lanes / `x` boundaries of vertical lanes).
  - When an overlap or hairline straddle is detected, deterministically search candidate shifts (sliding `t` along the path's longest clear segment and nudging perpendicularly by `±(glyphHeight / 2 + space.xs)`) and pick the lowest-displacement collision-free placement.

#### 3. Layout Diagnostics & MCP Telemetry (`packages/solver/solver.ts`, `packages/mcp-server/tools/`) | status: DONE
- **Non-Fatal Layout Diagnostics (`warnings[]`):**
  - Emit a structured `warnings: LayoutWarning[]` array on `SolvedSceneGraph` flagging `LABEL_OVERLAP`, `LABEL_ON_HAIRLINE`, `WAYPOINT_STALE` (explicit `waypoints` falling outside the expanded union AABB of `start`/`end` regions), `SEGMENT_ON_BORDER`, and `PATH_COLLINEAR_OVERLAP`.
- **Compact Solved Geometry in MCP Responses (`create_diagram`, `patch_diagram`, `switch_theme`):**
  - Include a compact `layout` summary (`regions` AABBs, `glyphs` AABBs, `paths` resolved `startPort` / `endPort` / `bendCount`) and `warnings` in the structured MCP response so agents can verify geometry and target patches directly without reading or grepping the `.svg` file.

#### 4. Solver-Behavior Documentation, `v1.2.0` Bump & Standalone Re-bundle (`skills/universal-diagram/`, `packages/opencode-plugin/`) | status: DONE
- **Close Solver-Behavior Documentation Gaps (`skills/universal-diagram/references/udsg-spec.md`, `SKILL.md`, `references/macros-catalog.md`):**
  - Document: (1) `OffsetConstraint` anchor (`top-left` to `top-left`), (2) `port` vs. `waypoints` precedence (`waypoints` override auto-routing between locked ports), (3) `PathEndpoint.t` (`0..1` along target face edge; pinned to `0.5` on diamond vertices), (4) auto-port selection cost heuristic, (5) additive `AnchorConstraint.offset`, and (6) `AlignConstraint` + `FlowchartNode.column`.
  - Soften the `SKILL.md` patch guidance to allow up to 3 `patch_diagram` calls when resolving reported `warnings[]`.
- **Release Version Bump (`1.2.0`) & Re-bundle:**
  - Bump release versions from `1.1.1` $\rightarrow$ `1.2.0` across workspace packages, CLI, MCP server, and `.claude-plugin/plugin.json` (keeping `UniversalDiagramSceneGraph.version` at `"1.0.0"`), rebuild `packages/opencode-plugin/`, run the full verification gate, and mark **Milestone-10** `DONE`.
