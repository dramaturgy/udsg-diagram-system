import { describe, expect, it } from "vitest";
import { isValidSceneGraph, type UniversalDiagramSceneGraph } from "@udsg/schema";
import {
  applySceneGraphPatch,
  compileMacro,
  JsonPatchError,
  ReferentialIntegrityError,
  validateReferentialIntegrity,
  type JsonPatchOperation,
} from "@udsg/compiler";

function createApiDbFlowchart(): UniversalDiagramSceneGraph {
  return compileMacro({
    macro: "flowchart",
    nodes: [
      { id: "api", label: "API Gateway" },
      { id: "db", label: "PostgreSQL", shape: "cylinder" },
    ],
    edges: [{ id: "api_db", from: "api", to: "db", label: "SQL" }],
  });
}

describe("RFC 6902 Patch Engine & Referential Integrity Gate", () => {
  it("applies surgical style, text, test/copy/move, and topological node-insertion patches", () => {
    const baseGraph = createApiDbFlowchart();
    const snapshot = structuredClone(baseGraph);

    // 1. Style highlight + label rename + RFC 6901 ~0/~1 escaped meta keys
    const styled = applySceneGraphPatch(baseGraph, [
      {
        op: "test",
        path: "/entities/glyphs/glyph_api/content/text",
        value: "API Gateway",
      },
      {
        op: "replace",
        path: "/entities/glyphs/glyph_api/content/text",
        value: "API Gateway v2",
      },
      {
        op: "add",
        path: "/entities/regions/reg_db/tokenOverrides",
        value: {
          fill: "{primitives.color.rose.50}",
          stroke: "{primitives.color.rose.500}",
        },
      },
      {
        op: "add",
        path: "/entities/regions/reg_db/meta/route~1path~0v1",
        value: "/db/primary",
      },
    ]);

    // Input remains strictly immutable
    expect(baseGraph).toEqual(snapshot);
    expect(isValidSceneGraph(styled)).toBe(true);
    expect(styled.entities.glyphs.glyph_api.content).toMatchObject({
      text: "API Gateway v2",
    });
    expect(styled.entities.regions.reg_db.tokenOverrides).toEqual({
      fill: "{primitives.color.rose.50}",
      stroke: "{primitives.color.rose.500}",
    });
    expect(styled.entities.regions.reg_db.meta?.["route/path~v1"]).toBe("/db/primary");

    // 2. Topological insertion: "Add a Redis cache between API and DB"
    const insertRedisPatch: JsonPatchOperation[] = [
      {
        op: "add",
        path: "/entities/regions/reg_redis",
        value: {
          id: "reg_redis",
          kind: "region",
          zIndex: 10,
          semanticRole: "entity.accent",
          fieldId: "field_root",
          definition: { mode: "parametric", shape: "cylinder" },
          clipChildren: false,
        },
      },
      {
        op: "add",
        path: "/entities/glyphs/glyph_redis",
        value: {
          id: "glyph_redis",
          kind: "glyph",
          zIndex: 11,
          semanticRole: "glyph.label.node",
          fieldId: "field_root",
          content: { contentType: "text", text: "Redis Cache", align: "center" },
        },
      },
      {
        op: "add",
        path: "/operators/constraints/-",
        value: {
          id: "cst_contain_redis",
          type: "contain",
          parentRegionId: "reg_redis",
          childIds: ["glyph_redis"],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.md",
        },
      },
      // Re-target existing API -> DB path to terminate at Redis
      {
        op: "replace",
        path: "/entities/paths/path_api_db/end/targetIds/0",
        value: "reg_redis",
      },
      // Add new Redis -> DB path (using copy + replace on id & endpoints)
      {
        op: "copy",
        from: "/entities/paths/path_api_db",
        path: "/entities/paths/path_redis_db",
      },
      {
        op: "replace",
        path: "/entities/paths/path_redis_db/id",
        value: "path_redis_db",
      },
      {
        op: "replace",
        path: "/entities/paths/path_redis_db/start/targetIds/0",
        value: "reg_redis",
      },
      {
        op: "replace",
        path: "/entities/paths/path_redis_db/end/targetIds/0",
        value: "reg_db",
      },
    ];

    const withRedis = applySceneGraphPatch(styled, insertRedisPatch);
    expect(isValidSceneGraph(withRedis)).toBe(true);
    expect(withRedis.entities.paths.path_api_db.end.targetIds).toEqual(["reg_redis"]);
    expect(withRedis.entities.paths.path_redis_db.start.targetIds).toEqual(["reg_redis"]);
    expect(withRedis.entities.paths.path_redis_db.end.targetIds).toEqual(["reg_db"]);
  });

  it("accepts a dual-axis IntervalConstraint pair targeting one derived Region (paddingToken + spanMode)", () => {
    const graph = createApiDbFlowchart();

    const withFrame = applySceneGraphPatch(graph, [
      {
        op: "add",
        path: "/entities/regions/reg_frame",
        value: {
          id: "reg_frame",
          kind: "region",
          zIndex: 20,
          semanticRole: "zone.frame",
          fieldId: "field_root",
          definition: { mode: "derived", sourceOperatorId: "cst_frame_x" },
          clipChildren: false,
        },
      },
      {
        op: "add",
        path: "/operators/constraints/-",
        value: {
          id: "cst_frame_x",
          type: "interval",
          targetRegionId: "reg_frame",
          axis: "x",
          startRefId: "reg_api",
          endRefId: "reg_db",
          thickness: "space.none",
          paddingToken: "space.xl",
          spanMode: "span",
        },
      },
      {
        op: "add",
        path: "/operators/constraints/-",
        value: {
          id: "cst_frame_y",
          type: "interval",
          targetRegionId: "reg_frame",
          axis: "y",
          startRefId: "reg_api",
          endRefId: "reg_db",
          thickness: "space.none",
          paddingToken: "space.sm",
          spanMode: "center",
        },
      },
    ]);

    expect(isValidSceneGraph(withFrame)).toBe(true);
    const intervals = withFrame.operators.constraints.filter(
      (c) => c.type === "interval"
    );
    expect(intervals).toHaveLength(2);
    // The input graph is untouched (no interval constraints in the base flowchart)
    expect(graph.operators.constraints.some((c) => c.type === "interval")).toBe(
      false
    );

    // A dangling second interval reference is still rejected
    expect(() =>
      applySceneGraphPatch(graph, [
        {
          op: "add",
          path: "/operators/constraints/-",
          value: {
            id: "cst_frame_broken",
            type: "interval",
            targetRegionId: "reg_db",
            axis: "x",
            startRefId: "reg_api",
            endRefId: "reg_missing",
            thickness: 8,
            spanMode: "at-end",
          },
        },
      ])
    ).toThrow(ReferentialIntegrityError);
  });

  describe("rejects edits that leave dangling EntityID references without mutating input", () => {
    it("rejects removing a Region still referenced by a Path or ContainConstraint", () => {
      // Case A: Region referenced by BOTH a Path endpoint and a ContainConstraint
      const graph = createApiDbFlowchart();
      const snapshot = structuredClone(graph);

      let caughtError: unknown;
      try {
        applySceneGraphPatch(graph, [{ op: "remove", path: "/entities/regions/reg_db" }]);
      } catch (err) {
        caughtError = err;
      }

      expect(caughtError).toBeInstanceOf(ReferentialIntegrityError);
      const issues = (caughtError as ReferentialIntegrityError).issues;
      expect(
        issues.some(
          (i) =>
            i.location === "/entities/paths/path_api_db/end/targetIds/0" &&
            i.referencedId === "reg_db"
        )
      ).toBe(true);
      expect(
        issues.some(
          (i) =>
            i.location.endsWith("/parentRegionId") && i.referencedId === "reg_db"
        )
      ).toBe(true);
      expect(graph).toEqual(snapshot);

      // Case B: Disconnected Region referenced ONLY by a ContainConstraint (no Path references)
      const disconnectedGraph = compileMacro({
        macro: "flowchart",
        nodes: [
          { id: "api", label: "API Gateway" },
          { id: "isolated", label: "Isolated Worker" },
        ],
        edges: [],
      });
      const disconnectedSnapshot = structuredClone(disconnectedGraph);

      expect(() =>
        applySceneGraphPatch(disconnectedGraph, [
          { op: "remove", path: "/entities/regions/reg_isolated" },
        ])
      ).toThrow(ReferentialIntegrityError);
      expect(disconnectedGraph).toEqual(disconnectedSnapshot);
    });

    it("rejects removing a Glyph still referenced by ContainConstraint or AnchorConstraint", () => {
      const graph = createApiDbFlowchart();
      const snapshot = structuredClone(graph);

      // glyph_db is referenced by cst_contain_db
      expect(() =>
        applySceneGraphPatch(graph, [{ op: "remove", path: "/entities/glyphs/glyph_db" }])
      ).toThrow(ReferentialIntegrityError);
      expect(graph).toEqual(snapshot);

      // glyph_edge_api_db is referenced by cst_anchor_edge_api_db
      expect(() =>
        applySceneGraphPatch(graph, [
          { op: "remove", path: "/entities/glyphs/glyph_edge_api_db" },
        ])
      ).toThrow(ReferentialIntegrityError);
      expect(graph).toEqual(snapshot);
    });

    it("rejects removing a Path still referenced by IntervalConstraint or AnchorConstraint", () => {
      const seqGraph = compileMacro({
        macro: "sequence",
        participants: [
          { id: "a", label: "A" },
          { id: "b", label: "B" },
        ],
        messages: [
          { id: "call", from: "a", to: "b", label: "req()", activate: true },
          { id: "ret", from: "b", to: "a", label: "res()", kind: "return", deactivate: true },
        ],
      });
      const snapshot = structuredClone(seqGraph);

      expect(() =>
        applySceneGraphPatch(seqGraph, [
          { op: "remove", path: "/entities/paths/path_msg_call" },
        ])
      ).toThrow(ReferentialIntegrityError);
      expect(seqGraph).toEqual(snapshot);
    });

    it("rejects dangling targetIds, missing tracks, orphaned derived Regions, and key/id mismatches", () => {
      const graph = createApiDbFlowchart();

      // Re-targeting Path to nonexistent entity
      expect(() =>
        applySceneGraphPatch(graph, [
          {
            op: "replace",
            path: "/entities/paths/path_api_db/end/targetIds/0",
            value: "reg_nonexistent",
          },
        ])
      ).toThrow(ReferentialIntegrityError);

      // Registry key !== entity.id mismatch
      expect(() =>
        applySceneGraphPatch(graph, [
          {
            op: "replace",
            path: "/entities/regions/reg_db/id",
            value: "reg_wrong_id",
          },
        ])
      ).toThrow(ReferentialIntegrityError);

      // Derived Region citing nonexistent BooleanGeometry / IntervalConstraint
      expect(() =>
        applySceneGraphPatch(graph, [
          {
            op: "add",
            path: "/entities/regions/reg_orphan_derived",
            value: {
              id: "reg_orphan_derived",
              kind: "region",
              zIndex: 4,
              semanticRole: "zone.overlap.intersection",
              fieldId: "field_root",
              definition: { mode: "derived", sourceOperatorId: "bool_missing" },
              clipChildren: false,
            },
          },
        ])
      ).toThrow(ReferentialIntegrityError);

      // Swimlane TrackConstraint citing removed track definition
      const swimlaneGraph = compileMacro({
        macro: "flowchart",
        lanes: [
          { id: "l1", label: "Lane 1" },
          { id: "l2", label: "Lane 2" },
        ],
        nodes: [
          { id: "n1", label: "Step 1", laneId: "l1" },
          { id: "n2", label: "Step 2", laneId: "l2" },
        ],
        edges: [{ from: "n1", to: "n2" }],
      });

      expect(() =>
        applySceneGraphPatch(swimlaneGraph, [
          { op: "remove", path: "/entities/fields/field_root/tracks/1" },
        ])
      ).toThrow(ReferentialIntegrityError);
    });

    it("accepts id-less AlignConstraints and rejects dangling or non-Region align entityIds", () => {
      const graph = createApiDbFlowchart();
      const snapshot = structuredClone(graph);

      // Valid: `id` omitted; both targets are existing Regions
      const aligned = applySceneGraphPatch(graph, [
        {
          op: "add",
          path: "/operators/constraints/-",
          value: {
            type: "align",
            entityIds: ["reg_api", "reg_db"],
            axis: "x",
            mode: "center",
          },
        },
      ]);
      expect(graph).toEqual(snapshot);
      expect(aligned.operators.constraints.at(-1)).toMatchObject({
        type: "align",
        entityIds: ["reg_api", "reg_db"],
      });

      // Dangling AlignConstraint entityId
      expect(() =>
        applySceneGraphPatch(graph, [
          {
            op: "add",
            path: "/operators/constraints/-",
            value: {
              id: "cst_align_broken",
              type: "align",
              entityIds: ["reg_api", "reg_missing"],
              axis: "x",
              mode: "center",
            },
          },
        ])
      ).toThrow(ReferentialIntegrityError);

      // Non-Region align target (Path is renderable but positioned in Pass 4)
      expect(() =>
        applySceneGraphPatch(graph, [
          {
            op: "add",
            path: "/operators/constraints/-",
            value: {
              id: "cst_align_path",
              type: "align",
              entityIds: ["reg_api", "path_api_db"],
              axis: "x",
              mode: "center",
            },
          },
        ])
      ).toThrow(ReferentialIntegrityError);

      // Non-Region align target (Glyph is renderable but positioned in Pass 4)
      expect(() =>
        applySceneGraphPatch(graph, [
          {
            op: "add",
            path: "/operators/constraints/-",
            value: {
              id: "cst_align_glyph",
              type: "align",
              entityIds: ["reg_api", "glyph_api"],
              axis: "y",
              mode: "start",
            },
          },
        ])
      ).toThrow(ReferentialIntegrityError);
    });

    it("enforces same-fieldId AlignConstraint consistency (accepts same-Field, rejects cross-Field; Finding A2)", () => {
      const region = (
        id: string,
        fieldId: string
      ): UniversalDiagramSceneGraph["entities"]["regions"][string] => ({
        id,
        kind: "region",
        zIndex: 1,
        semanticRole: "entity.primary",
        fieldId,
        clipChildren: false,
        definition: { mode: "parametric", shape: "rectangle" },
      });

      const build = (): UniversalDiagramSceneGraph => ({
        version: "1.0.0",
        rootFieldId: "field_root",
        themeId: "blueprint-light",
        entities: {
          fields: {
            field_root: {
              id: "field_root",
              kind: "field",
              zIndex: 0,
              semanticRole: "canvas.root",
              parentRegionId: null,
              mode: "topological",
              direction: "TB",
              collisionPolicy: "permeable",
            },
            field_sub: {
              id: "field_sub",
              kind: "field",
              zIndex: 1,
              semanticRole: "canvas.root",
              parentRegionId: "reg_host",
              mode: "cartesian",
              collisionPolicy: "permeable",
            },
          },
          regions: {
            reg_a: region("reg_a", "field_root"),
            reg_host: region("reg_host", "field_root"),
            reg_b: region("reg_b", "field_sub"),
          },
          paths: {},
          glyphs: {},
        },
        operators: { booleans: [], constraints: [] },
      });

      // Same-fieldId AlignConstraint in a topological field is accepted.
      const sameField = build();
      const withTopologicalAlign = applySceneGraphPatch(sameField, [
        {
          op: "add",
          path: "/operators/constraints/-",
          value: {
            id: "cst_align_topological",
            type: "align",
            entityIds: ["reg_a", "reg_host"],
            axis: "x",
            mode: "center",
          },
        },
      ]);
      expect(validateReferentialIntegrity(withTopologicalAlign).valid).toBe(true);
      expect(withTopologicalAlign.operators.constraints.at(-1)).toMatchObject({
        type: "align",
        entityIds: ["reg_a", "reg_host"],
      });

      // Same-fieldId AlignConstraint inside a nested Field is accepted.
      const nested = build();
      nested.operators.constraints.push({
        id: "cst_align_nested",
        type: "align",
        entityIds: ["reg_host", "reg_a"],
        axis: "y",
        mode: "start",
      });
      expect(validateReferentialIntegrity(nested).valid).toBe(true);

      // Cross-fieldId AlignConstraint (field_root anchor vs. nested field_sub
      // target) is rejected — reproducing Finding A2 pre-fix.
      const crossField = build();
      expect(() =>
        applySceneGraphPatch(crossField, [
          {
            op: "add",
            path: "/operators/constraints/-",
            value: {
              id: "cst_align_cross_field",
              type: "align",
              entityIds: ["reg_a", "reg_b"],
              axis: "x",
              mode: "center",
            },
          },
        ])
      ).toThrow(ReferentialIntegrityError);

      // The direct validator exposes the actionable issue location + reason.
      const crossFieldDirect = build();
      crossFieldDirect.operators.constraints.push({
        id: "cst_align_cross_field",
        type: "align",
        entityIds: ["reg_a", "reg_b"],
        axis: "x",
        mode: "center",
      });
      const result = validateReferentialIntegrity(crossFieldDirect);
      expect(result.valid).toBe(false);
      const issue = result.issues.find(
        (i) => i.referencedId === "reg_b"
      );
      expect(issue).toBeDefined();
      expect(issue?.location).toBe(
        "/operators/constraints/0/entityIds/1"
      );
      expect(issue?.reason).toMatch(/fieldId .* does not match/);
    });

    it("validates MountConstraint references: dangling IDs, self-mount, duplicates, cycles, fieldId mismatch, and contain/mount conflicts", () => {
      const base = (): UniversalDiagramSceneGraph => ({
        version: "1.0.0",
        rootFieldId: "field_root",
        themeId: "blueprint-light",
        entities: {
          fields: {
            field_root: {
              id: "field_root",
              kind: "field",
              zIndex: 0,
              semanticRole: "canvas.root",
              parentRegionId: null,
              mode: "cartesian",
              collisionPolicy: "permeable",
            },
            field_other: {
              id: "field_other",
              kind: "field",
              zIndex: 0,
              semanticRole: "canvas.root",
              parentRegionId: null,
              mode: "cartesian",
              collisionPolicy: "permeable",
            },
          },
          regions: {
            reg_comp: {
              id: "reg_comp",
              kind: "region",
              zIndex: 1,
              semanticRole: "entity.primary",
              fieldId: "field_root",
              clipChildren: false,
              definition: { mode: "parametric", shape: "rectangle" },
            },
            reg_port: {
              id: "reg_port",
              kind: "region",
              zIndex: 2,
              semanticRole: "entity.primary",
              fieldId: "field_root",
              clipChildren: false,
              definition: { mode: "parametric", shape: "rectangle" },
            },
            reg_far: {
              id: "reg_far",
              kind: "region",
              zIndex: 3,
              semanticRole: "entity.primary",
              fieldId: "field_other",
              clipChildren: false,
              definition: { mode: "parametric", shape: "rectangle" },
            },
          },
          paths: {},
          glyphs: {
            glyph_port: {
              id: "glyph_port",
              kind: "glyph",
              zIndex: 4,
              semanticRole: "glyph.label.node",
              fieldId: "field_root",
              content: { contentType: "text", text: "P", align: "center" },
            },
          },
        },
        operators: { booleans: [], constraints: [] },
      });

      const valid = base();
      valid.operators.constraints.push({
        id: "m_port",
        type: "mount",
        entityId: "reg_port",
        parentRegionId: "reg_comp",
        position: "right",
        at: 0.5,
      });
      expect(validateReferentialIntegrity(valid).valid).toBe(true);

      // A mounted Region may itself host a ContainConstraint (e.g. a tab holding a label).
      const mountWithChildren = base();
      mountWithChildren.operators.constraints.push(
        {
          id: "m_port",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_comp",
          position: "right",
        },
        {
          id: "c_port",
          type: "contain",
          parentRegionId: "reg_port",
          childIds: ["glyph_port"],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.md",
        }
      );
      expect(validateReferentialIntegrity(mountWithChildren).valid).toBe(true);

      // Dangling entityId
      const danglingEntity = base();
      danglingEntity.operators.constraints.push({
        id: "m",
        type: "mount",
        entityId: "reg_missing",
        parentRegionId: "reg_comp",
        position: "right",
      });
      expect(validateReferentialIntegrity(danglingEntity).valid).toBe(false);

      // Dangling parentRegionId
      const danglingParent = base();
      danglingParent.operators.constraints.push({
        id: "m",
        type: "mount",
        entityId: "reg_port",
        parentRegionId: "reg_missing",
        position: "right",
      });
      expect(validateReferentialIntegrity(danglingParent).valid).toBe(false);

      // Self-mount
      const selfMount = base();
      selfMount.operators.constraints.push({
        id: "m",
        type: "mount",
        entityId: "reg_port",
        parentRegionId: "reg_port",
        position: "right",
      });
      expect(validateReferentialIntegrity(selfMount).valid).toBe(false);

      // Duplicate mounted entityId
      const duplicate = base();
      duplicate.operators.constraints.push(
        {
          id: "m1",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_comp",
          position: "right",
        },
        {
          id: "m2",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_far",
          position: "left",
        }
      );
      expect(validateReferentialIntegrity(duplicate).valid).toBe(false);

      // Mount cycle (reg_port -> reg_comp -> reg_port)
      const cycle = base();
      cycle.operators.constraints.push(
        {
          id: "m1",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_comp",
          position: "right",
        },
        {
          id: "m2",
          type: "mount",
          entityId: "reg_comp",
          parentRegionId: "reg_port",
          position: "left",
        }
      );
      expect(validateReferentialIntegrity(cycle).valid).toBe(false);

      // Mismatched fieldIds
      const fieldMismatch = base();
      fieldMismatch.operators.constraints.push({
        id: "m",
        type: "mount",
        entityId: "reg_port",
        parentRegionId: "reg_far",
        position: "right",
      });
      expect(validateReferentialIntegrity(fieldMismatch).valid).toBe(false);

      // Order-independent contain/mount conflict: a Region claimed by BOTH a
      // ContainConstraint childIds entry and a mount.entityId is rejected no
      // matter which constraint appears first.
      const containFirst = base();
      containFirst.operators.constraints.push(
        {
          id: "c_conflict",
          type: "contain",
          parentRegionId: "reg_comp",
          childIds: ["reg_port"],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.md",
        },
        {
          id: "m_conflict",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_comp",
          position: "right",
        }
      );
      expect(validateReferentialIntegrity(containFirst).valid).toBe(false);

      const mountFirst = base();
      mountFirst.operators.constraints.push(
        {
          id: "m_conflict",
          type: "mount",
          entityId: "reg_port",
          parentRegionId: "reg_comp",
          position: "right",
        },
        {
          id: "c_conflict",
          type: "contain",
          parentRegionId: "reg_comp",
          childIds: ["reg_port"],
          layout: "stack_v",
          align: "center",
          paddingToken: "space.md",
        }
      );
      expect(validateReferentialIntegrity(mountFirst).valid).toBe(false);
    });

    it("rejects failed RFC 6902 test assertions, invalid pointers, and schema violations", () => {
      const graph = createApiDbFlowchart();

      expect(() =>
        applySceneGraphPatch(graph, [
          {
            op: "test",
            path: "/entities/glyphs/glyph_api/content/text",
            value: "Wrong Label",
          },
        ])
      ).toThrow(JsonPatchError);

      expect(() =>
        applySceneGraphPatch(graph, [
          { op: "remove", path: "/entities/regions/does_not_exist" },
        ])
      ).toThrow(JsonPatchError);

      expect(() =>
        applySceneGraphPatch(graph, [
          { op: "replace", path: "/version", value: "9.9.9" },
        ])
      ).toThrow(/failed schema validation/);
    });
  });
});

describe("EncloseConstraint referential integrity (Milestone-17 Iteration-1)", () => {
  const region = (id: string, fieldId: string): UniversalDiagramSceneGraph["entities"]["regions"][string] => ({
    id,
    kind: "region",
    zIndex: 1,
    semanticRole: "entity.primary",
    fieldId,
    clipChildren: false,
    definition: { mode: "parametric", shape: "rectangle" },
  });

  const base = (): UniversalDiagramSceneGraph => ({
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: {
        field_root: {
          id: "field_root",
          kind: "field",
          zIndex: 0,
          semanticRole: "canvas.root",
          parentRegionId: null,
          mode: "cartesian",
          collisionPolicy: "permeable",
        },
      },
      regions: {
        reg_a: region("reg_a", "field_root"),
        reg_b: region("reg_b", "field_root"),
      },
      paths: {},
      glyphs: {
        glyph_a: {
          id: "glyph_a",
          kind: "glyph",
          zIndex: 2,
          semanticRole: "glyph.label.node",
          fieldId: "field_root",
          content: { contentType: "text", text: "A", align: "center" },
        },
      },
    },
    operators: { booleans: [], constraints: [] },
  });

  it("accepts a Region-to-Region enclose and rejects dangling/self/non-Region references", () => {
    const valid = base();
    valid.operators.constraints.push({
      id: "cst_enclose",
      type: "enclose",
      entityId: "reg_a",
      targetId: "reg_b",
      axis: "x",
    });
    expect(validateReferentialIntegrity(valid).valid).toBe(true);

    const danglingEntity = base();
    danglingEntity.operators.constraints.push({
      id: "cst_enclose",
      type: "enclose",
      entityId: "ghost",
      targetId: "reg_b",
      axis: "x",
    });
    expect(validateReferentialIntegrity(danglingEntity).valid).toBe(false);

    const danglingTarget = base();
    danglingTarget.operators.constraints.push({
      id: "cst_enclose",
      type: "enclose",
      entityId: "reg_a",
      targetId: "ghost",
      axis: "x",
    });
    expect(validateReferentialIntegrity(danglingTarget).valid).toBe(false);

    const self = base();
    self.operators.constraints.push({
      id: "cst_enclose",
      type: "enclose",
      entityId: "reg_a",
      targetId: "reg_a",
      axis: "x",
    });
    expect(validateReferentialIntegrity(self).valid).toBe(false);

    const glyphEntity = base();
    glyphEntity.operators.constraints.push({
      id: "cst_enclose",
      type: "enclose",
      entityId: "glyph_a",
      targetId: "reg_b",
      axis: "x",
    });
    expect(validateReferentialIntegrity(glyphEntity).valid).toBe(false);
  });
});
