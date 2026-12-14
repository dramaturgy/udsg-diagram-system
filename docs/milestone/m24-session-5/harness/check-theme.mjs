import { compileMacro } from "@udsg/compiler";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import { solveSceneGraph } from "@udsg/solver";
import { renderSvg } from "@udsg/renderer";

const input = {
  macro: "flowchart",
  direction: "TB",
  nodes: [
    { id: "a", label: "Literal", tokenOverrides: { fill: "#ff0000" } },
    { id: "b", label: "Semantic", semanticRole: "entity.accent" },
  ],
  edges: [{ from: "a", to: "b" }],
};

for (const themeId of ["blueprint-light", "blueprint-dark"]) {
  const g = compileMacro({ ...input, themeId });
  const svg = renderSvg(solveSceneGraph(g, new DesignTokenResolver(loadThemeDictionary(themeId))));
  const literal = svg.includes('id="reg_a"') && /#ff0000/i.test(svg);
  const accent = svg.match(/id="reg_b"[^>]*fill="([^"]+)"/);
  console.log(`${themeId}: literal #ff0000 present=${literal} · reg_b accent fill=${accent ? accent[1] : "?"}`);
}
