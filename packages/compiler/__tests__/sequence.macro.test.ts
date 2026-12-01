import { describe, expect, it } from "vitest";
import { validateSceneGraph } from "@udsg/schema";
import {
  compileMacro,
  validateReferentialIntegrity,
  type SequenceMacroInput,
} from "@udsg/compiler";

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
