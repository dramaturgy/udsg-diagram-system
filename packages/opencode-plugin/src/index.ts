import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// ============================================================================
// 1. OPENCODE PLUGIN CONTRACT TYPES (`@opencode/plugin` V2 + `@opencode-ai/plugin` V1)
// ============================================================================

export const UDSG_PLUGIN_ID = "udsg";
export const UDSG_MCP_SERVER_NAME = "udsg";

/**
 * Local stdio MCP server config shape for OpenCode V2 (`@opencode/plugin` `Mcp.LocalConfig`).
 */
export interface OpenCodeV2McpLocalConfig {
  readonly type: "local";
  readonly command: readonly string[];
  readonly cwd?: string;
  readonly environment?: Readonly<Record<string, string>>;
  readonly disabled?: boolean;
  readonly codemode?: boolean;
  readonly protocol?: "legacy" | "auto" | "2026-07-28";
  readonly pool?: boolean;
}

/**
 * Synchronous MCP domain editor exposed by `ctx.mcp.transform(...)` in `@opencode/plugin` V2.
 */
export interface OpenCodeV2McpEditor<TConfig = OpenCodeV2McpLocalConfig> {
  list(): readonly (readonly [string, unknown])[];
  get(name: string): unknown;
  set(name: string, config: TConfig): void;
}

/**
 * Skill definition shape expected by `ctx.skill.transform(...)` in `@opencode/plugin` V2 (`Skill.Info`).
 */
export interface OpenCodeV2SkillInfo {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly autoinvoke?: boolean;
  readonly path: string;
  readonly content: string;
}

/**
 * Synchronous Skill domain editor exposed by `ctx.skill.transform(...)` in `@opencode/plugin` V2.
 */
export interface OpenCodeV2SkillEditor<TSkill = OpenCodeV2SkillInfo> {
  list(): readonly TSkill[];
  get(id: string): TSkill | undefined;
  add(skill: TSkill): void;
}

/**
 * Structural subset of `@opencode/plugin` V2 `Plugin.Context` used by `opencode-plugin-udsg`.
 */
export interface OpenCodeV2PluginContext {
  readonly location?: {
    readonly directory: string;
  };
  readonly options?: Record<string, unknown>;
  readonly mcp?: {
    transform(
      callback: (editor: OpenCodeV2McpEditor<any>) => void
    ): Promise<unknown>;
  };
  readonly skill?: {
    transform(
      callback: (editor: OpenCodeV2SkillEditor<any>) => void
    ): Promise<unknown>;
  };
}

/**
 * Local stdio MCP server config shape for OpenCode V1 (`@opencode-ai/plugin` / `@opencode-ai/sdk`).
 */
export interface OpenCodeV1McpLocalConfig {
  type: "local";
  command: string[];
  cwd?: string;
  environment?: Record<string, string>;
  enabled?: boolean;
  timeout?: number;
}

export interface OpenCodeV1SkillsConfig {
  paths?: string[];
  urls?: string[];
}

/**
 * Mutable configuration draft passed into the OpenCode V1 `Hooks.config` lifecycle hook.
 */
export interface OpenCodeV1Config {
  mcp?: Record<string, OpenCodeV1McpLocalConfig | Record<string, unknown>>;
  skills?: string[] | OpenCodeV1SkillsConfig;
  [key: string]: unknown;
}

export interface OpenCodeV1Hooks {
  config: (config: OpenCodeV1Config) => Promise<void>;
}

export type OpenCodeV1Plugin = (
  input?: Record<string, unknown>,
  options?: Record<string, unknown>
) => Promise<OpenCodeV1Hooks>;

export interface UdsgOpenCodePluginDefinition {
  readonly id: string;
  setup(ctx: OpenCodeV2PluginContext): Promise<void>;
  server: OpenCodeV1Plugin;
}

// ============================================================================
// 2. SELF-CONTAINED ASSET & SKILL RESOLUTION (`import.meta.url`)
// ============================================================================

export interface UdsgPluginPaths {
  readonly pluginRoot: string;
  readonly mcpServerPath: string;
  readonly cliPath: string;
  readonly skillsDir: string;
  readonly universalDiagramSkillPath: string;
  readonly fontsDir: string;
}

/**
 * Resolves absolute paths to the bundled MCP server, CLI, skills directory, and fonts
 * relative to this module's `import.meta.url` (`dist/index.js` or `src/index.ts`).
 */
export function resolveUdsgPluginPaths(
  metaUrl: string = import.meta.url
): UdsgPluginPaths {
  const moduleDir = dirname(fileURLToPath(metaUrl));
  const dirName = basename(moduleDir);
  const pluginRoot =
    dirName === "dist" || dirName === "src"
      ? resolve(moduleDir, "..")
      : moduleDir;

  const skillsDir = resolve(pluginRoot, "skills");
  return {
    pluginRoot,
    mcpServerPath: resolve(pluginRoot, "dist", "mcp-server.js"),
    cliPath: resolve(pluginRoot, "dist", "cli.js"),
    skillsDir,
    universalDiagramSkillPath: resolve(
      skillsDir,
      "universal-diagram",
      "SKILL.md"
    ),
    fontsDir: resolve(pluginRoot, "fonts"),
  };
}

interface ParsedSkillFrontmatter {
  name?: string;
  description?: string;
  autoinvoke?: boolean;
  body: string;
}

function stripWrappingQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Parses YAML frontmatter (`name`, `description`, `disable-model-invocation` / `opencode/autoinvoke`)
 * and extracts the Markdown body from a `SKILL.md` file.
 */
export function parseSkillMarkdown(markdown: string): ParsedSkillFrontmatter {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return { body: markdown.trim() };
  }

  const frontmatterBlock = match[1] ?? "";
  const body = (match[2] ?? "").replace(/^(?:\r?\n)+/, "");

  let name: string | undefined;
  let description: string | undefined;
  let disableModelInvocation: boolean | undefined;
  let explicitAutoinvoke: boolean | undefined;

  for (const line of frontmatterBlock.split(/\r?\n/)) {
    const kv = line.match(/^\s*([A-Za-z0-9_/-]+)\s*:\s*(.+?)\s*$/);
    if (!kv) continue;
    const key = kv[1]!;
    const val = stripWrappingQuotes(kv[2]!);

    if (key === "name" && val.length > 0) {
      name = val;
    } else if (key === "description" && val.length > 0) {
      description = val;
    } else if (key === "disable-model-invocation") {
      if (val === "true") disableModelInvocation = true;
      if (val === "false") disableModelInvocation = false;
    } else if (key === "opencode/autoinvoke") {
      if (val === "true") explicitAutoinvoke = true;
      if (val === "false") explicitAutoinvoke = false;
    }
  }

  const autoinvoke =
    explicitAutoinvoke !== undefined
      ? explicitAutoinvoke
      : disableModelInvocation !== undefined
        ? !disableModelInvocation
        : undefined;

  return {
    ...(name !== undefined ? { name } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(autoinvoke !== undefined ? { autoinvoke } : {}),
    body,
  };
}

/**
 * Loads all directory-based `<skill-id>/SKILL.md` definitions under `skillsDir`.
 */
export function loadBundledSkills(skillsDir: string): OpenCodeV2SkillInfo[] {
  if (!existsSync(skillsDir)) {
    return [];
  }

  const skills: OpenCodeV2SkillInfo[] = [];
  const entries = readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
    const skillMdPath = resolve(skillsDir, entry.name, "SKILL.md");
    if (!existsSync(skillMdPath)) continue;

    const raw = readFileSync(skillMdPath, "utf8");
    const parsed = parseSkillMarkdown(raw);
    skills.push({
      id: entry.name,
      name: parsed.name ?? entry.name,
      ...(parsed.description !== undefined
        ? { description: parsed.description }
        : {}),
      ...(parsed.autoinvoke !== undefined
        ? { autoinvoke: parsed.autoinvoke }
        : {}),
      path: skillMdPath,
      content: parsed.body,
    });
  }

  return skills;
}

// ============================================================================
// 3. CONFIG & DOMAIN REGISTRATION (OPENCODE V1 + V2)
// ============================================================================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Registers the bundled `udsg` stdio MCP server and `skills/` directory into an
 * OpenCode configuration object (`@opencode-ai/plugin` V1 `config` hook & V2 config shape).
 */
export function applyUdsgOpenCodeConfig(
  config: OpenCodeV1Config,
  paths: UdsgPluginPaths = resolveUdsgPluginPaths()
): void {
  if (isPlainObject(config.mcp) && isPlainObject(config.mcp["servers"])) {
    const servers = config.mcp["servers"] as Record<string, unknown>;
    if (!servers[UDSG_MCP_SERVER_NAME]) {
      servers[UDSG_MCP_SERVER_NAME] = {
        type: "local",
        command: ["node", paths.mcpServerPath],
      };
    }
  } else {
    config.mcp ??= {};
    if (!config.mcp[UDSG_MCP_SERVER_NAME]) {
      config.mcp[UDSG_MCP_SERVER_NAME] = {
        type: "local",
        command: ["node", paths.mcpServerPath],
        enabled: true,
      };
    }
  }

  if (Array.isArray(config.skills)) {
    if (!config.skills.includes(paths.skillsDir)) {
      config.skills.push(paths.skillsDir);
    }
  } else {
    const skillsConfig: OpenCodeV1SkillsConfig = isPlainObject(config.skills)
      ? (config.skills as OpenCodeV1SkillsConfig)
      : {};
    skillsConfig.paths ??= [];
    if (!skillsConfig.paths.includes(paths.skillsDir)) {
      skillsConfig.paths.push(paths.skillsDir);
    }
    config.skills = skillsConfig;
  }
}

/**
 * OpenCode V1 plugin factory (`@opencode-ai/plugin`).
 */
export const UdsgPlugin: OpenCodeV1Plugin = async () => {
  const paths = resolveUdsgPluginPaths();
  return {
    async config(config: OpenCodeV1Config): Promise<void> {
      applyUdsgOpenCodeConfig(config, paths);
    },
  };
};

/**
 * Dual OpenCode V2 (`setup`) + OpenCode V1 (`server`) plugin definition.
 *
 * - OpenCode V2 (`@opencode/plugin`) invokes `setup(ctx)` and registers the bundled
 *   `dist/mcp-server.js` stdio server via `ctx.mcp.transform` and the bundled
 *   `skills/universal-diagram/SKILL.md` skill via `ctx.skill.transform`.
 * - OpenCode V1 (`@opencode-ai/plugin`) invokes `server(input)` (or `UdsgPlugin`)
 *   and injects `mcp.udsg` and `skills.paths` via the `config` hook.
 */
const udsgPlugin: UdsgOpenCodePluginDefinition = {
  id: UDSG_PLUGIN_ID,
  async setup(ctx: OpenCodeV2PluginContext): Promise<void> {
    const paths = resolveUdsgPluginPaths();
    const bundledSkills = loadBundledSkills(paths.skillsDir);

    if (ctx?.mcp?.transform) {
      await ctx.mcp.transform((editor) => {
        if (!editor.get(UDSG_MCP_SERVER_NAME)) {
          editor.set(UDSG_MCP_SERVER_NAME, {
            type: "local",
            command: ["node", paths.mcpServerPath],
          });
        }
      });
    }

    if (bundledSkills.length > 0 && ctx?.skill?.transform) {
      await ctx.skill.transform((editor) => {
        for (const skill of bundledSkills) {
          if (!editor.get(skill.id)) {
            editor.add(skill);
          }
        }
      });
    }
  },
  server: UdsgPlugin,
};

export default udsgPlugin;
