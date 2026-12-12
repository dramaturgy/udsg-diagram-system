import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { assertValidSceneGraph, type UniversalDiagramSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import {
  assertReferentialIntegrity,
  compileDiagramInput,
  type MacroInput,
} from "@udsg/compiler";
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

  it("validates, solves, and renders examples/live-test.udsg.json byte-identically to golden SVG and PNG artifacts", () => {
    const udsgGraph = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "live-test.udsg.json"), "utf8")
    ) as UniversalDiagramSceneGraph;
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "live-test.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(resolve(EXAMPLES_DIR, "live-test.png"));

    assertValidSceneGraph(udsgGraph);
    assertReferentialIntegrity(udsgGraph);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(udsgGraph.themeId)
    );
    const solved = solveSceneGraph(udsgGraph, resolver);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/self-improving-loop.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "self-improving-loop.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "self-improving-loop.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "self-improving-loop.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(
      resolve(EXAMPLES_DIR, "self-improving-loop.png")
    );

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The ring macro + co-circular arcs solve cleanly (no layout warnings).
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/org-chart.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "org-chart.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "org-chart.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "org-chart.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(resolve(EXAMPLES_DIR, "org-chart.png"));

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The tree macro composes centered hierarchies with unified fan-out trunks.
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/mlops-delivery-loop.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "mlops-delivery-loop.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "mlops-delivery-loop.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "mlops-delivery-loop.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(
      resolve(EXAMPLES_DIR, "mlops-delivery-loop.png")
    );

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The satellite callouts span non-adjacent stages and must route around the
    // ring arcs (no PATH_CROSSING / PATH_COLLINEAR_OVERLAP).
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/sequence-fragments.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "sequence-fragments.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "sequence-fragments.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "sequence-fragments.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(
      resolve(EXAMPLES_DIR, "sequence-fragments.png")
    );

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // Combined fragments (alt/opt/ref) compose with clean frames, dividers, and tabs.
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/class-model.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "class-model.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "class-model.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "class-model.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(
      resolve(EXAMPLES_DIR, "class-model.png")
    );

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The structure macro composes classifier boxes, hollow markers, and notes cleanly.
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/uml-usecase.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-usecase.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-usecase.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "uml-usecase.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(resolve(EXAMPLES_DIR, "uml-usecase.png"));

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The usecase macro composes actors, a system boundary, ellipse use cases, and UML relationships cleanly.
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/uml-activity.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-activity.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-activity.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "uml-activity.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(resolve(EXAMPLES_DIR, "uml-activity.png"));

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The activity macro composes pseudostates, fork/join bars, a ref frame, and terminal pseudostates cleanly.
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/uml-state.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-state.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-state.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "uml-state.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(resolve(EXAMPLES_DIR, "uml-state.png"));

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The state macro composes states, pseudostates, a composite, and a self-transition cleanly.
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/uml-communication.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-communication.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-communication.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "uml-communication.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(
      resolve(EXAMPLES_DIR, "uml-communication.png")
    );

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The communication macro stacks bidirectional links into one path per pair.
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });

  it("compiles, solves, and renders examples/uml-timing.macro.json byte-identically to golden artifacts", () => {
    const macroRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-timing.macro.json"), "utf8")
    ) as MacroInput;
    const expectedUdsgRaw = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "uml-timing.udsg.json"), "utf8")
    );
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "uml-timing.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(
      resolve(EXAMPLES_DIR, "uml-timing.png")
    );

    const compiled = compileDiagramInput(macroRaw);
    expect(compiled).toEqual(expectedUdsgRaw);

    const resolver = new DesignTokenResolver(
      loadThemeDictionary(compiled.themeId)
    );
    const solved = solveSceneGraph(compiled, resolver);

    // The timing macro composes a warning-free track grid with tick hairlines.
    expect(solved.warnings).toEqual([]);

    const actualSvg = renderSvg(solved);
    expect(actualSvg).toBe(expectedSvg);

    const actualPng = renderPng(solved);
    expect(Buffer.compare(Buffer.from(actualPng), expectedPng)).toBe(0);
  });
});
