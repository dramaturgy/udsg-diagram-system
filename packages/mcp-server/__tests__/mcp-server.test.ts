import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import type { UniversalDiagramSceneGraph } from "@udsg/schema";
import { DesignTokenResolver, loadThemeDictionary } from "@udsg/tokens";
import {
  solveSceneGraph,
  type BoundingBox,
  type SolvedSceneGraph,
} from "@udsg/solver";
import {
  createUdsgMcpServer,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
} from "@udsg/mcp-server";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const MCP_DIST_ENTRY = resolve(REPO_ROOT, "packages/mcp-server/dist/index.js");
const EXAMPLES_DIR = resolve(REPO_ROOT, "examples");
const OPENCODE_CONFIG_PATH = resolve(REPO_ROOT, "opencode.json");
const CLAUDE_PLUGIN_MANIFEST_PATH = resolve(
  REPO_ROOT,
  ".claude-plugin/plugin.json"
);
const README_PATH = resolve(REPO_ROOT, "README.md");

const createdTempDirs: string[] = [];

function createTempWorkspace(): string {
  const baseRoot = existsSync("/tmp/opencode") ? "/tmp/opencode" : tmpdir();
  mkdirSync(baseRoot, { recursive: true });
  const dir = mkdtempSync(join(baseRoot, "udsg-mcp-test-"));
  createdTempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (createdTempDirs.length > 0) {
    const dir = createdTempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

function readPngHeaderDimensions(pngBytes: Uint8Array): {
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

function extractTextAndImageFromResult(result: CallToolResult): {
  metadata: Record<string, unknown>;
  pngBytes: Buffer;
} {
  expect(result.isError).toBeFalsy();

  const textBlock = result.content.find((block) => block.type === "text");
  expect(textBlock).toBeDefined();
  if (!textBlock || textBlock.type !== "text") {
    throw new Error("Expected text content block in MCP CallToolResult");
  }

  const imageBlock = result.content.find((block) => block.type === "image");
  expect(imageBlock).toBeDefined();
  if (!imageBlock || imageBlock.type !== "image") {
    throw new Error("Expected image content block in MCP CallToolResult");
  }
  expect(imageBlock.mimeType).toBe("image/png");

  const metadata = JSON.parse(textBlock.text) as Record<string, unknown>;
  if (result.structuredContent) {
    expect(result.structuredContent).toEqual(metadata);
  }

  const pngBytes = Buffer.from(imageBlock.data, "base64");
  return { metadata, pngBytes };
}

function layoutFromSolvedSceneGraph(solved: SolvedSceneGraph): {
  regions: Record<string, BoundingBox>;
  glyphs: Record<string, BoundingBox>;
  paths: Record<string, { startPort: string; endPort: string; bendCount: number }>;
} {
  const regions: Record<string, BoundingBox> = {};
  for (const regionId of Object.keys(solved.regions).sort()) {
    regions[regionId] = { ...solved.regions[regionId]!.bounds };
  }

  const glyphs: Record<string, BoundingBox> = {};
  for (const glyphId of Object.keys(solved.glyphs).sort()) {
    glyphs[glyphId] = { ...solved.glyphs[glyphId]!.bounds };
  }

  const paths: Record<
    string,
    { startPort: string; endPort: string; bendCount: number }
  > = {};
  for (const pathId of Object.keys(solved.paths).sort()) {
    const solvedPath = solved.paths[pathId]!;
    paths[pathId] = {
      startPort: solvedPath.startPort,
      endPort: solvedPath.endPort,
      bendCount: solvedPath.bendCount,
    };
  }

  return { regions, glyphs, paths };
}

/**
 * Asserts `layout` + top-level `warnings` appear in BOTH the `structuredContent`
 * payload and the serialized JSON text block of an MCP tool result.
 */
function expectTelemetryInBothBlocks(
  result: CallToolResult,
  metadata: Record<string, unknown>
): void {
  expect(result.structuredContent).toBeDefined();
  const structured = result.structuredContent as Record<string, unknown>;
  expect(structured.layout).toBeDefined();
  expect(structured.warnings).toBeDefined();
  expect(structured.layout).toEqual(metadata.layout);
  expect(structured.warnings).toEqual(metadata.warnings);

  const textBlock = result.content.find((block) => block.type === "text");
  expect(textBlock?.type).toBe("text");
  const parsed = JSON.parse(
    textBlock?.type === "text" ? textBlock.text : "{}"
  ) as Record<string, unknown>;
  expect(parsed.layout).toEqual(metadata.layout);
  expect(parsed.warnings).toEqual(metadata.warnings);
}

/**
 * Self-referential orthogonal connector whose authored waypoint sits inside the
 * target Region's expanded start/end union; moving the Region away via patch makes it stale.
 */
function buildWaypointSceneGraph(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: {
        field_root: {
          id: "field_root",
          kind: "field",
          zIndex: 0,
          semanticRole: "canvas.root",
          parentRegionId: null,
          mode: "cartesian",
          collisionPolicy: "permeable",
        },
      },
      regions: {
        reg_anchor: {
          id: "reg_anchor",
          kind: "region",
          zIndex: 1,
          semanticRole: "entity.primary",
          fieldId: "field_root",
          definition: { mode: "parametric", shape: "rectangle", width: 100, height: 40 },
          clipChildren: false,
        },
        reg_x: {
          id: "reg_x",
          kind: "region",
          zIndex: 1,
          semanticRole: "entity.primary",
          fieldId: "field_root",
          definition: { mode: "parametric", shape: "rectangle", width: 120, height: 60 },
          clipChildren: false,
        },
      },
      paths: {
        path_loop: {
          id: "path_loop",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "orthogonal",
          start: { targetIds: ["reg_x"] },
          end: { targetIds: ["reg_x"] },
          waypoints: [{ x: 420, y: 40 }],
          startMarker: "none",
          endMarker: "arrow_filled",
        },
      },
      glyphs: {},
    },
    operators: {
      booleans: [],
      constraints: [
        {
          id: "cst_off_x",
          type: "offset",
          entityId: "reg_x",
          referenceEntityId: "reg_anchor",
          delta: { dx: 300, dy: 0 },
        },
      ],
    },
  };
}

function buildTelemetrySceneGraph(): UniversalDiagramSceneGraph {
  return {
    version: "1.0.0",
    rootFieldId: "field_root",
    themeId: "blueprint-light",
    entities: {
      fields: {
        field_root: {
          id: "field_root",
          kind: "field",
          zIndex: 0,
          semanticRole: "canvas.root",
          parentRegionId: null,
          mode: "cartesian",
          collisionPolicy: "permeable",
        },
      },
      regions: {
        reg_a: {
          id: "reg_a",
          kind: "region",
          zIndex: 1,
          semanticRole: "entity.primary",
          fieldId: "field_root",
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
        },
        reg_b: {
          id: "reg_b",
          kind: "region",
          zIndex: 1,
          semanticRole: "entity.primary",
          fieldId: "field_root",
          definition: { mode: "parametric", shape: "rectangle" },
          clipChildren: false,
        },
      },
      paths: {
        path_ab: {
          id: "path_ab",
          kind: "path",
          zIndex: 3,
          semanticRole: "connector.sync",
          fieldId: "field_root",
          curveType: "orthogonal",
          start: { targetIds: ["reg_a"] },
          end: { targetIds: ["reg_b"] },
          waypoints: [{ x: 1000, y: 1000 }],
          startMarker: "none",
          endMarker: "arrow_filled",
        },
      },
      glyphs: {
        glyph_lbl: {
          id: "glyph_lbl",
          kind: "glyph",
          zIndex: 12,
          semanticRole: "glyph.label.edge",
          fieldId: "field_root",
          content: { contentType: "text", text: "stale route", align: "center" },
        },
      },
    },
    operators: {
      booleans: [],
      constraints: [
        {
          id: "cst_dist_x",
          type: "distribute",
          entityIds: ["reg_a", "reg_b"],
          axis: "x",
          monotonic: true,
          gapToken: "space.xl",
        },
        {
          id: "cst_anchor_lbl",
          type: "anchor",
          entityId: "glyph_lbl",
          targetId: "path_ab",
          position: 0.5,
        },
      ],
    },
  };
}

describe("UDSG MCP Server & Harness Integration (@udsg/mcp-server)", () => {
  it("builds dist/index.js with #!/usr/bin/env node shebang and executable permissions", () => {
    expect(existsSync(MCP_DIST_ENTRY)).toBe(true);
    const source = readFileSync(MCP_DIST_ENTRY, "utf8");
    expect(source.split(/\r?\n/, 1)[0]).toBe("#!/usr/bin/env node");

    const stats = statSync(MCP_DIST_ENTRY);
    expect(stats.mode & 0o111).not.toBe(0);
  });

  it("executes inspect_tokens -> create_diagram -> patch_diagram -> switch_theme roundtrip over InMemoryTransport", async () => {
    const workspace = createTempWorkspace();
    const server = createUdsgMcpServer({ cwd: workspace });
    const client = new Client({
      name: "udsg-test-client",
      version: "1.0.0",
    });

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      expect(client.getServerVersion()).toEqual({
        name: MCP_SERVER_NAME,
        version: MCP_SERVER_VERSION,
      });

      const listed = await client.listTools();
      const toolNames = listed.tools.map((t) => t.name).sort();
      expect(toolNames).toEqual([
        "create_diagram",
        "inspect_tokens",
        "patch_diagram",
        "switch_theme",
      ]);
      for (const tool of listed.tools) {
        expect(tool.inputSchema.type).toBe("object");
      }

      // 1. inspect_tokens (default + explicit theme)
      const inspectDefault = (await client.callTool({
        name: "inspect_tokens",
        arguments: {},
      })) as CallToolResult;
      expect(inspectDefault.isError).toBeFalsy();
      const inspectText = inspectDefault.content.find((b) => b.type === "text");
      expect(inspectText?.type).toBe("text");
      const tokenCatalog = JSON.parse(
        inspectText?.type === "text" ? inspectText.text : "{}"
      ) as {
        themeId: string;
        availableThemes: string[];
        semanticRoles: Record<string, unknown>;
        resolvedSemanticRoles: Record<string, { fill: string }>;
        primitives: Record<string, unknown>;
      };
      expect(tokenCatalog.themeId).toBe("blueprint-light");
      expect(tokenCatalog.availableThemes).toEqual([
        "blueprint-light",
        "blueprint-dark",
        "monochrome-print",
        "sketch-whiteboard",
      ]);
      expect(tokenCatalog.semanticRoles["entity.primary"]).toBeDefined();
      expect(tokenCatalog.resolvedSemanticRoles["entity.primary"]?.fill).toBe(
        "#FFFFFF"
      );
      expect(tokenCatalog.primitives["color"]).toBeDefined();

      // 2. create_diagram (golden sequence macro parity + PNG base64 inspection)
      const goldenMacro = JSON.parse(
        readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.macro.json"), "utf8")
      ) as Record<string, unknown>;

      const createResult = (await client.callTool({
        name: "create_diagram",
        arguments: {
          input: goldenMacro,
          outputPath: "docs/auth-flow",
        },
      })) as CallToolResult;

      const created = extractTextAndImageFromResult(createResult);
      const udsgPath = join(workspace, "docs/auth-flow.udsg.json");
      const svgPath = join(workspace, "docs/auth-flow.svg");
      const pngPath = join(workspace, "docs/auth-flow.png");

      expect(created.metadata.operation).toBe("create_diagram");
      expect(created.metadata.inputKind).toBe("macro");
      expect(created.metadata.macro).toBe("sequence");
      expect(created.metadata.themeId).toBe("blueprint-light");
      expect(created.metadata.udsgPath).toBe(udsgPath);
      expect(created.metadata.svgPath).toBe(svgPath);
      expect(created.metadata.pngPath).toBe(pngPath);

      expect(readFileSync(udsgPath, "utf8")).toBe(
        readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
      );
      expect(readFileSync(svgPath, "utf8")).toBe(
        readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.svg"), "utf8")
      );
      const diskCreatePng = readFileSync(pngPath);
      expect(diskCreatePng.equals(created.pngBytes)).toBe(true);
      expect(
        diskCreatePng.equals(
          readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.png"))
        )
      ).toBe(true);

      const canvasBounds = created.metadata.canvasBounds as {
        width: number;
        height: number;
      };
      const createPngDims = readPngHeaderDimensions(created.pngBytes);
      expect(createPngDims.width).toBe(Math.round(canvasBounds.width * 2));
      expect(createPngDims.height).toBe(Math.round(canvasBounds.height * 2));

      // 3. patch_diagram (surgical RFC 6902 highlight + label update, plus atomic rollback test)
      const patchResult = (await client.callTool({
        name: "patch_diagram",
        arguments: {
          udsgPath: "docs/auth-flow.udsg.json",
          patch: [
            {
              op: "add",
              path: "/entities/regions/reg_part_api/tokenOverrides",
              value: {
                fill: "{primitives.color.rose.50}",
                stroke: "{primitives.color.rose.500}",
              },
            },
            {
              op: "replace",
              path: "/entities/glyphs/glyph_part_api/content/text",
              value: "API Gateway (MFA)",
            },
          ],
        },
      })) as CallToolResult;

      const patched = extractTextAndImageFromResult(patchResult);
      expect(patched.metadata.operation).toBe("patch_diagram");
      expect(patched.metadata.appliedOperations).toBe(2);

      const patchedSvg = readFileSync(svgPath, "utf8");
      expect(patchedSvg).toContain("API Gateway (MFA)");
      expect(patchedSvg).toContain("#FFF1F2");
      const diskPatchedPng = readFileSync(pngPath);
      expect(diskPatchedPng.equals(patched.pngBytes)).toBe(true);
      expect(diskPatchedPng.equals(diskCreatePng)).toBe(false);
      readPngHeaderDimensions(patched.pngBytes);

      // Broken patch must return isError: true without corrupting files on disk
      const snapshotUdsgBeforeBadPatch = readFileSync(udsgPath, "utf8");
      const brokenPatchResult = (await client.callTool({
        name: "patch_diagram",
        arguments: {
          udsgPath,
          patch: [
            {
              op: "replace",
              path: "/entities/regions/reg_part_api/fieldId",
              value: "field_nonexistent",
            },
          ],
        },
      })) as CallToolResult;
      expect(brokenPatchResult.isError).toBe(true);
      expect(readFileSync(udsgPath, "utf8")).toBe(snapshotUdsgBeforeBadPatch);

      // 4. switch_theme (persistTheme default true, then persistTheme: false)
      const darkResult = (await client.callTool({
        name: "switch_theme",
        arguments: {
          udsgPath,
          themeId: "blueprint-dark",
        },
      })) as CallToolResult;

      const switchedDark = extractTextAndImageFromResult(darkResult);
      expect(switchedDark.metadata.operation).toBe("switch_theme");
      expect(switchedDark.metadata.previousThemeId).toBe("blueprint-light");
      expect(switchedDark.metadata.themeId).toBe("blueprint-dark");
      expect(switchedDark.metadata.persistedTheme).toBe(true);

      const darkGraphOnDisk = JSON.parse(
        readFileSync(udsgPath, "utf8")
      ) as UniversalDiagramSceneGraph;
      expect(darkGraphOnDisk.themeId).toBe("blueprint-dark");
      expect(
        darkGraphOnDisk.entities.regions["reg_part_api"]?.tokenOverrides
      ).toEqual({
        fill: "{primitives.color.rose.50}",
        stroke: "{primitives.color.rose.500}",
      });

      const darkSvg = readFileSync(svgPath, "utf8");
      expect(darkSvg).toContain("#0F172A");
      const diskDarkPng = readFileSync(pngPath);
      expect(diskDarkPng.equals(switchedDark.pngBytes)).toBe(true);
      expect(diskDarkPng.equals(diskPatchedPng)).toBe(false);
      readPngHeaderDimensions(switchedDark.pngBytes);

      // Non-persisting theme preview (persistTheme: false) leaves .udsg.json themeId unchanged
      const monoPreviewResult = (await client.callTool({
        name: "switch_theme",
        arguments: {
          udsgPath,
          themeId: "monochrome-print",
          persistTheme: false,
        },
      })) as CallToolResult;
      const monoPreview = extractTextAndImageFromResult(monoPreviewResult);
      expect(monoPreview.metadata.themeId).toBe("monochrome-print");
      expect(monoPreview.metadata.persistedTheme).toBe(false);
      expect(
        (JSON.parse(readFileSync(udsgPath, "utf8")) as UniversalDiagramSceneGraph)
          .themeId
      ).toBe("blueprint-dark");
      expect(readFileSync(pngPath).equals(monoPreview.pngBytes)).toBe(true);

      // 5. Raw atomic UniversalDiagramSceneGraph (BooleanGeometry Venn) with formats: ["svg"] & scale: 1
      const atomicVennGraph: UniversalDiagramSceneGraph = {
        version: "1.0.0",
        rootFieldId: "field_root",
        themeId: "blueprint-light",
        entities: {
          fields: {
            field_root: {
              id: "field_root",
              kind: "field",
              zIndex: 0,
              semanticRole: "canvas.root",
              parentRegionId: null,
              mode: "cartesian",
              collisionPolicy: "permeable",
            },
          },
          regions: {
            reg_a: {
              id: "reg_a",
              kind: "region",
              zIndex: 1,
              semanticRole: "zone.overlap.venn_a",
              fieldId: "field_root",
              clipChildren: false,
              definition: {
                mode: "parametric",
                shape: "ellipse",
                width: 160,
                height: 160,
              },
            },
            reg_b: {
              id: "reg_b",
              kind: "region",
              zIndex: 1,
              semanticRole: "zone.overlap.venn_b",
              fieldId: "field_root",
              clipChildren: false,
              definition: {
                mode: "parametric",
                shape: "ellipse",
                width: 160,
                height: 160,
              },
            },
            reg_ab: {
              id: "reg_ab",
              kind: "region",
              zIndex: 2,
              semanticRole: "zone.overlap.intersection",
              fieldId: "field_root",
              clipChildren: false,
              definition: {
                mode: "derived",
                sourceOperatorId: "bool_ab",
              },
            },
          },
          paths: {},
          glyphs: {
            glyph_ab: {
              id: "glyph_ab",
              kind: "glyph",
              zIndex: 3,
              semanticRole: "glyph.label.node",
              fieldId: "field_root",
              content: {
                contentType: "text",
                text: "Shared Core",
                align: "center",
              },
            },
          },
        },
        operators: {
          booleans: [
            {
              id: "bool_ab",
              operation: "intersect",
              operandRegionIds: ["reg_a", "reg_b"],
              outputRegionId: "reg_ab",
            },
          ],
          constraints: [
            {
              id: "cst_offset_b",
              type: "offset",
              entityId: "reg_b",
              referenceEntityId: "reg_a",
              delta: { dx: 100, dy: 0 },
            },
            {
              id: "cst_anchor_ab",
              type: "anchor",
              entityId: "glyph_ab",
              targetId: "reg_ab",
              position: "center",
            },
          ],
        },
      };

      const vennRes = (await client.callTool({
        name: "create_diagram",
        arguments: {
          input: atomicVennGraph as unknown as Record<string, unknown>,
          outputPath: "docs/venn.svg",
          formats: ["svg"],
          scale: 1,
        },
      })) as CallToolResult;
      const vennExtracted = extractTextAndImageFromResult(vennRes);
      expect(vennExtracted.metadata.inputKind).toBe("scene_graph");
      expect(vennExtracted.metadata.pngPath).toBeNull();
      expect(existsSync(join(workspace, "docs/venn.udsg.json"))).toBe(true);
      expect(existsSync(join(workspace, "docs/venn.svg"))).toBe(true);
      expect(existsSync(join(workspace, "docs/venn.png"))).toBe(false);
      readPngHeaderDimensions(vennExtracted.pngBytes);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("includes a 1e-2-rounded layout summary and warnings across create_diagram, patch_diagram, and switch_theme", async () => {
    const workspace = createTempWorkspace();
    const server = createUdsgMcpServer({ cwd: workspace });
    const client = new Client({
      name: "udsg-layout-telemetry-client",
      version: "1.0.0",
    });

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // 1. create_diagram with a raw scene graph containing an intentionally stale waypoint
      const sceneGraph = buildTelemetrySceneGraph();
      const createResult = (await client.callTool({
        name: "create_diagram",
        arguments: {
          input: sceneGraph as unknown as Record<string, unknown>,
          outputPath: "telemetry/diagram",
        },
      })) as CallToolResult;

      const created = extractTextAndImageFromResult(createResult);
      expect(created.metadata.inputKind).toBe("scene_graph");
      expectTelemetryInBothBlocks(createResult, created.metadata);

      const expectedSolved = solveSceneGraph(
        sceneGraph,
        new DesignTokenResolver(loadThemeDictionary("blueprint-light"))
      );
      expect(created.metadata.layout).toEqual(
        layoutFromSolvedSceneGraph(expectedSolved)
      );
      expect(created.metadata.warnings).toEqual(expectedSolved.warnings);
      expect(
        (created.metadata.warnings as Array<{ code: string }>).some(
          (warning) => warning.code === "WAYPOINT_STALE"
        )
      ).toBe(true);

      // 1e-2 rounding contract on every emitted AABB value
      const layout = created.metadata.layout as {
        regions: Record<string, BoundingBox>;
        glyphs: Record<string, BoundingBox>;
      };
      for (const box of [
        ...Object.values(layout.regions),
        ...Object.values(layout.glyphs),
      ]) {
        for (const value of [box.x, box.y, box.width, box.height]) {
          expect(Math.abs(value * 100 - Math.round(value * 100))).toBeLessThan(
            1e-6
          );
        }
      }

      const udsgPath = join(workspace, "telemetry/diagram.udsg.json");

      // 2. patch_diagram re-solves and returns the same telemetry contract
      const patchResult = (await client.callTool({
        name: "patch_diagram",
        arguments: {
          udsgPath,
          patch: [
            {
              op: "add",
              path: "/entities/regions/reg_a/tokenOverrides",
              value: { fill: "{primitives.color.rose.50}" },
            },
          ],
        },
      })) as CallToolResult;

      const patched = extractTextAndImageFromResult(patchResult);
      expectTelemetryInBothBlocks(patchResult, patched.metadata);
      const patchedGraph = JSON.parse(
        readFileSync(udsgPath, "utf8")
      ) as UniversalDiagramSceneGraph;
      const patchedSolved = solveSceneGraph(
        patchedGraph,
        new DesignTokenResolver(loadThemeDictionary(patchedGraph.themeId))
      );
      expect(patched.metadata.layout).toEqual(
        layoutFromSolvedSceneGraph(patchedSolved)
      );
      expect(patched.metadata.warnings).toEqual(patchedSolved.warnings);

      // 3. switch_theme persists the new themeId and mirrors its solved layout
      const themeResult = (await client.callTool({
        name: "switch_theme",
        arguments: { udsgPath, themeId: "blueprint-dark" },
      })) as CallToolResult;

      const switched = extractTextAndImageFromResult(themeResult);
      expectTelemetryInBothBlocks(themeResult, switched.metadata);
      const darkGraph = JSON.parse(
        readFileSync(udsgPath, "utf8")
      ) as UniversalDiagramSceneGraph;
      expect(darkGraph.themeId).toBe("blueprint-dark");

      const darkSolved = solveSceneGraph(
        darkGraph,
        new DesignTokenResolver(loadThemeDictionary("blueprint-dark"))
      );
      expect(switched.metadata.layout).toEqual(
        layoutFromSolvedSceneGraph(darkSolved)
      );
      expect(switched.metadata.warnings).toEqual(darkSolved.warnings);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("patch_diagram moving a target Region away from authored waypoints surfaces WAYPOINT_STALE", async () => {
    const workspace = createTempWorkspace();
    const server = createUdsgMcpServer({ cwd: workspace });
    const client = new Client({
      name: "udsg-stale-waypoint-client",
      version: "1.0.0",
    });

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    try {
      // Initial layout: waypoint (420, 40) sits inside reg_x's expanded union -> no warnings
      const sceneGraph = buildWaypointSceneGraph();
      const createResult = (await client.callTool({
        name: "create_diagram",
        arguments: {
          input: sceneGraph as unknown as Record<string, unknown>,
          outputPath: "stale/self-loop",
        },
      })) as CallToolResult;

      const created = extractTextAndImageFromResult(createResult);
      expect(created.metadata.warnings).toEqual([]);

      // Move reg_x far away via RFC 6902 while the authored waypoint stays put
      const udsgPath = join(workspace, "stale/self-loop.udsg.json");
      const patchResult = (await client.callTool({
        name: "patch_diagram",
        arguments: {
          udsgPath,
          patch: [
            {
              op: "replace",
              path: "/operators/constraints/0/delta",
              value: { dx: 0, dy: 600 },
            },
          ],
        },
      })) as CallToolResult;

      const patched = extractTextAndImageFromResult(patchResult);
      expectTelemetryInBothBlocks(patchResult, patched.metadata);

      const warnings = patched.metadata.warnings as Array<{
        code: string;
        entityIds: string[];
        indices?: number[];
      }>;
      const stale = warnings.find(
        (warning) => warning.code === "WAYPOINT_STALE"
      );
      expect(stale).toBeDefined();
      expect(stale!.entityIds).toEqual(["path_loop"]);
      expect(stale!.indices).toEqual([0]);

      // Response warnings mirror a direct solve of the patched on-disk sidecar
      const movedGraph = JSON.parse(
        readFileSync(udsgPath, "utf8")
      ) as UniversalDiagramSceneGraph;
      const movedSolved = solveSceneGraph(
        movedGraph,
        new DesignTokenResolver(loadThemeDictionary(movedGraph.themeId))
      );
      expect(movedSolved.regions.reg_x!.bounds.x).toBe(32);
      expect(movedSolved.regions.reg_x!.bounds.y).toBe(632);
      expect(patched.metadata.warnings).toEqual(movedSolved.warnings);
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("connects via spawned StdioClientTransport child process and preserves pure JSON-RPC stdout hygiene", async () => {
    const workspace = createTempWorkspace();
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [MCP_DIST_ENTRY],
      cwd: workspace,
      stderr: "pipe",
    });

    let stderrOutput = "";
    transport.stderr?.on("data", (chunk: Buffer | string) => {
      stderrOutput += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    });

    const client = new Client({
      name: "udsg-stdio-test-client",
      version: "1.0.0",
    });

    await client.connect(transport);

    try {
      // 1. inspect_tokens over child-process stdio
      const inspectRes = (await client.callTool({
        name: "inspect_tokens",
        arguments: { themeId: "sketch-whiteboard" },
      })) as CallToolResult;
      expect(inspectRes.isError).toBeFalsy();

      // 2. create_diagram with topological flowchart + intentional unknown semanticRole & token ref
      //    to trigger DesignTokenResolver console.warn diagnostics during live stdio execution!
      const createRes = (await client.callTool({
        name: "create_diagram",
        arguments: {
          outputPath: "arch/service-map",
          themeId: "blueprint-light",
          input: {
            macro: "flowchart",
            direction: "LR",
            groups: [
              {
                id: "core",
                label: "Core Tier",
                nodeIds: ["gateway", "cache", "db"],
              },
            ],
            nodes: [
              {
                id: "gateway",
                label: "Edge Gateway",
                icon: "globe",
                semanticRole: "entity.accent",
              },
              {
                id: "cache",
                label: "Redis Cache",
                icon: "zap",
                semanticRole: "entity.custom_unregistered_role",
                tokenOverrides: {
                  fill: "{primitives.color.unknown_token_probe}",
                },
              },
              {
                id: "db",
                label: "Primary Postgres",
                shape: "cylinder",
                icon: "database",
                semanticRole: "entity.primary",
              },
            ],
            edges: [
              { from: "gateway", to: "cache", label: "GET key", kind: "sync" },
              {
                from: "cache",
                to: "db",
                label: "cache miss",
                kind: "async",
              },
            ],
          },
        },
      })) as CallToolResult;

      const created = extractTextAndImageFromResult(createRes);
      const udsgPath = join(workspace, "arch/service-map.udsg.json");
      const pngPath = join(workspace, "arch/service-map.png");

      expect(existsSync(udsgPath)).toBe(true);
      expect(readFileSync(pngPath).equals(created.pngBytes)).toBe(true);
      readPngHeaderDimensions(created.pngBytes);

      // Confirm DesignTokenResolver diagnostics went strictly to stderr without breaking JSON-RPC stdout
      expect(stderrOutput).toContain("[UDSG TokenResolver]");
      expect(stderrOutput).toContain("entity.custom_unregistered_role");

      // 3. patch_diagram over stdio
      const patchRes = (await client.callTool({
        name: "patch_diagram",
        arguments: {
          udsgPath,
          patch: [
            {
              op: "replace",
              path: "/entities/regions/reg_cache/semanticRole",
              value: "entity.status.warning",
            },
            {
              op: "remove",
              path: "/entities/regions/reg_cache/tokenOverrides",
            },
          ],
        },
      })) as CallToolResult;
      const patched = extractTextAndImageFromResult(patchRes);
      expect(readFileSync(pngPath).equals(patched.pngBytes)).toBe(true);

      // 4. switch_theme over stdio
      const themeRes = (await client.callTool({
        name: "switch_theme",
        arguments: {
          udsgPath,
          themeId: "sketch-whiteboard",
        },
      })) as CallToolResult;
      const switched = extractTextAndImageFromResult(themeRes);
      expect(switched.metadata.themeId).toBe("sketch-whiteboard");
      expect(readFileSync(pngPath).equals(switched.pngBytes)).toBe(true);
    } finally {
      await client.close();
    }
  });

  it("emits exclusively valid JSON-RPC 2.0 lines on raw child-process stdout", async () => {
    const workspace = createTempWorkspace();
    const child = spawn(process.execPath, [MCP_DIST_ENTRY], {
      cwd: workspace,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let rawStdout = "";
    let rawStderr = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    const responses: Array<{ id?: number }> = [];

    await new Promise<void>((resolveDone, rejectDone) => {
      const timeout = setTimeout(() => {
        child.kill();
        rejectDone(new Error("Timed out waiting for raw stdio JSON-RPC responses"));
      }, 15_000);

      let buffer = "";
      child.stdout.on("data", (chunk: string) => {
        rawStdout += chunk;
        buffer += chunk;
        let newlineIdx = buffer.indexOf("\n");
        while (newlineIdx >= 0) {
          const line = buffer.slice(0, newlineIdx).trim();
          buffer = buffer.slice(newlineIdx + 1);
          if (line.length > 0) {
            const parsed = JSON.parse(line) as {
              jsonrpc: string;
              id?: number;
            };
            expect(parsed.jsonrpc).toBe("2.0");
            responses.push(parsed);

            if (parsed.id === 1) {
              child.stdin.write(
                JSON.stringify({
                  jsonrpc: "2.0",
                  method: "notifications/initialized",
                }) + "\n"
              );
              child.stdin.write(
                JSON.stringify({
                  jsonrpc: "2.0",
                  id: 2,
                  method: "tools/call",
                  params: {
                    name: "create_diagram",
                    arguments: {
                      outputPath: "probe",
                      input: {
                        macro: "flowchart",
                        nodes: [
                          {
                            id: "a",
                            label: "Alpha",
                            semanticRole: "unknown.role.check",
                          },
                          { id: "b", label: "Beta" },
                        ],
                        edges: [{ from: "a", to: "b" }],
                      },
                    },
                  },
                }) + "\n"
              );
            } else if (parsed.id === 2) {
              clearTimeout(timeout);
              child.stdin.end();
              resolveDone();
            }
          }
          newlineIdx = buffer.indexOf("\n");
        }
      });

      child.stderr.on("data", (chunk: string) => {
        rawStderr += chunk;
      });

      child.on("error", (err) => {
        clearTimeout(timeout);
        rejectDone(err);
      });

      child.stdin.write(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "raw-stdio-probe", version: "1.0.0" },
          },
        }) + "\n"
      );
    });

    const nonEmptyStdoutLines = rawStdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    expect(nonEmptyStdoutLines.length).toBeGreaterThanOrEqual(2);
    for (const line of nonEmptyStdoutLines) {
      const parsed = JSON.parse(line) as { jsonrpc?: unknown };
      expect(parsed.jsonrpc).toBe("2.0");
    }
    expect(rawStderr).toContain("[UDSG TokenResolver]");
  });

  it("validates opencode.json udsg MCP contract, README.md snippet parity, and .claude-plugin/plugin.json", () => {
    expect(existsSync(OPENCODE_CONFIG_PATH)).toBe(true);
    const opencodeConfig = JSON.parse(
      readFileSync(OPENCODE_CONFIG_PATH, "utf8")
    ) as {
      $schema?: string;
      mcp?: {
        servers?: Record<string, unknown>;
        [key: string]: unknown;
      };
      [key: string]: unknown;
    };

    // Supports both OpenCode V2 (`mcp.servers.udsg`) and V1 (`mcp.udsg`),
    // while allowing unrelated repo-level OpenCode settings (e.g. websearch, instructions, permissions).
    expect(opencodeConfig.$schema).toBe("https://opencode.ai/config.json");
    expect(opencodeConfig.mcp).toBeDefined();

    const extractUdsgMcp = (
      cfg: typeof opencodeConfig
    ): Record<string, unknown> | undefined => {
      const fromV2 = cfg.mcp?.servers?.["udsg"];
      if (fromV2 && typeof fromV2 === "object") {
        return fromV2 as Record<string, unknown>;
      }
      const fromV1 = cfg.mcp?.["udsg"];
      if (fromV1 && typeof fromV1 === "object") {
        return fromV1 as Record<string, unknown>;
      }
      return undefined;
    };

    const udsgMcpRaw = extractUdsgMcp(opencodeConfig);
    expect(udsgMcpRaw).toBeDefined();

    // Validate the udsg entry against OpenCode's McpLocalConfig contract (V1 + V2 fields)
    const ajv = new Ajv2020({ strict: true, allErrors: true });
    const udsgMcpLocalSchema = {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      additionalProperties: false,
      required: ["type", "command"],
      properties: {
        type: { type: "string", enum: ["local"] },
        command: {
          type: "array",
          minItems: 1,
          items: { type: "string" },
        },
        cwd: { type: "string" },
        environment: {
          type: "object",
          additionalProperties: { type: "string" },
        },
        enabled: { type: "boolean" },
        disabled: { type: "boolean" },
        codemode: { type: "boolean" },
        protocol: { type: "string", enum: ["auto", "legacy", "2026-07-28"] },
        pool: { type: "boolean" },
        timeout: {
          oneOf: [
            { type: "integer", exclusiveMinimum: 0 },
            {
              type: "object",
              additionalProperties: false,
              properties: {
                startup: { type: "integer", exclusiveMinimum: 0 },
                catalog: { type: "integer", exclusiveMinimum: 0 },
                execution: { type: "integer", exclusiveMinimum: 0 },
              },
            },
          ],
        },
      },
    };

    const validateUdsgMcp = ajv.compile(udsgMcpLocalSchema);
    expect(validateUdsgMcp(udsgMcpRaw)).toBe(true);

    const udsgMcp = udsgMcpRaw as {
      type: string;
      command: string[];
      enabled?: boolean;
      disabled?: boolean;
    };
    expect(udsgMcp.enabled).not.toBe(false);
    expect(udsgMcp.disabled).not.toBe(true);
    expect(udsgMcp.command).toEqual([
      "node",
      "./packages/mcp-server/dist/index.js",
    ]);
    expect(existsSync(resolve(REPO_ROOT, udsgMcp.command[1]!))).toBe(true);

    // Parity with README.md OpenCode snippet for the udsg MCP configuration
    const readmeText = readFileSync(README_PATH, "utf8");
    const opencodeBlockMatch = readmeText.match(
      /For \*\*OpenCode\*\* \(`opencode\.json`\):\s*```json\s*([\s\S]*?)```/
    );
    expect(opencodeBlockMatch).not.toBeNull();
    const readmeOpencodeConfig = JSON.parse(
      opencodeBlockMatch![1]!
    ) as typeof opencodeConfig;
    expect(readmeOpencodeConfig.$schema).toBe(
      "https://opencode.ai/config.json"
    );
    const readmeUdsgMcp = extractUdsgMcp(readmeOpencodeConfig);
    expect(readmeUdsgMcp).toBeDefined();
    expect(validateUdsgMcp(readmeUdsgMcp)).toBe(true);
    expect(readmeUdsgMcp).toEqual(udsgMcpRaw);

    // Validate .claude-plugin/plugin.json manifest & skill auto-discovery layout
    expect(existsSync(CLAUDE_PLUGIN_MANIFEST_PATH)).toBe(true);
    const claudePlugin = JSON.parse(
      readFileSync(CLAUDE_PLUGIN_MANIFEST_PATH, "utf8")
    ) as {
      name: string;
      version: string;
      description: string;
      license: string;
      mcpServers: Record<string, { command: string; args: string[] }>;
    };

    expect(claudePlugin.name).toBe("universal-diagram");
    expect(claudePlugin.name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(claudePlugin.mcpServers["udsg"]).toEqual({
      command: "node",
      args: ["${CLAUDE_PLUGIN_ROOT}/packages/mcp-server/dist/index.js"],
    });

    const resolvedPluginServerPath = claudePlugin.mcpServers["udsg"]!.args[0]!.replace(
      "${CLAUDE_PLUGIN_ROOT}",
      REPO_ROOT
    );
    expect(existsSync(resolvedPluginServerPath)).toBe(true);
    expect(
      existsSync(resolve(REPO_ROOT, "skills/universal-diagram/SKILL.md"))
    ).toBe(true);
  });
});
