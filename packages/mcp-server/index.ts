#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerCreateDiagramTool } from "./tools/create-diagram.js";
import { registerInspectTokensTool } from "./tools/inspect-tokens.js";
import { registerPatchDiagramTool } from "./tools/patch-diagram.js";
import { registerSwitchThemeTool } from "./tools/switch-theme.js";

export * from "./tools/shared.js";
export * from "./tools/create-diagram.js";
export * from "./tools/patch-diagram.js";
export * from "./tools/switch-theme.js";
export * from "./tools/inspect-tokens.js";

export const MCP_SERVER_NAME = "udsg";
export const MCP_SERVER_VERSION = "1.2.3";

export interface UdsgMcpServerOptions {
  /**
   * Working directory used to resolve relative `outputPath` and `udsgPath` arguments.
   * Defaults to `process.cwd()`.
   */
  cwd?: string;
}

/**
 * Creates a configured UDSG `McpServer` instance registering all 4 diagram tools:
 * `create_diagram`, `patch_diagram`, `switch_theme`, and `inspect_tokens`.
 */
export function createUdsgMcpServer(options: UdsgMcpServerOptions = {}): McpServer {
  const getCwd = (): string => options.cwd ?? process.cwd();

  const server = new McpServer(
    {
      name: MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
    },
    {
      capabilities: {
        tools: {},
      },
    }
  );

  registerCreateDiagramTool(server, getCwd);
  registerPatchDiagramTool(server, getCwd);
  registerSwitchThemeTool(server, getCwd);
  registerInspectTokensTool(server);

  return server;
}

/**
 * Enforces pure `stdio` JSON-RPC hygiene by routing accidental console stdout calls
 * (`console.log`, `console.info`, `console.debug`) to `stderr`, then connects the
 * UDSG `McpServer` over `StdioServerTransport`.
 */
export async function startStdioMcpServer(
  options: UdsgMcpServerOptions = {}
): Promise<McpServer> {
  console.log = console.error;
  console.info = console.error;
  console.debug = console.error;

  const server = createUdsgMcpServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return server;
}

function isExecutedDirectly(): boolean {
  const entryArg = process.argv[1];
  if (!entryArg) return false;

  try {
    const invokedRealPath = realpathSync(entryArg);
    const moduleRealPath = realpathSync(fileURLToPath(import.meta.url));
    return invokedRealPath === moduleRealPath;
  } catch {
    return resolve(entryArg) === resolve(fileURLToPath(import.meta.url));
  }
}

if (isExecutedDirectly()) {
  startStdioMcpServer().catch((err: unknown) => {
    const detail = err instanceof Error ? err.stack ?? err.message : String(err);
    process.stderr.write(`[UDSG MCP] Fatal server startup error: ${detail}\n`);
    process.exit(1);
  });
}
