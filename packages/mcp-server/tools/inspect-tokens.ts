import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  DesignTokenResolver,
  listAvailableThemes,
  loadThemeDictionary,
  type BuiltInThemeId,
  type ResolvedVisualStyle,
  type TokenValue,
} from "@udsg/tokens";
import { z } from "zod";

export const DEFAULT_INSPECT_THEME_ID: BuiltInThemeId = "blueprint-light";

export const inspectTokensInputSchema = {
  themeId: z
    .string()
    .optional()
    .describe(
      `Optional Design Token theme ID to inspect (${listAvailableThemes().join(", ")}). Defaults to '${DEFAULT_INSPECT_THEME_ID}'.`
    ),
};

export interface InspectTokensParams {
  themeId?: string;
}

export interface InspectTokensResult {
  [key: string]: unknown;
  themeId: string;
  version: string;
  availableThemes: BuiltInThemeId[];
  semanticRoles: Record<string, Record<string, TokenValue>>;
  resolvedSemanticRoles: Record<string, ResolvedVisualStyle>;
  primitives: Record<string, unknown>;
}

export function executeInspectTokens(
  params: InspectTokensParams = {}
): InspectTokensResult {
  const targetThemeId = params.themeId ?? DEFAULT_INSPECT_THEME_ID;
  const dictionary = loadThemeDictionary(targetThemeId);
  const resolver = new DesignTokenResolver(dictionary);

  const resolvedSemanticRoles: Record<string, ResolvedVisualStyle> = {};
  for (const roleKey of Object.keys(dictionary.semanticRoles)) {
    resolvedSemanticRoles[roleKey] = resolver.resolveSemanticRole(roleKey);
  }

  return {
    themeId: dictionary.themeId,
    version: dictionary.version,
    availableThemes: listAvailableThemes(),
    semanticRoles: dictionary.semanticRoles,
    resolvedSemanticRoles,
    primitives: dictionary.primitives,
  };
}

export function registerInspectTokensTool(server: McpServer): void {
  server.registerTool(
    "inspect_tokens",
    {
      title: "Inspect UDSG Design Tokens",
      description:
        "Inspect available UDSG Design Token theme IDs, semanticRole definitions, fully resolved visual role styles, and primitive token palettes/spacing scales.",
      inputSchema: inspectTokensInputSchema,
      annotations: {
        readOnlyHint: true,
      },
    },
    async (args): Promise<CallToolResult> => {
      const payload = executeInspectTokens(args);
      return {
        structuredContent: payload,
        content: [
          {
            type: "text",
            text: JSON.stringify(payload, null, 2),
          },
        ],
      };
    }
  );
}
