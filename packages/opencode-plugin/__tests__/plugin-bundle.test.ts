import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import udsgPluginDefault, {
  applyUdsgOpenCodeConfig,
  loadBundledSkills,
  resolveUdsgPluginPaths,
  UDSG_MCP_SERVER_NAME,
  UDSG_PLUGIN_ID,
  UdsgPlugin,
  type OpenCodeV1Config,
  type OpenCodeV2McpLocalConfig,
  type OpenCodeV2SkillInfo,
} from "../src/index.js";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const PLUGIN_ROOT = resolve(REPO_ROOT, "packages/opencode-plugin");
const PLUGIN_PACKAGE_JSON = resolve(PLUGIN_ROOT, "package.json");
const ROOT_PACKAGE_JSON = resolve(REPO_ROOT, "package.json");
const DIST_INDEX_JS = resolve(PLUGIN_ROOT, "dist/index.js");
const DIST_MCP_SERVER_JS = resolve(PLUGIN_ROOT, "dist/mcp-server.js");
const DIST_CLI_JS = resolve(PLUGIN_ROOT, "dist/cli.js");
const EXAMPLES_DIR = resolve(REPO_ROOT, "examples");

const createdTempDirs: string[] = [];

function createIsolatedTmpDir(prefix = "udsg-plugin-isolated-"): string {
  const baseRoot = existsSync("/tmp/opencode") ? "/tmp/opencode" : tmpdir();
  mkdirSync(baseRoot, { recursive: true });
  const dir = mkdtempSync(join(baseRoot, prefix));
  createdTempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

beforeAll(() => {
  if (
    !existsSync(DIST_INDEX_JS) ||
    !existsSync(DIST_MCP_SERVER_JS) ||
    !existsSync(DIST_CLI_JS)
  ) {
    execFileSync(process.execPath, [resolve(PLUGIN_ROOT, "build.mjs")], {
      cwd: PLUGIN_ROOT,
      stdio: "inherit",
    });
  }
});

function verifyPngSignature(pngBytes: Uint8Array): {
  width: number;
  height: number;
} {
  expect(Array.from(pngBytes.slice(0, 8))).toEqual([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);
  const view = new DataView(
    pngBytes.buffer,
    pngBytes.byteOffset,
    pngBytes.byteLength
  );
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}

function extractMcpDiagramArtifacts(result: CallToolResult): {
  metadata: Record<string, unknown>;
  pngBytes: Buffer;
} {
  expect(result.isError).toBeFalsy();

  const textBlock = result.content.find((block) => block.type === "text");
  expect(textBlock).toBeDefined();
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("Expected JSON text block in create_diagram result");
  }

  const imageBlock = result.content.find((block) => block.type === "image");
  expect(imageBlock).toBeDefined();
  if (!imageBlock || imageBlock.type !== "image") {
    throw new Error("Expected base64 PNG image block in create_diagram result");
  }
  expect(imageBlock.mimeType).toBe("image/png");

  const metadata = JSON.parse(textBlock.text) as Record<string, unknown>;
  const pngBytes = Buffer.from(imageBlock.data, "base64");
  return { metadata, pngBytes };
}

describe("Distributable OpenCode Plugin Package (opencode-plugin-udsg)", () => {
  it("validates package.json, root GitHub exports, standalone bundles, and copied fonts/skills assets", () => {
    const pluginPkg = JSON.parse(readFileSync(PLUGIN_PACKAGE_JSON, "utf8")) as {
      name: string;
      version: string;
      type: string;
      exports: Record<string, string>;
      bin: Record<string, string>;
      files: string[];
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    expect(pluginPkg.name).toBe("opencode-plugin-udsg");
    expect(pluginPkg.version).toBe("1.3.7");
    expect(pluginPkg.type).toBe("module");
    expect(pluginPkg.exports).toEqual({ ".": "./dist/index.js" });
    expect(pluginPkg.bin).toEqual({ udsg: "./dist/cli.js" });
    expect(pluginPkg.files).toEqual(["dist", "fonts", "skills"]);
    expect(pluginPkg.dependencies["@resvg/resvg-js"]).toBeDefined();
    expect(pluginPkg.devDependencies["esbuild"]).toBeDefined();

    // Root package.json GitHub plugin install support (`opencode plugin add github:<owner>/udsg-diagram-system`)
    const rootPkg = JSON.parse(readFileSync(ROOT_PACKAGE_JSON, "utf8")) as {
      exports?: Record<string, string>;
    };
    expect(rootPkg.exports).toEqual({
      ".": "./packages/opencode-plugin/dist/index.js",
    });
    expect(existsSync(resolve(REPO_ROOT, rootPkg.exports!["."]!))).toBe(true);

    // Executable shebangs, +x permissions, inlined @udsg/*, and external @resvg/resvg-js
    for (const bundlePath of [DIST_MCP_SERVER_JS, DIST_CLI_JS]) {
      expect(existsSync(bundlePath)).toBe(true);
      const code = readFileSync(bundlePath, "utf8");
      expect(code.startsWith("#!/usr/bin/env node\n")).toBe(true);
      expect(code).not.toMatch(/from\s+["']@udsg\//);
      expect(code).toMatch(/from\s+["']@resvg\/resvg-js["']/);

      const stats = statSync(bundlePath);
      expect(stats.mode & 0o111).not.toBe(0);
    }

    // Copied fonts (`../fonts` relative to `dist/`) and copied universal-diagram skill
    const fontsFromDist = resolve(DIST_MCP_SERVER_JS, "../../fonts");
    expect(
      existsSync(resolve(fontsFromDist, "Inter/static/Inter_18pt-Regular.ttf"))
    ).toBe(true);
    expect(
      existsSync(resolve(fontsFromDist, "Geist/static/Geist-Regular.ttf"))
    ).toBe(true);
    expect(
      existsSync(
        resolve(fontsFromDist, "JetBrains_Mono/static/JetBrainsMono-Regular.ttf")
      )
    ).toBe(true);
    expect(
      existsSync(
        resolve(fontsFromDist, "Geist_Mono/static/GeistMono-Regular.ttf")
      )
    ).toBe(true);

    const bundledSkillDir = resolve(PLUGIN_ROOT, "skills/universal-diagram");
    const canonicalSkillDir = resolve(REPO_ROOT, "skills/universal-diagram");
    for (const relSkillAsset of [
      "SKILL.md",
      "references/clean-room-eval.md",
      "references/macros-catalog.md",
      "references/quality-playbook.md",
      "references/semantic-roles.md",
      "references/udsg-recipes.md",
      "references/udsg-spec.md",
      "scripts/validate-and-render.sh",
    ]) {
      const bundledAsset = resolve(bundledSkillDir, relSkillAsset);
      const canonicalAsset = resolve(canonicalSkillDir, relSkillAsset);
      expect(existsSync(bundledAsset)).toBe(true);
      expect(readFileSync(bundledAsset, "utf8")).toBe(
        readFileSync(canonicalAsset, "utf8")
      );
    }

    // M24-S2 Additional Scope — every per-recipe reference file is bundled byte-identically.
    const recipesDir = resolve(canonicalSkillDir, "references/recipes");
    for (const recipeFile of readdirSync(recipesDir)
      .filter((name) => name.endsWith(".md"))
      .sort()) {
      const rel = `references/recipes/${recipeFile}`;
      expect(readFileSync(resolve(bundledSkillDir, rel), "utf8")).toBe(
        readFileSync(resolve(canonicalSkillDir, rel), "utf8")
      );
    }

    // M24-S3 — every reference-corpus artifact (the index plus each per-entry
    // `.udsg.json` / `.svg`) is bundled byte-identically. Directory-driven, so a
    // newly added corpus file is auto-checked without editing this list.
    const corpusDir = resolve(canonicalSkillDir, "references/corpus");
    for (const corpusFile of readdirSync(corpusDir).sort()) {
      const rel = `references/corpus/${corpusFile}`;
      const bundledCorpus = resolve(bundledSkillDir, rel);
      expect(existsSync(bundledCorpus)).toBe(true);
      expect(
        Buffer.compare(
          readFileSync(bundledCorpus),
          readFileSync(resolve(canonicalSkillDir, rel))
        )
      ).toBe(0);
    }
  });

  it("registers bundled MCP server and universal-diagram skill in both OpenCode V2 (setup) and V1 (server/config)", async () => {
    const paths = resolveUdsgPluginPaths(pathToFileURL(DIST_INDEX_JS).href);
    expect(paths.pluginRoot).toBe(PLUGIN_ROOT);
    expect(paths.mcpServerPath).toBe(DIST_MCP_SERVER_JS);
    expect(paths.cliPath).toBe(DIST_CLI_JS);
    expect(paths.skillsDir).toBe(resolve(PLUGIN_ROOT, "skills"));
    expect(existsSync(paths.universalDiagramSkillPath)).toBe(true);

    const skills = loadBundledSkills(paths.skillsDir);
    expect(skills.map((s) => s.id)).toContain("universal-diagram");
    const universalSkill = skills.find((s) => s.id === "universal-diagram")!;
    expect(universalSkill.description).toContain(
      "Universal Diagram Scene Graph (UDSG)"
    );
    expect(universalSkill.content).toContain("# Universal Diagram Skill (UDSG)");
    expect(universalSkill.content).not.toMatch(/^---\r?\n/);

    // Verify OpenCode V2 (`@opencode/plugin` `Plugin.define` contract: `{ id, setup(ctx) }`)
    expect(udsgPluginDefault.id).toBe(UDSG_PLUGIN_ID);
    const mcpMap = new Map<string, OpenCodeV2McpLocalConfig>();
    const skillMap = new Map<string, OpenCodeV2SkillInfo>();

    await udsgPluginDefault.setup({
      mcp: {
        async transform(cb) {
          cb({
            list: () => Array.from(mcpMap.entries()),
            get: (name) => mcpMap.get(name),
            set: (name, cfg) => {
              mcpMap.set(name, cfg);
            },
          });
        },
      },
      skill: {
        async transform(cb) {
          cb({
            list: () => Array.from(skillMap.values()),
            get: (id) => skillMap.get(id),
            add: (skill) => {
              skillMap.set(skill.id, skill);
            },
          });
        },
      },
    });

    expect(mcpMap.get(UDSG_MCP_SERVER_NAME)).toEqual({
      type: "local",
      command: ["node", DIST_MCP_SERVER_JS],
    });
    expect(skillMap.get("universal-diagram")?.path).toBe(
      resolve(PLUGIN_ROOT, "skills/universal-diagram/SKILL.md")
    );

    // Verify OpenCode V1 (`@opencode-ai/plugin` `server()` / `UdsgPlugin` `config` hook)
    const hooks = await UdsgPlugin({});
    const v1Config: OpenCodeV1Config = {};
    await hooks.config(v1Config);

    expect(v1Config.mcp?.[UDSG_MCP_SERVER_NAME]).toEqual({
      type: "local",
      command: ["node", DIST_MCP_SERVER_JS],
      enabled: true,
    });
    expect(v1Config.skills).toEqual({
      paths: [resolve(PLUGIN_ROOT, "skills")],
    });

    // Verify array-form `skills` config compatibility & idempotence
    const v2StyleConfig: OpenCodeV1Config = { skills: [] };
    applyUdsgOpenCodeConfig(v2StyleConfig, paths);
    applyUdsgOpenCodeConfig(v2StyleConfig, paths);
    expect(v2StyleConfig.skills).toEqual([resolve(PLUGIN_ROOT, "skills")]);
  });

  it("spawns node packages/opencode-plugin/dist/mcp-server.js from an isolated /tmp working directory and runs create_diagram", async () => {
    const isolatedWorkdir = createIsolatedTmpDir("udsg-mcp-workdir-");
    const authMacro = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.macro.json"), "utf8")
    ) as Record<string, unknown>;
    const expectedUdsg = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
    ) as unknown;
    const expectedSvg = readFileSync(
      resolve(EXAMPLES_DIR, "auth-sequence.svg"),
      "utf8"
    );
    const expectedPng = readFileSync(
      resolve(EXAMPLES_DIR, "auth-sequence.png")
    );

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [DIST_MCP_SERVER_JS],
      cwd: isolatedWorkdir,
      stderr: "pipe",
    });

    const client = new Client({
      name: "isolated-tmp-mcp-test",
      version: "1.0.0",
    });

    await client.connect(transport);
    try {
      const toolsList = await client.listTools();
      expect(toolsList.tools.map((t) => t.name).sort()).toEqual([
        "create_diagram",
        "inspect_tokens",
        "patch_diagram",
        "switch_theme",
      ]);

      const createRes = (await client.callTool({
        name: "create_diagram",
        arguments: {
          input: authMacro,
          outputPath: "diagrams/isolated-auth",
          themeId: "blueprint-light",
          formats: ["svg", "png"],
        },
      })) as CallToolResult;

      const { metadata, pngBytes } = extractMcpDiagramArtifacts(createRes);
      const udsgPath = resolve(isolatedWorkdir, "diagrams/isolated-auth.udsg.json");
      const svgPath = resolve(isolatedWorkdir, "diagrams/isolated-auth.svg");
      const pngPath = resolve(isolatedWorkdir, "diagrams/isolated-auth.png");

      expect(metadata.udsgPath).toBe(udsgPath);
      expect(metadata.svgPath).toBe(svgPath);
      expect(metadata.pngPath).toBe(pngPath);

      expect(existsSync(udsgPath)).toBe(true);
      expect(existsSync(svgPath)).toBe(true);
      expect(existsSync(pngPath)).toBe(true);

      // Verify zero monorepo font/token drift: outputs match golden artifacts byte-for-byte
      expect(JSON.parse(readFileSync(udsgPath, "utf8"))).toEqual(expectedUdsg);
      expect(readFileSync(svgPath, "utf8")).toBe(expectedSvg);

      const dims = verifyPngSignature(pngBytes);
      expect(dims.width).toBeGreaterThan(0);
      expect(dims.height).toBeGreaterThan(0);
      expect(Buffer.compare(pngBytes, expectedPng)).toBe(0);
      expect(Buffer.compare(readFileSync(pngPath), expectedPng)).toBe(0);
    } finally {
      await client.close();
    }
  });

  it("runs an out-of-tree create_diagram → layout telemetry → patch_diagram workflow from an isolated /tmp workdir", async () => {
    const isolatedWorkdir = createIsolatedTmpDir("udsg-mcp-workflow-");

    // Fixed macro input whose routed bend counts are deterministic on the frozen dist.
    const swimlaneMacro = {
      macro: "flowchart",
      themeId: "blueprint-light",
      direction: "LR",
      lanes: [
        { id: "customer", label: "Customer" },
        { id: "fulfilment", label: "Fulfilment" },
      ],
      nodes: [
        { id: "order", label: "Place Order", laneId: "customer", semanticRole: "entity.accent", column: 0 },
        { id: "validate", label: "Validate Stock", laneId: "fulfilment", column: 1 },
        { id: "ship", label: "Ship Order", laneId: "fulfilment", column: 2 },
        { id: "notify", label: "Notify Customer", laneId: "customer", column: 3 },
      ],
      edges: [
        { from: "order", to: "validate", label: "submit" },
        { from: "validate", to: "ship" },
        { from: "ship", to: "notify", label: "tracking" },
      ],
    };
    const expectedBendCounts: Record<string, number> = {
      path_order_to_validate: 1,
      path_validate_to_ship: 0,
      path_ship_to_notify: 1,
    };
    const bendCountsOf = (metadata: Record<string, unknown>): Record<string, number> => {
      const layout = metadata.layout as {
        paths: Record<string, { bendCount: number }>;
      };
      return Object.fromEntries(
        Object.entries(layout.paths).map(([id, summary]) => [id, summary.bendCount])
      );
    };

    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [DIST_MCP_SERVER_JS],
      cwd: isolatedWorkdir,
      stderr: "pipe",
    });
    const client = new Client({
      name: "out-of-tree-workflow-client",
      version: "1.0.0",
    });

    await client.connect(transport);
    try {
      const createRes = (await client.callTool({
        name: "create_diagram",
        arguments: {
          input: swimlaneMacro,
          outputPath: "workflow/swimlane",
          formats: ["svg", "png"],
        },
      })) as CallToolResult;
      const { metadata } = extractMcpDiagramArtifacts(createRes);

      // `layout` telemetry is consumed directly; `warnings[]` must be clean.
      expect(metadata.warnings).toEqual([]);
      expect(bendCountsOf(metadata)).toEqual(expectedBendCounts);

      const udsgPath = resolve(isolatedWorkdir, "workflow/swimlane.udsg.json");
      expect(existsSync(udsgPath)).toBe(true);

      // A geometry-neutral patch re-solves cleanly with identical bend counts.
      const patchRes = (await client.callTool({
        name: "patch_diagram",
        arguments: {
          udsgPath,
          patch: [
            {
              op: "add",
              path: "/entities/regions/reg_ship/tokenOverrides",
              value: { fill: "{primitives.color.rose.50}" },
            },
          ],
          formats: ["svg", "png"],
        },
      })) as CallToolResult;
      const { metadata: patchedMetadata } = extractMcpDiagramArtifacts(patchRes);
      expect(patchedMetadata.warnings).toEqual([]);
      expect(bendCountsOf(patchedMetadata)).toEqual(expectedBendCounts);
    } finally {
      await client.close();
    }
  });

  it("operates with zero monorepo ancestor paths when extracted into a standalone /tmp node_modules layout", async () => {
    const standaloneRoot = createIsolatedTmpDir("udsg-standalone-pkg-");
    const installedPluginDir = resolve(
      standaloneRoot,
      "node_modules/opencode-plugin-udsg"
    );
    const projectWorkdir = resolve(standaloneRoot, "external-repo");
    mkdirSync(installedPluginDir, { recursive: true });
    mkdirSync(projectWorkdir, { recursive: true });

    // Copy ONLY packaged files (`package.json`, `dist`, `fonts`, `skills`) + `@resvg` runtime binary
    cpSync(PLUGIN_PACKAGE_JSON, resolve(installedPluginDir, "package.json"));
    cpSync(resolve(PLUGIN_ROOT, "dist"), resolve(installedPluginDir, "dist"), {
      recursive: true,
    });
    cpSync(resolve(PLUGIN_ROOT, "fonts"), resolve(installedPluginDir, "fonts"), {
      recursive: true,
    });
    cpSync(
      resolve(PLUGIN_ROOT, "skills"),
      resolve(installedPluginDir, "skills"),
      { recursive: true }
    );
    symlinkSync(
      resolve(REPO_ROOT, "node_modules/@resvg"),
      resolve(standaloneRoot, "node_modules/@resvg"),
      "dir"
    );

    // 1. Dynamically import extracted dist/index.js and verify it resolves paths inside /tmp standalone install
    const extractedEntryUrl = pathToFileURL(
      resolve(installedPluginDir, "dist/index.js")
    ).href;
    const extractedModule = (await import(extractedEntryUrl)) as {
      default: typeof udsgPluginDefault;
    };

    let registeredMcpCommand: readonly string[] | undefined;
    let registeredSkillPath: string | undefined;
    await extractedModule.default.setup({
      mcp: {
        async transform(cb) {
          cb({
            list: () => [],
            get: () => undefined,
            set: (_name, cfg) => {
              registeredMcpCommand = cfg.command;
            },
          });
        },
      },
      skill: {
        async transform(cb) {
          cb({
            list: () => [],
            get: () => undefined,
            add: (skill) => {
              registeredSkillPath = skill.path;
            },
          });
        },
      },
    });

    const extractedMcpJs = resolve(installedPluginDir, "dist/mcp-server.js");
    const extractedCliJs = resolve(installedPluginDir, "dist/cli.js");
    expect(registeredMcpCommand).toEqual(["node", extractedMcpJs]);
    expect(registeredSkillPath).toBe(
      resolve(installedPluginDir, "skills/universal-diagram/SKILL.md")
    );

    // 2. Spawn extracted MCP server from external-repo workdir (no @udsg/* or packages/renderer anywhere in ancestors)
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [extractedMcpJs],
      cwd: projectWorkdir,
      stderr: "pipe",
    });
    const client = new Client({
      name: "standalone-out-of-tree-client",
      version: "1.0.0",
    });

    await client.connect(transport);
    try {
      const flowchartInput = {
        macro: "flowchart",
        direction: "LR",
        nodes: [
          { id: "api", label: "API Gateway", semanticRole: "entity.accent" },
          {
            id: "db",
            label: "PostgreSQL",
            shape: "cylinder",
            semanticRole: "entity.primary",
          },
        ],
        edges: [{ from: "api", to: "db", label: "SQL" }],
      };

      const createRes = (await client.callTool({
        name: "create_diagram",
        arguments: {
          input: flowchartInput,
          outputPath: "docs/arch",
          themeId: "blueprint-dark",
          formats: ["svg", "png"],
        },
      })) as CallToolResult;

      const { pngBytes } = extractMcpDiagramArtifacts(createRes);
      verifyPngSignature(pngBytes);
      const archUdsgPath = resolve(projectWorkdir, "docs/arch.udsg.json");
      expect(existsSync(archUdsgPath)).toBe(true);
      expect(existsSync(resolve(projectWorkdir, "docs/arch.svg"))).toBe(true);
      expect(existsSync(resolve(projectWorkdir, "docs/arch.png"))).toBe(true);
      const archGraph = JSON.parse(readFileSync(archUdsgPath, "utf8")) as {
        entities: { regions: Record<string, { semanticRole: string }> };
      };
      expect(archGraph.entities.regions["reg_api"]?.semanticRole).toBe(
        "entity.accent"
      );
    } finally {
      await client.close();
    }

    // 3. Execute bundled standalone CLI (`dist/cli.js`) & copied `validate-and-render.sh` script from external-repo
    const macroInputPath = resolve(projectWorkdir, "flow.macro.json");
    writeFileSync(
      macroInputPath,
      JSON.stringify({
        macro: "flowchart",
        direction: "TB",
        nodes: [
          { id: "start", label: "Start", semanticRole: "entity.accent" },
          {
            id: "done",
            label: "Done",
            semanticRole: "entity.status.success",
          },
        ],
        edges: [{ from: "start", to: "done" }],
      }),
      "utf8"
    );

    const cliVersion = execFileSync(extractedCliJs, ["--version"], {
      cwd: projectWorkdir,
      encoding: "utf8",
    }).trim();
    expect(cliVersion).toBe("1.3.7");

    const scriptPath = resolve(
      installedPluginDir,
      "skills/universal-diagram/scripts/validate-and-render.sh"
    );
    execFileSync(
      "bash",
      [scriptPath, macroInputPath, "docs/cli-flow", "sketch-whiteboard"],
      {
        cwd: projectWorkdir,
        stdio: "pipe",
      }
    );

    expect(existsSync(resolve(projectWorkdir, "docs/cli-flow.udsg.json"))).toBe(
      true
    );
    expect(existsSync(resolve(projectWorkdir, "docs/cli-flow.svg"))).toBe(true);
    const cliPng = readFileSync(resolve(projectWorkdir, "docs/cli-flow.png"));
    verifyPngSignature(cliPng);
  });
});
