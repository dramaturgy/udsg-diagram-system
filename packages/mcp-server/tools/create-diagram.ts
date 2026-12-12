import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { listAvailableThemes, loadThemeDictionary } from "@udsg/tokens";
import { z } from "zod";
import {
  buildDiagramToolResponse,
  buildLayoutSummary,
  compileOrValidateDiagramInput,
  normalizeFormats,
  normalizeScale,
  renderFormatSchema,
  resolveDiagramArtifactPaths,
  solveAndRenderDiagramArtifacts,
  summarizeEntities,
  writeSceneGraphFile,
  type DiagramArtifactMetadata,
  type RenderFormat,
} from "./shared.js";

export const createDiagramInputSchema = {
  input: z
    .union([z.record(z.string(), z.unknown()), z.string()])
    .describe(
      "Declarative UDSG Macro JSON ('flowchart', 'sequence', 'ring', 'tree', 'structure', 'usecase', 'activity', 'state', 'communication', or 'timing') or raw UniversalDiagramSceneGraph JSON object."
    ),
  outputPath: z
    .string()
    .min(1)
    .describe(
      "Target output stem or artifact path (e.g. 'docs/auth' or 'docs/auth.udsg.json'). Writes <name>.udsg.json, <name>.svg, and <name>.png."
    ),
  themeId: z
    .string()
    .optional()
    .describe(
      `Optional Design Token theme ID (${listAvailableThemes().join(", ")}). Defaults to input.themeId or 'blueprint-light'.`
    ),
  formats: z
    .array(renderFormatSchema)
    .min(1)
    .optional()
    .describe("Output file formats to write to disk. Defaults to ['svg', 'png']."),
  scale: z
    .number()
    .positive()
    .optional()
    .describe("PNG HiDPI rasterization scale factor. Defaults to 2."),
};

export interface CreateDiagramParams {
  input: Record<string, unknown> | string;
  outputPath: string;
  themeId?: string;
  formats?: readonly RenderFormat[];
  scale?: number;
}

export interface CreateDiagramMetadata extends DiagramArtifactMetadata {
  operation: "create_diagram";
  inputKind: "macro" | "scene_graph";
  macro?: "flowchart" | "sequence" | "ring" | "tree" | "structure" | "usecase" | "activity" | "state" | "communication" | "timing";
}

export function executeCreateDiagram(
  params: CreateDiagramParams,
  cwd: string
): { metadata: CreateDiagramMetadata; pngBase64: string } {
  if (params.themeId !== undefined) {
    loadThemeDictionary(params.themeId);
  }

  const { inputKind, macro, sceneGraph } = compileOrValidateDiagramInput(
    params.input,
    "create_diagram.input"
  );

  if (params.themeId !== undefined) {
    sceneGraph.themeId = params.themeId;
  }

  loadThemeDictionary(sceneGraph.themeId);

  const formats = normalizeFormats(params.formats);
  const scale = normalizeScale(params.scale);
  const { udsgPath, stemPath } = resolveDiagramArtifactPaths(
    params.outputPath,
    cwd
  );

  const {
    solved,
    activeThemeId,
    svgPath,
    pngPath,
    renderedFiles,
    pngBase64,
  } = solveAndRenderDiagramArtifacts(sceneGraph, stemPath, {
    themeOverride: params.themeId,
    formats,
    scale,
  });

  writeSceneGraphFile(udsgPath, sceneGraph);

  const { entityCounts, entityIds } = summarizeEntities(sceneGraph);
  const metadata: CreateDiagramMetadata = {
    operation: "create_diagram",
    inputKind,
    ...(macro !== undefined ? { macro } : {}),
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

export function registerCreateDiagramTool(
  server: McpServer,
  getCwd: () => string
): void {
  server.registerTool(
    "create_diagram",
    {
      title: "Create UDSG Diagram",
      description:
        "Compile a declarative UDSG Macro ('flowchart', 'sequence', 'ring', 'tree', 'structure', 'usecase', 'activity', 'state', 'communication', or 'timing') or atomic UniversalDiagramSceneGraph into <name>.udsg.json, solve layout deterministically across 4 passes, write <name>.svg and <name>.png, and return artifact metadata plus a base64 PNG image for visual verification.",
      inputSchema: createDiagramInputSchema,
    },
    async (args): Promise<CallToolResult> => {
      const { metadata, pngBase64 } = executeCreateDiagram(args, getCwd());
      return buildDiagramToolResponse(metadata, pngBase64);
    }
  );
}
