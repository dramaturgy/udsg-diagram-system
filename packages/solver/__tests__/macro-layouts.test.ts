import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { assertValidSceneGraph, type UniversalDiagramSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, type TokenDictionary } from "@udsg/tokens";
import {
  applySceneGraphPatch,
  compileMacro,
  type FlowchartMacroInput,
  type SequenceMacroInput,
} from "@udsg/compiler";
import {
  boxesOverlap,
  pointInMultiPolygon,
  solveSceneGraph,
  type BoundingBox,
} from "@udsg/solver";

const blueprintLight = JSON.parse(
  readFileSync(
    resolve(import.meta.dirname, "../../tokens/themes/blueprint-light.json"),
    "utf8"
  )
) as TokenDictionary;

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(blueprintLight);
}

function boxContains(outer: BoundingBox, inner: BoundingBox, eps = 0.05): boolean {
  return (
    inner.x + eps >= outer.x &&
    inner.y + eps >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width + eps &&
    inner.y + inner.height <= outer.y + outer.height + eps
  );
}

describe("4-Pass Solver — Macro Layouts & Core Guardrails", () => {
  it("Pass 1 wraps long labels deterministically and keeps non-rectangular labels strictly inscribed", () => {
    const flowchart: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      nodes: [
        {
          id: "rect_wrap",
          label: "Deterministic typographic wrapping across narrow max width",
          shape: "rectangle",
          maxLabelWidth: 110,
          icon: "cpu",
        },
        {
          id: "diamond_gate",
          label: "Validate Signature?\nStrict Check",
          shape: "diamond",
        },
        {
          id: "ellipse_start",
          label: "Webhook Ingress",
          shape: "ellipse",
        },
        {
          id: "hex_transform",
          label: "Normalize Payload",
          shape: "hexagon",
        },
        {
          id: "cyl_store",
          label: "Audit Ledger DB",
          shape: "cylinder",
        },
      ],
      edges: [
        { from: "ellipse_start", to: "rect_wrap" },
        { from: "rect_wrap", to: "diamond_gate" },
        { from: "diamond_gate", to: "hex_transform", label: "valid" },
        { from: "hex_transform", to: "cyl_store", kind: "async" },
      ],
    };

    const sceneGraph = compileMacro(flowchart);
    const solved = solveSceneGraph(sceneGraph, createResolver());

    // Wrapped label produces multiple lines respecting maxLabelWidth
    const wrappedGlyph = solved.glyphs.glyph_rect_wrap!;
    expect(wrappedGlyph.lines.length).toBeGreaterThanOrEqual(3);
    expect(wrappedGlyph.bounds.width).toBeLessThanOrEqual(112);

    // Explicit newline respected on diamond_gate
    expect(solved.glyphs.glyph_diamond_gate!.lines).toEqual([
      "Validate Signature?",
      "Strict Check",
    ]);

    // Every node's contained label corners lie inside (or on boundary of) its discretized shape polygon
    for (const node of flowchart.nodes) {
      const reg = solved.regions[`reg_${node.id}`]!;
      const glyph = solved.glyphs[`glyph_${node.id}`]!;
      expect(boxContains(reg.bounds, glyph.bounds)).toBe(true);

      // Check inset corners strictly inside discretized polygon (handles diamond/ellipse/hexagon/cylinder)
      const inset = 0.5;
      const corners = [
        { x: glyph.bounds.x + inset, y: glyph.bounds.y + inset },
        {
          x: glyph.bounds.x + glyph.bounds.width - inset,
          y: glyph.bounds.y + inset,
        },
        {
          x: glyph.bounds.x + glyph.bounds.width - inset,
          y: glyph.bounds.y + glyph.bounds.height - inset,
        },
        {
          x: glyph.bounds.x + inset,
          y: glyph.bounds.y + glyph.bounds.height - inset,
        },
      ];
      for (const corner of corners) {
        expect(pointInMultiPolygon(corner, reg.polygons)).toBe(true);
      }
    }
  });

  it("solves topological flowcharts with subgraph groups, cycles, and self-loops with zero peer node overlaps", () => {
    const flowchart: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "TB",
      groups: [
        {
          id: "core_cluster",
          label: "Core Processing Tier",
          nodeIds: ["parse", "enrich", "decide"],
        },
      ],
      nodes: [
        { id: "ingress", label: "API Ingress", shape: "ellipse" },
        { id: "parse", label: "Parse Request", shape: "rectangle" },
        { id: "enrich", label: "Enrich Context", shape: "hexagon" },
        { id: "decide", label: "Authorized?", shape: "diamond" },
        { id: "persist", label: "Write Postgres", shape: "cylinder" },
        { id: "reject", label: "403 Forbidden", semanticRole: "entity.status.danger" },
      ],
      edges: [
        { from: "ingress", to: "parse", label: "HTTPS" },
        { from: "parse", to: "enrich" },
        { from: "enrich", to: "enrich", label: "retry backoff" },
        { from: "enrich", to: "decide" },
        { from: "decide", to: "persist", label: "yes" },
        { from: "decide", to: "reject", label: "no", kind: "async" },
        { from: "decide", to: "parse", label: "re-parse" },
      ],
    };

    const sceneGraph = compileMacro(flowchart);
    const solved = solveSceneGraph(sceneGraph, createResolver());

    const peerRegionIds = flowchart.nodes.map((n) => `reg_${n.id}`);

    // 1. Zero overlapping peer node bounding boxes
    for (let i = 0; i < peerRegionIds.length; i++) {
      for (let j = i + 1; j < peerRegionIds.length; j++) {
        const boxA = solved.regions[peerRegionIds[i]!]!.bounds;
        const boxB = solved.regions[peerRegionIds[j]!]!.bounds;
        expect(boxesOverlap(boxA, boxB)).toBe(false);
      }
    }

    // 2. Group wrapper strictly encloses all member nodes and its header Glyph, without overlapping external nodes
    const groupBox = solved.regions.reg_group_core_cluster!.bounds;
    const groupHeaderBox = solved.glyphs.glyph_group_core_cluster!.bounds;
    expect(boxContains(groupBox, groupHeaderBox)).toBe(true);

    for (const memberId of ["reg_parse", "reg_enrich", "reg_decide"]) {
      const mBox = solved.regions[memberId]!.bounds;
      expect(boxContains(groupBox, mBox)).toBe(true);
      expect(boxesOverlap(groupHeaderBox, mBox)).toBe(false);
    }

    for (const externalId of ["reg_ingress", "reg_persist", "reg_reject"]) {
      expect(boxesOverlap(groupBox, solved.regions[externalId]!.bounds)).toBe(false);
    }

    // 3. Top-to-bottom rank ordering & clean orthogonal self-loop on `enrich`
    expect(solved.regions.reg_ingress!.bounds.y).toBeLessThan(
      solved.regions.reg_parse!.bounds.y
    );
    expect(solved.regions.reg_decide!.bounds.y).toBeLessThan(
      solved.regions.reg_persist!.bounds.y
    );

    const selfLoop = solved.paths.path_enrich_to_enrich!;
    expect(selfLoop.points.length).toBe(4);
    expect(selfLoop.totalLength).toBeGreaterThan(20);
  });

  it("solves swimlane flowcharts (including parallel same-lane/same-rank peers) with zero overlaps", () => {
    const swimlaneMacro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      lanes: [
        { id: "web", label: "Web Client" },
        { id: "worker", label: "Async Worker Pool" },
        { id: "storage", label: "Storage Layer" },
      ],
      nodes: [
        { id: "submit", label: "Submit Order", laneId: "web" },
        { id: "charge", label: "Charge Card", laneId: "worker" },
        { id: "reserve", label: "Reserve Inventory", laneId: "worker" },
        { id: "audit", label: "Emit Audit Event", laneId: "worker" },
        { id: "commit", label: "Commit Ledger", laneId: "storage", shape: "cylinder" },
        { id: "confirm", label: "Order Confirmed", laneId: "web", shape: "ellipse" },
      ],
      edges: [
        { from: "submit", to: "charge", label: "dispatch" },
        { from: "submit", to: "reserve", label: "parallel" },
        { from: "submit", to: "audit" },
        { from: "charge", to: "commit" },
        { from: "reserve", to: "commit" },
        { from: "commit", to: "confirm", label: "200 OK" },
        { from: "confirm", to: "submit", label: "new order", kind: "async" },
      ],
    };

    const sceneGraph = compileMacro(swimlaneMacro);
    const solved = solveSceneGraph(sceneGraph, createResolver());

    // 1. Swimlanes do not overlap each other and stack edge-to-edge with zero gap (zone.lane)
    const laneIds = ["reg_lane_web", "reg_lane_worker", "reg_lane_storage"];
    for (let i = 0; i < laneIds.length; i++) {
      for (let j = i + 1; j < laneIds.length; j++) {
        expect(
          boxesOverlap(
            solved.regions[laneIds[i]!]!.bounds,
            solved.regions[laneIds[j]!]!.bounds
          )
        ).toBe(false);
      }
    }
    const rootTracks = solved.fields.field_root!.tracks;
    expect(rootTracks.track_lane_worker!.start).toBe(
      rootTracks.track_lane_web!.end
    );
    expect(rootTracks.track_lane_storage!.start).toBe(
      rootTracks.track_lane_worker!.end
    );
    expect(solved.regions.reg_lane_worker!.bounds.y).toBeCloseTo(
      solved.regions.reg_lane_web!.bounds.y +
        solved.regions.reg_lane_web!.bounds.height,
      5
    );
    expect(solved.regions.reg_lane_storage!.bounds.y).toBeCloseTo(
      solved.regions.reg_lane_worker!.bounds.y +
        solved.regions.reg_lane_worker!.bounds.height,
      5
    );

    // 2. Zero overlapping peer node bounding boxes (including parallel `charge`, `reserve`, `audit` in `worker` lane!)
    const nodeRegionIds = swimlaneMacro.nodes.map((n) => `reg_${n.id}`);
    for (let i = 0; i < nodeRegionIds.length; i++) {
      for (let j = i + 1; j < nodeRegionIds.length; j++) {
        const a = solved.regions[nodeRegionIds[i]!]!.bounds;
        const b = solved.regions[nodeRegionIds[j]!]!.bounds;
        expect(boxesOverlap(a, b)).toBe(false);
      }
    }

    // 3. Every node sits strictly inside its assigned swimlane and clear of the lane header label
    for (const node of swimlaneMacro.nodes) {
      const nodeBox = solved.regions[`reg_${node.id}`]!.bounds;
      const laneBox = solved.regions[`reg_lane_${node.laneId}`]!.bounds;
      const laneLabelBox = solved.glyphs[`glyph_lane_${node.laneId}`]!.bounds;
      expect(boxContains(laneBox, nodeBox)).toBe(true);
      expect(boxesOverlap(laneLabelBox, nodeBox)).toBe(false);
    }

    // 4. Left-to-right monotonic flow ordering on forward edges
    expect(solved.regions.reg_submit!.bounds.x).toBeLessThan(
      solved.regions.reg_charge!.bounds.x
    );
    expect(solved.regions.reg_charge!.bounds.x).toBeLessThan(
      solved.regions.reg_commit!.bounds.x
    );
    expect(solved.regions.reg_commit!.bounds.x).toBeLessThan(
      solved.regions.reg_confirm!.bounds.x
    );
  });

  it("solves columned swimlanes by aligning same-column nodes on the flow axis and ordering columns left-to-right", () => {
    const columnMacro: FlowchartMacroInput = {
      macro: "flowchart",
      direction: "LR",
      lanes: [
        { id: "web", label: "Web Client" },
        { id: "worker", label: "Worker Pool" },
      ],
      nodes: [
        { id: "start", label: "Start Order", laneId: "web", column: 0 },
        { id: "enqueue", label: "Enqueue Job", laneId: "worker", column: 0 },
        { id: "confirm", label: "Confirm Order", laneId: "web", column: 1 },
        { id: "reserve", label: "Reserve Stock", laneId: "worker", column: 1 },
        { id: "notify", label: "Notify", laneId: "web", column: 2 },
        { id: "commit", label: "Commit Ledger", laneId: "worker", column: 2 },
      ],
      edges: [
        { from: "start", to: "reserve" },
        { from: "enqueue", to: "reserve" },
        { from: "reserve", to: "commit" },
        { from: "confirm", to: "notify" },
        { from: "commit", to: "confirm", kind: "async" },
      ],
    };

    const sceneGraph = compileMacro(columnMacro);
    const solved = solveSceneGraph(sceneGraph, createResolver());

    const centerX = (nodeId: string): number => {
      const box = solved.regions[`reg_${nodeId}`]!.bounds;
      return box.x + box.width / 2;
    };

    // 1. Nodes sharing a `column` share the same flow-axis center (within 1e-2 rounding)
    const columnPairs: Array<[string, string]> = [
      ["start", "enqueue"],
      ["confirm", "reserve"],
      ["notify", "commit"],
    ];
    for (const [a, b] of columnPairs) {
      expect(Math.abs(centerX(a) - centerX(b))).toBeLessThanOrEqual(0.02);
    }

    // 2. Columns are distributed left-to-right in ascending column order
    expect(centerX("start")).toBeLessThan(centerX("confirm"));
    expect(centerX("confirm")).toBeLessThan(centerX("notify"));

    // 3. Zero overlapping peer node bounding boxes
    const nodeIds = columnMacro.nodes.map((n) => `reg_${n.id}`);
    for (let i = 0; i < nodeIds.length; i++) {
      for (let j = i + 1; j < nodeIds.length; j++) {
        expect(
          boxesOverlap(
            solved.regions[nodeIds[i]!]!.bounds,
            solved.regions[nodeIds[j]!]!.bounds
          )
        ).toBe(false);
      }
    }
  });

  it("solves examples/auth-sequence.udsg.json honoring Guardrail #2 (self-call interval + +8px offset) and Guardrail #3 (horizontal messages)", () => {
    const authGraph = JSON.parse(
      readFileSync(
        resolve(import.meta.dirname, "../../../examples/auth-sequence.udsg.json"),
        "utf8"
      )
    ) as UniversalDiagramSceneGraph;
    assertValidSceneGraph(authGraph);

    const solved = solveSceneGraph(authGraph, createResolver());

    // 1. Participant headers sit at identical Y on track_y_header without overlapping
    const clientHeader = solved.regions.reg_part_client!.bounds;
    const apiHeader = solved.regions.reg_part_api!.bounds;
    expect(boxesOverlap(clientHeader, apiHeader)).toBe(false);
    expect(clientHeader.y).toBe(apiHeader.y);
    expect(clientHeader.x + clientHeader.width).toBeLessThan(apiHeader.x);

    // 2. Lifeline footers and lifeline stems share identical start Y, end Y, and total length
    const clientFooter = solved.regions.reg_lifeline_end_client!.bounds;
    const apiFooter = solved.regions.reg_lifeline_end_api!.bounds;
    expect(clientFooter.y).toBe(apiFooter.y);

    const clientLifeline = solved.paths.path_lifeline_client!;
    const apiLifeline = solved.paths.path_lifeline_api!;
    expect(clientLifeline.points[0]!.y).toBe(apiLifeline.points[0]!.y);
    expect(clientLifeline.points[clientLifeline.points.length - 1]!.y).toBe(
      apiLifeline.points[apiLifeline.points.length - 1]!.y
    );
    expect(clientLifeline.totalLength).toBe(apiLifeline.totalLength);

    // 3. Guardrail #3: Horizontal messages (`m1_login` & `m4_jwt`) preserve exact solved Y coordinates
    const m1 = solved.paths.path_msg_m1_login!;
    const m2 = solved.paths.path_msg_m2_self_validate!;
    const m3 = solved.paths.path_msg_m3_self_done!;
    const m4 = solved.paths.path_msg_m4_jwt!;

    expect(m1.points[0]!.y).toBe(m1.points[m1.points.length - 1]!.y);
    expect(m4.points[0]!.y).toBe(m4.points[m4.points.length - 1]!.y);

    const y1 = m1.points[0]!.y;
    const y2 = m2.points[0]!.y;
    const y3 = m3.points[m3.points.length - 1]!.y;
    const y4 = m4.points[0]!.y;

    expect(y1).toBeGreaterThan(clientHeader.y + clientHeader.height);
    expect(y2).toBeGreaterThan(y1);
    expect(y3).toBeGreaterThan(y2);
    expect(y4).toBeGreaterThan(y3);
    expect(clientFooter.y).toBeGreaterThan(y4);

    // 4. Guardrail #2: Nested self-call activation preserves IntervalConstraint [m2, m3] Y-span AND +8px X-offset
    const outerAct = solved.regions.reg_act_api_m1_login!.bounds;
    const selfAct = solved.regions.reg_act_api_m2_self_validate!.bounds;

    expect(outerAct.y).toBe(y1);
    expect(outerAct.height).toBeCloseTo(y4 - y1, 2);
    expect(outerAct.width).toBe(8);

    expect(selfAct.x).toBeCloseTo(outerAct.x + 8, 2);
    expect(selfAct.y).toBe(y2);
    expect(selfAct.height).toBeCloseTo(y3 - y2, 2);
    expect(selfAct.height).toBeGreaterThan(24);
    expect(selfAct.width).toBe(8);

    // 5. Fallback targetIds chose active activation bars over lifelines where present
    expect(m1.resolvedStartTargetId).toBe("path_lifeline_client");
    expect(m1.resolvedEndTargetId).toBe("reg_act_api_m1_login");
    expect(m2.resolvedStartTargetId).toBe("reg_act_api_m1_login");
    expect(m2.resolvedEndTargetId).toBe("reg_act_api_m2_self_validate");
    expect(m3.resolvedStartTargetId).toBe("reg_act_api_m2_self_validate");
    expect(m3.resolvedEndTargetId).toBe("reg_act_api_m1_login");
    expect(m4.resolvedStartTargetId).toBe("reg_act_api_m1_login");
    expect(m4.resolvedEndTargetId).toBe("path_lifeline_client");

    // 6. Anchored message labels do not overlap each other
    const msgLabelIds = [
      "glyph_msg_m1_login",
      "glyph_msg_m2_self_validate",
      "glyph_msg_m3_self_done",
      "glyph_msg_m4_jwt",
    ];
    for (let i = 0; i < msgLabelIds.length; i++) {
      for (let j = i + 1; j < msgLabelIds.length; j++) {
        expect(
          boxesOverlap(
            solved.glyphs[msgLabelIds[i]!]!.bounds,
            solved.glyphs[msgLabelIds[j]!]!.bounds
          )
        ).toBe(false);
      }
    }
  });

  it("solves multi-participant OAuth2 sequence macro and survives RFC 6902 JSON Patch re-solve cleanly", () => {
    const oauthMacro: SequenceMacroInput = {
      macro: "sequence",
      participants: [
        { id: "browser", label: "User Browser", icon: "globe" },
        { id: "bff", label: "BFF Edge Server" },
        { id: "idp", label: "OAuth2 Identity Provider", shape: "hexagon" },
        { id: "db", label: "Session Redis", shape: "cylinder" },
      ],
      messages: [
        {
          id: "m1",
          from: "browser",
          to: "bff",
          label: "GET /auth/callback?code=xyz",
          kind: "sync",
          activate: true,
        },
        {
          id: "m2",
          from: "bff",
          to: "idp",
          label: "POST /oauth/token { code, verifier }",
          kind: "sync",
          activate: true,
        },
        {
          id: "m3",
          from: "idp",
          to: "idp",
          label: "verifyClientAssertion()",
          kind: "sync",
          activate: true,
        },
        {
          id: "m4",
          from: "idp",
          to: "idp",
          label: "claimsOk",
          kind: "return",
          deactivate: true,
        },
        {
          id: "m5",
          from: "idp",
          to: "bff",
          label: "200 { id_token, access_token }",
          kind: "return",
          deactivate: true,
        },
        {
          id: "m6",
          from: "bff",
          to: "db",
          label: "SETEX sess:123 3600",
          kind: "sync",
          activate: true,
        },
        {
          id: "m7",
          from: "db",
          to: "bff",
          label: "OK",
          kind: "return",
          deactivate: true,
        },
        {
          id: "m8",
          from: "bff",
          to: "browser",
          label: "302 Set-Cookie: __Host-sid",
          kind: "return",
          deactivate: true,
        },
      ],
    };

    const graph = compileMacro(oauthMacro);
    const resolver = createResolver();
    const solved = solveSceneGraph(graph, resolver);

    // Zero overlapping participant headers
    const headerIds = oauthMacro.participants.map((p) => `reg_part_${p.id}`);
    for (let i = 0; i < headerIds.length; i++) {
      for (let j = i + 1; j < headerIds.length; j++) {
        expect(
          boxesOverlap(
            solved.regions[headerIds[i]!]!.bounds,
            solved.regions[headerIds[j]!]!.bounds
          )
        ).toBe(false);
      }
    }

    // Cross-participant messages are strictly horizontal
    for (const mid of ["m1", "m2", "m5", "m6", "m7", "m8"]) {
      const p = solved.paths[`path_msg_${mid}`]!;
      expect(p.points[0]!.y).toBe(p.points[p.points.length - 1]!.y);
    }

    // Surgical JSON Patch highlight on Redis DB participant re-solves cleanly
    const patched = applySceneGraphPatch(graph, [
      {
        op: "add",
        path: "/entities/regions/reg_part_db/tokenOverrides",
        value: {
          fill: "{primitives.color.rose.50}",
          stroke: "{primitives.color.rose.500}",
        },
      },
    ]);
    const reSolved = solveSceneGraph(patched, resolver);
    expect(reSolved.regions.reg_part_db!.style.fill).toBe("#FFF1F2");
    expect(reSolved.regions.reg_part_db!.style.stroke).toBe("#F43F5E");
    expect(reSolved.regions.reg_part_db!.bounds).toEqual(
      solved.regions.reg_part_db!.bounds
    );
  });
});
