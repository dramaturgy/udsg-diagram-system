import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { applySceneGraphPatch } from "@udsg/compiler";
import { loadThemeDictionary } from "@udsg/tokens";
import { z } from "zod";
import {
  buildDiagramToolResponse,
  buildLayoutSummary,
  normalizeFormats,
  normalizeScale,
  parsePatchOperations,
  readJsonFile,
  renderFormatSchema,
  resolveExistingUdsgPaths,
  solveAndRenderDiagramArtifacts,
  summarizeEntities,
  validateRawSceneGraph,
  writeSceneGraphFile,
  type DiagramArtifactMetadata,
  type RenderFormat,
} from "./shared.js";

export const jsonPatchOperationInputSchema = z.object({
  op: z
    .enum(["add", "remove", "replace", "move", "copy", "test"])
    .describe("RFC 6902 patch operation verb."),
  path: z
    .string()
    .describe(
      "RFC 6901 JSON Pointer targeting the scene graph property (e.g. '/entities/regions/reg_db/tokenOverrides')."
    ),
  from: z
    .string()
    .optional()
    .describe("Source RFC 6901 JSON Pointer required for 'move' and 'copy'."),
  value: z
    .unknown()
    .optional()
    .describe("Value payload required for 'add', 'replace', and 'test'."),
});

export const patchDiagramInputSchema = {
  udsgPath: z
    .string()
    .min(1)
    .describe("Path to the existing <name>.udsg.json sidecar scene graph file."),
  patch: z
    .union([z.array(jsonPatchOperationInputSchema), z.string()])
    .describe(
      "Array of RFC 6902 JSON Patch operations to apply atomically to the .udsg.json scene graph."
    ),
  formats: z
    .array(renderFormatSchema)
    .min(1)
    .optional()
    .describe("Output file formats to re-render to disk. Defaults to ['svg', 'png']."),
  scale: z
    .number()
    .positive()
    .optional()
    .describe("PNG HiDPI rasterization scale factor. Defaults to 2."),
};

export interface PatchDiagramParams {
  udsgPath: string;
  patch: unknown;
  formats?: readonly RenderFormat[];
  scale?: number;
}

export interface PatchDiagramMetadata extends DiagramArtifactMetadata {
  operation: "patch_diagram";
  appliedOperations: number;
}

export function executePatchDiagram(
  params: PatchDiagramParams,
  cwd: string
): { metadata: PatchDiagramMetadata; pngBase64: string } {
  const { udsgPath, stemPath } = resolveExistingUdsgPaths(params.udsgPath, cwd);
  const rawTarget = readJsonFile(udsgPath, "target scene graph");
  const baseSceneGraph = validateRawSceneGraph(rawTarget, udsgPath);

  const operations = parsePatchOperations(params.patch, "patch_diagram.patch");
  const patchedSceneGraph = applySceneGraphPatch(baseSceneGraph, operations);
  loadThemeDictionary(patchedSceneGraph.themeId);

  const formats = normalizeFormats(params.formats);
  const scale = normalizeScale(params.scale);

  const {
    solved,
    activeThemeId,
    svgPath,
    pngPath,
    renderedFiles,
    pngBase64,
  } = solveAndRenderDiagramArtifacts(patchedSceneGraph, stemPath, {
    formats,
    scale,
  });

  writeSceneGraphFile(udsgPath, patchedSceneGraph);

  const { entityCounts, entityIds } = summarizeEntities(patchedSceneGraph);
  const metadata: PatchDiagramMetadata = {
    operation: "patch_diagram",
    appliedOperations: operations.length,
    themeId: activeThemeId,
    udsgPath,
    svgPath,
    pngPath,
    renderedFiles,
    canvasBounds: solved.canvasBounds,
    layout: buildLayoutSummary(solved),
    warnings: solved.warnings,
    scale,
    entityCounts,
    entityIds,
  };

  return { metadata, pngBase64 };
}

export function registerPatchDiagramTool(
  server: McpServer,
  getCwd: () => string
): void {
  server.registerTool(
    "patch_diagram",
    {
      title: "Patch UDSG Diagram",
      description:
        "Apply atomic RFC 6902 JSON Patch operations to an existing <name>.udsg.json scene graph, validate Draft 2020-12 schema and EntityID referential integrity, re-render <name>.svg and <name>.png, and return updated metadata plus a fresh base64 PNG image.",
      inputSchema: patchDiagramInputSchema,
    },
    async (args): Promise<CallToolResult> => {
      const { metadata, pngBase64 } = executePatchDiagram(args, getCwd());
      return buildDiagramToolResponse(metadata, pngBase64);
    }
  );
}
