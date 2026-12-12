import { describe, expect, it } from "vitest";
import { isValidSceneGraph, validateSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { boxesOverlap, solveSceneGraph } from "@udsg/solver";
import {
  compileDiagramInput,
  compileMacro,
  validateReferentialIntegrity,
  type ActivityMacroInput,
} from "@udsg/compiler";

function solve(graph: ReturnType<typeof compileMacro>) {
  const resolver = new DesignTokenResolver(loadThemeDictionary(graph.themeId));
  return solveSceneGraph(graph, resolver);
}

const centerX = (b: { x: number; width: number }): number => b.x + b.width / 2;
const centerY = (b: { y: number; height: number }): number => b.y + b.height / 2;

/** Every kind, plus explicit decision ports so the pinned diamond tips never overlap. */
const CANONICAL: ActivityMacroInput = {
  macro: "activity",
  themeId: "blueprint-light",
  direction: "TB",
  nodes: [
    { id: "start", kind: "initial" },
    { id: "receive", kind: "action", label: "Receive Order" },
    { id: "check", kind: "decision", label: "In Stock?" },
    { id: "ship", kind: "action", label: "Ship Order" },
    { id: "backorder", kind: "action", label: "Create Backorder" },
    { id: "merge_stock", kind: "merge" },
    { id: "fork1", kind: "fork" },
    { id: "invoice", kind: "action", label: "Send Invoice" },
    { id: "notify", kind: "action", label: "Notify Customer" },
    { id: "join1", kind: "join" },
    { id: "note", kind: "ref", ref: "Confirm Payment" },
    { id: "check2", kind: "decision", label: "Delivered?" },
    { id: "done", kind: "final" },
    { id: "aborted", kind: "finalFlow" },
  ],
  flows: [
    { from: "start", to: "receive" },
    { from: "receive", to: "check" },
    { from: "check", to: "ship", label: "[yes]", fromPort: "bottom" },
    { from: "check", to: "backorder", label: "[no]", fromPort: "right" },
    { from: "ship", to: "merge_stock" },
    { from: "backorder", to: "merge_stock" },
    { from: "merge_stock", to: "fork1" },
    { from: "fork1", to: "invoice" },
    { from: "fork1", to: "notify" },
    { from: "invoice", to: "join1" },
    { from: "notify", to: "join1" },
    { from: "join1", to: "note" },
    { from: "note", to: "check2" },
    { from: "check2", to: "done", label: "[yes]", fromPort: "bottom" },
    { from: "check2", to: "aborted", label: "[no]", fromPort: "right" },
  ],
};

describe("Activity Macro Compiler (Milestone-19 §2)", () => {
  it("compiles every activity kind into atomic primitives", () => {
    const graph = compileMacro(CANONICAL);

    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // Root field: topological, default `TB` when there are no partitions.
    expect(graph.entities.fields.field_root).toMatchObject({
      kind: "field",
      parentRegionId: null,
      mode: "topological",
      direction: "TB",
      collisionPolicy: "permeable",
      meta: { sourceMacro: "activity" },
    });

    // `initial` — a compact ink-filled 1:1 circle.
    expect(graph.entities.regions.reg_initial_start).toMatchObject({
      definition: {
        mode: "parametric",
        shape: "circle",
        width: 20,
        height: 20,
      },
      tokenOverrides: {
        fill: "{primitives.color.neutral.900}",
        stroke: "{primitives.color.neutral.900}",
      },
      meta: { sourceMacro: "activity", kind: "initial", nodeId: "start" },
    });

    // `final` — a compact stop ring with a centered ink `dot` icon Glyph.
    expect(graph.entities.regions.reg_final_done).toMatchObject({
      definition: {
        mode: "parametric",
        shape: "circle",
        width: 22,
        height: 22,
      },
      meta: { sourceMacro: "activity", kind: "final", nodeId: "done" },
    });
    expect(graph.entities.glyphs.glyph_done).toMatchObject({
      content: { contentType: "vector_icon", iconKey: "dot", aspectRatio: 1 },
      tokenOverrides: {
        size: 12,
        fill: "{primitives.color.neutral.900}",
        stroke: "{primitives.color.neutral.900}",
      },
      meta: { role: "final_dot", nodeId: "done" },
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_anchor_done")
    ).toMatchObject({
      type: "anchor",
      entityId: "glyph_done",
      targetId: "reg_final_done",
      position: "center",
    });
    expect(graph.entities.regions.reg_final_inner_done).toBeUndefined();

    // `finalFlow` — a compact ring hosting a centered `cross` icon.
    expect(graph.entities.regions.reg_finalFlow_aborted).toMatchObject({
      definition: { mode: "parametric", shape: "circle", width: 22, height: 22 },
    });
    expect(graph.entities.glyphs.glyph_aborted).toMatchObject({
      content: { contentType: "vector_icon", iconKey: "cross", aspectRatio: 1 },
      tokenOverrides: { size: 18 },
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_anchor_aborted")
    ).toMatchObject({
      type: "anchor",
      entityId: "glyph_aborted",
      targetId: "reg_finalFlow_aborted",
      position: "center",
    });

    // `action` — rounded rectangle (`radius.lg`) with a centered label.
    expect(graph.entities.regions.reg_action_receive).toMatchObject({
      definition: { mode: "parametric", shape: "rectangle" },
      tokenOverrides: { cornerRadius: "{primitives.radius.lg}" },
    });
    expect(graph.entities.glyphs.glyph_receive?.content).toMatchObject({
      contentType: "text",
      text: "Receive Order",
      align: "center",
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_receive")
    ).toMatchObject({
      type: "contain",
      parentRegionId: "reg_action_receive",
      childIds: ["glyph_receive"],
    });

    // `decision` (labeled) — intrinsic diamond with a contained label.
    expect(graph.entities.regions.reg_decision_check?.definition).toEqual({
      mode: "parametric",
      shape: "diamond",
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_check")
    ).toMatchObject({ parentRegionId: "reg_decision_check", childIds: ["glyph_check"] });

    // `merge` (unlabeled) — a 1:1 40x40 diamond, no label glyph.
    expect(graph.entities.regions.reg_merge_merge_stock?.definition).toEqual({
      mode: "parametric",
      shape: "diamond",
      width: 40,
      height: 40,
    });
    expect(graph.entities.glyphs.glyph_merge_stock).toBeUndefined();

    expect(graph.entities.regions.reg_action_ship).toBeDefined();
    expect(graph.entities.regions.reg_action_backorder).toBeDefined();

    // `fork` / `join` — thin `derived` bars driven by a `span` interval.
    for (const bankId of ["fork1", "join1"]) {
      const kind = bankId.startsWith("fork") ? "fork" : "join";
      const region = graph.entities.regions[`reg_${kind}_${bankId}`]!;
      expect(region.definition).toEqual({
        mode: "derived",
        sourceOperatorId: `cst_interval_${bankId}`,
      });
      expect(region.tokenOverrides).toMatchObject({
        fill: "{primitives.color.neutral.900}",
        stroke: "{primitives.color.neutral.900}",
      });
      const interval = graph.operators.constraints.find(
        (c) => c.id === `cst_interval_${bankId}`
      );
      expect(interval).toMatchObject({
        type: "interval",
        targetRegionId: `reg_${kind}_${bankId}`,
        axis: "x",
        thickness: "space.sm",
        spanMode: "span",
      });
    }

    // `ref` — opaque `zone.frame` + top-left `cut_corner` `ref` tab.
    expect(graph.entities.regions.reg_ref_note).toMatchObject({
      semanticRole: "zone.frame",
      definition: { mode: "parametric", shape: "rectangle" },
      tokenOverrides: { fill: "{primitives.color.neutral.0}", fillOpacity: 1 },
      meta: { role: "ref_frame", kind: "ref", nodeId: "note" },
    });
    expect(graph.entities.glyphs.glyph_note?.content).toMatchObject({
      contentType: "text",
      text: "Confirm Payment",
    });
    expect(graph.entities.regions.reg_ref_tab_note).toMatchObject({
      definition: {
        mode: "parametric",
        shape: "cut_corner",
        cutRatio: 0.4,
        cutCorner: "bottom-right",
      },
    });
    expect(graph.entities.glyphs.glyph_ref_tab_note?.content).toMatchObject({
      text: "ref",
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_note")
    ).toMatchObject({
      parentRegionId: "reg_ref_note",
      childIds: ["glyph_note"],
      paddingToken: "space.xl",
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_offset_ref_tab_note")
    ).toMatchObject({
      type: "offset",
      entityId: "reg_ref_tab_note",
      referenceEntityId: "reg_ref_note",
      delta: { dx: 0, dy: 0 },
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_enclose_ref_tab_note")
    ).toMatchObject({
      type: "enclose",
      entityId: "reg_ref_tab_note",
      targetId: "reg_ref_note",
      axis: "x",
    });
    // The tab sits above the frame in paint order.
    expect(graph.entities.regions.reg_ref_tab_note!.zIndex).toBeGreaterThan(
      graph.entities.regions.reg_ref_note!.zIndex
    );

    // Deterministic output + `compileDiagramInput` passthrough.
    expect(compileMacro(CANONICAL)).toEqual(graph);
    expect(compileDiagramInput(graph)).toEqual(graph);
  });

  it("emits orthogonal `arrow_filled` sync flows with anchored guard labels", () => {
    const graph = compileMacro(CANONICAL);

    const path = graph.entities.paths.path_check_to_ship!;
    expect(path).toMatchObject({
      semanticRole: "connector.sync",
      curveType: "orthogonal",
      startMarker: "none",
      endMarker: "arrow_filled",
      start: { targetIds: ["reg_decision_check"], port: "bottom" },
      end: { targetIds: ["reg_action_ship"] },
      meta: { sourceMacro: "activity", from: "check", to: "ship" },
    });
    expect(graph.entities.glyphs.glyph_edge_check_to_ship?.content).toMatchObject({
      text: "[yes]",
    });
    expect(
      graph.operators.constraints.find(
        (c) => c.id === "cst_anchor_edge_check_to_ship"
      )
    ).toMatchObject({
      type: "anchor",
      entityId: "glyph_edge_check_to_ship",
      targetId: "path_check_to_ship",
      position: 0.5,
    });

    // Fork/join connectors omit explicit ports so Pass 4 spreads them across the bar.
    for (const flowId of ["fork1_to_invoice", "fork1_to_notify", "invoice_to_join1"]) {
      const p = graph.entities.paths[`path_${flowId}`]!;
      expect(p.start.port, flowId).toBeUndefined();
      expect(p.end.port, flowId).toBeUndefined();
    }

    // An `async` flow uses an open arrow + `connector.async`.
    const asyncGraph = compileMacro({
      macro: "activity",
      nodes: [
        { id: "a", kind: "action", label: "A" },
        { id: "b", kind: "action", label: "B" },
      ],
      flows: [{ from: "a", to: "b", kind: "async", label: "signal" }],
    });
    expect(asyncGraph.entities.paths.path_a_to_b).toMatchObject({
      semanticRole: "connector.async",
      endMarker: "arrow_open",
    });
  });

  it("solves warning-free with bar bars spanning their branches and ranking correctly", () => {
    const graph = compileMacro(CANONICAL);
    const solved = solve(graph);

    expect(solved.warnings).toEqual([]);
    expect(solved.canvasBounds.width).toBeGreaterThan(0);
    expect(solved.canvasBounds.height).toBeGreaterThan(0);

    // Top-level nodes never overlap (bars + merge are `derived`, so ignore them).
    const topLevel = [
      "reg_action_receive",
      "reg_decision_check",
      "reg_action_ship",
      "reg_action_backorder",
      "reg_final_done",
      "reg_finalFlow_aborted",
      "reg_ref_note",
    ];
    for (let i = 0; i < topLevel.length; i += 1) {
      for (let j = i + 1; j < topLevel.length; j += 1) {
        const a = solved.regions[topLevel[i]!]!.bounds;
        const b = solved.regions[topLevel[j]!]!.bounds;
        expect(boxesOverlap(a, b), `${topLevel[i]} vs ${topLevel[j]}`).toBe(false);
      }
    }

    // TB fork bar: thin (`space.sm` = 8px) horizontal band between upstream/branches.
    const merge = solved.regions.reg_merge_merge_stock!.bounds;
    const fork = solved.regions.reg_fork_fork1!.bounds;
    const join = solved.regions.reg_join_join1!.bounds;
    const invoice = solved.regions.reg_action_invoice!.bounds;
    const notify = solved.regions.reg_action_notify!.bounds;

    expect(fork.height).toBeCloseTo(8, 2);
    expect(fork.width).toBeGreaterThan(8);
    expect(join.height).toBeCloseTo(8, 2);
    expect(centerY(merge)).toBeLessThan(centerY(fork));
    expect(centerY(fork)).toBeLessThan(centerY(invoice));
    expect(centerY(join)).toBeGreaterThan(centerY(invoice));

    // The bar spans the two branch centers.
    const branchLo = Math.min(centerX(invoice), centerX(notify));
    const branchHi = Math.max(centerX(invoice), centerX(notify));
    expect(fork.x).toBeCloseTo(branchLo, 1);
    expect(fork.x + fork.width).toBeCloseTo(branchHi, 1);

    // The `final` dot Glyph sits at the ring center and the ring stays compact.
    const ring = solved.regions.reg_final_done!.bounds;
    expect(ring.width).toBeCloseTo(22, 1);
    const dot = solved.glyphs.glyph_done!.bounds;
    expect(centerX(dot)).toBeCloseTo(centerX(ring), 1);
    expect(centerY(dot)).toBeCloseTo(centerY(ring), 1);

    // Every routed path is finite/non-degenerate.
    for (const pathId of Object.keys(solved.paths).sort()) {
      const points = solved.paths[pathId]!.points;
      expect(points.length, pathId).toBeGreaterThanOrEqual(2);
      for (const p of points) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
      }
    }
  });

  it("orients fork/join bars vertically in LR and spans the branches", () => {
    const graph = compileMacro({
      macro: "activity",
      direction: "LR",
      nodes: [
        { id: "start", kind: "initial" },
        { id: "a", kind: "action", label: "Validate" },
        { id: "f", kind: "fork" },
        { id: "b1", kind: "action", label: "Charge Card" },
        { id: "b2", kind: "action", label: "Reserve Stock" },
        { id: "b3", kind: "action", label: "Email Receipt" },
        { id: "j", kind: "join" },
        { id: "z", kind: "final" },
      ],
      flows: [
        { from: "start", to: "a" },
        { from: "a", to: "f" },
        { from: "f", to: "b1" },
        { from: "f", to: "b2" },
        { from: "f", to: "b3" },
        { from: "b1", to: "j" },
        { from: "b2", to: "j" },
        { from: "b3", to: "j" },
        { from: "j", to: "z" },
      ],
    });

    const interval = graph.operators.constraints.find(
      (c) => c.id === "cst_interval_f"
    );
    expect(interval).toMatchObject({ type: "interval", axis: "y", spanMode: "span" });

    const solved = solve(graph);
    expect(solved.warnings).toEqual([]);
    const fork = solved.regions.reg_fork_f!.bounds;
    expect(fork.width).toBeCloseTo(8, 2);
    expect(fork.height).toBeGreaterThan(8);

    const b1 = solved.regions.reg_action_b1!.bounds;
    const b3 = solved.regions.reg_action_b3!.bounds;
    const lo = Math.min(centerY(b1), centerY(b3));
    const hi = Math.max(centerY(b1), centerY(b3));
    expect(fork.y).toBeCloseTo(lo, 1);
    expect(fork.y + fork.height).toBeCloseTo(hi, 1);
  });

  it("compiles partitioned activities as track-mode `zone.lane` bands (default LR)", () => {
    const graph = compileMacro({
      macro: "activity",
      partitions: [
        { id: "customer", label: "Customer" },
        { id: "sales", label: "Sales" },
      ],
      nodes: [
        { id: "start", kind: "initial", partitionId: "customer" },
        { id: "req", kind: "action", label: "Submit", partitionId: "customer" },
        { id: "review", kind: "action", label: "Review", partitionId: "sales" },
        { id: "end", kind: "final", partitionId: "customer" },
      ],
      flows: [
        { from: "start", to: "req" },
        { from: "req", to: "review" },
        { from: "review", to: "end" },
      ],
    });

    expect(graph.entities.fields.field_root).toMatchObject({
      mode: "track",
      direction: "LR",
      tracks: [
        { id: "track_lane_customer", index: 0, axis: "y", size: "auto" },
        { id: "track_lane_sales", index: 1, axis: "y", size: "auto" },
      ],
    });
    for (const pid of ["customer", "sales"]) {
      expect(graph.entities.regions[`reg_lane_${pid}`]).toMatchObject({
        semanticRole: "zone.lane",
        meta: { role: "partition", partitionId: pid },
      });
      expect(graph.entities.glyphs[`glyph_lane_${pid}`]).toBeDefined();
      expect(
        graph.operators.constraints.find((c) => c.id === `cst_track_lane_${pid}`)
      ).toMatchObject({ type: "track", alignInTrack: "stretch" });
    }
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_track_node_req")
    ).toMatchObject({
      type: "track",
      entityId: "reg_action_req",
      trackId: "track_lane_customer",
    });

    expect(solve(graph).warnings).toEqual([]);
  });

  it("groups partitioned nodes by `column` with an align + ordered distribute", () => {
    const graph = compileMacro({
      macro: "activity",
      partitions: [
        { id: "a", label: "Service A" },
        { id: "b", label: "Service B" },
      ],
      nodes: [
        { id: "a1", kind: "action", label: "A1", partitionId: "a", column: 0 },
        { id: "b1", kind: "action", label: "B1", partitionId: "b", column: 1 },
        { id: "a2", kind: "action", label: "A2", partitionId: "a", column: 2 },
        { id: "b2", kind: "action", label: "B2", partitionId: "b", column: 3 },
      ],
      flows: [
        { from: "a1", to: "b1" },
        { from: "b1", to: "a2" },
        { from: "a2", to: "b2" },
      ],
    });

    expect(
      graph.operators.constraints.find((c) => c.id === "cst_distribute_columns")
    ).toMatchObject({
      type: "distribute",
      entityIds: ["reg_action_a1", "reg_action_b1", "reg_action_a2", "reg_action_b2"],
      axis: "x",
      monotonic: true,
      gapToken: "space.xxl",
    });
    expect(solve(graph).warnings).toEqual([]);
  });

  it("is byte-deterministic across repeated compilations", () => {
    const first = compileMacro(CANONICAL);
    const second = compileMacro(CANONICAL);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first).toEqual(second);
    expect(isValidSceneGraph(first)).toBe(true);
  });

  it("rejects malformed activity macro inputs with [UDSG ActivityMacro] diagnostics", () => {
    // Empty diagram.
    expect(() => compileMacro({ macro: "activity", nodes: [] })).toThrow(
      /requires at least one node/
    );

    // Invalid kind / direction.
    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [{ id: "x", kind: "bogus" as never, label: "X" }],
      })
    ).toThrow(/invalid kind/);

    expect(() =>
      compileMacro({
        macro: "activity",
        direction: "XX" as never,
        nodes: [{ id: "a", kind: "action", label: "A" }],
      })
    ).toThrow(/Invalid direction/);

    // Invalid / duplicate node ids.
    expect(() =>
      compileMacro({ macro: "activity", nodes: [{ id: "bad id!", kind: "initial" }] })
    ).toThrow(/Invalid node id/);

    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [
          { id: "a", kind: "initial" },
          { id: "a", kind: "final" },
        ],
      })
    ).toThrow(/Duplicate node id/);

    // Unknown flow endpoints + duplicate flow ids.
    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [
          { id: "a", kind: "initial" },
          { id: "b", kind: "final" },
        ],
        flows: [{ from: "a", to: "missing" }],
      })
    ).toThrow(/unknown target/);

    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [
          { id: "a", kind: "initial" },
          { id: "b", kind: "final" },
          { id: "c", kind: "final" },
        ],
        flows: [
          { id: "f", from: "a", to: "b" },
          { id: "f", from: "b", to: "c" },
        ],
      })
    ).toThrow(/Duplicate flow id/);

    // `ref` is required on `ref` nodes and forbidden elsewhere.
    expect(() =>
      compileMacro({ macro: "activity", nodes: [{ id: "r", kind: "ref" }] })
    ).toThrow(/requires a non-empty "ref"/);

    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [{ id: "a", kind: "action", label: "A", ref: "Nope" }],
      })
    ).toThrow(/is not "ref"/);

    // Bar needs >= 1 incoming AND outgoing flow.
    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [
          { id: "a", kind: "initial" },
          { id: "f", kind: "fork" },
        ],
        flows: [{ from: "a", to: "f" }],
      })
    ).toThrow(/requires at least one incoming and one outgoing flow/);

    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [
          { id: "f", kind: "fork" },
          { id: "b", kind: "final" },
        ],
        flows: [{ from: "f", to: "b" }],
      })
    ).toThrow(/requires at least one incoming and one outgoing flow/);

    // `column` requires partitions and must be all-or-none.
    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [{ id: "a", kind: "action", label: "A", column: 0 }],
      })
    ).toThrow(/requires activity "partitions"/);

    expect(() =>
      compileMacro({
        macro: "activity",
        partitions: [{ id: "p", label: "P" }],
        nodes: [
          { id: "a", kind: "action", label: "A", partitionId: "p", column: 0 },
          { id: "b", kind: "action", label: "B", partitionId: "p" },
        ],
      })
    ).toThrow(/must specify "column"/);

    // partitionId is required with partitions, unknown ids reject, and stray
    // partitionId without partitions rejects.
    expect(() =>
      compileMacro({
        macro: "activity",
        partitions: [{ id: "p", label: "P" }],
        nodes: [{ id: "a", kind: "action", label: "A" }],
      })
    ).toThrow(/must specify a "partitionId"/);

    expect(() =>
      compileMacro({
        macro: "activity",
        partitions: [{ id: "p", label: "P" }],
        nodes: [{ id: "a", kind: "action", label: "A", partitionId: "nope" }],
      })
    ).toThrow(/unknown partitionId/);

    expect(() =>
      compileMacro({
        macro: "activity",
        nodes: [{ id: "a", kind: "action", label: "A", partitionId: "p" }],
      })
    ).toThrow(/no "partitions" are declared/);

    // Duplicate partition id.
    expect(() =>
      compileMacro({
        macro: "activity",
        partitions: [
          { id: "p", label: "P" },
          { id: "p", label: "P2" },
        ],
        nodes: [{ id: "a", kind: "action", label: "A", partitionId: "p" }],
      })
    ).toThrow(/Duplicate partition id/);
  });
});
