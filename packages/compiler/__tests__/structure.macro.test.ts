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
  "package",
  "component",
  "part",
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
  it("compiles all 11 classifier kinds with auto stereotypes, object underline, and icon+stereotype header rows", () => {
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
        { id: "pkg_k", kind: "package", label: "pkg" },
        { id: "comp_k", kind: "component", label: "Comp" },
        { id: "part_k", kind: "part", label: "p: P" },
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
    const kindToId: Record<(typeof ALL_KINDS)[number], string> = {
      class: "plain_class",
      interface: "iface",
      enum: "enum_kind",
      object: "obj",
      stereotype: "profile",
      metaclass: "meta",
      node: "svc_node",
      artifact: "artifact",
      package: "pkg_k",
      component: "comp_k",
      part: "part_k",
    };
    for (const kind of ALL_KINDS) {
      const id = kindToId[kind];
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
    expect(stereoText("comp_k")).toBe("\u2039component\u203A");
    // `class` / `object` / `package` / `part` have no auto stereotype.
    expect(stereoText("plain_class")).toBeUndefined();
    expect(stereoText("obj")).toBeUndefined();
    expect(stereoText("pkg_k")).toBeUndefined();
    expect(stereoText("part_k")).toBeUndefined();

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

    // Invalid kind.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "x", kind: "bogus" as never, label: "X" }],
      })
    ).toThrow(/invalid kind/);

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

describe("Structure Macro Compiler (Milestone-18 §2 — containers, tabs, ports & composite structure)", () => {
  const SOLID = "{primitives.border.dash.solid}";

  it("compiles package containers (empty, populated, nested) with a sharp zone.boundary body + top tab", () => {
    const macro: StructureMacroInput = {
      macro: "structure",
      themeId: "blueprint-light",
      direction: "TB",
      nodes: [
        { id: "cls_a", kind: "class", label: "A", parent: "pkg_core" },
        { id: "pkg_core", kind: "package", label: "core" },
        { id: "pkg_solo", kind: "package", label: "solo" },
        { id: "pkg_ext", kind: "package", label: "external", parent: "pkg_root" },
        { id: "pkg_root", kind: "package", label: "root" },
      ],
    };

    const graph = compileMacro(macro);
    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // Populated package: sharp `zone.boundary` free container.
    const coreBody = graph.entities.regions.reg_node_pkg_core!;
    expect(coreBody).toMatchObject({
      zIndex: 2,
      semanticRole: "zone.boundary",
      meta: { sourceMacro: "structure", kind: "package", role: "container" },
    });
    expect(coreBody.tokenOverrides).toMatchObject({
      cornerRadius: NO_RADIUS,
      strokeDash: SOLID,
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_container_pkg_core")
    ).toMatchObject({
      type: "contain",
      parentRegionId: "reg_node_pkg_core",
      childIds: ["reg_node_cls_a"],
      layout: "free",
      paddingToken: "space.xl",
    });

    // Sharp `rectangle` tab mounted on top, holding the name glyph.
    expect(graph.entities.regions.reg_pkg_tab_pkg_core?.tokenOverrides).toMatchObject({
      cornerRadius: NO_RADIUS,
    });
    expect(graph.entities.glyphs.glyph_node_pkg_core?.content).toMatchObject({ text: "core" });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_pkg_tab_pkg_core")
    ).toMatchObject({ layout: "stack_v", paddingToken: "space.xs" });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_mount_pkg_tab_pkg_core")
    ).toMatchObject({
      type: "mount",
      entityId: "reg_pkg_tab_pkg_core",
      parentRegionId: "reg_node_pkg_core",
      position: "top",
      at: 0.5,
    });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_enclose_pkg_tab_pkg_core")
    ).toMatchObject({
      type: "enclose",
      entityId: "reg_pkg_tab_pkg_core",
      targetId: "reg_node_pkg_core",
      axis: "x",
    });

    // Empty package: sharp body with no contain, but still a tab.
    expect(graph.entities.regions.reg_node_pkg_solo).toMatchObject({
      semanticRole: "zone.boundary",
    });
    expect(
      graph.operators.constraints.find(
        (c) => c.type === "contain" && c.parentRegionId === "reg_node_pkg_solo"
      )
    ).toBeUndefined();
    expect(graph.entities.regions.reg_pkg_tab_pkg_solo).toBeDefined();
    expect(graph.entities.glyphs.glyph_node_pkg_solo?.content).toMatchObject({ text: "solo" });

    // Nested: `pkg_ext` is a free child of `pkg_root`.
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_container_pkg_root")
    ).toMatchObject({ layout: "free", childIds: ["reg_node_pkg_ext"] });

    // Solve: the outer package encloses its nested child; tabs straddle the top.
    const solved = solve(graph);
    expect(solved.warnings).toEqual([]);
    const root = solved.regions.reg_node_pkg_root!.bounds;
    const ext = solved.regions.reg_node_pkg_ext!.bounds;
    expect(root.x).toBeLessThanOrEqual(ext.x + 0.01);
    expect(root.y).toBeLessThanOrEqual(ext.y + 0.01);
    expect(root.x + root.width).toBeGreaterThanOrEqual(ext.x + ext.width - 0.01);
    expect(root.y + root.height).toBeGreaterThanOrEqual(ext.y + ext.height - 0.01);

    const coreBox = solved.regions.reg_node_pkg_core!.bounds;
    const coreTab = solved.regions.reg_pkg_tab_pkg_core!.bounds;
    expect(coreTab.x + coreTab.width / 2).toBeCloseTo(coreBox.x + coreBox.width / 2, 2);
    expect(coreTab.y + coreTab.height / 2).toBeCloseTo(coreBox.y, 2);

    // Deterministic output.
    expect(compileMacro(macro)).toEqual(graph);
  });

  it("draws two decorative `component` left tabs by default, honors `tabs: false`, and suppresses them beside a left port", () => {
    const macro: StructureMacroInput = {
      macro: "structure",
      themeId: "blueprint-light",
      nodes: [
        { id: "comp_on", kind: "component", label: "On" },
        { id: "comp_off", kind: "component", label: "Off", tabs: false },
        {
          id: "comp_port",
          kind: "component",
          label: "WithPort",
          ports: [{ id: "l", position: "left", at: 0.5 }],
        },
      ],
    };

    const graph = compileMacro(macro);
    expect(validateSceneGraph(graph).valid).toBe(true);

    // Auto stereotype + tabs on by default.
    expect(graph.entities.glyphs.glyph_stereo_comp_on?.content).toMatchObject({
      text: "\u2039component\u203A",
    });
    for (const idx of [0, 1] as const) {
      expect(graph.entities.regions[`reg_comp_tab_comp_on_${idx}`]?.definition).toMatchObject({
        mode: "parametric",
        shape: "rectangle",
        width: 12,
        height: 6,
      });
    }
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_mount_comp_tab_comp_on_0")
    ).toMatchObject({ type: "mount", parentRegionId: "reg_node_comp_on", position: "left", at: 0.22 });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_mount_comp_tab_comp_on_1")
    ).toMatchObject({ at: 0.4 });

    // `tabs: false` -> no tabs.
    expect(graph.entities.regions.reg_comp_tab_comp_off_0).toBeUndefined();
    expect(graph.entities.regions.reg_comp_tab_comp_off_1).toBeUndefined();

    // A left port suppresses the decorative tabs (never overlaps a real port).
    expect(graph.entities.regions.reg_comp_tab_comp_port_0).toBeUndefined();
    expect(graph.entities.regions.reg_port_comp_port_l).toBeDefined();

    expect(solve(graph).warnings).toEqual([]);
  });

  it("compiles `part` + `ports[]` composite structure with port-targeted relationships", () => {
    const macro: StructureMacroInput = {
      macro: "structure",
      themeId: "blueprint-light",
      direction: "TB",
      nodes: [
        {
          id: "ctx",
          kind: "class",
          label: "AuthContext",
          ports: [
            { id: "p_in", position: "left", at: 0.5, label: "in" },
            { id: "p_out", position: "right", at: 0.5 },
          ],
        },
        { id: "part_engine", kind: "part", label: "engine: Engine", parent: "ctx" },
        { id: "part_cache", kind: "part", label: "cache: Cache", parent: "ctx" },
      ],
      relationships: [
        { from: "ctx.p_in", to: "part_engine", kind: "directed_association" },
        { from: "part_engine", to: "part_cache", kind: "association" },
        { from: "part_engine", to: "ctx.p_out", kind: "directed_association" },
      ],
    };

    const graph = compileMacro(macro);
    expect(validateSceneGraph(graph).valid).toBe(true);
    expect(validateReferentialIntegrity(graph)).toEqual({ valid: true, issues: [] });

    // `part` renders as a sharp classifier box with no auto stereotype.
    const partRegion = graph.entities.regions.reg_node_part_engine!;
    expect(partRegion.tokenOverrides?.cornerRadius).toBe(NO_RADIUS);
    expect(partRegion.meta).toMatchObject({ sourceMacro: "structure", kind: "part" });
    expect(graph.entities.glyphs.glyph_stereo_part_engine).toBeUndefined();
    expect(graph.entities.glyphs.glyph_node_part_engine?.content).toMatchObject({
      text: "engine: Engine",
    });

    // Labeled port: a mounted Region with a contained label glyph.
    expect(graph.entities.regions.reg_port_ctx_p_in).toMatchObject({ zIndex: 11 });
    expect(graph.entities.glyphs.glyph_port_ctx_p_in?.content).toMatchObject({ text: "in" });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_contain_port_ctx_p_in")
    ).toMatchObject({ layout: "stack_v", paddingToken: "space.xs" });
    expect(
      graph.operators.constraints.find((c) => c.id === "cst_mount_port_ctx_p_in")
    ).toMatchObject({
      type: "mount",
      entityId: "reg_port_ctx_p_in",
      parentRegionId: "reg_node_ctx",
      position: "left",
      at: 0.5,
    });

    // Bare port: a 12×12 square with no contained glyph.
    expect(graph.entities.regions.reg_port_ctx_p_out?.definition).toMatchObject({
      mode: "parametric",
      shape: "rectangle",
      width: 12,
      height: 12,
    });
    expect(graph.entities.glyphs.glyph_port_ctx_p_out).toBeUndefined();

    // Relationships resolve `nodeId.portId` endpoints to the port Regions.
    expect(graph.entities.paths.path_ctx_p_in_to_part_engine?.start.targetIds).toEqual([
      "reg_port_ctx_p_in",
    ]);
    expect(graph.entities.paths.path_part_engine_to_ctx_p_out?.end.targetIds).toEqual([
      "reg_port_ctx_p_out",
    ]);

    // Solve: ports straddle their host faces; warning-free.
    const solved = solve(graph);
    expect(solved.warnings).toEqual([]);
    const ctx = solved.regions.reg_node_ctx!.bounds;
    const pIn = solved.regions.reg_port_ctx_p_in!.bounds;
    const pOut = solved.regions.reg_port_ctx_p_out!.bounds;
    expect(pIn.x + pIn.width / 2).toBeCloseTo(ctx.x, 2);
    expect(pIn.y + pIn.height / 2).toBeCloseTo(ctx.y + ctx.height / 2, 2);
    expect(pOut.x + pOut.width / 2).toBeCloseTo(ctx.x + ctx.width, 2);
  });

  it("resolves a globally unique bare port id as a relationship endpoint", () => {
    const graph = compileMacro({
      macro: "structure",
      nodes: [
        { id: "a", kind: "component", label: "A", ports: [{ id: "unique_out", position: "right" }] },
        { id: "b", kind: "class", label: "B" },
      ],
      relationships: [{ from: "unique_out", to: "b", kind: "directed_association" }],
    });
    expect(graph.entities.paths.path_unique_out_to_b?.start.targetIds).toEqual([
      "reg_port_a_unique_out",
    ]);
  });

  it("compiles `node` + `artifact` deployment with a dashed ‹deploy› arrow", () => {
    const graph = compileMacro({
      macro: "structure",
      direction: "TB",
      nodes: [
        { id: "svc", kind: "node", label: "auth-node-01" },
        { id: "jar", kind: "artifact", label: "auth-lib.jar" },
      ],
      relationships: [{ from: "jar", to: "svc", kind: "deploy" }],
    });

    expect(graph.entities.paths.path_jar_to_svc).toMatchObject({
      startMarker: "none",
      endMarker: "arrow_open",
      start: { targetIds: ["reg_node_jar"] },
      end: { targetIds: ["reg_node_svc"] },
    });
    expect(graph.entities.paths.path_jar_to_svc?.tokenOverrides?.strokeDash).toBe(DASHED);
    expect(graph.entities.glyphs.glyph_rel_jar_to_svc?.content).toMatchObject({
      text: "\u2039deploy\u203A",
    });
    expect(solve(graph).warnings).toEqual([]);
  });

  it("is order-independent for `parent` declarations and byte-deterministic", () => {
    const childFirst: StructureMacroInput = {
      macro: "structure",
      direction: "TB",
      nodes: [
        { id: "leaf", kind: "class", label: "Leaf", parent: "inner" },
        { id: "inner", kind: "package", label: "inner", parent: "outer" },
        { id: "outer", kind: "package", label: "outer" },
      ],
    };
    const parentFirst: StructureMacroInput = {
      macro: "structure",
      direction: "TB",
      nodes: [
        { id: "outer", kind: "package", label: "outer" },
        { id: "inner", kind: "package", label: "inner", parent: "outer" },
        { id: "leaf", kind: "class", label: "Leaf", parent: "inner" },
      ],
    };

    const a = compileMacro(childFirst);
    const b = compileMacro(parentFirst);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(compileMacro(childFirst)).toEqual(a);

    const solved = solve(a);
    expect(solved.warnings).toEqual([]);
    const outer = solved.regions.reg_node_outer!.bounds;
    const inner = solved.regions.reg_node_inner!.bounds;
    const leaf = solved.regions.reg_node_leaf!.bounds;
    const contains = (o: typeof outer, i: typeof inner): boolean =>
      o.x <= i.x + 0.01 &&
      o.y <= i.y + 0.01 &&
      o.x + o.width >= i.x + i.width - 0.01 &&
      o.y + o.height >= i.y + i.height - 0.01;
    expect(contains(outer, inner)).toBe(true);
    expect(contains(inner, leaf)).toBe(true);
  });

  it("rejects malformed container/port/parent inputs with [UDSG StructureMacro] diagnostics", () => {
    // Duplicate port id within a node.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          {
            id: "a",
            kind: "class",
            label: "A",
            ports: [
              { id: "p", position: "left" },
              { id: "p", position: "right" },
            ],
          },
        ],
      })
    ).toThrow(/duplicate port id/);

    // Invalid port position.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          { id: "a", kind: "class", label: "A", ports: [{ id: "p", position: "up" as never }] },
        ],
      })
    ).toThrow(/invalid position/);

    // Unknown `nodeId.portId` target.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          { id: "a", kind: "class", label: "A" },
          { id: "b", kind: "class", label: "B" },
        ],
        relationships: [{ from: "a", to: "b.p", kind: "association" }],
      })
    ).toThrow(/unknown port target/);

    // Ambiguous bare port id (declared on two nodes).
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          { id: "a", kind: "class", label: "A", ports: [{ id: "p", position: "left" }] },
          { id: "b", kind: "class", label: "B", ports: [{ id: "p", position: "left" }] },
          { id: "c", kind: "class", label: "C" },
        ],
        relationships: [{ from: "p", to: "c", kind: "association" }],
      })
    ).toThrow(/ambiguous port id/);

    // Unknown parent.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "a", kind: "class", label: "A", parent: "missing" }],
      })
    ).toThrow(/unknown parent/);

    // Self-parenting.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [{ id: "a", kind: "package", label: "A", parent: "a" }],
      })
    ).toThrow(/cannot be its own parent/);

    // Parent cycle.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          { id: "a", kind: "package", label: "A", parent: "b" },
          { id: "b", kind: "package", label: "B", parent: "a" },
        ],
      })
    ).toThrow(/cyclic parent chain/);

    // A non-container parent kind cannot hold children.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          { id: "a", kind: "class", label: "A", parent: "b" },
          { id: "b", kind: "enum", label: "B" },
        ],
      })
    ).toThrow(/cannot contain children/);

    // A container node cannot also declare compartments.
    expect(() =>
      compileMacro({
        macro: "structure",
        nodes: [
          { id: "a", kind: "class", label: "A", compartments: [{ items: ["x"] }] },
          { id: "b", kind: "class", label: "B", parent: "a" },
        ],
      })
    ).toThrow(/both "compartments" and container children/);
  });
});
