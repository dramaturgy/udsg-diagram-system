import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  assertValidSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { assertReferentialIntegrity, compileMacro } from "@udsg/compiler";
import { solveSceneGraph } from "@udsg/solver";
import { renderSvg } from "@udsg/renderer";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const SKILL_DIR = resolve(REPO_ROOT, "skills/universal-diagram");
const SKILL_MD_PATH = resolve(SKILL_DIR, "SKILL.md");
const RECIPES_MD_PATH = resolve(SKILL_DIR, "references/udsg-recipes.md");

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
