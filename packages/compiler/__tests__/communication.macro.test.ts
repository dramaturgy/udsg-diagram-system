import { describe, expect, it } from "vitest";
import { isValidSceneGraph, validateSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";
import {
  compileDiagramInput,
  compileMacro,
  validateReferentialIntegrity,
  type CommunicationMacroInput,
} from "@udsg/compiler";

const DASHED = "{primitives.border.dash.dashed}";

function solve(graph: ReturnType<typeof compileMacro>) {
  const resolver = new DesignTokenResolver(loadThemeDictionary(graph.themeId));
  return solveSceneGraph(graph, resolver);
}

const CANONICAL: CommunicationMacroInput = {
  macro: "communication",
  themeId: "blueprint-light",
  direction: "LR",
  participants: [
    { id: "user", label: ":User", kind: "actor" },
    {
      id: "gateway",
      label: "gw: ApiGateway",
      kind: "object",
      stereotype: "boundary",
      icon: "globe",
    },
    {
      id: "auth",
      label: "auth: AuthService",
      kind: "rect",
      semanticRole: "entity.accent",
    },
    {
      id: "audit",
      label: "audit: AuditLog",
      underline: false,
    },
  ],
  messages: [
    { from: "user", to: "gateway", label: "login(creds)", seq: "1" },
    { from: "gateway", to: "auth", label: "verifyToken()", seq: "1.1" },
    {
      from: "auth",
      to: "auth",
      label: "checkCache()",
      seq: "1.1.1",
      guard: "cacheEnabled",
    },
    {
      from: "auth",
      to: "auth",
      label: "decodeJwt()",
      seq: "1.1.2",
    },
    {
      from: "auth",
      to: "gateway",
      label: "Claims",
      seq: "1.2",
      kind: "reply",
    },
    {
      from: "gateway",
      to: "audit",
      label: "recordLogin()",
      seq: "1.3",
      kind: "async",
    },
    {
      from: "gateway",
      to: "user",
      label: "200 OK",
      seq: "2",
      kind: "reply",
    },
  ],
};

describe("Communication Macro Compiler (Milestone-20 §1)", () => {
  it("compiles actors, object rectangles (underline + stereotype + icon header row), and grouped links", () => {
    const graph = compileMacro(CANONICAL);

    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(isValidSceneGraph(graph)).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({
      valid: true,
      issues: [],
    });

    // Root topological field defaulting to LR.
    expect(graph.entities.fields.field_root).toMatchObject({
      kind: "field",
      parentRegionId: null,
      mode: "topological",
      direction: "LR",
      collisionPolicy: "permeable",
      meta: { sourceMacro: "communication" },
    });

    // Actor: transparent fill/stroke, 28px person icon, underline false by default.
    expect(graph.entities.regions.reg_obj_user).toMatchObject({
      tokenOverrides: { fill: "none", stroke: "none" },
      meta: { sourceMacro: "communication", role: "participant", kind: "actor" },
    });
    expect(graph.entities.glyphs.glyph_icon_user?.content).toEqual({
      contentType: "vector_icon",
      iconKey: "person",
      aspectRatio: 1,
    });
    expect(graph.entities.glyphs.glyph_icon_user?.tokenOverrides).toEqual({
      size: 28,
    });
    expect(graph.entities.glyphs.glyph_obj_user?.content).toMatchObject({
      contentType: "text",
      text: ":User",
      decoration: "none",
    });

    // Object with both stereotype + icon: sharp corners, `‹boundary›`, `stack_h` header row, underline true.
    expect(graph.entities.regions.reg_obj_gateway?.tokenOverrides).toMatchObject({
      cornerRadius: "{primitives.radius.none}",
    });
    expect(graph.entities.glyphs.glyph_stereo_gateway?.content).toMatchObject({
      text: "\u2039boundary\u203A",
    });
    expect(graph.entities.regions.reg_header_row_gateway?.tokenOverrides).toMatchObject({
      fill: "none",
      strokeWidth: "{primitives.border.width.none}",
    });
    expect(
      graph.operators.constraints.find(
        (c) => c.id === "cst_contain_header_row_gateway"
      )
    ).toMatchObject({
      type: "contain",
      parentRegionId: "reg_header_row_gateway",
      childIds: ["glyph_icon_gateway", "glyph_obj_gateway"],
      layout: "stack_h",
    });
    expect(graph.entities.glyphs.glyph_obj_gateway?.content).toMatchObject({
      decoration: "underline",
    });

    // `rect` aliases `object` with underline: true; explicit `underline: false` disables it.
    expect(graph.entities.glyphs.glyph_obj_auth?.content).toMatchObject({
      decoration: "underline",
    });
    expect(graph.entities.glyphs.glyph_obj_audit?.content).toMatchObject({
      decoration: "none",
    });

    // Bidirectional links collapse to 1 Path per unordered pair with stacked directional labels.
    expect(Object.keys(graph.entities.paths).sort()).toEqual([
      "path_link_auth_to_auth",
      "path_link_gateway_to_audit",
      "path_link_gateway_to_auth",
      "path_link_user_to_gateway",
    ]);

    expect(graph.entities.paths.path_link_user_to_gateway).toMatchObject({
      start: { targetIds: ["reg_obj_user"] },
      end: { targetIds: ["reg_obj_gateway"] },
      startMarker: "none",
      endMarker: "none",
    });
    expect(graph.entities.glyphs.glyph_link_user_to_gateway?.content).toMatchObject({
      contentType: "text",
      text: "\u2192 1: login(creds)\n\u2190 2: 200 OK",
      align: "left",
    });

    // Self-messages stack into one self-link path + multi-line label with auto-bracketed guard.
    expect(graph.entities.paths.path_link_auth_to_auth).toMatchObject({
      start: { targetIds: ["reg_obj_auth"] },
      end: { targetIds: ["reg_obj_auth"] },
      endMarker: "arrow_filled",
    });
    expect(graph.entities.glyphs.glyph_link_auth_to_auth?.content).toMatchObject({
      text: "1.1.1 [cacheEnabled]: checkCache()\n1.1.2: decodeJwt()",
      align: "left",
    });

    // Unidirectional async link uses dashed stroke + open arrowhead + clean centered single-line label.
    expect(graph.entities.paths.path_link_gateway_to_audit).toMatchObject({
      endMarker: "arrow_open",
      tokenOverrides: { strokeDash: DASHED },
    });
    expect(graph.entities.glyphs.glyph_link_gateway_to_audit?.content).toMatchObject({
      text: "1.3: recordLogin()",
      align: "center",
    });

    // Deterministic output + `compileDiagramInput` passthrough.
    expect(compileMacro(CANONICAL)).toEqual(graph);
    expect(compileDiagramInput(graph)).toEqual(graph);
  });

  it("solves bidirectional, self-call, and 3-message stacked links with zero warnings and forward LR ranking", () => {
    const graph = compileMacro(CANONICAL);
    const solved = solve(graph);

    expect(solved.warnings).toEqual([]);

    // Forward LR ordering: User is strictly left of Gateway, which is strictly left of Auth.
    expect(solved.regions.reg_obj_user!.bounds.x).toBeLessThan(
      solved.regions.reg_obj_gateway!.bounds.x
    );
    expect(solved.regions.reg_obj_gateway!.bounds.x).toBeLessThan(
      solved.regions.reg_obj_auth!.bounds.x
    );

    // Deterministic byte-identical solves.
    expect(solve(graph)).toEqual(solved);
  });

  it("stacks 3+ messages on a single link and preserves seq/guard formatting", () => {
    const macro: CommunicationMacroInput = {
      macro: "communication",
      participants: [
        { id: "client", label: ":Client" },
        { id: "server", label: ":Server" },
      ],
      messages: [
        { from: "client", to: "server", label: "handshake()", guard: "[tls]" },
        { from: "client", to: "server", label: "authorize()", seq: "2a" },
        { from: "client", to: "server", label: "fetchData()", seq: "2b", guard: "ok" },
      ],
    };

    const graph = compileMacro(macro);
    const solved = solve(graph);

    expect(solved.warnings).toEqual([]);
    expect(Object.keys(graph.entities.paths)).toEqual(["path_link_client_to_server"]);
    expect(graph.entities.paths.path_link_client_to_server?.endMarker).toBe(
      "arrow_filled"
    );
    expect(graph.entities.glyphs.glyph_link_client_to_server?.content).toMatchObject({
      text: "1 [tls]: handshake()\n2a: authorize()\n2b [ok]: fetchData()",
      align: "left",
    });
  });

  it("supports TB/BT/RL directional arrow prefixes, empty messages, and blueprint-dark theme", () => {
    const tbGraph = compileMacro({
      macro: "communication",
      themeId: "blueprint-dark",
      direction: "TB",
      participants: [
        { id: "a", label: ":A", kind: "actor", underline: true },
        { id: "b", label: ":B" },
      ],
      messages: [
        { from: "a", to: "b", label: "call()" },
        { from: "b", to: "a", label: "done()", kind: "reply" },
      ],
    });
    expect(tbGraph.entities.glyphs.glyph_obj_a?.content).toMatchObject({
      decoration: "underline",
    });
    expect(tbGraph.entities.glyphs.glyph_link_a_to_b?.content).toMatchObject({
      text: "\u2193 1: call()\n\u2191 2: done()",
    });
    const tbSolved = solve(tbGraph);
    expect(tbSolved.warnings).toEqual([]);
    expect(tbSolved.regions.reg_obj_a!.bounds.y).toBeLessThan(
      tbSolved.regions.reg_obj_b!.bounds.y
    );

    const rlGraph = compileMacro({
      macro: "communication",
      direction: "RL",
      participants: [
        { id: "a", label: ":A" },
        { id: "b", label: ":B" },
      ],
      messages: [
        { from: "a", to: "b", label: "ping()" },
        { from: "b", to: "a", label: "pong()" },
      ],
    });
    expect(rlGraph.entities.glyphs.glyph_link_a_to_b?.content).toMatchObject({
      text: "\u2190 1: ping()\n\u2192 2: pong()",
    });
    expect(solve(rlGraph).warnings).toEqual([]);

    const emptyMsgGraph = compileMacro({
      macro: "communication",
      participants: [{ id: "solo", label: ":Solo" }],
    });
    expect(Object.keys(emptyMsgGraph.entities.paths)).toEqual([]);
    expect(solve(emptyMsgGraph).warnings).toEqual([]);
  });

  it("solves a 4-node cyclic + star mesh cleanly with warnings: []", () => {
    const mesh: CommunicationMacroInput = {
      macro: "communication",
      participants: [
        { id: "client", label: ":Client" },
        { id: "broker", label: ":Broker" },
        { id: "worker", label: ":Worker" },
        { id: "store", label: ":Store" },
      ],
      messages: [
        { from: "client", to: "broker", label: "publish()", seq: "1" },
        { from: "broker", to: "store", label: "persist()", seq: "1.1" },
        { from: "broker", to: "worker", label: "dispatch()", seq: "2" },
        { from: "worker", to: "store", label: "updateState()", seq: "3" },
        { from: "store", to: "broker", label: "saved()", seq: "3.1", kind: "reply" },
        { from: "broker", to: "client", label: "ack()", seq: "4", kind: "reply" },
      ],
    };

    const graph = compileMacro(mesh);
    const solved = solve(graph);
    expect(solved.warnings).toEqual([]);
  });

  it("rejects malformed inputs with actionable [UDSG CommunicationMacro] diagnostics", () => {
    expect(() =>
      compileMacro({
        macro: "communication",
        id: "bad id!",
        participants: [{ id: "a", label: "A" }],
      })
    ).toThrow(/\[UDSG CommunicationMacro\] Invalid macro id/);

    expect(() =>
      compileMacro({ macro: "communication", participants: [] })
    ).toThrow(/requires at least one participant/);

    expect(() =>
      compileMacro({
        macro: "communication",
        direction: "DIAG" as unknown as "LR",
        participants: [{ id: "a", label: "A" }],
      })
    ).toThrow(/Invalid direction/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "bad id", label: "A" }],
      })
    ).toThrow(/Invalid participant id/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [
          { id: "a", label: "A" },
          { id: "a", label: "B" },
        ],
      })
    ).toThrow(/Duplicate participant id/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "a", label: "   " }],
      })
    ).toThrow(/must be a non-empty string/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [
          { id: "a", label: "A", kind: "component" as unknown as "object" },
        ],
      })
    ).toThrow(/invalid kind/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "a", label: "A", icon: "nonexistent-icon" }],
      })
    ).toThrow(/unknown icon/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "a", label: "A" }],
        messages: [{ from: "missing", to: "a", label: "x()" }],
      })
    ).toThrow(/unknown participant "missing" in "from"/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "a", label: "A" }],
        messages: [{ from: "a", to: "missing", label: "x()" }],
      })
    ).toThrow(/unknown participant "missing" in "to"/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "a", label: "A" }],
        messages: [{ from: "a", to: "a", label: "" }],
      })
    ).toThrow(/must be a non-empty string/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "a", label: "A" }],
        messages: [{ from: "a", to: "a", label: "x()", seq: "" }],
      })
    ).toThrow(/seq must be a non-empty string/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "a", label: "A" }],
        messages: [
          { id: "m1", from: "a", to: "a", label: "x()" },
          { id: "m1", from: "a", to: "a", label: "y()" },
        ],
      })
    ).toThrow(/Duplicate message id/);

    expect(() =>
      compileMacro({
        macro: "communication",
        participants: [{ id: "a", label: "A" }],
        messages: [
          {
            from: "a",
            to: "a",
            label: "x()",
            kind: "broadcast" as unknown as "sync",
          },
        ],
      })
    ).toThrow(/invalid kind/);
  });
});
