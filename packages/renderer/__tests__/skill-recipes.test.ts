import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  assertValidSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { assertReferentialIntegrity, compileMacro, isMacroInput } from "@udsg/compiler";
import { pointInMultiPolygon, solveSceneGraph } from "@udsg/solver";
import { renderSvg } from "@udsg/renderer";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const SKILL_DIR = resolve(REPO_ROOT, "skills/universal-diagram");
const SKILL_MD_PATH = resolve(SKILL_DIR, "SKILL.md");
const RECIPES_MD_PATH = resolve(SKILL_DIR, "references/udsg-recipes.md");
const RECIPES_DIR = resolve(SKILL_DIR, "references/recipes");
const SEMANTIC_ROLES_MD_PATH = resolve(
  SKILL_DIR,
  "references/semantic-roles.md"
);
const SPEC_MD_PATH = resolve(SKILL_DIR, "references/udsg-spec.md");
const CATALOG_MD_PATH = resolve(SKILL_DIR, "references/macros-catalog.md");
const PLAYBOOK_MD_PATH = resolve(
  SKILL_DIR,
  "references/quality-playbook.md"
);
const CORPUS_DIR = resolve(SKILL_DIR, "references/corpus");
const CORPUS_README_PATH = resolve(CORPUS_DIR, "README.md");
const CLEAN_ROOM_EVAL_PATH = resolve(
  SKILL_DIR,
  "references/clean-room-eval.md"
);

// M24-S2 Additional Scope — each recipe is its own file under `references/recipes/`;
// `references/udsg-recipes.md` is the stamped index that links to them.
function readRecipeFileNames(): string[] {
  return readdirSync(RECIPES_DIR)
    .filter((name) => name.endsWith(".md"))
    .sort();
}

/** Concatenated content of every per-recipe file (the index is not a recipe). */
function readRecipesContent(): string {
  return readRecipeFileNames()
    .map((name) => readFileSync(resolve(RECIPES_DIR, name), "utf8"))
    .join("\n");
}

function extractJsonBlocks(markdown: string): unknown[] {
  const blocks: unknown[] = [];
  const regex = /```json\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    blocks.push(JSON.parse(match[1]!));
  }
  return blocks;
}

// ---------------------------------------------------------------------------
// M24 §4 — closed-surface enumeration (source of truth → shipped docs parity).
// These read the schema/compiler/token sources directly so a new member cannot
// be added to the engine without a shipped-doc reference (and vice versa).
// ---------------------------------------------------------------------------

/** Reads a repo-relative source file as text. */
function readRepoSource(relPath: string): string {
  return readFileSync(resolve(REPO_ROOT, relPath), "utf8");
}

/** String-literal members of a TypeScript string-union type alias. */
function stringUnionMembers(src: string, alias: string): string[] {
  const match = src.match(new RegExp(`export type ${alias}\\s*=([\\s\\S]*?);`));
  if (!match) throw new Error(`Union "${alias}" not found in source`);
  return [...match[1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
}

/** The parametric `Region` shape union from `RegionDefinition`. */
function parametricShapeMembers(src: string): string[] {
  const match = src.match(/shape:\s*((?:\s*\|\s*"[^"]+")+)\s*;/);
  if (!match) throw new Error("Parametric shape union not found in source");
  return [...match[1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
}

/** The `type` discriminant of every member of the `SpatialConstraint` union. */
function constraintTypeMembers(src: string): string[] {
  const union = src.match(/export type SpatialConstraint\s*=([\s\S]*?);/);
  if (!union) throw new Error("SpatialConstraint union not found in source");
  const interfaceNames = [...union[1]!.matchAll(/(\w+Constraint)/g)].map(
    (m) => m[1]!
  );
  return interfaceNames.map((name) => {
    const body = src.match(
      new RegExp(`export interface ${name} \\{[\\s\\S]*?type: "([^"]+)"`)
    );
    if (!body) throw new Error(`Discriminant for "${name}" not found in source`);
    return body[1]!;
  });
}

/** The macro names accepted by the compiler's `isMacroInput` guard. */
function macroNameMembers(src: string): string[] {
  const guard = src.match(
    /export function isMacroInput[\s\S]*?return \(([\s\S]*?)\);/
  );
  if (!guard) throw new Error("isMacroInput guard not found in source");
  return [...guard[1]!.matchAll(/macro === "([^"]+)"/g)].map((m) => m[1]!);
}

/**
 * Concatenated content of the **canonical surface docs** — the shipped references
 * that document the schema surface: `SKILL.md` + the core references
 * (`udsg-spec.md`, `macros-catalog.md`, `semantic-roles.md`, `udsg-recipes.md`) +
 * every recipe file. The advisory/soft docs (`quality-playbook.md`,
 * `clean-room-eval.md`) and the corpus index are **excluded**, so a closed-surface
 * member cannot be "documented" only in an advisory doc (M24 §4 review, F1).
 */
function readCanonicalSurfaceDocs(): string {
  const canonical = [
    "SKILL.md",
    "references/udsg-spec.md",
    "references/macros-catalog.md",
    "references/semantic-roles.md",
    "references/udsg-recipes.md",
  ].map((rel) => readFileSync(resolve(SKILL_DIR, rel), "utf8"));
  return [...canonical, readRecipesContent()].join("\n");
}

/** Whether `haystack` references `member` as a standalone token. */
function referencesToken(haystack: string, member: string): boolean {
  const escaped = member.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^A-Za-z0-9_])${escaped}([^A-Za-z0-9_]|$)`).test(
    haystack
  );
}

describe("Skill References, Guardrails & Parametric Circle Badges", () => {
  it("validates, solves, and renders every JSON recipe in references/recipes/*.md with zero warnings", () => {
    const recipesMd = readRecipesContent();
    const blocks = extractJsonBlocks(recipesMd);
    expect(blocks.length).toBeGreaterThanOrEqual(5);

    // The polar-rings recipe leads with the `ring` macro for co-circular polar cycles
    expect(recipesMd).toContain('"macro": "ring"');
    expect(recipesMd).toMatch(/co-circular/i);
    // The tree recipe leads with the `tree` macro for balanced hierarchies
    expect(recipesMd).toContain('"macro": "tree"');
    // The structure recipe leads with the `structure` macro for UML structural classifiers
    expect(recipesMd).toContain('"macro": "structure"');
    // The usecase recipe leads with the `usecase` macro for UML use case diagrams
    expect(recipesMd).toContain('"macro": "usecase"');
    // The activity recipe leads with the `activity` macro for UML activity diagrams / interaction overviews
    expect(recipesMd).toContain('"macro": "activity"');
    // The state recipe leads with the `state` macro for UML state machine diagrams
    expect(recipesMd).toContain('"macro": "state"');
    // The communication recipe leads with the `communication` macro for UML communication diagrams
    expect(recipesMd).toContain('"macro": "communication"');
    // The timing recipe leads with the `timing` macro for UML timing diagrams
    expect(recipesMd).toContain('"macro": "timing"');
    // The interaction-overview recipe orchestrates multiple `ref` frames as an Interaction Overview
    expect(recipesMd).toMatch(/Interaction Overview/);
    // The pyramid recipe demonstrates sloped trapezoid tiers
    expect(recipesMd).toContain("trapezoid");
    expect(recipesMd).toContain("topWidthRatio");
    // The nested-container recipe documents container header clearance
    expect(recipesMd).toMatch(/Container header clearance/i);
    // The align recipe demonstrates declarative AlignConstraint center alignment
    expect(recipesMd).toContain("AlignConstraint");
    expect(recipesMd).toContain('"type": "align"');

    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      for (const rawBlock of blocks) {
        const isRingMacro =
          isMacroInput(rawBlock) && rawBlock.macro === "ring";
        let graph: UniversalDiagramSceneGraph;
        if (isMacroInput(rawBlock)) {
          graph = compileMacro(rawBlock);
        } else {
          assertValidSceneGraph(rawBlock);
          graph = rawBlock as UniversalDiagramSceneGraph;
          assertReferentialIntegrity(graph);
        }

        const resolver = new DesignTokenResolver(
          loadThemeDictionary(graph.themeId)
        );
        const solved = solveSceneGraph(graph, resolver);
        const svg = renderSvg(solved);

        expect(solved.canvasBounds.width).toBeGreaterThan(0);
        expect(solved.canvasBounds.height).toBeGreaterThan(0);
        expect(solved.warnings).toEqual([]);
        expect(svg.startsWith("<svg ")).toBe(true);
        expect(svg).toContain("</svg>");

        // Verify the `ring` macro composes equidistant, co-circular, circular-badged cards
        if (isRingMacro) {
          const origin = solved.fields.field_ring!.polarOrigin!;
          const nodeIds = Object.keys(solved.regions)
            .filter((id) => id.startsWith("reg_node_"))
            .sort();
          expect(nodeIds.length).toBeGreaterThanOrEqual(3);

          const radii = nodeIds.map((id) => {
            const b = solved.regions[id]!.bounds;
            return Math.hypot(
              b.x + b.width / 2 - origin.x,
              b.y + b.height / 2 - origin.y
            );
          });
          const R = radii[0]!;
          for (const r of radii) expect(r).toBeCloseTo(R, 1);

          // Every ring connector is co-circular (same center/radius) with 1:1 badges
          const ringPaths = Object.values(solved.paths).filter((p) =>
            p.id.startsWith("path_") && !p.id.includes("guardrail")
          );
          expect(ringPaths.length).toBe(nodeIds.length);
          for (const sp of ringPaths) {
            expect(sp.curveGeometry.kind).toBe("arc");
            if (sp.curveGeometry.kind === "arc") {
              expect(sp.curveGeometry.center?.x).toBeCloseTo(origin.x, 1);
              expect(sp.curveGeometry.center?.y).toBeCloseTo(origin.y, 1);
            }
          }
          for (const nid of nodeIds) {
            const badgeId = nid.replace("reg_node_", "reg_badge_");
            const badge = solved.regions[badgeId]!.bounds;
            expect(badge.width).toBe(badge.height);
          }

          // The guardrail satellite attaches to at least two ring nodes
          const satPaths = Object.values(solved.paths).filter(
            (p) => p.resolvedStartTargetId === "reg_sat_guardrail"
          );
          expect(satPaths.length).toBeGreaterThanOrEqual(2);
        }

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

        // Verify AlignConstraint recipe centers every member on the entityIds[0] anchor
        if (graph.rootFieldId === "field_align") {
          const wide = solved.regions.reg_card_wide!;
          const narrow = solved.regions.reg_card_narrow!;
          const badge = solved.regions.reg_badge!;
          const wideCenter = wide.bounds.x + wide.bounds.width / 2;

          expect(narrow.bounds.x + narrow.bounds.width / 2).toBeCloseTo(
            wideCenter,
            1
          );
          expect(badge.bounds.x + badge.bounds.width / 2).toBeCloseTo(
            wideCenter,
            1
          );
          expect(badge.bounds.width).toBe(badge.bounds.height);

          // DistributeConstraint ordering keeps the cards and badge vertically separated
          expect(wide.bounds.y + wide.bounds.height).toBeLessThan(
            narrow.bounds.y
          );
          expect(narrow.bounds.y + narrow.bounds.height).toBeLessThan(
            badge.bounds.y
          );
        }
      }
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });

  // M24 §2 — recipes carry a transferable *why* (governing rule / avoided failure),
  // not just literals: exactly one `**Why:**` marker per recipe file (17 recipes).
  it("annotates every split recipe file with a rationale (`**Why:**`) marker", () => {
    const recipesMd = readRecipesContent();
    const whyMarkers = (recipesMd.match(/\*\*Why:\*\*/g) ?? []).length;
    expect(whyMarkers).toBe(17);
  });

  // M24-S2 Additional Scope — one recipe per file; the index links to every file.
  it("splits the recipes into per-recipe files under references/recipes/ and indexes them", () => {
    const indexMd = readFileSync(RECIPES_MD_PATH, "utf8");
    const recipeFiles = readRecipeFileNames();

    expect(recipeFiles.length).toBe(17);
    // The index links to every recipe file...
    for (const name of recipeFiles) {
      expect(indexMd).toContain(`recipes/${name}`);
    }
    // ...and every `recipes/<slug>.md` link in the index resolves to a real file.
    const linked = [...indexMd.matchAll(/recipes\/([a-z0-9-]+\.md)/g)].map(
      (m) => m[1]!
    );
    expect(new Set(linked).size).toBe(recipeFiles.length);
    for (const name of linked) {
      expect(recipeFiles).toContain(name);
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
    // 2 patch calls per turn normally; up to 3 per turn when resolving reported warnings
    expect(skillMd).toMatch(/at most 2 calls per turn/i);
    expect(skillMd).toMatch(/up to 3 calls per turn/i);
    expect(skillMd).toContain("when resolving reported `warnings[]`");
    expect(skillMd).toMatch(/2 batched `patch_diagram` calls/);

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

    // (h) Instructs inspecting MCP `layout` summary + top-level `warnings[]` instead of reading `.svg`
    expect(skillMd).toMatch(/`layout` summary/);
    expect(skillMd).toContain("warnings[]");
    expect(skillMd).toMatch(
      /instead of reading or grepping the rendered `\.svg`/i
    );
    for (const warningCode of [
      "LABEL_OVERLAP",
      "LABEL_ON_HAIRLINE",
      "WAYPOINT_STALE",
      "SEGMENT_ON_BORDER",
      "PATH_COLLINEAR_OVERLAP",
      "PATH_CROSSING",
      "PATH_THROUGH_LABEL",
      "PATH_THROUGH_PORT",
      "SHORT_SEGMENT",
      "REGION_OVERLAP",
    ]) {
      expect(skillMd).toContain(warningCode);
    }

    // (i) Documents resolved solver semantics (offset anchor, port precedence, t, face selection vs. routing cost, align/column)
    expect(skillMd).toContain("OffsetConstraint");
    expect(skillMd).toMatch(/top-left → top-left/);
    expect(skillMd).toContain("PathEndpoint.t");
    expect(skillMd).toContain('diamond cardinal ports pin to the sharp vertex at `t = 0.5`');
    // auto-port face selection (bend-aware estimator) is distinct from the H/V channel A* routing cost
    expect(skillMd).toMatch(/face selection[^\n]*lowest-bend face/i);
    expect(skillMd).toMatch(/routing cost[^\n]*Manhattan distance \+ 24px per bend/);
    expect(skillMd).toMatch(/10px border clearance/);
    expect(skillMd).toMatch(/is additive/i);
    expect(skillMd).toContain("AlignConstraint");
    expect(skillMd).toContain("all-or-none");

    // (j) The M24 §1 full rewrite keeps the reorganized skeleton (invariants →
    // workflow → roles/shapes → solver gotchas → reference map → checklist) and
    // folds the offset/align ordering gotcha into the Solver Gotchas section.
    expect(skillMd).toContain("## 1. Core Invariants");
    expect(skillMd).toContain("## 2. Collaborative Co-Design Workflow");
    expect(skillMd).toContain("## 3. Roles, Shapes & Visual Idioms");
    expect(skillMd).toContain("## 4. Solver Gotchas");
    expect(skillMd).toContain("## 5. Layout Warnings & Remedies");
    expect(skillMd).toContain("## 6. Anti-Patterns");
    expect(skillMd).toContain("## 7. Reference Map");
    expect(skillMd).toContain("## 8. Pre-Delivery Checklist");
    // The telemetry invariant keeps the *rule* and defers the catalog to its section
    expect(skillMd).toContain(
      "the 10 codes and their fixes are in **§5**"
    );
    // Invariants are grouped by priority bucket with explicit strength labels
    expect(skillMd).toContain("**Foundations**");
    expect(skillMd).toContain("**Connector & layout quality**");
    expect(skillMd).toContain("**Output hygiene**");
    expect(skillMd).toContain("**(ALWAYS)**");
    expect(skillMd).toContain("**(NEVER)**");
    expect(skillMd).toContain("**(PREFER)**");
    // The cleanup loop is bounded — present and report if the budget can't clear it
    expect(skillMd).toMatch(
      /If warnings persist after that budget, present the draft/i
    );
    // §3 ships a scannable Family → macro table
    expect(skillMd).toContain("| Family | Macro | Key options |");
    // §5 orders warnings most-common-first
    expect(skillMd.indexOf("| `LABEL_OVERLAP`")).toBeLessThan(
      skillMd.indexOf("| `WAYPOINT_STALE`")
    );
    expect(skillMd.indexOf("| `REGION_OVERLAP`")).toBeLessThan(
      skillMd.indexOf("| `LABEL_ON_HAIRLINE`")
    );
    // Stage 2 ships a canonical `create_diagram` argument example
    expect(skillMd).toContain('"outputPath": "docs/flow"');
    // §7 reference map is ordered most-used-first (scoped to the section)
    const refMap = skillMd.slice(
      skillMd.indexOf("## 7. Reference Map"),
      skillMd.indexOf("## 8. Pre-Delivery Checklist")
    );
    expect(refMap.indexOf("references/macros-catalog.md")).toBeLessThan(
      refMap.indexOf("references/semantic-roles.md")
    );
    expect(refMap.indexOf("references/semantic-roles.md")).toBeLessThan(
      refMap.indexOf("references/udsg-spec.md")
    );
    expect(refMap.indexOf("references/quality-playbook.md")).toBeLessThan(
      refMap.indexOf("references/clean-room-eval.md")
    );
    // F3 (S6): the recipe entry points at the index first, then the per-recipe dir.
    expect(refMap).toContain("references/recipes/");
    expect(refMap.indexOf("references/udsg-recipes.md")).toBeLessThan(
      refMap.indexOf("references/recipes/")
    );
    // Stage 0 triage is objective: fully-specified (all given) + small → direct, else co-design
    expect(skillMd).toMatch(
      /Direct build \(skip Stage 1\):.*fully-specified \(all nodes\/lanes\/labels\/values given\) and small \(≤ ~6 nodes\)/i
    );
    expect(skillMd).toMatch(
      /Co-design loop \(start Stage 1\):.*underspecified request/i
    );
    expect(skillMd).toMatch(/before\*\* `align` and `free`-container wrapping/i);
    expect(skillMd).toContain("*transient* reference position");
  });

  it("documents neutral `entity.primary` vs. highlight `entity.accent` in references/semantic-roles.md", () => {
    const rolesMd = readFileSync(SEMANTIC_ROLES_MD_PATH, "utf8");
    expect(rolesMd).toMatch(/entity\.primary[^\n]*neutral surface card/i);
    expect(rolesMd).toMatch(/entity\.accent[^\n]*theme highlight color/i);
    expect(rolesMd).toMatch(/Choosing between `entity\.primary` and `entity\.accent`/);
  });

  it("keeps SKILL.md and every reference doc version header aligned on v1.4.0", () => {
    // NOTE: references/quality-playbook.md is intentionally *not* version-stamped —
    // it is a distributed user-facing reference and must carry no release/internal
    // identifiers (its §5 cleanliness is asserted by the playbook test below).
    for (const relPath of [
      "SKILL.md",
      "references/udsg-spec.md",
      "references/macros-catalog.md",
      "references/udsg-recipes.md",
      "references/semantic-roles.md",
    ]) {
      const doc = readFileSync(resolve(SKILL_DIR, relPath), "utf8");
      expect(doc).toContain("`v1.4.0`");
    }
  });

  it("documents the v1.3.0 Tier-2 primitives (markers, mount, interval spans, frames, folded_corner, underline, person) across the skill docs", () => {
    const skillMd = readFileSync(SKILL_MD_PATH, "utf8");
    const specMd = readFileSync(
      resolve(SKILL_DIR, "references/udsg-spec.md"),
      "utf8"
    );
    const catalogMd = readFileSync(
      resolve(SKILL_DIR, "references/macros-catalog.md"),
      "utf8"
    );
    const recipesMd = readRecipesContent();
    const rolesMd = readFileSync(SEMANTIC_ROLES_MD_PATH, "utf8");

    for (const doc of [skillMd, specMd, catalogMd, recipesMd]) {
      expect(doc).toContain("folded_corner");
    }
    expect(specMd).toContain("foldRatio");
    expect(catalogMd).toContain("foldRatio");

    // v1.3.1 Iteration-2: cut_corner pentagon + the derived hairline `<line>` rule
    for (const doc of [skillMd, specMd, catalogMd]) {
      expect(doc).toContain("cut_corner");
    }
    expect(specMd).toContain("cutRatio");
    expect(specMd).toContain("cutCorner");
    expect(catalogMd).toContain("cutRatio");
    expect(catalogMd).toContain("cutCorner");
    expect(specMd).toContain("<line>");

    for (const doc of [skillMd, specMd]) {
      expect(doc).toContain("triangle_hollow");
      expect(doc).toContain("diamond_hollow");
      expect(doc).toContain("circle_hollow");
      expect(doc).toContain("spanMode");
      expect(doc).toContain("paddingToken");
      expect(doc).toContain("paddingStartToken");
      expect(doc).toContain("enclose");
    }
    for (const doc of [skillMd, specMd, recipesMd]) {
      expect(doc).toContain("zone.frame");
      expect(doc).toContain("mount");
    }

    expect(specMd).toContain("Grouping-Zone Label Transparency");
    expect(skillMd).toContain('decoration: "underline"');
    expect(skillMd).toContain("`person`");
    expect(rolesMd).toContain("`person`");
    expect(rolesMd).toContain("`actor`");
    expect(rolesMd).toContain("zone.frame");

    expect(recipesMd).toContain('"type": "mount"');
    expect(recipesMd).toContain("Compartment Boxes");
    expect(recipesMd).toContain("Padded `zone.frame` Overlays");
  });

  it("documents solver semantics (offset anchor, port vs. waypoints, t, auto-port cost, anchor offset, align/column) across the spec and macro catalog", () => {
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

    // (a) OffsetConstraint top-left -> top-left reference anchor
    expect(specMd).toMatch(/top-left → top-left/);
    // (b) `port` vs. `waypoints` precedence: waypoints only override auto-routing between locked ports
    expect(specMd).toMatch(/Prefer declarative steering/i);
    expect(specMd).toMatch(/never move an endpoint off its resolved/i);
    expect(catalogMd).toMatch(/fromPort.*toPort/);
    expect(catalogMd).toMatch(/never move an endpoint off its port/i);
    // (c) PathEndpoint.t face-edge fraction + diamond vertex pinning
    expect(specMd).toContain("along the target face edge");
    expect(specMd).toContain(
      "diamond cardinal ports stay pinned to the sharp rhombus vertices at `t = 0.5`"
    );
    // (d) Auto-port selection (analytic face-pair bend estimator) vs. H/V channel A* routing cost
    expect(specMd).toMatch(/Auto-port selection & route cost/);
    expect(specMd).toMatch(/analytic face-pair bend estimator/);
    expect(specMd).toMatch(
      /Manhattan distance \+ a 24px penalty per direction change/
    );
    expect(specMd).toMatch(/10px clearance/);
    // (e) Additive AnchorConstraint.offset
    expect(specMd).toMatch(/Additive `offset`/);
    // (f) AlignConstraint entityIds[0] anchor + modes, and all-or-none FlowchartNode.column grouping
    expect(specMd).toMatch(/`entityIds\[0\]` is the anchor/);
    expect(specMd).toContain('`"start"` | `"center"` | `"end"`');
    expect(catalogMd).toMatch(/nodes\[\]\.column/);
    expect(catalogMd).toMatch(/all-or-none/i);
    // Layout warning contract
    for (const warningCode of [
      "LABEL_OVERLAP",
      "LABEL_ON_HAIRLINE",
      "WAYPOINT_STALE",
      "SEGMENT_ON_BORDER",
      "PATH_COLLINEAR_OVERLAP",
      "PATH_CROSSING",
      "PATH_THROUGH_LABEL",
      "PATH_THROUGH_PORT",
      "SHORT_SEGMENT",
      "REGION_OVERLAP",
    ]) {
      expect(specMd).toContain(warningCode);
    }
  });

  it("documents Milestone-22 mount-footprint & pointed-lane semantics (inward reserve, same-edge span, outward Dagre padding, tip aiming)", () => {
    const specMd = readFileSync(
      resolve(SKILL_DIR, "references/udsg-spec.md"),
      "utf8"
    );
    const skillMd = readFileSync(SKILL_MD_PATH, "utf8");

    // Pass-1/Pass-2 inward reserve + host-header hygiene (§1)
    expect(specMd).toMatch(/Host header hygiene/);
    // Same-edge multi-mount span floor (§3)
    expect(specMd).toMatch(/Same-edge span floor/);
    // Outward footprint: free-container wrapping (§2) + Dagre overhang padding (§4)
    expect(specMd).toMatch(/Outward footprint & Dagre spacing/);
    // Scoped `LABEL_OVERLAP`: mounted-port glyph vs. non-descendant host glyph (§5)
    expect(specMd).toMatch(/non-descendant/);
    expect(skillMd).toMatch(/non-descendant/);
    expect(skillMd).toMatch(/free`-container wrapping/);
    // Carried-over M21 defect fix: two-pointed straight lanes aim at a cardinal tip
    expect(specMd).toMatch(/the lane aims at a cardinal tip/);
    expect(skillMd).toMatch(/aims at a cardinal tip/);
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

  // ---------------------------------------------------------------------------
  // M24 §1 — shipped knowledge base: two-axis quality playbook, constraint ×
  // field-mode applicability matrix, `structure` port-width idiom, and the
  // SKILL.md full-rewrite gap closures.
  // ---------------------------------------------------------------------------

  it("ships the two-axis Family × Concern quality playbook (axis headers + entry shape + explicit coverage)", () => {
    const playbookMd = readFileSync(PLAYBOOK_MD_PATH, "utf8");

    // Two-axis taxonomy: Family (`family/*`) × Concern (`concern/*`)
    expect(playbookMd).toContain("family/*");
    expect(playbookMd).toContain("concern/*");
    for (const family of ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9"]) {
      expect(playbookMd).toContain(`\`${family}\``);
    }
    for (const concern of ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9"]) {
      expect(playbookMd).toContain(`\`${concern}\``);
    }

    // Every entry follows the Symptom → Cause → Fix → Reference → Worked example shape
    expect(playbookMd).toContain(
      "Symptom → Cause → Fix → Reference → Worked example"
    );
    for (const field of [
      "**Symptom:",
      "**Cause:",
      "**Fix:",
      "**Reference:",
      "**Worked example:",
    ]) {
      expect(playbookMd).toContain(field);
    }

    // Documented `F·C` combinations; coverage is explicit (absent ⇒ "not yet documented")
    for (const cell of [
      "F1·C1",
      "F1·C2",
      "F1·C3",
      "F1·C5",
      "F1·C6",
      "F1·C8",
      "F3·C4",
      "F4·C1",
      "F7·C1",
      "F8·C4",
      "F9·C4",
    ]) {
      expect(playbookMd).toContain(cell);
    }
    expect(playbookMd).toMatch(/not yet documented/i);

    // M24 §5 — battery-filled entries (expanded in lockstep with the shipped
    // playbook; each is grounded in a captured, re-verified clean-room artifact).
    expect(playbookMd).toContain("does not follow a theme change");
    expect(playbookMd).toContain("refine with patches, not a rebuild");
    expect(playbookMd).toContain("needs a per-node `kind`");
    expect(playbookMd).toContain("no built-in macro for quantitative / set diagrams");
    expect(playbookMd).toContain("connectors between tightly-packed cards warn `SHORT_SEGMENT`");

    // AGENTS.md §5 external-user contract: the distributed reference must carry NO
    // release versions, internal repo paths, solver symbols, probe ids, or process labels.
    for (const banned of [
      "v1.3.7",
      "v1.4.0",
      "packages/",
      "docs/",
      "examples/",
      "solveTopologicalField",
      "solveTrackField",
      "solveCartesianField",
      "solvePolarField",
      "evaluateField",
      "straightenTopologicalChains",
      "wrapFreeGroupContainers",
      "assertReferentialIntegrity",
      "ReferentialIntegrityError",
      "P1.",
      "P2.",
      "P3.",
      "P4.",
      "P5.",
      "P6.",
      "P7.",
      "materialized",
      "battery",
      "stress-test",
      "milestone",
      "out-of-repo",
      "code-inspection",
      "AGENTS.md",
      "architecture-note",
      "seed",
      "Dagre",
      "byte-identical",
    ]) {
      expect(playbookMd).not.toContain(banned);
    }
  });

  it("documents the constraint × field-mode applicability matrix and `topological` evaluation order in references/udsg-spec.md (§4.B)", () => {
    const specMd = readFileSync(SPEC_MD_PATH, "utf8");

    // Field-mode applicability matrix (which constraint evaluates in which field mode)
    expect(specMd).toContain("Field-mode applicability");
    // The two headline silent no-ops
    expect(specMd).toMatch(
      /`distribute` is never evaluated in `topological`/
    );
    expect(specMd).toMatch(/`align` is never evaluated in `polar`/);
    for (const constraint of [
      "`contain`",
      "`track`",
      "`anchor`",
      "`interval`",
      "`offset`",
      "`distribute`",
      "`align`",
      "`hierarchy`",
      "`mount`",
      "`enclose`",
    ]) {
      expect(specMd).toContain(constraint);
    }
    for (const mode of ["`cartesian`", "`polar`", "`track`", "`topological`"]) {
      expect(specMd).toContain(mode);
    }
    // Silent no-ops emit no warning
    expect(specMd).toMatch(/silently skipped/i);

    // Explicit `topological` evaluation order incl. the Pass A/B align split + wrapping
    expect(specMd).toContain("`topological` evaluation order");
    expect(specMd).toContain("automatic `1 ↔ 1` chain straightening");
    expect(specMd).toContain("`free`-container wrapping");
    expect(specMd).toContain("**Pass A**");
    expect(specMd).toContain("**Pass B**");
    // Transient pre-align / pre-wrap reference-position warning
    expect(specMd).toContain(
      "transient pre-align / pre-wrap reference position"
    );
  });

  it("documents the `structure` port-width idiom (no macro-level size; patch definition.width) in references/macros-catalog.md §5", () => {
    const catalogMd = readFileSync(CATALOG_MD_PATH, "utf8");

    expect(catalogMd).toContain("No macro-level port width/size");
    expect(catalogMd).toContain("StructurePort");
    expect(catalogMd).toContain("definition.width");
    expect(catalogMd).toContain("reg_port_<nodeId>_<portId>");
    expect(catalogMd).toMatch(/patch_diagram/);
  });

  it("documents the S1 gap-closures (offset/align ordering gotcha, align-induced REGION_OVERLAP remedy) and forward pointers in SKILL.md", () => {
    const skillMd = readFileSync(SKILL_MD_PATH, "utf8");

    // Forward pointers to the new / later-session references
    expect(skillMd).toContain("references/quality-playbook.md");
    expect(skillMd).toContain("references/corpus/");
    expect(skillMd).toContain("references/clean-room-eval.md");

    // Solver gotcha: constraints are mode-scoped, and `offset` resolves before align/wrap
    expect(skillMd).toMatch(/silent no-op/i);
    expect(skillMd).toMatch(/`distribute` is never evaluated in `topological`/);
    expect(skillMd).toMatch(/`align` is never evaluated in `polar`/);
    expect(skillMd).toContain("`free`-container wrapping");
    expect(skillMd).toContain("*transient* reference position");

    // REGION_OVERLAP remedy extended: align-induced overlap + collateral routing warnings
    expect(skillMd).toMatch(/`AlignConstraint` can \*cause\* this/i);
    expect(skillMd).toMatch(/collateral routing warnings/i);
    expect(skillMd).toContain("PATH_COLLINEAR_OVERLAP");
  });

  // ---------------------------------------------------------------------------
  // M24 §3 — shipped reference corpus: byte-reproducible canonical artifacts +
  // an unstamped index that resolves the quality playbook's worked examples.
  // ---------------------------------------------------------------------------

  it("reproduces every reference-corpus scene graph byte-for-byte with zero warnings", () => {
    const slugs = readdirSync(CORPUS_DIR)
      .filter((name) => name.endsWith(".udsg.json"))
      .map((name) => name.replace(/\.udsg\.json$/, ""))
      .sort();
    // Coverage floor: the corpus spans the family spine (macro + non-macro kinds).
    expect(slugs.length).toBeGreaterThanOrEqual(10);

    for (const slug of slugs) {
      const graph = JSON.parse(
        readFileSync(resolve(CORPUS_DIR, `${slug}.udsg.json`), "utf8")
      ) as UniversalDiagramSceneGraph;

      // Canonical sidecar contract.
      expect(graph.version).toBe("1.0.0");
      assertValidSceneGraph(graph);
      assertReferentialIntegrity(graph);

      const resolver = new DesignTokenResolver(
        loadThemeDictionary(graph.themeId)
      );
      const solved = solveSceneGraph(graph, resolver);
      expect(solved.warnings).toEqual([]);

      // The shipped `.svg` is exactly what re-solving + rendering produces.
      const shippedSvg = readFileSync(resolve(CORPUS_DIR, `${slug}.svg`), "utf8");
      expect(renderSvg(solved)).toBe(shippedSvg);
    }
  });

  it("ships an unstamped corpus index that resolves the playbook's worked examples", () => {
    const indexMd = readFileSync(CORPUS_README_PATH, "utf8");

    // The index is a distributed, user-facing artifact: no release version header.
    expect(indexMd).not.toMatch(/`v\d+\.\d+\.\d+`/);

    // Every corpus artifact is linked from the index.
    for (const name of readdirSync(CORPUS_DIR).filter((n) =>
      n.endsWith(".udsg.json")
    )) {
      expect(indexMd).toContain(name);
    }

    // Hard coverage floor: the diagram kinds the quality playbook points at must
    // all resolve to a shipped entry.
    for (const slug of [
      "swimlane",
      "flowchart",
      "radar",
      "ring",
      "class-model",
      "component-model",
      "uml-state",
    ]) {
      expect(indexMd).toContain(slug);
    }
  });

  // ---------------------------------------------------------------------------
  // M24 §4 — gating 1:1 skill↔schema parity (Decision 4 / Acceptance (b)):
  // enumerate the closed surface from the schema/compiler/token source of truth
  // and assert every member is referenced across the shipped skill docs, so no
  // closed-surface concept can silently vanish from the distributed artifact.
  // ---------------------------------------------------------------------------
  it("enforces 1:1 skill↔schema parity across the closed surface (macros, constraints, field modes, shapes, markers, warnings, themes)", () => {
    const schemaSrc = readRepoSource("packages/schema/udsg.types.ts");
    const diagnosticsSrc = readRepoSource("packages/solver/diagnostics.ts");
    const compilerSrc = readRepoSource("packages/compiler/macro-compiler.ts");
    const themeSrc = readRepoSource("packages/tokens/theme-catalog.ts");

    const surface: Record<string, { members: string[]; expected: number }> = {
      macros: { members: macroNameMembers(compilerSrc), expected: 10 },
      constraints: { members: constraintTypeMembers(schemaSrc), expected: 10 },
      "field modes": {
        members: stringUnionMembers(schemaSrc, "FieldMode"),
        expected: 4,
      },
      "region shapes": {
        members: parametricShapeMembers(schemaSrc),
        expected: 9,
      },
      markers: {
        members: stringUnionMembers(schemaSrc, "MarkerType"),
        expected: 9,
      },
      "warning codes": {
        members: stringUnionMembers(diagnosticsSrc, "LayoutWarningCode"),
        expected: 10,
      },
      themes: {
        members: stringUnionMembers(themeSrc, "BuiltInThemeId"),
        expected: 4,
      },
    };

    const docs = readCanonicalSurfaceDocs();

    for (const [label, { members, expected }] of Object.entries(surface)) {
      // The enumeration is non-empty, unique, and matches the closed-surface size.
      expect(members.length, `${label}: count`).toBe(expected);
      expect(new Set(members).size, `${label}: uniqueness`).toBe(expected);
      for (const member of members) {
        expect(
          referencesToken(docs, member),
          `${label}: "${member}" is not referenced in the shipped skill docs`
        ).toBe(true);
      }
    }
  });

  // ---------------------------------------------------------------------------
  // M24 §4 — shipped clean-room rubric: doc coverage + external-user contract.
  // The doc is intentionally UNSTAMPED (never added to the version-alignment
  // test) and must carry no repo paths, solver symbols, probe ids, or process
  // labels (AGENTS.md §1 item 5 / §5).
  // ---------------------------------------------------------------------------
  it("ships a harness-agnostic clean-room rubric (scoring dimensions + Family × Concern matrix + tiered suite) with no internal leakage", () => {
    const evalMd = readFileSync(CLEAN_ROOM_EVAL_PATH, "utf8");

    // The rubric measures artifact quality AND economy/discoverability.
    expect(evalMd).toMatch(/Artifact quality/i);
    expect(evalMd).toMatch(/Economy & discoverability/i);

    // The five scoring dimensions (D1–D5), including the two objective economy dims.
    for (const dim of ["**D1**", "**D2**", "**D3**", "**D4**", "**D5**"]) {
      expect(evalMd).toContain(dim);
    }
    expect(evalMd).toMatch(/turns-to-clean-baseline/i);
    expect(evalMd).toMatch(/patch_diagram.*count/i);
    expect(evalMd).toMatch(/blind spot/i);

    // The two-axis Family × Concern coverage matrix (same axes as the playbook).
    expect(evalMd).toContain("family/*");
    expect(evalMd).toContain("concern/*");
    for (const family of ["F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9"]) {
      expect(evalMd).toContain(`\`${family}\``);
    }
    for (const concern of ["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9"]) {
      expect(evalMd).toContain(`\`${concern}\``);
    }

    // The tiered suite + discoverability probes + a fixed regression anchor.
    for (const tier of ["Tier 1", "Tier 2", "Tier 3"]) {
      expect(evalMd).toContain(tier);
    }
    expect(evalMd).toMatch(/Discoverability probes/i);
    expect(evalMd).toMatch(/Regression anchor/i);

    // The clean-room interface is the four tools + SKILL.md only.
    for (const tool of [
      "create_diagram",
      "patch_diagram",
      "switch_theme",
      "inspect_tokens",
    ]) {
      expect(evalMd).toContain(tool);
    }

    // Below-bar results / blind spots are recorded, never silently dropped.
    expect(evalMd).toMatch(/never a silent hole/i);

    // AGENTS.md §5 external-user contract: no release version, internal repo path,
    // solver symbol, probe id, or process/schedule label.
    for (const banned of [
      "v1.3.7",
      "v1.4.0",
      "packages/",
      "docs/",
      "examples/",
      "solveTopologicalField",
      "solveTrackField",
      "solveCartesianField",
      "solvePolarField",
      "evaluateField",
      "straightenTopologicalChains",
      "wrapFreeGroupContainers",
      "assertReferentialIntegrity",
      "ReferentialIntegrityError",
      "P1.",
      "P2.",
      "P3.",
      "P4.",
      "P5.",
      "P6.",
      "P7.",
      "materialized",
      "battery",
      "stress-test",
      "milestone",
      "out-of-repo",
      "code-inspection",
      "AGENTS.md",
      "architecture-note",
      "seed",
      "Dagre",
      "byte-identical",
    ]) {
      expect(evalMd).not.toContain(banned);
    }
  });
});
