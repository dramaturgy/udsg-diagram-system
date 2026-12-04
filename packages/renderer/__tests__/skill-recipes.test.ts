import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  assertValidSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { assertReferentialIntegrity, compileMacro } from "@udsg/compiler";
import { pointInMultiPolygon, solveSceneGraph } from "@udsg/solver";
import { renderSvg } from "@udsg/renderer";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const SKILL_DIR = resolve(REPO_ROOT, "skills/universal-diagram");
const SKILL_MD_PATH = resolve(SKILL_DIR, "SKILL.md");
const RECIPES_MD_PATH = resolve(SKILL_DIR, "references/udsg-recipes.md");
const SEMANTIC_ROLES_MD_PATH = resolve(
  SKILL_DIR,
  "references/semantic-roles.md"
);

function extractJsonBlocks(markdown: string): unknown[] {
  const blocks: unknown[] = [];
  const regex = /```json\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    blocks.push(JSON.parse(match[1]!));
  }
  return blocks;
}

describe("Skill References, Guardrails & Parametric Circle Badges", () => {
  it("validates, solves, and renders every JSON recipe in references/udsg-recipes.md with zero warnings", () => {
    const recipesMd = readFileSync(RECIPES_MD_PATH, "utf8");
    const blocks = extractJsonBlocks(recipesMd);
    expect(blocks.length).toBeGreaterThanOrEqual(4);

    // Recipe 3 now demonstrates sloped trapezoid pyramid tiers
    expect(recipesMd).toContain("trapezoid");
    expect(recipesMd).toContain("topWidthRatio");
    // Recipe 4 documents container header clearance
    expect(recipesMd).toMatch(/Container header clearance/i);

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const rawBlock of blocks) {
        assertValidSceneGraph(rawBlock);
        const graph = rawBlock as UniversalDiagramSceneGraph;
        assertReferentialIntegrity(graph);

        const resolver = new DesignTokenResolver(
          loadThemeDictionary(graph.themeId)
        );
        const solved = solveSceneGraph(graph, resolver);
        const svg = renderSvg(solved);

        expect(solved.canvasBounds.width).toBeGreaterThan(0);
        expect(solved.canvasBounds.height).toBeGreaterThan(0);
        expect(svg.startsWith("<svg ")).toBe(true);
        expect(svg).toContain("</svg>");

        // Verify polar ring recipe places numbered glyphs inside their circular step badges
        if (graph.rootFieldId === "field_polar") {
          for (const step of ["1", "2", "3"]) {
            const badge = solved.regions[`reg_b${step}`]!;
            const num = solved.glyphs[`g_num${step}`]!;
            expect(badge.bounds.width).toBe(badge.bounds.height);
            expect(num.bounds.x + num.bounds.width / 2).toBeCloseTo(
              badge.centroid.x,
              1
            );
            expect(num.bounds.y + num.bounds.height / 2).toBeCloseTo(
              badge.centroid.y,
              1
            );
          }
        }

        // Verify matrix recipe stacks zone.lane bands flush and emits rotated vertical row headers
        if (graph.rootFieldId === "field_matrix") {
          const tracks = solved.fields.field_matrix!.tracks;
          expect(tracks.row_low!.start).toBe(tracks.row_high!.end);
          expect(svg).toContain('<text id="g_row_hi" transform="rotate(-90 ');
          expect(svg).toContain('<text id="g_row_lo" transform="rotate(-90 ');
        }

        // Verify sloped trapezoid pyramid recipe renders 4-corner tiers with narrower tops and enclosed labels
        if (graph.rootFieldId === "field_pyramid") {
          const tiers: ReadonlyArray<[string, string]> = [
            ["reg_tier_top", "g_top"],
            ["reg_tier_mid", "g_mid"],
            ["reg_tier_base", "g_base"],
          ];
          for (const [tierId, glyphId] of tiers) {
            const tier = solved.regions[tierId]!;
            const ring = tier.polygons[0]![0]!;
            expect(ring.length - 1).toBe(4); // 4 unique trapezoid corners

            const topY = Math.min(...ring.map((p) => p[1]));
            const botY = Math.max(...ring.map((p) => p[1]));
            const widthAt = (yy: number): number => {
              const xs = ring
                .filter((p) => Math.abs(p[1] - yy) < 0.01)
                .map((p) => p[0]);
              return Math.max(...xs) - Math.min(...xs);
            };
            expect(widthAt(topY)).toBeLessThan(widthAt(botY));

            expect(svg).toContain(`<polygon id="${tierId}"`);

            const label = solved.glyphs[glyphId]!;
            const labelCorners = [
              { x: label.bounds.x, y: label.bounds.y },
              { x: label.bounds.x + label.bounds.width, y: label.bounds.y },
              { x: label.bounds.x, y: label.bounds.y + label.bounds.height },
              {
                x: label.bounds.x + label.bounds.width,
                y: label.bounds.y + label.bounds.height,
              },
            ];
            for (const corner of labelCorners) {
              expect(pointInMultiPolygon(corner, tier.polygons)).toBe(true);
            }
          }
        }
      }
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("enforces token-efficiency and visual guardrails in SKILL.md", () => {
    const skillMd = readFileSync(SKILL_MD_PATH, "utf8");

    // (a) Points to references/udsg-recipes.md for non-macro layouts
    expect(skillMd).toContain("references/udsg-recipes.md");

    // (b) Strictly forbids reading repo source files, inspecting .opencode/, or running bash/node scripts; restricts MCP tool calls
    expect(skillMd).toContain(".opencode/");
    expect(skillMd).toMatch(/NEVER.*bash/i);
    expect(skillMd).toContain("inspect_tokens");
    expect(skillMd).toContain("create_diagram");
    expect(skillMd).toMatch(/at most 2 `patch_diagram` calls/i);

    // (c) Forbids generating diagram title headers or footers unless explicitly requested
    expect(skillMd).toMatch(/NEVER.*title headers/i);
    expect(skillMd).toMatch(/footers/i);

    // (d) Instructs using shape: 'circle' for numbered step/milestone badges
    expect(skillMd).toContain("shape: 'circle'");

    // (e) Clarifies neutral `entity.primary` surface cards vs. `entity.accent` theme highlight
    expect(skillMd).toMatch(/entity\.primary[^\n]*neutral surface card/i);
    expect(skillMd).toMatch(/entity\.accent[^\n]*theme highlight color/i);

    // (f) Prefers `port` on initial create_diagram, reserving `waypoints` for patch_diagram overrides
    expect(skillMd).toContain("Prefer `port` Over `waypoints`");
    expect(skillMd).toContain("start.port");
    expect(skillMd).toMatch(/`waypoints` for targeted `patch_diagram`/i);

    // (g) Documents trapezoid tiers and container header clearance
    expect(skillMd).toContain("trapezoid");
    expect(skillMd).toContain("topWidthRatio");
    expect(skillMd).toMatch(/top header band/i);
    expect(skillMd).toContain("top-left");
  });

  it("documents neutral `entity.primary` vs. highlight `entity.accent` in references/semantic-roles.md", () => {
    const rolesMd = readFileSync(SEMANTIC_ROLES_MD_PATH, "utf8");
    expect(rolesMd).toMatch(/entity\.primary[^\n]*neutral surface card/i);
    expect(rolesMd).toMatch(/entity\.accent[^\n]*theme highlight color/i);
    expect(rolesMd).toMatch(/Choosing between `entity\.primary` and `entity\.accent`/);
  });

  it("documents trapezoid tiers and container header clearance across the spec and macro catalog", () => {
    const specMd = readFileSync(
      resolve(SKILL_DIR, "references/udsg-spec.md"),
      "utf8"
    );
    const catalogMd = readFileSync(
      resolve(SKILL_DIR, "references/macros-catalog.md"),
      "utf8"
    );

    for (const doc of [specMd, catalogMd]) {
      expect(doc).toContain("trapezoid");
      expect(doc).toContain("topWidthRatio");
    }
    // AnchorConstraint header clearance + corner positions
    expect(specMd).toMatch(/header band/i);
    expect(specMd).toContain("top-left");
    // Prefer port over waypoints guidance
    expect(specMd).toMatch(/Prefer `port` over `waypoints`/i);
    expect(catalogMd).toMatch(/fromPort.*toPort/);
  });

  it("compiles, solves, and renders shape: 'circle' badges with strict 1:1 circular aspect ratio", () => {
    const flowchart = compileMacro({
      macro: "flowchart",
      direction: "LR",
      nodes: [
        {
          id: "step_1",
          label: "1",
          shape: "circle",
          semanticRole: "entity.accent",
        },
        {
          id: "step_2",
          label: "Milestone 2",
          shape: "circle",
          semanticRole: "entity.primary",
        },
      ],
      edges: [{ from: "step_1", to: "step_2" }],
    });

    const resolver = new DesignTokenResolver(
      loadThemeDictionary("blueprint-light")
    );
    const solved = solveSceneGraph(flowchart, resolver);

    const b1 = solved.regions.reg_step_1!.bounds;
    const b2 = solved.regions.reg_step_2!.bounds;
    expect(b1.width).toBe(b1.height);
    expect(b2.width).toBe(b2.height);

    const svg = renderSvg(solved);
    expect(svg).toContain('<circle id="reg_step_1"');
    expect(svg).toContain('<circle id="reg_step_2"');
  });
});
