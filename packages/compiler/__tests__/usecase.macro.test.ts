import { describe, expect, it } from "vitest";
import { isValidSceneGraph, validateSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { boxesOverlap, solveSceneGraph } from "@udsg/solver";
import {
  compileDiagramInput,
  compileMacro,
  validateReferentialIntegrity,
  type UseCaseMacroInput,
  type UseCaseRelationshipKind,
} from "@udsg/compiler";

const DASHED = "{primitives.border.dash.dashed}";

function solve(graph: ReturnType<typeof compileMacro>) {
  const resolver = new DesignTokenResolver(loadThemeDictionary(graph.themeId));
  return solveSceneGraph(graph, resolver);
}

const CANONICAL: UseCaseMacroInput = {
  macro: "usecase",
  themeId: "blueprint-light",
  system: { id: "shop", label: "Online Shopping" },
  direction: "LR",
  actors: [
    { id: "customer", label: "Customer" },
    {
      id: "payment_gateway",
      label: "Payment Gateway",
      side: "right",
      icon: "globe",
    },
  ],
  usecases: [
    { id: "browse", label: "Browse Catalog" },
    { id: "checkout", label: "Checkout" },
    { id: "pay", label: "Pay" },
    { id: "express_checkout", label: "Express Checkout" },
  ],
  relationships: [
    { from: "customer", to: "browse", kind: "association" },
    { from: "customer", to: "checkout", kind: "association" },
    { from: "customer", to: "express_checkout", kind: "association" },
    { from: "checkout", to: "pay", kind: "include" },
    { from: "pay", to: "payment_gateway", kind: "association" },
    { from: "checkout", to: "browse", kind: "extend" },
    { id: "gen", from: "express_checkout", to: "checkout", kind: "generalization", toPort: "top" },
  ],
};

describe("Use Case Macro Compiler (Milestone-19 §1)", () => {
  it("compiles actors, a system boundary, ellipse use cases, and every relationship kind", () => {
    const graph = compileMacro(CANONICAL);

    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // Root Field is a topological graph defaulting to LR (actor-left/system-center/actor-right).
    expect(graph.entities.fields.field_root).toMatchObject({
      kind: "field",
      parentRegionId: null,
      mode: "topological",
      direction: "LR",
      collisionPolicy: "permeable",
      meta: { sourceMacro: "usecase" },
    });

    // Transparent actors: `fill: none` / `stroke: none`, a 28px `person` icon over a name label.
    for (const actorId of ["customer", "payment_gateway"]) {
      const region = graph.entities.regions[`reg_actor_${actorId}`]!;
      expect(region, `reg_actor_${actorId}`).toBeDefined();
      expect(region.tokenOverrides).toMatchObject({ fill: "none", stroke: "none" });
      expect(region.meta).toMatchObject({ sourceMacro: "usecase", role: "actor" });
    }
    expect(graph.entities.glyphs.glyph_icon_customer?.content).toEqual({
      contentType: "vector_icon",
      iconKey: "person",
      aspectRatio: 1,
    });
    expect(graph.entities.glyphs.glyph_icon_customer?.tokenOverrides).toEqual({ size: 28 });
    expect(graph.entities.glyphs.glyph_icon_payment_gateway?.content).toEqual({
      contentType: "vector_icon",
      iconKey: "globe",
      aspectRatio: 1,
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_actor_customer")
    ).toMatchObject({
      type: "contain",
      parentRegionId: "reg_actor_customer",
      childIds: ["glyph_icon_customer", "glyph_actor_customer"],
      layout: "stack_v",
      align: "center",
    });

    // Use cases render as ellipses with a centered label.
    for (const ucId of ["browse", "checkout", "pay", "express_checkout"]) {
      expect(graph.entities.regions[`reg_uc_${ucId}`]?.definition).toEqual({
        mode: "parametric",
        shape: "ellipse",
      });
      expect(graph.entities.glyphs[`glyph_uc_${ucId}`]?.content).toMatchObject({
        contentType: "text",
        align: "center",
      });
    }

    // System boundary: `zone.boundary` free cluster wrapping every use case + a top title.
    expect(graph.entities.regions.reg_system).toMatchObject({
      semanticRole: "zone.boundary",
      meta: { sourceMacro: "usecase", role: "system_boundary", systemId: "shop" },
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_system")
    ).toMatchObject({
      type: "contain",
      parentRegionId: "reg_system",
      childIds: ["reg_uc_browse", "reg_uc_checkout", "reg_uc_pay", "reg_uc_express_checkout"],
      layout: "free",
    });
    expect(graph.entities.glyphs.glyph_system?.content).toMatchObject({
      contentType: "text",
      text: "Online Shopping",
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_anchor_system")
    ).toMatchObject({
      type: "anchor",
      entityId: "glyph_system",
      targetId: "reg_system",
      position: "top",
    });

    // Deterministic output + `compileDiagramInput` passthrough.
    expect(compileMacro(CANONICAL)).toEqual(graph);
    expect(compileDiagramInput(graph)).toEqual(graph);
  });

  it("applies the association/include/extend/generalization presets and defaults", () => {
    const graph = compileMacro(CANONICAL);

    const expected: Record<
      UseCaseRelationshipKind,
      { start: string; end: string; dashed: boolean; label?: string }
    > = {
      association: { start: "none", end: "none", dashed: false },
      include: { start: "none", end: "arrow_open", dashed: true, label: "\u2039include\u203A" },
      extend: { start: "none", end: "arrow_open", dashed: true, label: "\u2039extend\u203A" },
      generalization: { start: "none", end: "triangle_hollow", dashed: false },
    };

    const cases: Array<[string, UseCaseRelationshipKind]> = [
      ["customer_to_browse", "association"],
      ["checkout_to_pay", "include"],
      ["checkout_to_browse", "extend"],
      ["gen", "generalization"],
    ];

    for (const [relId, kind] of cases) {
      const path = graph.entities.paths[`path_${relId}`]!;
      expect(path, kind).toBeDefined();
      expect(path).toMatchObject({
        semanticRole: "connector.sync",
        curveType: "orthogonal",
        startMarker: expected[kind].start,
        endMarker: expected[kind].end,
      });
      if (expected[kind].dashed) {
        expect(path.tokenOverrides?.strokeDash, kind).toBe(DASHED);
      } else {
        expect(path.tokenOverrides?.strokeDash, kind).toBeUndefined();
      }
      const labelGlyph = graph.entities.glyphs[`glyph_rel_${relId}`];
      if (expected[kind].label) {
        expect(labelGlyph?.content).toMatchObject({ text: expected[kind].label });
      } else {
        expect(labelGlyph).toBeUndefined();
      }
    }

    // Explicit labels/markers/curve types override the presets.
    const override = compileMacro({
      macro: "usecase",
      actors: [{ id: "a", label: "A" }],
      usecases: [{ id: "u", label: "U" }],
      relationships: [
        {
          from: "a",
          to: "u",
          kind: "include",
          label: "always",
          curveType: "linear",
          tokenOverrides: { stroke: "{primitives.color.rose.500}" },
        },
      ],
    });
    const overridePath = override.entities.paths.path_a_to_u!;
    expect(overridePath.curveType).toBe("linear");
    expect(overridePath.tokenOverrides).toMatchObject({
      strokeDash: DASHED,
      stroke: "{primitives.color.rose.500}",
    });
    expect(override.entities.glyphs.glyph_rel_a_to_u?.content).toMatchObject({
      text: "always",
    });
  });

  it("orients associations by actor side so right-side actors rank to the right", () => {
    const graph = compileMacro(CANONICAL);

    // Left actor leads: `actor -> usecase`.
    expect(graph.entities.paths.path_customer_to_browse).toMatchObject({
      start: { targetIds: ["reg_actor_customer"] },
      end: { targetIds: ["reg_uc_browse"] },
    });
    // Right actor trails: `usecase -> actor`, even though declared `pay -> payment_gateway`.
    expect(graph.entities.paths.path_pay_to_payment_gateway).toMatchObject({
      start: { targetIds: ["reg_uc_pay"] },
      end: { targetIds: ["reg_actor_payment_gateway"] },
    });

    // A right-side actor declared `from: actor` is still flipped to trail the use case.
    const flipped = compileMacro({
      macro: "usecase",
      actors: [{ id: "auditor", label: "Auditor", side: "right" }],
      usecases: [{ id: "review", label: "Review" }],
      relationships: [{ from: "auditor", to: "review", kind: "association" }],
    });
    expect(flipped.entities.paths.path_auditor_to_review).toMatchObject({
      start: { targetIds: ["reg_uc_review"] },
      end: { targetIds: ["reg_actor_auditor"] },
    });

    // Directed kinds never reorient.
    expect(graph.entities.paths.path_checkout_to_pay).toMatchObject({
      start: { targetIds: ["reg_uc_checkout"] },
      end: { targetIds: ["reg_uc_pay"] },
    });
  });

  it("solves warning-free with non-overlapping top-level regions and connected actor↔usecase edges", () => {
    const graph = compileMacro(CANONICAL);
    const solved = solve(graph);

    expect(solved.warnings).toEqual([]);
    expect(solved.canvasBounds.width).toBeGreaterThan(0);
    expect(solved.canvasBounds.height).toBeGreaterThan(0);

    // The system boundary encloses every use case.
    const sys = solved.regions.reg_system!.bounds;
    for (const ucId of ["browse", "checkout", "pay", "express_checkout"]) {
      const uc = solved.regions[`reg_uc_${ucId}`]!.bounds;
      expect(uc.x).toBeGreaterThanOrEqual(sys.x - 0.01);
      expect(uc.y).toBeGreaterThanOrEqual(sys.y - 0.01);
      expect(uc.x + uc.width).toBeLessThanOrEqual(sys.x + sys.width + 0.01);
      expect(uc.y + uc.height).toBeLessThanOrEqual(sys.y + sys.height + 0.01);
    }

    // Top-level siblings (actors + system boundary) never overlap.
    const topLevel = ["reg_actor_customer", "reg_actor_payment_gateway", "reg_system"];
    for (let i = 0; i < topLevel.length; i += 1) {
      for (let j = i + 1; j < topLevel.length; j += 1) {
        const a = solved.regions[topLevel[i]!]!.bounds;
        const b = solved.regions[topLevel[j]!]!.bounds;
        expect(boxesOverlap(a, b), `${topLevel[i]} vs ${topLevel[j]}`).toBe(false);
      }
    }

    // Use cases inside the boundary never overlap each other.
    const usecaseBoxes = ["browse", "checkout", "pay", "express_checkout"].map(
      (id) => solved.regions[`reg_uc_${id}`]!.bounds
    );
    for (let i = 0; i < usecaseBoxes.length; i += 1) {
      for (let j = i + 1; j < usecaseBoxes.length; j += 1) {
        expect(boxesOverlap(usecaseBoxes[i]!, usecaseBoxes[j]!)).toBe(false);
      }
    }

    // Left actor sits left of the boundary; right actor sits right of it.
    const customer = solved.regions.reg_actor_customer!.bounds;
    const gateway = solved.regions.reg_actor_payment_gateway!.bounds;
    expect(customer.x + customer.width).toBeLessThanOrEqual(sys.x + 0.01);
    expect(gateway.x).toBeGreaterThanOrEqual(sys.x + sys.width - 0.01);

    // Every routed path has a finite, non-degenerate trajectory.
    for (const pathId of Object.keys(solved.paths).sort()) {
      const points = solved.paths[pathId]!.points;
      expect(points.length, pathId).toBeGreaterThanOrEqual(2);
      for (const p of points) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.y)).toBe(true);
      }
    }
  });

  it("compiles without a system boundary (use cases at the root field)", () => {
    const graph = compileMacro({
      macro: "usecase",
      actors: [{ id: "user", label: "User" }],
      usecases: [
        { id: "login", label: "Log In" },
        { id: "logout", label: "Log Out" },
      ],
      relationships: [
        { from: "user", to: "login", kind: "association" },
        { from: "user", to: "logout", kind: "association" },
      ],
    });

    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(graph.entities.regions.reg_system).toBeUndefined();
    expect(graph.entities.glyphs.glyph_system).toBeUndefined();
    expect(graph.entities.regions.reg_uc_login?.definition).toEqual({
      mode: "parametric",
      shape: "ellipse",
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

  it("rejects malformed use case macro inputs with [UDSG UseCaseMacro] diagnostics", () => {
    // Empty diagram.
    expect(() =>
      compileMacro({ macro: "usecase", actors: [], usecases: [] })
    ).toThrow(/requires at least one actor or use case/);

    // A system boundary with no use cases is degenerate.
    expect(() =>
      compileMacro({
        macro: "usecase",
        system: "Boundary",
        actors: [{ id: "a", label: "A" }],
        usecases: [],
      })
    ).toThrow(/requires at least one use case/);

    // Invalid direction / side.
    expect(() =>
      compileMacro({
        macro: "usecase",
        direction: "XX" as never,
        actors: [{ id: "a", label: "A" }],
        usecases: [{ id: "u", label: "U" }],
      })
    ).toThrow(/Invalid direction/);

    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [{ id: "a", label: "A", side: "up" as never }],
        usecases: [{ id: "u", label: "U" }],
      })
    ).toThrow(/invalid side/);

    // Invalid / duplicate ids (including cross-collection collisions).
    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [{ id: "bad id!", label: "A" }],
        usecases: [],
      })
    ).toThrow(/Invalid actor id/);

    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [
          { id: "a", label: "A" },
          { id: "a", label: "A2" },
        ],
        usecases: [],
      })
    ).toThrow(/Duplicate actor id/);

    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [],
        usecases: [
          { id: "u", label: "U" },
          { id: "u", label: "U2" },
        ],
      })
    ).toThrow(/Duplicate use case id/);

    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [{ id: "shared", label: "A" }],
        usecases: [{ id: "shared", label: "U" }],
      })
    ).toThrow(/collides with/);

    // Unknown relationship endpoints + invalid kind.
    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [{ id: "a", label: "A" }],
        usecases: [{ id: "u", label: "U" }],
        relationships: [{ from: "a", to: "missing", kind: "association" }],
      })
    ).toThrow(/unknown target/);

    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [{ id: "a", label: "A" }],
        usecases: [{ id: "u", label: "U" }],
        relationships: [{ from: "a", to: "u", kind: "bogus" as never }],
      })
    ).toThrow(/invalid kind/);

    // Duplicate relationship ids.
    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [{ id: "a", label: "A" }],
        usecases: [{ id: "u", label: "U" }],
        relationships: [
          { id: "rel", from: "a", to: "u", kind: "association" },
          { id: "rel", from: "u", to: "a", kind: "association" },
        ],
      })
    ).toThrow(/Duplicate relationship id/);

    // Unknown actor icon.
    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [{ id: "a", label: "A", icon: "not-a-real-icon" }],
        usecases: [{ id: "u", label: "U" }],
      })
    ).toThrow(/unknown icon/);

    expect(() =>
      compileMacro({
        macro: "usecase",
        actors: [{ id: "a", label: "A", icon: "" }],
        usecases: [{ id: "u", label: "U" }],
      })
    ).toThrow(/icon must be a non-empty string/);
  });
});
