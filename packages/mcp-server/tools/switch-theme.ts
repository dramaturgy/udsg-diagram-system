import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { listAvailableThemes, loadThemeDictionary } from "@udsg/tokens";
import { z } from "zod";
import {
  buildDiagramToolResponse,
  buildLayoutSummary,
  isPlainObject,
  normalizeFormats,
  normalizeScale,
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

export const switchThemeInputSchema = {
  udsgPath: z
    .string()
    .min(1)
    .describe("Path to the existing <name>.udsg.json sidecar scene graph file."),
  themeId: z
    .string()
    .min(1)
    .describe(
      `Target Design Token theme ID (${listAvailableThemes().join(", ")}).`
    ),
  persistTheme: z
    .boolean()
    .optional()
    .describe(
      "Whether to persist the new themeId into <name>.udsg.json so follow-up patches keep this theme. Defaults to true."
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

export interface SwitchThemeParams {
  udsgPath: string;
  themeId: string;
  persistTheme?: boolean;
  formats?: readonly RenderFormat[];
  scale?: number;
}

export interface SwitchThemeMetadata extends DiagramArtifactMetadata {
  operation: "switch_theme";
  previousThemeId: string;
  persistedTheme: boolean;
}

export function executeSwitchTheme(
  params: SwitchThemeParams,
  cwd: string
): { metadata: SwitchThemeMetadata; pngBase64: string } {
  loadThemeDictionary(params.themeId);

  const { udsgPath, stemPath } = resolveExistingUdsgPaths(params.udsgPath, cwd);
  const rawPayload = readJsonFile(udsgPath, "scene graph");

  if (
    isPlainObject(rawPayload) &&
    "macro" in rawPayload &&
    rawPayload.macro !== undefined &&
    !("entities" in rawPayload)
  ) {
    throw new Error(
      `[UDSG MCP] "${udsgPath}" is an uncompiled Macro input ("${String(rawPayload.macro)}"). Call create_diagram first to compile its .udsg.json scene graph.`
    );
  }

  const sceneGraph = validateRawSceneGraph(rawPayload, udsgPath);
  const previousThemeId = sceneGraph.themeId;
  const persistTheme = params.persistTheme ?? true;
  const formats = normalizeFormats(params.formats);
  const scale = normalizeScale(params.scale);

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

  if (persistTheme) {
    const updatedGraph = {
      ...sceneGraph,
      themeId: params.themeId,
    };
    writeSceneGraphFile(udsgPath, updatedGraph);
  }

  const { entityCounts, entityIds } = summarizeEntities(sceneGraph);
  const metadata: SwitchThemeMetadata = {
    operation: "switch_theme",
    previousThemeId,
    themeId: activeThemeId,
    persistedTheme: persistTheme,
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

export function registerSwitchThemeTool(
  server: McpServer,
  getCwd: () => string
): void {
  server.registerTool(
    "switch_theme",
    {
      title: "Switch UDSG Diagram Theme",
      description:
        "Re-render an existing <name>.udsg.json scene graph under a different Design Token theme ('blueprint-light', 'blueprint-dark', 'monochrome-print', 'sketch-whiteboard') without modifying diagram entities, returning updated artifact paths and a fresh base64 PNG image.",
      inputSchema: switchThemeInputSchema,
    },
    async (args): Promise<CallToolResult> => {
      const { metadata, pngBase64 } = executeSwitchTheme(args, getCwd());
      return buildDiagramToolResponse(metadata, pngBase64);
    }
  );
}
