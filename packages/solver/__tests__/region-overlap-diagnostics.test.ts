import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  assertValidSceneGraph,
  type Region,
  type SpatialConstraint,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { compileMacro } from "@udsg/compiler";
import { solveSceneGraph, type LayoutWarning } from "@udsg/solver";

const EXAMPLES_DIR = resolve(import.meta.dirname, "../../../examples");

function createResolver(): DesignTokenResolver {
  return new DesignTokenResolver(loadThemeDictionary("blueprint-light"));
}

function paramRegion(
  id: string,
  semanticRole: string,
  width: number,
  height: number,
  zIndex = 1
): Region {
  return {
    id,
    kind: "region",
    zIndex,
    semanticRole,
    fieldId: "field_root",
    definition: { mode: "parametric", shape: "rectangle", width, height },
    clipChildren: false,
  };
}

function rootField(): UniversalDiagramSceneGraph["entities"]["fields"] {
  return {
    field_root: {
      id: "field_root",
      kind: "field",
      zIndex: 0,
      semanticRole: "canvas.root",
      parentRegionId: null,
      mode: "cartesian",
      collisionPolicy: "permeable",
    },
  };
}

function overlapWarnings(
  warnings: readonly LayoutWarning[]
): LayoutWarning[] {
  return warnings.filter((w) => w.code === "REGION_OVERLAP");
}

describe("4-Pass Solver — REGION_OVERLAP Layout Integrity (Milestone-14 §2)", () => {
  it("flags genuinely overlapping peer cards with sorted entity IDs", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          reg_a: paramRegion("reg_a", "entity.primary", 120, 60),
          reg_b: paramRegion("reg_b", "entity.secondary", 120, 60),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "off_b",
            type: "offset",
            entityId: "reg_b",
            referenceEntityId: "reg_a",
            delta: { dx: 30, dy: 20 },
          },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const warnings = overlapWarnings(solved.warnings);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.entityIds).toEqual(["reg_a", "reg_b"]);
    expect(warnings[0]!.message).toContain("overlap by");

    // Deterministic across repeated runs.
    const rerun = solveSceneGraph(scene, createResolver());
    expect(rerun.warnings).toEqual(solved.warnings);
  });

  it("exempts direct contain, transitive zone -> card -> badge, zone.overlap.* and derived Regions", () => {
    const constraints: SpatialConstraint[] = [
      {
        id: "c_zone",
        type: "contain",
        parentRegionId: "reg_zone",
        childIds: ["reg_card"],
        layout: "free",
        align: "start",
        paddingToken: "space.md",
      },
      {
        id: "c_badge",
        type: "contain",
        parentRegionId: "reg_card",
        childIds: ["reg_badge"],
        layout: "stack_v",
        align: "center",
        paddingToken: "space.xs",
      },
      {
        id: "off_venn",
        type: "offset",
        entityId: "reg_venn_b",
        referenceEntityId: "reg_venn_a",
        delta: { dx: 40, dy: 0 },
      },
    ];

    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          reg_zone: paramRegion("reg_zone", "zone.boundary", 220, 140, 1),
          reg_card: paramRegion("reg_card", "entity.primary", 120, 60, 10),
          reg_badge: paramRegion("reg_badge", "entity.accent", 36, 36, 11),
          reg_venn_a: paramRegion("reg_venn_a", "zone.overlap.venn_a", 160, 120, 5),
          reg_venn_b: paramRegion("reg_venn_b", "zone.overlap.venn_b", 160, 120, 5),
        },
        paths: {},
        glyphs: {},
      },
      operators: { booleans: [], constraints },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    expect(overlapWarnings(solved.warnings)).toEqual([]);
  });

  it("still flags genuine zone-vs-zone collisions", () => {
    const scene: UniversalDiagramSceneGraph = {
      version: "1.0.0",
      rootFieldId: "field_root",
      themeId: "blueprint-light",
      entities: {
        fields: rootField(),
        regions: {
          reg_zone_a: paramRegion("reg_zone_a", "zone.boundary", 200, 120, 1),
          reg_zone_b: paramRegion("reg_zone_b", "zone.boundary", 200, 120, 2),
        },
        paths: {},
        glyphs: {},
      },
      operators: {
        booleans: [],
        constraints: [
          {
            id: "off_zb",
            type: "offset",
            entityId: "reg_zone_b",
            referenceEntityId: "reg_zone_a",
            delta: { dx: 50, dy: 30 },
          },
        ],
      },
    };
    assertValidSceneGraph(scene);

    const solved = solveSceneGraph(scene, createResolver());
    const warnings = overlapWarnings(solved.warnings);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]!.entityIds).toEqual(["reg_zone_a", "reg_zone_b"]);
  });

  it("keeps both golden UML fixtures free of REGION_OVERLAP", () => {
    for (const rel of ["auth-sequence.udsg.json", "live-test.udsg.json"]) {
      const graph = JSON.parse(
        readFileSync(resolve(EXAMPLES_DIR, rel), "utf8")
      ) as UniversalDiagramSceneGraph;
      const solved = solveSceneGraph(graph, createResolver());
      expect(overlapWarnings(solved.warnings)).toEqual([]);
    }
  });

  it("keeps a tight auto ring with wide cards overlap-free", () => {
    const graph = compileMacro({
      macro: "ring",
      themeId: "blueprint-light",
      nodes: [
        { id: "n1", label: "Wide Stage One", badge: "1" },
        { id: "n2", label: "Longer Stage Two Label", badge: "2" },
        { id: "n3", label: "Stage Three", badge: "3" },
        { id: "n4", label: "A Rather Long Stage Four", badge: "4" },
        { id: "n5", label: "Stage Five", badge: "5" },
      ],
    });
    const solved = solveSceneGraph(graph, createResolver());
    expect(overlapWarnings(solved.warnings)).toEqual([]);
    expect(solved.warnings).toEqual([]);
  });
});
