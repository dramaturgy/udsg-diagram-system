import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { compileDiagramInput, type MacroInput } from "@udsg/compiler";
import { solveSceneGraph } from "@udsg/solver";
import { renderPng, renderSvg } from "@udsg/renderer";

const EXAMPLES_DIR = resolve(import.meta.dirname, "..");

describe("Golden Visual Fixtures (examples/)", () => {
  it("compiles, solves, and renders examples/auth-sequence.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "auth-sequence.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.png"));

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });
});
