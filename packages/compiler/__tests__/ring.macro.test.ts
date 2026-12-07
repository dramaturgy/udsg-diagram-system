import { describe, expect, it } from "vitest";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import {
  compileMacro,
  isMacroInput,
  type RingMacroInput,
} from "@udsg/compiler";
import { solveSceneGraph } from "@udsg/solver";

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

const ring: RingMacroInput = {
  macro: "ring",
  themeId: "blueprint-light",
  startAngleDeg: -90,
  nodes: [
    { id: "execute", label: "Execute Task", badge: "1", semanticRole: "entity.accent", icon: "activity", maxLabelWidth: 130, edgeLabel: "run traces + eval" },
    { id: "collect", label: "Collect Traces", badge: "2" },
    { id: "analyze", label: "Analyze Failures", badge: "3" },
    { id: "propose", label: "Propose Patch", badge: "4" },
    { id: "validate", label: "Validate on Golden Dataset", badge: "5", semanticRole: "entity.status.success" },
  ],
  satellites: [
    {
      id: "guardrail",
      label: "Human-in-the-Loop Guardrail",
      semanticRole: "entity.status.warning",
      attachedTo: [{ node: "execute" }, { node: "validate" }],
      angleDeg: -90,
      ringRadius: 320,
      maxLabelWidth: 160,
    },
  ],
};

describe("Ring Macro — Universal Polar Cycle Composer (Milestone-14 §4)", () => {
  it("is recognized as a macro input", () => {
    expect(isMacroInput({ macro: "ring", nodes: [] })).toBe(true);
    expect(isMacroInput({ macro: "unknown" })).toBe(false);
  });

  it("compiles equidistant stage cards with co-circular perimeter-clipped arcs and satellites", () => {
    const graph = compileMacro(ring);

    // No radial alignment (AlignConstraint supports only x/y axes; radial placement uses tracks).
    const constraints = graph.operators.constraints as Array<{ type: string; axis?: string }>;
    expect(constraints.some((c) => c.type === "align")).toBe(false);
    expect(
      constraints.some(
        (c) => (c.type === "align" || c.type === "distribute") && c.axis === "radial"
      )
    ).toBe(false);

    const field = graph.entities.fields.field_ring!;
    expect(field.mode).toBe("polar");
    expect(field.polarConfig).toEqual({
      startAngleDeg: -90,
      endAngleDeg: 270,
      innerRadiusRatio: 0,
    });
    expect(field.tracks?.some((t) => t.id === "rad_ring")).toBe(true);
    expect(field.tracks?.some((t) => t.id === "rad_satellite")).toBe(true);

    // Iteration-2: the primary ring defaults to `equal-gap` angular spacing.
    const ringDist = graph.operators.constraints.find(
      (c) => c.id === "cst_distribute_ring"
    );
    expect(ringDist?.type).toBe("distribute");
    expect((ringDist as { spacingMode?: string } | undefined)?.spacingMode).toBe(
      "equal-gap"
    );

    const solver = createResolver();
    const solved = solveSceneGraph(graph, solver);
    const origin = solved.fields.field_ring!.polarOrigin!;

    // Equidistant node centers on the shared ring.
    const radii = ring.nodes.map((n) => {
      const b = solved.regions[`reg_node_${n.id}`]!.bounds;
      return Math.hypot(b.x + b.width / 2 - origin.x, b.y + b.height / 2 - origin.y);
    });
    const R = radii[0]!;
    for (const r of radii) {
      expect(r).toBeCloseTo(R, 1);
    }

    // Co-circular ring connectors (one per stage, cycling back to the first).
    for (const n of ring.nodes) {
      const to = ring.nodes[(ring.nodes.indexOf(n) + 1) % ring.nodes.length]!;
      const sp = solved.paths[`path_${n.id}_to_${to.id}`]!;
      expect(sp.curveGeometry.kind).toBe("arc");
      if (sp.curveGeometry.kind === "arc") {
        expect(sp.curveGeometry.center?.x).toBeCloseTo(origin.x, 1);
        expect(sp.curveGeometry.center?.y).toBeCloseTo(origin.y, 1);
        expect(sp.curveGeometry.radius).toBeCloseTo(R, 1);
      }
      for (const q of sp.points) {
        expect(Math.abs(Math.hypot(q.x - origin.x, q.y - origin.y) - R)).toBeLessThanOrEqual(0.5);
      }
    }

    // Circular badges (strict 1:1 aspect ratio).
    for (const n of ring.nodes) {
      const badge = solved.regions[`reg_badge_${n.id}`]!.bounds;
      expect(badge.width).toBe(badge.height);
    }

    // Satellite attachments produce async arcs from the satellite to each target node.
    const satPaths = Object.values(solved.paths).filter(
      (p) => p.resolvedStartTargetId === "reg_sat_guardrail"
    );
    expect(satPaths).toHaveLength(2);
    const satTargets = satPaths.map((p) => p.resolvedEndTargetId).sort();
    expect(satTargets).toEqual(["reg_node_execute", "reg_node_validate"]);

    expect(solved.warnings).toEqual([]);
  });

  it("is fully deterministic across repeated solves", () => {
    const graph = compileMacro(ring);
    const first = solveSceneGraph(graph, createResolver());
    const second = solveSceneGraph(graph, createResolver());
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });

  it("rejects duplicate ids and unknown attachment targets", () => {
    expect(() =>
      compileMacro({
        macro: "ring",
        nodes: [
          { id: "a", label: "A" },
          { id: "a", label: "B" },
        ],
      })
    ).toThrow(/Duplicate node id/);

    expect(() =>
      compileMacro({
        macro: "ring",
        nodes: [{ id: "a", label: "A" }],
        satellites: [{ id: "sat", label: "S", attachedTo: ["missing"] }],
      })
    ).toThrow(/unknown node/);
  });

  it("honors an explicit ringRadius", () => {
    const graph = compileMacro({ ...ring, ringRadius: 260 });
    const solved = solveSceneGraph(graph, createResolver());
    const origin = solved.fields.field_ring!.polarOrigin!;
    const b = solved.regions.reg_node_execute!.bounds;
    const r = Math.hypot(b.x + b.width / 2 - origin.x, b.y + b.height / 2 - origin.y);
    expect(r).toBeCloseTo(260, 1);
  });
});

describe("Ring Macro — Standard Satellite Callouts (Iteration-3)", () => {
  it("defaults satellite connectors to orthogonal with solver-resolved facing ports", () => {
    const graph = compileMacro(ring);
    const satPaths = Object.values(graph.entities.paths).filter(
      (p) => p.meta?.role === "satellite"
    );
    expect(satPaths).toHaveLength(2);
    for (const p of satPaths) {
      expect(p.curveType).toBe("orthogonal");
      expect(p.start.port).toBeUndefined();
      expect(p.end.port).toBeUndefined();
    }

    const solved = solveSceneGraph(graph, createResolver());
    expect(solved.warnings).toEqual([]);
    for (const id of ["path_guardrail_to_execute", "path_guardrail_to_validate"]) {
      expect(solved.paths[id]!.startPort).toBe("bottom");
      expect(solved.paths[id]!.endPort).toBe("top");
    }

    const rerun = solveSceneGraph(graph, createResolver());
    expect(JSON.stringify(rerun)).toBe(JSON.stringify(solved));
  });

  it("orders shared guardrail.bottom slots by target x (Validate left, Execute right) without crossing", () => {
    const graph = compileMacro(ring);
    const solved = solveSceneGraph(graph, createResolver());
    const left = solved.paths.path_guardrail_to_validate!.points[0]!;
    const right = solved.paths.path_guardrail_to_execute!.points[0]!;
    expect(left.x).toBeLessThan(right.x);
    expect(solved.warnings.filter((w) => w.code === "PATH_CROSSING")).toEqual([]);
  });

  it("resolves satellite curveType and ports by precedence attachment > satellite > macro", () => {
    const graph = compileMacro({
      ...ring,
      satelliteCurveType: "linear",
      satelliteStartPort: "left",
      satelliteEndPort: "right",
      satellites: [
        {
          ...ring.satellites![0]!,
          curveType: "orthogonal",
          startPort: "top",
          endPort: "bottom",
          attachedTo: [
            { node: "execute", startPort: "right", endPort: "left" },
            { node: "validate" },
          ],
        },
      ],
    });

    // Attachment-level overrides win over satellite + macro defaults.
    const exec = graph.entities.paths.path_guardrail_to_execute!;
    expect(exec.curveType).toBe("orthogonal");
    expect(exec.start.port).toBe("right");
    expect(exec.end.port).toBe("left");

    // Satellite-level overrides win over the macro default.
    const validate = graph.entities.paths.path_guardrail_to_validate!;
    expect(validate.curveType).toBe("orthogonal");
    expect(validate.start.port).toBe("top");
    expect(validate.end.port).toBe("bottom");
  });

  it("still supports satelliteCurveType: 'arc' (polar outward ports), warning-free and deterministic", () => {
    const graph = compileMacro({ ...ring, satelliteCurveType: "arc" });
    const satPaths = Object.values(graph.entities.paths).filter(
      (p) => p.meta?.role === "satellite"
    );
    expect(satPaths).toHaveLength(2);
    for (const p of satPaths) {
      expect(p.curveType).toBe("arc");
      expect(p.start.port).toBeDefined();
      expect(p.end.port).toBeDefined();
    }

    const solved = solveSceneGraph(graph, createResolver());
    expect(solved.warnings).toEqual([]);
    const rerun = solveSceneGraph(graph, createResolver());
    expect(JSON.stringify(rerun)).toBe(JSON.stringify(solved));
  });
});
