import { describe, expect, it } from "vitest";
import { validateSceneGraph } from "@udsg/schema";
import {
  compileMacro,
  validateReferentialIntegrity,
  type SequenceMacroInput,
} from "@udsg/compiler";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

describe("UML Sequence Macro Compiler", () => {
  it("compiles hybrid track/time Field, Y=0 headers, dashed lifelines, Interval activations, fallback targetIds, and self-call offsets", () => {
    const oauthMacro: SequenceMacroInput = {
      macro: "sequence",
      themeId: "blueprint-light",
      participants: [
        { id: "client", label: "SPA Client", icon: "user" },
        { id: "api", label: "API Gateway", semanticRole: "entity.primary" },
        { id: "db", label: "User Store", shape: "cylinder" },
      ],
      messages: [
        {
          id: "m1_login",
          from: "client",
          to: "api",
          label: "POST /oauth/token",
          kind: "sync",
          activate: true,
        },
        {
          id: "m2_self_validate",
          from: "api",
          to: "api",
          label: "verifyPKCE()",
          kind: "sync",
          activate: true,
        },
        {
          id: "m3_self_done",
          from: "api",
          to: "api",
          label: "pkceValid = true",
          kind: "return",
          deactivate: true,
        },
        {
          id: "m4_query",
          from: "api",
          to: "db",
          label: "SELECT user",
          kind: "sync",
          activate: true,
        },
        {
          id: "m5_row",
          from: "db",
          to: "api",
          label: "user record",
          kind: "return",
          deactivate: true,
        },
        {
          id: "m6_jwt",
          from: "api",
          to: "client",
          label: "200 OK { access_token }",
          kind: "return",
          deactivate: true,
        },
        {
          id: "m7_audit",
          from: "client",
          to: "api",
          label: "beacon /analytics",
          kind: "async",
        },
      ],
    };

    const graph = compileMacro(oauthMacro);

    // 1. Schema validation & referential integrity
    const schemaResult = validateSceneGraph(graph);
    expect(schemaResult.valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // 2. Hybrid Field: X tracks for participants + Y=0 track_y_header + track_y_footer
    const rootField = graph.entities.fields.field_root;
    expect(rootField.mode).toBe("track");
    expect(rootField.direction).toBe("TB");
    expect(rootField.tracks).toEqual([
      { id: "track_p_client", index: 0, axis: "x", size: "auto" },
      { id: "track_p_api", index: 1, axis: "x", size: "auto" },
      { id: "track_p_db", index: 2, axis: "x", size: "auto" },
      { id: "track_y_header", index: 0, axis: "y", size: "auto" },
      { id: "track_y_footer", index: 1, axis: "y", size: "auto" },
    ]);

    // 3. Headers pinned to Track X and Y=0 (track_y_header), lifelines anchored to header bottom
    for (const pid of ["client", "api", "db"]) {
      expect(
        graph.operators.constraints.some(
          (c) =>
            c.type === "track" &&
            c.entityId === `reg_part_${pid}` &&
            c.trackId === `track_p_${pid}`
        )
      ).toBe(true);
      expect(
        graph.operators.constraints.some(
          (c) =>
            c.type === "track" &&
            c.entityId === `reg_part_${pid}` &&
            c.trackId === "track_y_header"
        )
      ).toBe(true);

      const lifeline = graph.entities.paths[`path_lifeline_${pid}`];
      expect(lifeline).toMatchObject({
        semanticRole: "connector.lifeline",
        curveType: "linear",
        start: { targetIds: [`reg_part_${pid}`], port: "bottom" },
        end: { targetIds: [`reg_lifeline_end_${pid}`], port: "top" },
        startMarker: "none",
        endMarker: "none",
      });
    }

    // 4. Top-level Activation Bar on API: derived Region + IntervalConstraint + centered TrackConstraint
    const apiOuterAct = graph.entities.regions.reg_act_api_m1_login;
    expect(apiOuterAct).toBeDefined();
    expect(apiOuterAct.zIndex).toBe(6);
    expect(apiOuterAct.definition).toEqual({
      mode: "derived",
      sourceOperatorId: "cst_interval_act_api_m1_login",
    });

    const apiOuterInterval = graph.operators.constraints.find(
      (c) => c.id === "cst_interval_act_api_m1_login"
    );
    expect(apiOuterInterval).toEqual({
      id: "cst_interval_act_api_m1_login",
      type: "interval",
      targetRegionId: "reg_act_api_m1_login",
      axis: "y",
      startRefId: "path_msg_m1_login",
      endRefId: "path_msg_m6_jwt",
      thickness: "{primitives.space.sm}",
    });

    expect(
      graph.operators.constraints.find((c) => c.id === "cst_track_act_api_m1_login")
    ).toMatchObject({
      type: "track",
      entityId: "reg_act_api_m1_login",
      trackId: "track_p_api",
      alignInTrack: "center",
    });

    // 5. Self-Call Child Activation Bar on API: +1 zIndex (7) and +Δx OffsetConstraint
    const apiSelfAct = graph.entities.regions.reg_act_api_m2_self_validate;
    expect(apiSelfAct).toBeDefined();
    expect(apiSelfAct.zIndex).toBe(apiOuterAct.zIndex + 1);

    const selfOffset = graph.operators.constraints.find(
      (c) => c.id === "cst_offset_act_api_m2_self_validate"
    );
    expect(selfOffset).toEqual({
      id: "cst_offset_act_api_m2_self_validate",
      type: "offset",
      entityId: "reg_act_api_m2_self_validate",
      referenceEntityId: "reg_act_api_m1_login",
      delta: { dx: 8, dy: 0 },
    });

    // Self-call message leaves parent activation and enters child self-call activation
    expect(graph.entities.paths.path_msg_m2_self_validate.start.targetIds).toEqual([
      "reg_act_api_m1_login",
      "path_lifeline_api",
    ]);
    expect(graph.entities.paths.path_msg_m2_self_validate.end.targetIds).toEqual([
      "reg_act_api_m2_self_validate",
      "path_lifeline_api",
    ]);

    // 6. Ordered fallback targetIds: [activationRegionId, lifelinePathId] vs [lifelinePathId]
    expect(graph.entities.paths.path_msg_m1_login.start.targetIds).toEqual([
      "path_lifeline_client",
    ]);
    expect(graph.entities.paths.path_msg_m1_login.end.targetIds).toEqual([
      "reg_act_api_m1_login",
      "path_lifeline_api",
    ]);
    expect(graph.entities.paths.path_msg_m4_query.start.targetIds).toEqual([
      "reg_act_api_m1_login",
      "path_lifeline_api",
    ]);
    expect(graph.entities.paths.path_msg_m4_query.end.targetIds).toEqual([
      "reg_act_db_m4_query",
      "path_lifeline_db",
    ]);
    // After m6_jwt closes API's activation, m7_audit attaches directly to lifelines
    expect(graph.entities.paths.path_msg_m7_audit.end.targetIds).toEqual([
      "path_lifeline_api",
    ]);

    // 7. Monotonic Y timeline DistributeConstraint
    const timeline = graph.operators.constraints.find(
      (c) => c.id === "cst_distribute_timeline"
    );
    expect(timeline).toEqual({
      id: "cst_distribute_timeline",
      type: "distribute",
      entityIds: [
        "reg_part_client",
        "path_msg_m1_login",
        "path_msg_m2_self_validate",
        "path_msg_m3_self_done",
        "path_msg_m4_query",
        "path_msg_m5_row",
        "path_msg_m6_jwt",
        "path_msg_m7_audit",
        "reg_lifeline_end_client",
      ],
      axis: "y",
      monotonic: true,
      gapToken: "space.lg",
    });
  });

  it("supports explicit activations[] with automatic nested parent inference", () => {
    const graph = compileMacro({
      macro: "sequence",
      participants: [
        { id: "web", label: "Web" },
        { id: "svc", label: "Service" },
      ],
      messages: [
        { id: "c1", from: "web", to: "svc", label: "handleRequest()" },
        { id: "c2", from: "svc", to: "svc", label: "compute()" },
        { id: "r2", from: "svc", to: "svc", label: "result", kind: "return" },
        { id: "r1", from: "svc", to: "web", label: "200 OK", kind: "return" },
      ],
      activations: [
        { id: "outer", participant: "svc", startMessageId: "c1", endMessageId: "r1" },
        { id: "inner", participant: "svc", startMessageId: "c2", endMessageId: "r2" },
      ],
    });

    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph).valid).toBe(true);
    expect(graph.entities.regions.reg_act_outer.zIndex).toBe(6);
    expect(graph.entities.regions.reg_act_inner.zIndex).toBe(7);

    const innerOffset = graph.operators.constraints.find(
      (c) => c.id === "cst_offset_act_inner"
    );
    expect(innerOffset).toMatchObject({
      type: "offset",
      entityId: "reg_act_inner",
      referenceEntityId: "reg_act_outer",
      delta: { dx: 8, dy: 0 },
    });
  });
});

// ============================================================================
// Milestone-17 — Combined fragments
// ============================================================================

function buildFragmentMacro(): SequenceMacroInput {
  return {
    macro: "sequence",
    themeId: "blueprint-light",
    participants: [
      { id: "client", label: "SPA Client" },
      { id: "api", label: "API Gateway" },
      { id: "db", label: "User Store" },
    ],
    messages: [
      { id: "m1", from: "client", to: "api", label: "POST /oauth/token" },
      { id: "m2", from: "api", to: "db", label: "SELECT user" },
      { id: "m3", from: "db", to: "api", label: "user row", kind: "return" },
      { id: "m4", from: "api", to: "client", label: "200 OK", kind: "return" },
      { id: "m5", from: "api", to: "db", label: "audit write" },
      { id: "m6", from: "db", to: "api", label: "written", kind: "return" },
    ],
    fragments: [
      {
        id: "alt_auth",
        kind: "alt",
        over: ["client", "api", "db"],
        fromMessageId: "m1",
        toMessageId: "m4",
        operands: [
          { condition: "[invalid token]", fromMessageId: "m1", toMessageId: "m2" },
          { condition: "[valid]", fromMessageId: "m3", toMessageId: "m4" },
        ],
      },
      {
        id: "opt_cache",
        kind: "opt",
        over: ["api"],
        fromMessageId: "m4",
        toMessageId: "m4",
        condition: "[cache miss]",
      },
      {
        id: "verify",
        kind: "ref",
        over: ["client", "api", "db"],
        afterMessageId: "m4",
        ref: "Verify Token",
      },
    ],
  };
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.5 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.5
  );
}

describe("UML Sequence Macro — combined fragments (Milestone-17)", () => {
  it("compiles alt/opt/ref frames, dividers, tabs, guards, and a ref label warning-free", () => {
    const graph = compileMacro(buildFragmentMacro());
    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // Schema-valid, warning-free solve
    const solved = solveSceneGraph(graph, createResolver());
    expect(solved.warnings).toEqual([]);

    const tab = (id: string) => graph.entities.regions[id]!;
    expect(tab("reg_frag_alt_auth").semanticRole).toBe("zone.frame");
    expect(tab("reg_frag_alt_auth").zIndex).toBe(3);
    expect(tab("reg_frag_tab_alt_auth").semanticRole).toBe("entity.secondary");
    expect(tab("reg_frag_tab_alt_auth").definition).toMatchObject({
      mode: "parametric",
      shape: "cut_corner",
      cutRatio: 0.4,
      cutCorner: "bottom-right",
    });
    expect(tab("reg_frag_div_alt_auth_1").semanticRole).toBe("zone.frame");

    // Frames exist and bounds are sane
    const altFrame = solved.regions.reg_frag_alt_auth!.bounds;
    const optFrame = solved.regions.reg_frag_opt_cache!.bounds;
    const refFrame = solved.regions.reg_frag_verify!.bounds;
    const div = solved.regions.reg_frag_div_alt_auth_1!.bounds;

    expect(altFrame.width).toBeGreaterThan(0);
    expect(altFrame.height).toBeGreaterThan(0);
    // Divider spans the frame width and is a crisp thin band
    expect(div.width).toBeCloseTo(altFrame.width, 2);
    expect(div.height).toBeCloseTo(1, 2);
    // Divider sits strictly between operand boundary messages m2 and m3
    const m2y = solved.paths.path_msg_m2!.points[0]!.y;
    const m3y = solved.paths.path_msg_m3!.points[0]!.y;
    expect(div.y).toBeGreaterThan(Math.min(m2y, m3y));
    expect(div.y).toBeLessThan(Math.max(m2y, m3y));

    // Nested opt is strictly inside the outer alt; disjoint tabs
    expect(optFrame.x).toBeGreaterThan(altFrame.x);
    expect(optFrame.y).toBeGreaterThan(altFrame.y);
    expect(optFrame.x + optFrame.width).toBeLessThan(altFrame.x + altFrame.width);
    expect(optFrame.y + optFrame.height).toBeLessThanOrEqual(
      altFrame.y + altFrame.height + 0.01
    );
    const altTab = solved.regions.reg_frag_tab_alt_auth!.bounds;
    const optTab = solved.regions.reg_frag_tab_opt_cache!.bounds;
    expect(overlaps(altTab, optTab)).toBe(false);

    // Per-end padding keeps the alt/opt bottoms only `space.sm` past m4, so the
    // `ref` placeholder (top at m4 + `space.lg`) sits fully below them (no overlap).
    const m4y = solved.paths.path_msg_m4!.points[0]!.y;
    const m5y = solved.paths.path_msg_m5!.points[0]!.y;
    expect(altFrame.y + altFrame.height).toBeCloseTo(m4y + 8, 1);
    expect(optFrame.y + optFrame.height).toBeCloseTo(m4y + 8, 1);
    expect(overlaps(altFrame, refFrame)).toBe(false);
    expect(overlaps(optFrame, refFrame)).toBe(false);

    // The `ref` is an opaque parametric placeholder between m4 and m5 that
    // contains NO enclosing-interaction message segments.
    expect(graph.entities.regions.reg_frag_verify.definition).toMatchObject({
      mode: "parametric",
      shape: "rectangle",
    });
    expect(graph.entities.regions.reg_frag_verify.tokenOverrides).toMatchObject({
      fill: "{primitives.color.neutral.0}",
      fillOpacity: 1,
    });
    expect(refFrame.y).toBeGreaterThan(m4y);
    expect(refFrame.y + refFrame.height).toBeLessThan(m5y);
    const refTop = refFrame.y;
    const refBottom = refFrame.y + refFrame.height;
    for (const msgId of ["m1", "m2", "m3", "m4", "m5", "m6"]) {
      const y = solved.paths[`path_msg_${msgId}`]!.points[0]!.y;
      expect(y <= refTop + 0.5 || y >= refBottom - 0.5).toBe(true);
    }

    // The ref label is centered inside the placeholder.
    const refGlyph = solved.glyphs.glyph_frag_ref_verify!.bounds;
    expect(refGlyph.x + refGlyph.width / 2).toBeCloseTo(
      refFrame.x + refFrame.width / 2,
      1
    );
    expect(refGlyph.y + refGlyph.height / 2).toBeCloseTo(
      refFrame.y + refFrame.height / 2,
      1
    );

    // `enclose` grows the narrow `opt` frame to fit its folded-corner tab.
    expect(optFrame.width).toBeGreaterThanOrEqual(optTab.width - 0.01);
    expect(optTab.x + optTab.width).toBeLessThanOrEqual(
      optFrame.x + optFrame.width + 0.01
    );

    // Fragment tabs paint above activations and messages (zIndex 9).
    expect(graph.entities.regions.reg_frag_tab_alt_auth.zIndex).toBe(9);
    expect(graph.entities.glyphs.glyph_frag_tab_alt_auth.zIndex).toBe(9);

    // Guard glyph is anchored just below the divider's top-left
    const guard = solved.glyphs.glyph_frag_guard_alt_auth_1!.bounds;
    expect(guard.y).toBeGreaterThan(div.y);
    expect(guard.x).toBeGreaterThanOrEqual(div.x);
  });

  it("compiles and solves deterministically, and is a no-op when fragments are omitted/empty", () => {
    const a = JSON.stringify(compileMacro(buildFragmentMacro()));
    const b = JSON.stringify(compileMacro(buildFragmentMacro()));
    expect(a).toBe(b);

    const s1 = solveSceneGraph(compileMacro(buildFragmentMacro()), createResolver());
    const s2 = solveSceneGraph(compileMacro(buildFragmentMacro()), createResolver());
    expect(JSON.stringify(s1)).toBe(JSON.stringify(s2));

    const base: SequenceMacroInput = {
      macro: "sequence",
      participants: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
      ],
      messages: [
        { id: "x1", from: "a", to: "b", label: "call" },
        { id: "x2", from: "b", to: "a", label: "ret", kind: "return" },
      ],
    };
    const omitted = JSON.stringify(compileMacro(base));
    const empty = JSON.stringify(compileMacro({ ...base, fragments: [] }));
    expect(empty).toBe(omitted);
  });

  it("rejects invalid fragment inputs with [UDSG SequenceMacro] diagnostics", () => {
    const base = buildFragmentMacro();
    const fragments = base.fragments!;

    const withFragments = (
      f: unknown,
      messages = base.messages
    ): SequenceMacroInput => ({
      ...base,
      messages,
      fragments: f as SequenceMacroInput["fragments"],
    });

    // Duplicate id
    expect(() =>
      compileMacro(withFragments([fragments[0], fragments[0]]))
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // Invalid kind
    expect(() =>
      compileMacro(withFragments([{ ...fragments[0], kind: "bogus" }]))
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // Unknown participant in over / empty over
    expect(() =>
      compileMacro(withFragments([{ ...fragments[0], over: ["ghost"] }]))
    ).toThrow(/\[UDSG SequenceMacro\]/);
    expect(() =>
      compileMacro(withFragments([{ ...fragments[0], over: [] }]))
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // Unknown from/to message, and reversed range
    expect(() =>
      compileMacro(withFragments([{ ...fragments[0], fromMessageId: "nope" }]))
    ).toThrow(/\[UDSG SequenceMacro\]/);
    expect(() =>
      compileMacro(withFragments([{ ...fragments[0], toMessageId: "nope" }]))
    ).toThrow(/\[UDSG SequenceMacro\]/);
    expect(() =>
      compileMacro(
        withFragments([
          { ...fragments[0], fromMessageId: "m4", toMessageId: "m1", operands: undefined },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // `ref` requires a ref and forbids operands
    expect(() =>
      compileMacro(withFragments([{ ...fragments[2], ref: undefined }]))
    ).toThrow(/\[UDSG SequenceMacro\]/);
    expect(() =>
      compileMacro(
        withFragments([
          { ...fragments[2], operands: [
            { condition: "[a]", fromMessageId: "m5", toMessageId: "m5" },
            { condition: "[b]", fromMessageId: "m6", toMessageId: "m6" },
          ] },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // `ref` uses `afterMessageId` (never `fromMessageId`/`toMessageId`)
    expect(() =>
      compileMacro(
        withFragments([
          {
            id: "r",
            kind: "ref",
            over: ["api"],
            fromMessageId: "m4",
            toMessageId: "m4",
            ref: "X",
          },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);
    // missing / unknown afterMessageId
    expect(() =>
      compileMacro(
        withFragments([{ id: "r", kind: "ref", over: ["api"], ref: "X" }])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);
    expect(() =>
      compileMacro(
        withFragments([
          { id: "r", kind: "ref", over: ["api"], afterMessageId: "nope", ref: "X" },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);
    // non-ref fragments may not use afterMessageId, and need from/to
    expect(() =>
      compileMacro(
        withFragments([
          { id: "o2", kind: "opt", over: ["api"], afterMessageId: "m4" },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);
    expect(() =>
      compileMacro(
        withFragments([{ id: "o3", kind: "opt", over: ["api"], fromMessageId: "m4" }])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // operands forbidden on single-operand kinds; < 2 operands rejected
    expect(() =>
      compileMacro(
        withFragments([
          {
            id: "o",
            kind: "opt",
            over: ["client", "api"],
            fromMessageId: "m1",
            toMessageId: "m2",
            operands: [
              { fromMessageId: "m1", toMessageId: "m1" },
              { fromMessageId: "m2", toMessageId: "m2" },
            ],
          },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);
    expect(() =>
      compileMacro(
        withFragments([
          {
            id: "alt_bad",
            kind: "alt",
            over: ["client", "api"],
            fromMessageId: "m1",
            toMessageId: "m2",
            operands: [{ fromMessageId: "m1", toMessageId: "m2" }],
          },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // Non-contiguous operands
    expect(() =>
      compileMacro(
        withFragments([
          {
            id: "alt_gap",
            kind: "alt",
            over: ["client", "api", "db"],
            fromMessageId: "m1",
            toMessageId: "m4",
            operands: [
              { fromMessageId: "m1", toMessageId: "m1" },
              { fromMessageId: "m3", toMessageId: "m4" },
            ],
          },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // Crossing fragments (partial overlap; neither contains the other)
    expect(() =>
      compileMacro(
        withFragments([
          {
            id: "outer",
            kind: "opt",
            over: ["client", "api", "db"],
            fromMessageId: "m1",
            toMessageId: "m4",
          },
          {
            id: "crossing",
            kind: "opt",
            over: ["api", "db"],
            fromMessageId: "m3",
            toMessageId: "m6",
          },
        ])
      )
    ).toThrow(/\[UDSG SequenceMacro\]/);

    // Fragments require messages
    expect(() =>
      compileMacro(withFragments([fragments[0]], []))
    ).toThrow(/\[UDSG SequenceMacro\]/);
  });

  it("keeps fragments[].over normalized to the declared participant index range", () => {
    const graph = compileMacro(compileMacroInputWithReversedOver());
    const xInterval = graph.operators.constraints.find(
      (c): c is Extract<typeof c, { type: "interval" }> =>
        c.type === "interval" && c.id === "cst_frag_x_rev"
    )!;
    // Reversed `over` still normalizes to [client..db]
    expect(xInterval.startRefId).toBe("reg_part_client");
    expect(xInterval.endRefId).toBe("reg_part_db");
  });
});

function compileMacroInputWithReversedOver(): SequenceMacroInput {
  return {
    macro: "sequence",
    participants: [
      { id: "client", label: "Client" },
      { id: "api", label: "API" },
      { id: "db", label: "DB" },
    ],
    messages: [
      { id: "m1", from: "client", to: "api", label: "one" },
      { id: "m2", from: "api", to: "db", label: "two" },
    ],
    fragments: [
      {
        id: "rev",
        kind: "loop",
        over: ["db", "client"],
        fromMessageId: "m1",
        toMessageId: "m2",
        condition: "[n times]",
      },
    ],
  };
}

