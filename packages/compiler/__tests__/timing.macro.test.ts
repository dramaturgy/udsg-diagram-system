import { describe, expect, it } from "vitest";
import { isValidSceneGraph, validateSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";
import { renderSvg } from "@udsg/renderer";
import {
  compileDiagramInput,
  compileMacro,
  validateReferentialIntegrity,
  type TimingMacroInput,
} from "@udsg/compiler";

function solve(graph: ReturnType<typeof compileMacro>) {
  const resolver = new DesignTokenResolver(loadThemeDictionary(graph.themeId));
  return solveSceneGraph(graph, resolver);
}

const CANONICAL: TimingMacroInput = {
  macro: "timing",
  themeId: "blueprint-light",
  timeSteps: [
    { id: "t0", label: "0ms" },
    { id: "t1", label: "10ms" },
    { id: "t2", label: "25ms" },
    { id: "t3", label: "40ms" },
    { id: "t4", label: "60ms" },
    { id: "t5", label: "80ms" },
  ],
  lifelines: [
    {
      id: "client",
      label: "HTTP Client",
      levels: ["Connected", "Authenticating", "Idle"],
      states: [
        { from: "t0", to: "t1", level: "Idle", label: "Standby" },
        {
          from: "t1",
          to: "t2",
          level: "Authenticating",
          label: "TLS Handshake",
          semanticRole: "entity.accent",
        },
        {
          from: "t2",
          to: "t3",
          level: "Connected",
          label: "Active",
          semanticRole: "entity.status.success",
        },
        {
          from: "t3",
          to: "t4",
          level: "Connected",
          label: "Streaming",
          semanticRole: "entity.status.success",
        },
        { from: "t4", to: "t5", level: "Idle", label: "Closed" },
      ],
    },
    {
      id: "gateway",
      label: "API Gateway",
      levels: ["Processing", "Waiting", "Ready"],
      states: [
        { from: "t0", to: "t1", level: "Ready", label: "Listen" },
        {
          from: "t1",
          to: "t3",
          level: "Processing",
          label: "Verify Token",
          semanticRole: "entity.accent",
        },
        {
          from: "t3",
          to: "t4",
          level: "Waiting",
          label: "Await Upstream",
          semanticRole: "entity.status.warning",
        },
        { from: "t4", to: "t5", level: "Ready", label: "Idle" },
      ],
    },
    {
      id: "worker",
      label: "Worker Pool",
      levels: ["Busy", "Standby"],
      states: [
        { from: "t0", to: "t2", level: "Standby", label: "Warm" },
        {
          from: "t2",
          to: "t4",
          level: "Busy",
          label: "Execute Job",
          semanticRole: "entity.status.success",
        },
        { from: "t4", to: "t5", level: "Standby", label: "Warm" },
      ],
    },
  ],
  messages: [
    {
      id: "req",
      fromLifeline: "client",
      toLifeline: "gateway",
      atTime: "t1",
      label: "CONNECT",
    },
    {
      id: "dispatch",
      fromLifeline: "gateway",
      toLifeline: "worker",
      atTime: "t2",
      toTime: "t2",
      label: "enqueue()",
      kind: "async",
    },
    {
      id: "ack",
      fromLifeline: "worker",
      toLifeline: "client",
      atTime: "t3",
      toTime: "t4",
      label: "200 Stream",
    },
  ],
};

describe("Timing Macro Compiler (Milestone-20 §2)", () => {
  it("compiles multi-lifeline track grid, tick hairlines, bar pulses, transitions, and messages", () => {
    const graph = compileMacro(CANONICAL);

    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(isValidSceneGraph(graph)).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({
      valid: true,
      issues: [],
    });

    expect(graph.rootFieldId).toBe("field_timing");
    expect(graph.entities.fields.field_timing).toMatchObject({
      kind: "field",
      parentRegionId: null,
      mode: "track",
      collisionPolicy: "permeable",
      meta: { sourceMacro: "timing" },
    });

    // Same-level consecutive states (client state 2 -> 3, both "Connected") must NOT emit a transition path.
    expect(Object.keys(graph.entities.paths).sort()).toEqual([
      "path_msg_ack",
      "path_msg_dispatch",
      "path_msg_req",
      "path_trans_client_0",
      "path_trans_client_1",
      "path_trans_client_3",
      "path_trans_gateway_0",
      "path_trans_gateway_1",
      "path_trans_gateway_2",
      "path_trans_worker_0",
      "path_trans_worker_1",
    ]);
    expect(graph.entities.paths.path_trans_client_2).toBeUndefined();

    // Async cross-lifeline message carries dashed stroke override.
    expect(graph.entities.paths.path_msg_dispatch).toMatchObject({
      curveType: "linear",
      startMarker: "none",
      endMarker: "arrow_filled",
      tokenOverrides: { strokeDash: "{primitives.border.dash.dashed}" },
    });

    // Upward cross-lifeline message uses top -> bottom ports.
    expect(graph.entities.paths.path_msg_ack).toMatchObject({
      start: { targetIds: ["reg_pulse_worker_1"], port: "top" },
      end: { targetIds: ["reg_pulse_client_4"], port: "bottom" },
    });

    // Deterministic output + `compileDiagramInput` passthrough.
    expect(compileMacro(CANONICAL)).toEqual(graph);
    expect(compileDiagramInput(graph)).toEqual(graph);
  });

  it("solves multi-lifeline + multi-level layout with warnings: [], aligned tick transitions, and SVG <line> hairlines", () => {
    const graph = compileMacro(CANONICAL);
    const solved = solve(graph);

    expect(solved.warnings).toEqual([]);

    // Flush zero-gap lanes within each lifeline and 16px gap between lifelines.
    const c0 = solved.regions.reg_ll_client_0!.bounds;
    const c1 = solved.regions.reg_ll_client_1!.bounds;
    const c2 = solved.regions.reg_ll_client_2!.bounds;
    const g0 = solved.regions.reg_ll_gateway_0!.bounds;
    expect(c1.y).toBeCloseTo(c0.y + c0.height, 2);
    expect(c2.y).toBeCloseTo(c1.y + c1.height, 2);
    expect(g0.y - (c2.y + c2.height)).toBeCloseTo(16, 2);

    // Lifeline headers share column X and sit cleanly inside their own lifeline lanes.
    const hdrClient = solved.regions.reg_ll_hdr_client!.bounds;
    const hdrGateway = solved.regions.reg_ll_hdr_gateway!.bounds;
    expect(hdrClient.y).toBeGreaterThanOrEqual(c0.y);
    expect(hdrClient.y + hdrClient.height).toBeLessThanOrEqual(c2.y + c2.height);
    expect(hdrGateway.y).toBeGreaterThanOrEqual(g0.y);

    // Vertical transitions align cleanly to the exact tick center X.
    const trans0 = solved.paths.path_trans_client_0!.points;
    expect(trans0).toHaveLength(2);
    expect(trans0[0]!.x).toBeCloseTo(trans0[1]!.x, 2);

    const tick1 = solved.regions.reg_tick_t1!.bounds;
    const tick1CenterX = tick1.x + tick1.width / 2;
    expect(trans0[0]!.x).toBeCloseTo(tick1CenterX, 2);

    // Tick hairlines emit SVG <line> elements without SEGMENT_ON_BORDER.
    const svg = renderSvg(solved);
    const tickLines = svg.match(/<line[^>]*id="reg_tickline_[^"]*"[^>]*>/g) ?? [];
    expect(tickLines).toHaveLength(CANONICAL.timeSteps.length);

    // Pulse labels fit strictly inside their pulse bar bounds.
    for (const [id, glyph] of Object.entries(solved.glyphs)) {
      if (!id.startsWith("glyph_pulse_")) continue;
      const pulseId = id.replace("glyph_pulse_", "reg_pulse_");
      const pulseBounds = solved.regions[pulseId]!.bounds;
      expect(glyph.bounds.x).toBeGreaterThanOrEqual(pulseBounds.x);
      expect(glyph.bounds.x + glyph.bounds.width).toBeLessThanOrEqual(
        pulseBounds.x + pulseBounds.width
      );
    }

    // Deterministic byte-identical solves.
    expect(solve(graph)).toEqual(solved);
  });

  it("supports blueprint-dark, custom pulseThickness, single-level lifelines, and final-tick message fallback", () => {
    const input: TimingMacroInput = {
      macro: "timing",
      id: "single_level_dark",
      themeId: "blueprint-dark",
      pulseThickness: 32,
      timeSteps: [
        { id: "t0", label: "Start" },
        { id: "t1", label: "Mid" },
        { id: "t2", label: "End" },
      ],
      lifelines: [
        {
          id: "clk",
          label: "Clock",
          levels: ["Active"],
          states: [
            { from: "t0", to: "t1", level: "Active", label: "Phase A" },
            { from: "t1", to: "t2", level: "Active", label: "Phase B" },
          ],
        },
        {
          id: "bus",
          label: "Data Bus",
          levels: ["High", "Low"],
          states: [
            { from: "t0", to: "t1", level: "Low" },
            { from: "t1", to: "t2", level: "High", label: "Transfer" },
          ],
        },
      ],
      messages: [
        {
          fromLifeline: "clk",
          toLifeline: "bus",
          atTime: "t2",
          label: "latch",
        },
      ],
    };

    const graph = compileMacro(input);
    expect(graph.entities.fields.field_timing?.meta).toMatchObject({
      sourceMacro: "timing",
      macroId: "single_level_dark",
    });
    // Same-level consecutive states on `clk` emit no transition path.
    expect(graph.entities.paths.path_trans_clk_0).toBeUndefined();
    expect(graph.entities.paths.path_trans_bus_0).toBeDefined();
    // Auto-generated message ID `m1` resolves final-tick coverage on `[t1, t2]`.
    expect(graph.entities.paths.path_msg_m1).toMatchObject({
      start: { targetIds: ["reg_pulse_clk_1"], port: "bottom", t: 0.95 },
      end: { targetIds: ["reg_pulse_bus_1"], port: "top", t: 0.95 },
    });

    const solved = solve(graph);
    expect(solved.warnings).toEqual([]);
    expect(solved.regions.reg_pulse_clk_0!.bounds.height).toBeCloseTo(32, 2);
  });

  it("rejects malformed inputs with actionable [UDSG TimingMacro] diagnostics", () => {
    const baseSteps = [
      { id: "t0", label: "0ms" },
      { id: "t1", label: "10ms" },
      { id: "t2", label: "20ms" },
    ];
    const baseLifelines = [
      {
        id: "a",
        label: "A",
        levels: ["High", "Low"],
        states: [{ from: "t0", to: "t2", level: "Low" }],
      },
      {
        id: "b",
        label: "B",
        levels: ["High", "Low"],
        states: [{ from: "t0", to: "t2", level: "High" }],
      },
    ];

    expect(() =>
      compileMacro({
        macro: "timing",
        id: "bad id!",
        timeSteps: baseSteps,
        lifelines: baseLifelines,
      })
    ).toThrow(/\[UDSG TimingMacro\] Invalid macro id/);

    expect(() =>
      compileMacro({
        macro: "timing",
        pulseThickness: 0,
        timeSteps: baseSteps,
        lifelines: baseLifelines,
      })
    ).toThrow(/pulseThickness/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: [{ id: "t0", label: "0ms" }],
        lifelines: baseLifelines,
      })
    ).toThrow(/at least 2 timeSteps/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: [
          { id: "t0", label: "0ms" },
          { id: "t0", label: "10ms" },
        ],
        lifelines: baseLifelines,
      })
    ).toThrow(/Duplicate timeStep id/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: [],
      })
    ).toThrow(/at least one lifeline/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: [
          { id: "a", label: "A", levels: ["High"], states: [] },
          { id: "a", label: "B", levels: ["High"], states: [] },
        ],
      })
    ).toThrow(/Duplicate lifeline id/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: [{ id: "a", label: "A", levels: [], states: [] }],
      })
    ).toThrow(/requires at least one level/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: [
          { id: "a", label: "A", levels: ["High", "High"], states: [] },
        ],
      })
    ).toThrow(/duplicate level/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: [
          {
            id: "a",
            label: "A",
            levels: ["High", "Low"],
            states: [{ from: "t2", to: "t0", level: "Low" }],
          },
        ],
      })
    ).toThrow(/from must precede to/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: [
          {
            id: "a",
            label: "A",
            levels: ["High", "Low"],
            states: [
              { from: "t0", to: "t2", level: "Low" },
              { from: "t1", to: "t2", level: "High" },
            ],
          },
        ],
      })
    ).toThrow(/ordered and non-overlapping/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: [
          {
            id: "a",
            label: "A",
            levels: ["High", "Low"],
            states: [{ from: "t0", to: "t2", level: "Unknown" }],
          },
        ],
      })
    ).toThrow(/unknown level/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: baseLifelines,
        messages: [
          { fromLifeline: "a", toLifeline: "a", atTime: "t0" },
        ],
      })
    ).toThrow(/distinct lifeline/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: baseLifelines,
        messages: [
          { fromLifeline: "a", toLifeline: "b", atTime: "t2", toTime: "t0" },
        ],
      })
    ).toThrow(/preceding atTime/);

    expect(() =>
      compileMacro({
        macro: "timing",
        timeSteps: baseSteps,
        lifelines: [
          {
            id: "a",
            label: "A",
            levels: ["High", "Low"],
            states: [{ from: "t1", to: "t2", level: "Low" }],
          },
          baseLifelines[1]!,
        ],
        messages: [
          { id: "m1", fromLifeline: "a", toLifeline: "b", atTime: "t0" },
        ],
      })
    ).toThrow(/no active state covering "t0" on lifeline "a"/);
  });
});
