import { describe, expect, it } from "vitest";
import { isValidSceneGraph, validateSceneGraph } from "@udsg/schema";
import {
  compileDiagramInput,
  compileMacro,
  validateReferentialIntegrity,
  type FlowchartMacroInput,
} from "@udsg/compiler";

describe("Flowchart Macro Compiler", () => {
  it("compiles a topological flowchart with groups, icons, and labeled edges into valid UDSG", () => {
    const macro: FlowchartMacroInput = {
      macro: "flowchart",
      themeId: "blueprint-light",
      direction: "TB",
      groups: [
        {
          id: "backend_vpc",
          label: "Backend VPC",
          nodeIds: ["api", "auth_gate", "db"],
        },
      ],
      nodes: [
        { id: "client", label: "Web Client", shape: "ellipse", semanticRole: "entity.secondary" },
        { id: "api", label: "API Gateway", icon: "server", semanticRole: "entity.primary" },
        { id: "auth_gate", label: "Valid Token?", shape: "diamond", semanticRole: "entity.accent" },
        { id: "db", label: "Primary DB", shape: "cylinder", icon: "database" },
        { id: "audit", label: "Audit Queue", shape: "hexagon", semanticRole: "entity.status.warning" },
      ],
      edges: [
        { from: "client", to: "api", label: "HTTPS" },
        { from: "api", to: "auth_gate" },
        { from: "auth_gate", to: "db", label: "yes", fromPort: "bottom", toPort: "top" },
        { from: "auth_gate", to: "audit", label: "no (async)", kind: "async" },
        // Parallel edge between api and audit
        { from: "api", to: "audit", kind: "async" },
        { from: "api", to: "audit", label: "metrics", kind: "async" },
      ],
    };

    const graph = compileMacro(macro);

    // 1. Validates cleanly against packages/schema/udsg.schema.json + referential integrity
    const schemaCheck = validateSceneGraph(graph);
    expect(schemaCheck.valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // 2. Root Field uses topological mode
    expect(graph.entities.fields.field_root).toMatchObject({
      kind: "field",
      parentRegionId: null,
      mode: "topological",
      direction: "TB",
      collisionPolicy: "permeable",
    });

    // 3. Nodes expand into Region + Glyph (+ Icon) + ContainConstraint
    expect(graph.entities.regions.reg_db?.definition).toEqual({
      mode: "parametric",
      shape: "cylinder",
    });
    expect(graph.entities.glyphs.glyph_icon_db?.content).toEqual({
      contentType: "vector_icon",
      iconKey: "database",
      aspectRatio: 1,
    });
    const dbContain = graph.operators.constraints.find(
      (c) => c.id === "cst_contain_db"
    );
    expect(dbContain).toMatchObject({
      type: "contain",
      parentRegionId: "reg_db",
      childIds: ["glyph_icon_db", "glyph_db"],
      layout: "stack_h",
      paddingToken: "space.md",
    });

    // 4. Group expands into zone.boundary Region + ContainConstraint
    expect(graph.entities.regions.reg_group_backend_vpc?.semanticRole).toBe("zone.boundary");
    const groupContain = graph.operators.constraints.find(
      (c) => c.id === "cst_contain_group_backend_vpc"
    );
    expect(groupContain).toMatchObject({
      type: "contain",
      parentRegionId: "reg_group_backend_vpc",
      childIds: ["glyph_group_backend_vpc", "reg_api", "reg_auth_gate", "reg_db"],
    });

    // 5. Labeled and async edges expand into Path + anchored Glyph at t=0.5
    expect(graph.entities.paths.path_auth_gate_to_audit).toMatchObject({
      semanticRole: "connector.async",
      endMarker: "arrow_open",
    });
    const edgeAnchor = graph.operators.constraints.find(
      (c) => c.id === "cst_anchor_edge_auth_gate_to_db"
    );
    expect(edgeAnchor).toMatchObject({
      type: "anchor",
      entityId: "glyph_edge_auth_gate_to_db",
      targetId: "path_auth_gate_to_db",
      position: 0.5,
    });

    // 6.Deterministic output + compileDiagramInput passthrough
    expect(compileMacro(macro)).toEqual(graph);
    expect(compileDiagramInput(graph)).toEqual(graph);
  });

  it("compiles trapezoid nodes forwarding topWidthRatio onto Region.definition", () => {
    const macro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "TB",
      nodes: [
        { id: "pyramid", label: "Tier 1", shape: "trapezoid", topWidthRatio: 0.4 },
        { id: "funnel", label: "Tier 2", shape: "trapezoid", topWidthRatio: 1.8 },
        { id: "apex", label: "Apex", shape: "trapezoid", topWidthRatio: 0 },
        { id: "default_r", label: "Tier 3", shape: "trapezoid" },
      ],
      edges: [
        { from: "pyramid", to: "funnel" },
        { from: "funnel", to: "apex" },
        { from: "apex", to: "default_r" },
      ],
    };

    const graph = compileMacro(macro);
    expect(validateSceneGraph(graph).valid).toBe(true);

    expect(graph.entities.regions.reg_pyramid?.definition).toEqual({
      mode: "parametric",
      shape: "trapezoid",
      topWidthRatio: 0.4,
    });
    expect(graph.entities.regions.reg_funnel?.definition).toEqual({
      mode: "parametric",
      shape: "trapezoid",
      topWidthRatio: 1.8,
    });
    expect(graph.entities.regions.reg_apex?.definition).toEqual({
      mode: "parametric",
      shape: "trapezoid",
      topWidthRatio: 0,
    });
    // Omitted topWidthRatio is not forwarded (renderer/solver fall back to 0.6)
    expect(graph.entities.regions.reg_default_r?.definition).toEqual({
      mode: "parametric",
      shape: "trapezoid",
    });
  });

  it("compiles folded_corner nodes forwarding foldRatio onto Region.definition", () => {
    const macro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      nodes: [
        { id: "note_a", label: "PKCE required", shape: "folded_corner", foldRatio: 0.24 },
        { id: "note_b", label: "Plain note", shape: "folded_corner" },
      ],
      edges: [{ from: "note_a", to: "note_b" }],
    };

    const graph = compileMacro(macro);
    expect(validateSceneGraph(graph).valid).toBe(true);

    expect(graph.entities.regions.reg_note_a?.definition).toEqual({
      mode: "parametric",
      shape: "folded_corner",
      foldRatio: 0.24,
    });
    // Omitted foldRatio is not forwarded (solver clamps/falls back to 0.18)
    expect(graph.entities.regions.reg_note_b?.definition).toEqual({
      mode: "parametric",
      shape: "folded_corner",
    });
  });

  it("compiles cut_corner nodes forwarding cutRatio/cutCorner onto Region.definition", () => {
    const macro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      nodes: [
        {
          id: "tab_a",
          label: "alt",
          shape: "cut_corner",
          cutRatio: 0.3,
          cutCorner: "bottom-right",
        },
        { id: "tab_b", label: "opt", shape: "cut_corner" },
      ],
      edges: [{ from: "tab_a", to: "tab_b" }],
    };

    const graph = compileMacro(macro);
    expect(validateSceneGraph(graph).valid).toBe(true);

    expect(graph.entities.regions.reg_tab_a?.definition).toEqual({
      mode: "parametric",
      shape: "cut_corner",
      cutRatio: 0.3,
      cutCorner: "bottom-right",
    });
    // Omitted cutRatio/cutCorner are not forwarded (solver defaults them)
    expect(graph.entities.regions.reg_tab_b?.definition).toEqual({
      mode: "parametric",
      shape: "cut_corner",
    });
  });

  it("compiles swimlane flowcharts into track Fields with cross-axis TrackConstraints and cycle-safe DistributeConstraints", () => {
    const swimlaneMacro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      lanes: [
        { id: "frontend", label: "Frontend" },
        { id: "orders", label: "Order Service", size: 220 },
        { id: "payments", label: "Billing" },
      ],
      nodes: [
        { id: "checkout", label: "Submit Cart", laneId: "frontend" },
        { id: "create_order", label: "Create Order", laneId: "orders" },
        { id: "charge", label: "Charge Card", laneId: "payments", shape: "diamond" },
        { id: "confirm", label: "Order Confirmed", laneId: "frontend", semanticRole: "entity.status.success" },
      ],
      edges: [
        { from: "checkout", to: "create_order" },
        { from: "create_order", to: "charge" },
        // Retry feedback back-edge (cycle!) must not produce contradictory monotonic DistributeConstraint
        { from: "charge", to: "create_order", label: "retry", kind: "async" },
        { from: "charge", to: "confirm", label: "paid" },
      ],
    };

    const graph = compileMacro(swimlaneMacro);
    expect(isValidSceneGraph(graph)).toBe(true);
    expect(validateReferentialIntegrity(graph).valid).toBe(true);

    // Root Field uses mode: "track" with Y-axis lane bands (cross-axis to LR flow)
    const rootField = graph.entities.fields.field_root;
    expect(rootField.mode).toBe("track");
    expect(rootField.tracks).toEqual([
      { id: "track_lane_frontend", index: 0, axis: "y", size: "auto" },
      { id: "track_lane_orders", index: 1, axis: "y", size: 220 },
      { id: "track_lane_payments", index: 2, axis: "y", size: "auto" },
    ]);

    // Nodes are pinned to their respective swimlane tracks, and swimlane regions default to zone.lane
    expect(graph.entities.regions.reg_lane_frontend?.semanticRole).toBe("zone.lane");
    expect(graph.entities.regions.reg_lane_orders?.semanticRole).toBe("zone.lane");
    expect(graph.entities.regions.reg_lane_payments?.semanticRole).toBe("zone.lane");
    const nodeTracks = graph.operators.constraints.filter(
      (c) => c.type === "track" && c.id.startsWith("cst_track_node_")
    );
    expect(nodeTracks).toHaveLength(4);

    // Forward DAG edges generate X-axis monotonic DistributeConstraints, omitting the retry back-edge
    const distributes = graph.operators.constraints.filter(
      (c): c is Extract<typeof c, { type: "distribute" }> => c.type === "distribute"
    );
    expect(distributes).toHaveLength(3);
    expect(distributes.map((d) => d.entityIds)).toEqual([
      ["reg_checkout", "reg_create_order"],
      ["reg_create_order", "reg_charge"],
      ["reg_charge", "reg_confirm"],
    ]);
    for (const d of distributes) {
      expect(d.axis).toBe("x");
      expect(d.monotonic).toBe(true);
    }
  });

  it("compiles swimlane column grouping into per-column AlignConstraints and one ordered column DistributeConstraint", () => {
    const macro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      lanes: [
        { id: "web", label: "Web Client" },
        { id: "worker", label: "Async Worker" },
      ],
      nodes: [
        { id: "submit", label: "Submit Order", laneId: "web", column: 0 },
        { id: "validate", label: "Validate Cart", laneId: "worker", column: 0 },
        { id: "charge", label: "Charge Payment Card", laneId: "worker", column: 1 },
        { id: "notify", label: "Notify", laneId: "web", column: 1 },
        { id: "confirm", label: "Confirm", laneId: "web", column: 2 },
      ],
      edges: [
        { from: "submit", to: "charge" },
        { from: "charge", to: "notify" },
        { from: "notify", to: "confirm" },
      ],
    };

    const graph = compileMacro(macro);
    expect(isValidSceneGraph(graph)).toBe(true);
    expect(validateReferentialIntegrity(graph).valid).toBe(true);

    // 1. Each multi-member column emits one centered X-axis AlignConstraint
    const aligns = graph.operators.constraints.filter(
      (c): c is Extract<typeof c, { type: "align" }> => c.type === "align"
    );
    expect(aligns).toHaveLength(2);
    expect(aligns.map((a) => a.id)).toEqual([
      "cst_align_column_0",
      "cst_align_column_1",
    ]);
    for (const align of aligns) {
      expect(align.axis).toBe("x");
      expect(align.mode).toBe("center");
    }

    // 2. Widest member is `entityIds[0]` (anchor); remaining members align to it
    expect(aligns[0]!.entityIds).toEqual(["reg_validate", "reg_submit"]);
    expect(aligns[1]!.entityIds).toEqual(["reg_charge", "reg_notify"]);

    // 3. One ordered column chain replaces per-edge linear distributes
    const distributes = graph.operators.constraints.filter(
      (c): c is Extract<typeof c, { type: "distribute" }> => c.type === "distribute"
    );
    expect(distributes).toHaveLength(1);
    expect(distributes[0]!.id).toBe("cst_distribute_columns");
    expect(distributes[0]!.entityIds).toEqual([
      "reg_validate",
      "reg_charge",
      "reg_confirm",
    ]);
    expect(distributes[0]!.axis).toBe("x");
    expect(distributes[0]!.monotonic).toBe(true);
  });

  it("rejects malformed swimlane column grouping", () => {
    // `column` grouping requires swimlane lanes
    expect(() =>
      compileMacro({
        macro: "flowchart",
        nodes: [
          { id: "a", label: "A", column: 0 },
          { id: "b", label: "B", column: 1 },
        ],
        edges: [],
      })
    ).toThrow(/requires swimlane/);

    // all-or-none: every node must specify `column` when any node uses it
    expect(() =>
      compileMacro({
        macro: "flowchart",
        lanes: [{ id: "l1", label: "Lane 1" }],
        nodes: [
          { id: "a", label: "A", laneId: "l1", column: 0 },
          { id: "b", label: "B", laneId: "l1" },
        ],
        edges: [],
      })
    ).toThrow(/must specify "column"/);

    // negative / non-integer columns are rejected
    expect(() =>
      compileMacro({
        macro: "flowchart",
        lanes: [{ id: "l1", label: "Lane 1" }],
        nodes: [
          { id: "a", label: "A", laneId: "l1", column: 0 },
          { id: "b", label: "B", laneId: "l1", column: -1 },
        ],
        edges: [],
      })
    ).toThrow(/invalid "column"/);

    expect(() =>
      compileMacro({
        macro: "flowchart",
        lanes: [{ id: "l1", label: "Lane 1" }],
        nodes: [
          { id: "a", label: "A", laneId: "l1", column: 0 },
          { id: "b", label: "B", laneId: "l1", column: 1.5 },
        ],
        edges: [],
      })
    ).toThrow(/invalid "column"/);
  });

  it("rejects malformed flowchart macro inputs", () => {
    expect(() =>
      compileMacro({ macro: "flowchart", nodes: [], edges: [] })
    ).toThrow(/at least one node/);

    expect(() =>
      compileMacro({
        macro: "flowchart",
        lanes: [{ id: "l1", label: "Lane 1" }],
        nodes: [{ id: "n1", label: "Unassigned Node" }],
        edges: [],
      })
    ).toThrow(/must specify a laneId/);

    expect(() =>
      compileMacro({
        macro: "flowchart",
        nodes: [{ id: "n1", label: "Node 1" }],
        edges: [{ from: "n1", to: "missing" }],
      })
    ).toThrow(/unknown target node/);
  });
});
