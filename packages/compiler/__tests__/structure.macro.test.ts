import { describe, expect, it } from "vitest";
import { isValidSceneGraph, validateSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";
import {
  compileDiagramInput,
  compileMacro,
  validateReferentialIntegrity,
  type StructureMacroInput,
  type StructureRelationshipKind,
} from "@udsg/compiler";

const DASHED = "{primitives.border.dash.dashed}";
const NO_RADIUS = "{primitives.radius.none}";

const ALL_KINDS = [
  "class",
  "interface",
  "enum",
  "object",
  "stereotype",
  "metaclass",
  "node",
  "artifact",
] as const;

const ALL_RELATIONSHIPS: StructureRelationshipKind[] = [
  "association",
  "directed_association",
  "inheritance",
  "realization",
  "aggregation",
  "composition",
  "dependency",
  "include",
  "extend",
  "deploy",
];

function solve(graph: ReturnType<typeof compileMacro>) {
  const resolver = new DesignTokenResolver(loadThemeDictionary(graph.themeId));
  return solveSceneGraph(graph, resolver);
}

describe("Structure Macro Compiler (Milestone-18 §1 — leaf classifiers)", () => {
  it("compiles all 8 leaf classifier kinds with auto stereotypes, object underline, and icon+stereotype header rows", () => {
    const macro: StructureMacroInput = {
      macro: "structure",
      themeId: "blueprint-light",
      direction: "TB",
      nodes: [
        { id: "plain_class", kind: "class", label: "PlainClass" },
        { id: "iface", kind: "interface", label: "Serializable" },
        { id: "enum_kind", kind: "enum", label: "GrantType" },
        { id: "obj", kind: "object", label: "tokenStore: TokenStore" },
        { id: "profile", kind: "stereotype", label: "Service" },
        { id: "meta", kind: "metaclass", label: "Auditable" },
        { id: "svc_node", kind: "node", label: "auth-node-01" },
        { id: "artifact", kind: "artifact", label: "auth-lib.jar" },
        { id: "overridden", kind: "class", label: "Audited", stereotype: "audit" },
        { id: "suppressed", kind: "interface", label: "Muted", stereotype: "" },
        {
          id: "icon_stereo",
          kind: "interface",
          label: "Runnable",
          icon: "settings",
        },
      ],
      relationships: [{ from: "plain_class", to: "iface", kind: "realization" }],
    };

    const graph = compileMacro(macro);

    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // Root Field is a topological classifier graph.
    expect(graph.entities.fields.field_root).toMatchObject({
      kind: "field",
      parentRegionId: null,
      mode: "topological",
      direction: "TB",
      collisionPolicy: "permeable",
      meta: { sourceMacro: "structure" },
    });

    // Every leaf kind is a sharp-cornered frame.
    for (const kind of ALL_KINDS) {
      const id =
        kind === "class"
          ? "plain_class"
          : kind === "interface"
            ? "iface"
            : kind === "enum"
              ? "enum_kind"
              : kind === "object"
                ? "obj"
                : kind === "stereotype"
                  ? "profile"
                  : kind === "metaclass"
                    ? "meta"
                    : kind === "node"
                      ? "svc_node"
                      : "artifact";
      const region = graph.entities.regions[`reg_node_${id}`]!;
      expect(region, `reg_node_${id}`).toBeDefined();
      expect(region.tokenOverrides?.cornerRadius).toBe(NO_RADIUS);
      expect(region.meta).toMatchObject({ sourceMacro: "structure", kind });
    }

    // Auto stereotypes (guillemet-wrapped) for the kinds that define one.
    const stereoText = (nodeId: string): string | undefined => {
      const g = graph.entities.glyphs[`glyph_stereo_${nodeId}`];
      return g && g.content.contentType === "text" ? g.content.text : undefined;
    };
    expect(stereoText("iface")).toBe("\u2039interface\u203A");
    expect(stereoText("enum_kind")).toBe("\u2039enumeration\u203A");
    expect(stereoText("profile")).toBe("\u2039stereotype\u203A");
    expect(stereoText("meta")).toBe("\u2039metaclass\u203A");
    expect(stereoText("svc_node")).toBe("\u2039node\u203A");
    expect(stereoText("artifact")).toBe("\u2039artifact\u203A");
    // `class` and `object` have no auto stereotype.
    expect(stereoText("plain_class")).toBeUndefined();
    expect(stereoText("obj")).toBeUndefined();

    // `stereotype` override replaces the auto value; `""` suppresses it.
    expect(stereoText("overridden")).toBe("audit");
    expect(stereoText("suppressed")).toBeUndefined();

    // `object` underlines its name glyph.
    const objectLabel = graph.entities.glyphs.glyph_node_obj!;
    expect(objectLabel.content).toMatchObject({
      contentType: "text",
      text: "tokenStore: TokenStore",
      decoration: "underline",
    });

    // `icon` + auto stereotype wraps `[icon, label]` in a transparent stack_h row
    // below the stereotype line.
    expect(graph.entities.glyphs.glyph_icon_icon_stereo?.content).toEqual({
      contentType: "vector_icon",
      iconKey: "settings",
      aspectRatio: 1,
    });
    const headerRow = graph.entities.regions.reg_header_row_icon_stereo!;
    expect(headerRow).toBeDefined();
    expect(headerRow.tokenOverrides).toMatchObject({ fill: "none" });
    const rowContain = graph.operators.constraints.find(
      (c) => c.id === "cst_contain_header_row_icon_stereo"
    );
    expect(rowContain).toMatchObject({
      type: "contain",
      parentRegionId: "reg_header_row_icon_stereo",
      childIds: ["glyph_icon_icon_stereo", "glyph_node_icon_stereo"],
      layout: "stack_h",
      align: "center",
    });
    // Header (name compartment) stacks the stereotype above the icon row.
    const nodeContain = graph.operators.constraints.find(
      (c) => c.id === "cst_contain_node_icon_stereo"
    );
    expect(nodeContain).toMatchObject({
      type: "contain",
      parentRegionId: "reg_node_icon_stereo",
      childIds: ["glyph_stereo_icon_stereo", "reg_header_row_icon_stereo"],
      layout: "stack_v",
      paddingToken: "space.md",
    });

    // Deterministic output + `compileDiagramInput` passthrough.
    expect(compileMacro(macro)).toEqual(graph);
    expect(compileDiagramInput(graph)).toEqual(graph);
  });

  it("compiles all 10 relationship presets with marker/dash presets, overrides, and t=0.15/0.85 multiplicities", () => {
    const macro: StructureMacroInput = {
      macro: "structure",
      direction: "LR",
      nodes: [
        { id: "a", kind: "class", label: "A" },
        { id: "b", kind: "class", label: "B" },
      ],
      relationships: [
        { from: "a", to: "b", kind: "association" },
        { from: "a", to: "b", kind: "directed_association" },
        { from: "a", to: "b", kind: "inheritance" },
        { from: "a", to: "b", kind: "realization" },
        { from: "a", to: "b", kind: "aggregation" },
        { from: "a", to: "b", kind: "composition" },
        { from: "a", to: "b", kind: "dependency" },
        { from: "a", to: "b", kind: "include" },
        { from: "a", to: "b", kind: "extend" },
        { from: "a", to: "b", kind: "deploy" },
      ],
    };

    const graph = compileMacro(macro);
    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph).valid).toBe(true);

    const expected: Record<
      StructureRelationshipKind,
      { start: string; end: string; dashed: boolean; label?: string }
    > = {
      association: { start: "none", end: "none", dashed: false },
      directed_association: { start: "none", end: "arrow_open", dashed: false },
      inheritance: { start: "none", end: "triangle_hollow", dashed: false },
      realization: { start: "none", end: "triangle_hollow", dashed: true },
      aggregation: { start: "diamond_hollow", end: "none", dashed: false },
      composition: { start: "diamond", end: "none", dashed: false },
      dependency: { start: "none", end: "arrow_open", dashed: true },
      include: { start: "none", end: "arrow_open", dashed: true, label: "\u2039include\u203A" },
      extend: { start: "none", end: "arrow_open", dashed: true, label: "\u2039extend\u203A" },
      deploy: { start: "none", end: "arrow_open", dashed: true, label: "\u2039deploy\u203A" },
    };

    ALL_RELATIONSHIPS.forEach((kind, idx) => {
      const relId = idx === 0 ? "a_to_b" : `a_to_b_${idx}`;
      const path = graph.entities.paths[`path_${relId}`]!;
      expect(path, kind).toBeDefined();
      expect(path).toMatchObject({
        semanticRole: "connector.sync",
        curveType: "orthogonal",
        startMarker: expected[kind].start,
        endMarker: expected[kind].end,
        start: { targetIds: ["reg_node_a"] },
        end: { targetIds: ["reg_node_b"] },
      });
      // Dashed UML lines stay neutral via `connector.sync` + a strokeDash override.
      if (expected[kind].dashed) {
        expect(path.tokenOverrides?.strokeDash, kind).toBe(DASHED);
      } else {
        expect(path.tokenOverrides?.strokeDash, kind).toBeUndefined();
      }

      // `include` / `extend` / `deploy` carry a default guillemet label.
      const labelGlyph = graph.entities.glyphs[`glyph_rel_${relId}`];
      if (expected[kind].label) {
        expect(labelGlyph?.content).toMatchObject({ text: expected[kind].label });
      } else {
        expect(labelGlyph).toBeUndefined();
      }
    });

    // Explicit marker overrides replace the preset on either end.
    const overrideGraph = compileMacro({
      macro: "structure",
      nodes: [
        { id: "a", kind: "class", label: "A" },
        { id: "b", kind: "class", label: "B" },
      ],
      relationships: [
        {
          from: "a",
          to: "b",
          kind: "inheritance",
          fromMarker: "arrow_filled",
          toMarker: "bar",
        },
      ],
    });
    expect(overrideGraph.entities.paths.path_a_to_b).toMatchObject({
      startMarker: "arrow_filled",
      endMarker: "bar",
    });

    // Multiplicity labels anchor at t = 0.15 / 0.85 with no hardcoded offset.
    const multiGraph = compileMacro({
      macro: "structure",
      nodes: [
        { id: "a", kind: "class", label: "A" },
        { id: "b", kind: "class", label: "B" },
      ],
      relationships: [
        {
          id: "rel_gen",
          from: "a",
          to: "b",
          kind: "composition",
          fromMultiplicity: "1",
          toMultiplicity: "1..*",
          label: "extends",
        },
      ],
    });
    expect(multiGraph.entities.paths.path_rel_gen).toBeDefined();
    const anchors = multiGraph.operators.constraints.filter(
      (c) => c.type === "anchor" && c.targetId === "path_rel_gen"
    );
    expect(anchors).toHaveLength(3);
    expect(anchors).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ entityId: "glyph_rel_rel_gen", position: 0.5 }),
        expect.objectContaining({ entityId: "glyph_rel_rel_gen_from_mult", position: 0.15 }),
        expect.objectContaining({ entityId: "glyph_rel_rel_gen_to_mult", position: 0.85 }),
      ])
    );
    for (const anchor of anchors) {
      expect(anchor).not.toHaveProperty("offset");
    }
  });

  it("compiles compartmented nodes into a transparent outer frame over flush seam bands", () => {
    const macro: StructureMacroInput = {
      macro: "structure",
      nodes: [
        {
          id: "oauth_client",
          kind: "class",
          label: "OAuthClient",
          compartments: [
            { items: ["- id: string", "+ redirectUri: URI"] },
            { items: ["+ authorize(): Redirect"] },
            { items: [] },
          ],
        },
      ],
    };

    const graph = compileMacro(macro);
    expect(validateSceneGraph(graph).valid).toBe(true);

    // Transparent outer frame paints the crisp border on top.
    const wrapper = graph.entities.regions.reg_node_oauth_client!;
    expect(wrapper.zIndex).toBe(11);
    expect(wrapper.tokenOverrides).toMatchObject({
      fill: "none",
      cornerRadius: NO_RADIUS,
    });

    const wrapperContain = graph.operators.constraints.find(
      (c) => c.id === "cst_contain_node_oauth_client"
    );
    expect(wrapperContain).toMatchObject({
      type: "contain",
      parentRegionId: "reg_node_oauth_client",
      childIds: [
        "reg_comp_oauth_client_header",
        "reg_comp_oauth_client_0",
        "reg_comp_oauth_client_1",
        "reg_comp_oauth_client_2",
      ],
      layout: "stack_v",
      align: "stretch",
      paddingToken: "space.none",
      gapToken: "space.none",
    });

    // Header + body bands share the node fill with hairline neutral seams.
    for (const bandId of [
      "reg_comp_oauth_client_header",
      "reg_comp_oauth_client_0",
      "reg_comp_oauth_client_1",
      "reg_comp_oauth_client_2",
    ]) {
      const band = graph.entities.regions[bandId]!;
      expect(band, bandId).toBeDefined();
      expect(band.zIndex).toBe(10);
      expect(band.semanticRole).toBe("entity.primary");
      expect(band.tokenOverrides).toMatchObject({
        stroke: "{primitives.color.neutral.400}",
        strokeWidth: "{primitives.border.width.hairline}",
        cornerRadius: NO_RADIUS,
      });
    }

    // Header band centers the name; body bands left-align joined items.
    expect(
      graph.operators.constraints.find(
        (c) => c.id === "cst_contain_comp_oauth_client_header"
      )
    ).toMatchObject({ layout: "stack_v", align: "center", paddingToken: "space.md" });
    expect(
      graph.operators.constraints.find(
        (c) => c.id === "cst_contain_comp_oauth_client_0"
      )
    ).toMatchObject({ layout: "stack_v", align: "start", paddingToken: "space.md" });

    expect(graph.entities.glyphs.glyph_comp_oauth_client_0?.content).toMatchObject({
      contentType: "text",
      text: "- id: string\n+ redirectUri: URI",
      align: "left",
    });
    // Empty `items: []` yields a compact blank band.
    expect(graph.entities.glyphs.glyph_comp_oauth_client_2?.content).toMatchObject({
      contentType: "text",
      text: "",
      align: "left",
    });

    // Flush solve: the outer frame encloses every band, and bands share edges.
    const solved = solve(graph);
    const wb = solved.regions.reg_node_oauth_client!.bounds;
    const bandBoxes = [
      solved.regions.reg_comp_oauth_client_header!.bounds,
      solved.regions.reg_comp_oauth_client_0!.bounds,
      solved.regions.reg_comp_oauth_client_1!.bounds,
      solved.regions.reg_comp_oauth_client_2!.bounds,
    ];
    for (const box of bandBoxes) {
      expect(box.x).toBeCloseTo(wb.x, 2);
      expect(box.width).toBeCloseTo(wb.width, 2);
      expect(box.y).toBeGreaterThanOrEqual(wb.y - 0.01);
      expect(box.y + box.height).toBeLessThanOrEqual(wb.y + wb.height + 0.01);
    }
    expect(bandBoxes[0]!.y + bandBoxes[0]!.height).toBeCloseTo(bandBoxes[1]!.y, 2);
    expect(bandBoxes[1]!.y + bandBoxes[1]!.height).toBeCloseTo(bandBoxes[2]!.y, 2);
    expect(bandBoxes[2]!.y + bandBoxes[2]!.height).toBeCloseTo(bandBoxes[3]!.y, 2);
  });

  it("solves compartmented classifiers, multiplicities, and notes with zero layout warnings", () => {
    const macro: StructureMacroInput = {
      macro: "structure",
      themeId: "blueprint-light",
      direction: "TB",
      nodes: [
        {
          id: "abstract_client",
          kind: "interface",
          label: "AbstractClient",
          compartments: [{ items: ["+ authorize(): Redirect"] }],
        },
        {
          id: "oauth_client",
          kind: "class",
          label: "OAuthClient",
          icon: "monitor",
          stereotype: "entity",
          compartments: [
            { items: ["- id: string", "+ redirectUri: URI"] },
            { items: ["+ authorize(): Redirect"] },
          ],
        },
        {
          id: "token_store",
          kind: "object",
          label: "tokenStore: TokenStore",
          compartments: [{ items: ["+ tokens: Map"] }],
        },
        {
          id: "auth_enum",
          kind: "enum",
          label: "GrantType",
          compartments: [{ items: ["AUTHORIZATION_CODE", "CLIENT_CREDENTIALS"] }],
        },
      ],
      relationships: [
        {
          id: "rel_gen",
          from: "oauth_client",
          to: "abstract_client",
          kind: "inheritance",
          fromMultiplicity: "1",
          toMultiplicity: "1..*",
          label: "extends",
        },
        {
          from: "oauth_client",
          to: "token_store",
          kind: "composition",
          fromMultiplicity: "1",
          toMultiplicity: "0..*",
        },
        { from: "oauth_client", to: "auth_enum", kind: "dependency" },
      ],
      notes: [
        {
          id: "note_pkce",
          text: "PKCE required for public clients",
          attachTo: "oauth_client",
          side: "left",
        },
      ],
    };

    const graph = compileMacro(macro);
    expect(isValidSceneGraph(graph)).toBe(true);

    const solved = solve(graph);
    expect(solved.warnings).toEqual([]);
    expect(solved.canvasBounds.width).toBeGreaterThan(0);
    expect(solved.canvasBounds.height).toBeGreaterThan(0);

    // Note region is a folded-corner sticky with a contained text glyph.
    expect(graph.entities.regions.reg_note_note_pkce?.definition).toEqual({
      mode: "parametric",
      shape: "folded_corner",
    });
    expect(graph.entities.glyphs.glyph_note_note_pkce?.content).toMatchObject({
      contentType: "text",
      text: "PKCE required for public clients",
    });

    // Note callout is a dashed neutral orthogonal path with no arrowheads.
    const notePath = graph.entities.paths.path_note_note_pkce_to_oauth_client!;
    expect(notePath).toMatchObject({
      semanticRole: "connector.sync",
      curveType: "orthogonal",
      startMarker: "none",
      endMarker: "none",
      tokenOverrides: {
        strokeDash: DASHED,
        stroke: "{primitives.color.neutral.400}",
      },
    });
    // `side: "left"` in TB mode ranks the note before its host.
    expect(notePath.start.targetIds).toEqual(["reg_note_note_pkce"]);
    expect(notePath.end.targetIds).toEqual(["reg_node_oauth_client"]);
  });

  it("rejects malformed structure macro inputs with [UDSG StructureMacro] diagnostics", () => {
    // No nodes.
    expect(() =>
      compileMacro({ macro: "structure", nodes: [] })
    ).toThrow(/\[UDSG StructureMacro\] Structure diagram requires at least one node/);

    // Container kinds are not part of the Session-2 leaf classifier set.
    for (const kind of ["package", "component", "part"]) {
      expect(() =>
        compileMacro({
          macro: "structure",
          nodes: [{ id: "x", kind: kind as never, label: "X" }],
        })
      ).toThrow(/invalid kind/);
    }

    // Invalid direction / note side.
    expect(() =>
      compileMacro({
        macro: "structure",
        direction: "XX" as never,
        nodes: [{ id: "a", kind: "class", label: "A" }],
      })
    ).toThrow(/Invalid direction/);

    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "a", kind: "class", label: "A" }],
        notes: [{ id: "n1", text: "hi", attachTo: "a", side: "up" as never }],
      })
    ).toThrow(/invalid side/);

    // Invalid / duplicate ids.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "bad id!", kind: "class", label: "A" }],
      })
    ).toThrow(/Invalid node id/);

    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          { id: "a", kind: "class", label: "A" },
          { id: "a", kind: "class", label: "A2" },
        ],
      })
    ).toThrow(/Duplicate node id/);

    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          { id: "a", kind: "class", label: "A" },
          { id: "b", kind: "class", label: "B" },
        ],
        relationships: [
          { id: "rel", from: "a", to: "b", kind: "association" },
          { id: "rel", from: "b", to: "a", kind: "association" },
        ],
      })
    ).toThrow(/Duplicate relationship id/);

    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "a", kind: "class", label: "A" }],
        notes: [
          { id: "n", text: "one", attachTo: "a" },
          { id: "n", text: "two", attachTo: "a" },
        ],
      })
    ).toThrow(/Duplicate note id/);

    // Unknown relationship / note targets + invalid relationship kind.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "a", kind: "class", label: "A" }],
        relationships: [{ from: "a", to: "missing", kind: "association" }],
      })
    ).toThrow(/unknown target/);

    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "a", kind: "class", label: "A" }],
        relationships: [{ from: "a", to: "a", kind: "bogus" as never }],
      })
    ).toThrow(/invalid kind/);

    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "a", kind: "class", label: "A" }],
        notes: [{ id: "n1", text: "hi", attachTo: "missing" }],
      })
    ).toThrow(/unknown attachTo/);

    // Malformed compartments.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          {
            id: "a",
            kind: "class",
            label: "A",
            compartments: [{ items: [1 as never] }],
          },
        ],
      })
    ).toThrow(/items.*array of strings/);
  });

  it("is byte-deterministic across repeated compilations", () => {
    const macro: StructureMacroInput = {
      macro: "structure",
      direction: "TB",
      nodes: [
        { id: "a", kind: "class", label: "A", compartments: [{ items: ["x"] }] },
        { id: "b", kind: "interface", label: "B" },
      ],
      relationships: [
        { from: "a", to: "b", kind: "realization" },
        { from: "b", to: "a", kind: "dependency", toMultiplicity: "*" },
      ],
      notes: [{ id: "n", text: "note", attachTo: "a", side: "right" }],
    };

    const first = compileMacro(macro);
    const second = compileMacro(macro);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(first).toEqual(second);
  });
});
