import { describe, expect, it } from "vitest";
import { isValidSceneGraph, validateSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { boxesOverlap, solveSceneGraph } from "@udsg/solver";
import {
  compileDiagramInput,
  compileMacro,
  validateReferentialIntegrity,
  type StateMacroInput,
} from "@udsg/compiler";

function solve(graph: ReturnType<typeof compileMacro>) {
  const resolver = new DesignTokenResolver(loadThemeDictionary(graph.themeId));
  return solveSceneGraph(graph, resolver);
}

const centerX = (b: { x: number; width: number }): number => b.x + b.width / 2;
const centerY = (b: { y: number; height: number }): number => b.y + b.height / 2;

/** Every state kind plus actions, history/deep-history, and a composite. */
const CANONICAL: StateMacroInput = {
  macro: "state",
  themeId: "blueprint-light",
  direction: "TB",
  nodes: [
    { id: "start", kind: "initial" },
    {
      id: "idle",
      kind: "state",
      label: "Idle",
      entry: "initialize",
      exit: "teardown",
      do: ["poll", "ping"],
    },
    { id: "check", kind: "choice" },
    { id: "resume", kind: "history" },
    { id: "resume_deep", kind: "history", deep: true },
    {
      id: "processing",
      kind: "composite",
      label: "Processing",
      entry: "acquire lock",
      children: [
        { id: "validate", kind: "state", label: "Validate" },
        { id: "commit", kind: "state", label: "Commit", do: "write" },
      ],
    },
    { id: "done", kind: "final" },
  ],
  transitions: [
    { from: "start", to: "idle" },
    { from: "idle", to: "check", label: "ready" },
    { from: "check", to: "processing", label: "[valid]", fromPort: "bottom" },
    { from: "check", to: "resume", label: "[resume]", fromPort: "right" },
    { from: "processing", to: "done" },
    { from: "validate", to: "commit" },
    { from: "commit", to: "validate", label: "retry" },
    { from: "idle", to: "idle", label: "timeout" },
  ],
};

describe("State Macro Compiler (Milestone-19 §3)", () => {
  it("compiles every state kind into atomic primitives", () => {
    const graph = compileMacro(CANONICAL);

    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // Root field: topological, default `TB`.
    expect(graph.entities.fields.field_root).toMatchObject({
      kind: "field",
      parentRegionId: null,
      mode: "topological",
      direction: "TB",
      collisionPolicy: "permeable",
      meta: { sourceMacro: "state" },
    });

    // `initial` — a compact ink-filled 1:1 circle.
    expect(graph.entities.regions.reg_init_start).toMatchObject({
      definition: { mode: "parametric", shape: "circle", width: 20, height: 20 },
      tokenOverrides: {
        fill: "{primitives.color.neutral.900}",
        stroke: "{primitives.color.neutral.900}",
      },
      meta: { sourceMacro: "state", kind: "initial", nodeId: "start" },
    });

    // `final` — a compact stop ring hosting a centered ink `dot` icon Glyph.
    expect(graph.entities.regions.reg_final_done).toMatchObject({
      definition: { mode: "parametric", shape: "circle", width: 22, height: 22 },
      meta: { sourceMacro: "state", kind: "final", nodeId: "done" },
    });
    expect(graph.entities.glyphs.glyph_final_dot_done).toMatchObject({
      content: { contentType: "vector_icon", iconKey: "dot", aspectRatio: 1 },
      tokenOverrides: {
        size: 12,
        fill: "{primitives.color.neutral.900}",
        stroke: "{primitives.color.neutral.900}",
      },
      meta: { sourceMacro: "state", role: "final_dot", nodeId: "done" },
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_anchor_done")
    ).toMatchObject({
      type: "anchor",
      entityId: "glyph_final_dot_done",
      targetId: "reg_final_done",
      position: "center",
    });
    expect(graph.entities.regions.reg_final_inner_done).toBeUndefined();

    // `choice` (unlabeled) — a 1:1 40x40 diamond with no label glyph.
    expect(graph.entities.regions.reg_choice_check?.definition).toEqual({
      mode: "parametric",
      shape: "diamond",
      width: 40,
      height: 40,
    });
    expect(graph.entities.glyphs.glyph_choice_check).toBeUndefined();

    // `history` — a compact circle holding an `H` / `H*` glyph.
    expect(graph.entities.regions.reg_hist_resume?.definition).toEqual({
      mode: "parametric",
      shape: "circle",
    });
    expect(graph.entities.glyphs.glyph_hist_resume?.content).toMatchObject({
      contentType: "text",
      text: "H",
      align: "center",
    });
    expect(graph.entities.glyphs.glyph_hist_resume?.semanticRole).toBe(
      "glyph.label.edge"
    );
    expect(graph.entities.glyphs.glyph_hist_resume_deep?.content).toMatchObject({
      text: "H*",
    });
    expect(graph.entities.regions.reg_hist_resume_deep?.meta).toMatchObject({
      deep: true,
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_resume")
    ).toMatchObject({
      type: "contain",
      parentRegionId: "reg_hist_resume",
      childIds: ["glyph_hist_resume"],
      layout: "stack_v",
      paddingToken: "space.xs",
    });

    // `state` — rounded rect with a SINGLE `stack_v` contain (name + actions).
    expect(graph.entities.regions.reg_state_idle).toMatchObject({
      definition: { mode: "parametric", shape: "rectangle" },
      tokenOverrides: { cornerRadius: "{primitives.radius.lg}" },
      meta: { sourceMacro: "state", kind: "state", nodeId: "idle" },
    });
    const idleContain = graph.operators.constraints.find(
      (c) => c.id === "cst_contain_idle"
    );
    expect(idleContain).toMatchObject({
      type: "contain",
      parentRegionId: "reg_state_idle",
      childIds: ["glyph_state_idle", "glyph_actions_idle"],
      layout: "stack_v",
      align: "center",
      paddingToken: "space.md",
      gapToken: "space.xs",
    });
    // No flush square compartment band inside the rounded frame (M18 pattern avoided).
    expect(
      Object.keys(graph.entities.regions).some((id) => id.startsWith("reg_comp_"))
    ).toBe(false);
    expect(graph.entities.glyphs.glyph_state_idle?.content).toMatchObject({
      contentType: "text",
      text: "Idle",
      align: "center",
    });
    expect(graph.entities.glyphs.glyph_actions_idle).toMatchObject({
      semanticRole: "entity.secondary",
      content: {
        contentType: "text",
        text: "entry / initialize\nexit / teardown\ndo / poll\ndo / ping",
        align: "left",
      },
    });

    // `composite` — `zone.boundary` + header `stack_v` + a nested `permeable`
    // `topological` child `Field` (`parentRegionId`) hosting the children.
    expect(graph.entities.regions.reg_state_processing).toMatchObject({
      semanticRole: "zone.boundary",
      definition: { mode: "parametric", shape: "rectangle" },
      meta: { sourceMacro: "state", kind: "composite", role: "composite_state" },
    });
    expect(graph.entities.fields.field_state_processing).toMatchObject({
      kind: "field",
      parentRegionId: "reg_state_processing",
      mode: "topological",
      direction: "TB",
      collisionPolicy: "permeable",
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_processing")
    ).toMatchObject({
      type: "contain",
      parentRegionId: "reg_state_processing",
      childIds: ["glyph_state_processing", "glyph_actions_processing"],
      layout: "stack_v",
    });
    expect(graph.entities.regions.reg_state_validate?.fieldId).toBe(
      "field_state_processing"
    );
    expect(graph.entities.regions.reg_state_commit?.fieldId).toBe(
      "field_state_processing"
    );

    // Deterministic output + `compileDiagramInput` passthrough.
    expect(compileMacro(CANONICAL)).toEqual(graph);
    expect(compileDiagramInput(graph)).toEqual(graph);
  });

  it("emits orthogonal `arrow_filled` transitions with right-face self-loops", () => {
    const graph = compileMacro(CANONICAL);

    const ready = graph.entities.paths.path_idle_to_check!;
    expect(ready).toMatchObject({
      semanticRole: "connector.sync",
      curveType: "orthogonal",
      startMarker: "none",
      endMarker: "arrow_filled",
      start: { targetIds: ["reg_state_idle"] },
      end: { targetIds: ["reg_choice_check"] },
      meta: { sourceMacro: "state", from: "idle", to: "check" },
    });
    expect(graph.entities.glyphs.glyph_edge_idle_to_check?.content).toMatchObject({
      text: "ready",
    });
    expect(
      graph.operators.constraints.find(
        (c) => c.id === "cst_anchor_edge_idle_to_check"
      )
    ).toMatchObject({
      type: "anchor",
      entityId: "glyph_edge_idle_to_check",
      targetId: "path_idle_to_check",
      position: 0.5,
    });

    // Self-transition defaults both ports to `"right"`.
    const selfLoop = graph.entities.paths.path_idle_to_idle!;
    expect(selfLoop.start.port).toBe("right");
    expect(selfLoop.end.port).toBe("right");
    expect(selfLoop.meta).toMatchObject({ selfTransition: true });
  });

  it("resolves cross-hierarchy transition `fieldId` to the lowest common ancestor field", () => {
    const graph = compileMacro({
      macro: "state",
      nodes: [
        { id: "boot", kind: "state", label: "Boot" },
        {
          id: "network",
          kind: "composite",
          label: "Network",
          children: [
            { id: "connecting", kind: "state", label: "Connecting" },
            { id: "online", kind: "state", label: "Online" },
          ],
        },
        { id: "stop", kind: "final" },
      ],
      transitions: [
        { from: "boot", to: "connecting" },
        { from: "connecting", to: "online", label: "ok" },
        { from: "online", to: "stop" },
      ],
    });

    // Root ↔ nested-child transitions live in the root field (LCA).
    expect(graph.entities.paths.path_boot_to_connecting!.fieldId).toBe("field_root");
    expect(graph.entities.paths.path_online_to_stop!.fieldId).toBe("field_root");
    // Same-composite transitions live in the nested field.
    expect(graph.entities.paths.path_connecting_to_online!.fieldId).toBe(
      "field_state_network"
    );
    expect(graph.entities.glyphs.glyph_edge_connecting_to_online?.fieldId).toBe(
      "field_state_network"
    );

    expect(solve(graph).warnings).toEqual([]);
  });

  it("solves warning-free with composite header clearance and nested children inside", () => {
    const graph = compileMacro(CANONICAL);
    const solved = solve(graph);

    expect(solved.warnings).toEqual([]);
    expect(solved.canvasBounds.width).toBeGreaterThan(0);
    expect(solved.canvasBounds.height).toBeGreaterThan(0);

    // Top-level peer nodes never overlap (bars/derived excluded — none here).
    const topLevel = [
      "reg_state_idle",
      "reg_choice_check",
      "reg_final_done",
      "reg_state_processing",
    ];
    for (let i = 0; i < topLevel.length; i += 1) {
      for (let j = i + 1; j < topLevel.length; j += 1) {
        const a = solved.regions[topLevel[i]!]!.bounds;
        const b = solved.regions[topLevel[j]!]!.bounds;
        expect(boxesOverlap(a, b), `${topLevel[i]} vs ${topLevel[j]}`).toBe(false);
      }
    }

    // Composite region encloses both nested children.
    const composite = solved.regions.reg_state_processing!.bounds;
    for (const childId of ["reg_state_validate", "reg_state_commit"]) {
      const c = solved.regions[childId]!.bounds;
      expect(c.x, childId).toBeGreaterThanOrEqual(composite.x);
      expect(c.y, childId).toBeGreaterThanOrEqual(composite.y);
      expect(c.x + c.width, childId).toBeLessThanOrEqual(
        composite.x + composite.width
      );
      expect(c.y + c.height, childId).toBeLessThanOrEqual(
        composite.y + composite.height
      );
    }

    // The composite header sits above the nested child states.
    const header = solved.glyphs.glyph_state_processing!.bounds;
    expect(centerY(header)).toBeLessThan(
      centerY(solved.regions.reg_state_validate!.bounds)
    );

    // `final` dot is centered inside the ring; `initial`/`history` stay compact.
    const ring = solved.regions.reg_final_done!.bounds;
    const dot = solved.glyphs.glyph_final_dot_done!.bounds;
    expect(centerX(dot)).toBeCloseTo(centerX(ring), 1);
    expect(centerY(dot)).toBeCloseTo(centerY(ring), 1);

    const hist = solved.regions.reg_hist_resume!.bounds;
    expect(hist.width).toBeLessThan(48);
    expect(hist.height).toBeLessThan(48);
    expect(hist.width).toBeCloseTo(hist.height, 1);

    // Self-loop MCP telemetry matches the rendered right-face loop.
    expect(solved.paths.path_idle_to_idle!.startPort).toBe("right");
    expect(solved.paths.path_idle_to_idle!.endPort).toBe("right");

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

  it("renders vertical (LR) composites without warnings", () => {
    const graph = compileMacro({
      macro: "state",
      direction: "LR",
      nodes: [
        { id: "start", kind: "initial" },
        { id: "boot", kind: "state", label: "Boot" },
        {
          id: "network",
          kind: "composite",
          label: "Network",
          children: [
            { id: "connecting", kind: "state", label: "Connecting" },
            { id: "online", kind: "state", label: "Online" },
          ],
        },
        { id: "stop", kind: "final" },
      ],
      transitions: [
        { from: "start", to: "boot" },
        { from: "boot", to: "connecting", label: "dial" },
        { from: "connecting", to: "online", label: "ok" },
        { from: "online", to: "stop", label: "shutdown" },
        { from: "online", to: "connecting", label: "drop" },
      ],
    });

    expect(graph.entities.fields.field_root.direction).toBe("LR");
    expect(graph.entities.fields.field_state_network.direction).toBe("LR");
    expect(solve(graph).warnings).toEqual([]);
  });

  it("is byte-deterministic across repeated compilations", () => {
    const first = compileMacro(CANONICAL);
    const second = compileMacro(CANONICAL);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first).toEqual(second);
    expect(isValidSceneGraph(first)).toBe(true);
  });

  it("rejects malformed state macro inputs with [UDSG StateMacro] diagnostics", () => {
    // Empty diagram.
    expect(() => compileMacro({ macro: "state", nodes: [] })).toThrow(
      /requires at least one node/
    );

    // Invalid kind / direction.
    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [{ id: "x", kind: "bogus" as never }],
      })
    ).toThrow(/invalid kind/);

    expect(() =>
      compileMacro({
        macro: "state",
        direction: "XX" as never,
        nodes: [{ id: "a", kind: "state", label: "A" }],
      })
    ).toThrow(/Invalid direction/);

    // Invalid / duplicate node ids.
    expect(() =>
      compileMacro({ macro: "state", nodes: [{ id: "bad id!", kind: "initial" }] })
    ).toThrow(/Invalid node id/);

    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [
          { id: "a", kind: "initial" },
          { id: "a", kind: "final" },
        ],
      })
    ).toThrow(/Duplicate node id/);

    // Duplicate id across root + composite children (globally unique).
    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [
          { id: "a", kind: "state", label: "A" },
          {
            id: "c",
            kind: "composite",
            label: "C",
            children: [{ id: "a", kind: "state", label: "A2" }],
          },
        ],
      })
    ).toThrow(/Duplicate node id/);

    // Unknown transition endpoints + duplicate transition ids.
    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [
          { id: "a", kind: "initial" },
          { id: "b", kind: "final" },
        ],
        transitions: [{ from: "a", to: "missing" }],
      })
    ).toThrow(/unknown target/);

    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [
          { id: "a", kind: "initial" },
          { id: "b", kind: "final" },
          { id: "c", kind: "final" },
        ],
        transitions: [
          { id: "t", from: "a", to: "b" },
          { id: "t", from: "b", to: "c" },
        ],
      })
    ).toThrow(/Duplicate transition id/);

    // `transitions` must be an array.
    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [{ id: "a", kind: "initial" }],
        transitions: {} as never,
      })
    ).toThrow(/"transitions" must be an array/);

    // `deep` only on `history`.
    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [{ id: "a", kind: "state", label: "A", deep: true }],
      })
    ).toThrow(/is not "history"/);

    // `children` only on `composite`.
    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [
          {
            id: "a",
            kind: "state",
            label: "A",
            children: [{ id: "b", kind: "initial" }],
          },
        ],
      })
    ).toThrow(/cannot declare "children"/);

    // entry/exit/do only on `state` / `composite`.
    expect(() =>
      compileMacro({
        macro: "state",
        nodes: [{ id: "a", kind: "initial", entry: "x" }],
      })
    ).toThrow(/cannot declare entry\/exit\/do/);
  });
});
