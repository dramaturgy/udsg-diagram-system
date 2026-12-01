import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { UniversalDiagramSceneGraph } from "@udsg/schema";
import { loadThemeDictionary } from "@udsg/tokens";
import { CLI_VERSION, runCli } from "@udsg/cli";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const CLI_DIST_BIN = resolve(REPO_ROOT, "packages/cli/dist/udsg.js");
const NODE_MODULES_BIN = resolve(REPO_ROOT, "node_modules/.bin/udsg");
const VALIDATE_AND_RENDER_SCRIPT = resolve(
  REPO_ROOT,
  "skills/universal-diagram/scripts/validate-and-render.sh"
);
const EXAMPLES_DIR = resolve(REPO_ROOT, "examples");

const createdTempDirs: string[] = [];

function createTempWorkspace(): string {
  const baseRoot = existsSync("/tmp/opencode") ? "/tmp/opencode" : tmpdir();
  mkdirSync(baseRoot, { recursive: true });
  const dir = mkdtempSync(join(baseRoot, "udsg-cli-test-"));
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

function invokeCliInProcess(
  argv: readonly string[],
  cwd: string = REPO_ROOT
): { exitCode: number; stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const exitCode = runCli(argv, {
    cwd,
    stdout: (line) => stdout.push(line),
    stderr: (line) => stderr.push(line),
  });
  return { exitCode, stdout, stderr };
}

function spawnCompiledCli(
  args: readonly string[],
  cwd: string = REPO_ROOT,
  executable: string = process.execPath,
  prefixArgs: readonly string[] = [CLI_DIST_BIN]
): { status: number | null; stdout: string; stderr: string } {
  const result = spawnSync(executable, [...prefixArgs, ...args], {
    cwd,
    encoding: "utf8",
  });
  if (result.error) {
    throw result.error;
  }
  return {
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  };
}

describe("Standalone `udsg` CLI (@udsg/cli)", () => {
  it("preserves #!/usr/bin/env node shebang and +x executable mode on compiled dist/udsg.js", () => {
    expect(existsSync(CLI_DIST_BIN)).toBe(true);

    const compiledSource = readFileSync(CLI_DIST_BIN, "utf8");
    const firstLine = compiledSource.split(/\r?\n/, 1)[0];
    expect(firstLine).toBe("#!/usr/bin/env node");

    const stats = statSync(CLI_DIST_BIN);
    expect(stats.mode & 0o111).not.toBe(0);

    // Direct native shebang execution + node_modules/.bin/udsg symlink execution
    const directRun = spawnCompiledCli(["--version"], REPO_ROOT, CLI_DIST_BIN, []);
    expect(directRun.status).toBe(0);
    expect(directRun.stdout.trim()).toBe(CLI_VERSION);

    const binSymlinkRun = spawnCompiledCli(
      ["--help"],
      REPO_ROOT,
      NODE_MODULES_BIN,
      []
    );
    expect(binSymlinkRun.status).toBe(0);
    expect(binSymlinkRun.stdout).toContain("udsg compile");
    expect(binSymlinkRun.stdout).toContain("udsg patch");
    expect(binSymlinkRun.stdout).toContain("udsg render");
    expect(binSymlinkRun.stdout).toContain("udsg validate");
  });

  it("compiles examples/auth-sequence.macro.json via native Node child process byte-identically to golden artifacts", () => {
    const workspace = createTempWorkspace();
    const outUdsgPath = join(workspace, "docs/auth.udsg.json");
    const outSvgPath = join(workspace, "docs/auth.svg");
    const outPngPath = join(workspace, "docs/auth.png");

    const res = spawnCompiledCli([
      "compile",
      resolve(EXAMPLES_DIR, "auth-sequence.macro.json"),
      "--out",
      outUdsgPath,
    ]);

    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Compiled");
    expect(existsSync(outUdsgPath)).toBe(true);
    expect(existsSync(outSvgPath)).toBe(true);
    expect(existsSync(outPngPath)).toBe(true);

    expect(readFileSync(outUdsgPath, "utf8")).toBe(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
    );
    expect(readFileSync(outSvgPath, "utf8")).toBe(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.svg"), "utf8")
    );
    expect(
      Buffer.compare(
        readFileSync(outPngPath),
        readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.png"))
      )
    ).toBe(0);
  });

  it("supports --no-render, --format selection, --scale HiDPI zoom, and --theme override on compile", () => {
    const workspace = createTempWorkspace();
    const flowchartInputPath = join(workspace, "arch.macro.json");

    writeFileSync(
      flowchartInputPath,
      JSON.stringify(
        {
          macro: "flowchart",
          direction: "LR",
          nodes: [
            { id: "gateway", label: "API Gateway", semanticRole: "entity.accent" },
            { id: "db", label: "Primary DB", shape: "cylinder", semanticRole: "entity.primary" },
          ],
          edges: [{ from: "gateway", to: "db", label: "SQL" }],
        },
        null,
        2
      ),
      "utf8"
    );

    // 1. --no-render writes only .udsg.json alongside input when --out is omitted
    const noRenderRes = invokeCliInProcess(
      ["compile", flowchartInputPath, "--no-render"],
      workspace
    );
    expect(noRenderRes.exitCode).toBe(0);
    expect(existsSync(join(workspace, "arch.udsg.json"))).toBe(true);
    expect(existsSync(join(workspace, "arch.svg"))).toBe(false);
    expect(existsSync(join(workspace, "arch.png"))).toBe(false);

    // 2. --format png --scale 1 vs --scale 2
    const scale1Res = invokeCliInProcess(
      [
        "compile",
        flowchartInputPath,
        "--out",
        "out-1x",
        "--theme",
        "blueprint-dark",
        "--format",
        "png",
        "--scale",
        "1",
      ],
      workspace
    );
    expect(scale1Res.exitCode).toBe(0);
    expect(existsSync(join(workspace, "out-1x.udsg.json"))).toBe(true);
    expect(existsSync(join(workspace, "out-1x.svg"))).toBe(false);
    expect(existsSync(join(workspace, "out-1x.png"))).toBe(true);

    const compiledDark = JSON.parse(
      readFileSync(join(workspace, "out-1x.udsg.json"), "utf8")
    ) as UniversalDiagramSceneGraph;
    expect(compiledDark.themeId).toBe("blueprint-dark");
    expect(compiledDark.entities.regions.reg_gateway?.semanticRole).toBe(
      "entity.accent"
    );

    const scale2Res = invokeCliInProcess(
      [
        "compile",
        flowchartInputPath,
        "--out",
        "out-2x",
        "--theme",
        "blueprint-dark",
        "--format",
        "png",
        "--scale",
        "2",
      ],
      workspace
    );
    expect(scale2Res.exitCode).toBe(0);

    const dims1x = readPngHeaderDimensions(readFileSync(join(workspace, "out-1x.png")));
    const dims2x = readPngHeaderDimensions(readFileSync(join(workspace, "out-2x.png")));
    expect(Math.abs(dims2x.width - dims1x.width * 2)).toBeLessThanOrEqual(2);
    expect(Math.abs(dims2x.height - dims1x.height * 2)).toBeLessThanOrEqual(2);
  });

  it("validates Macro and .udsg.json inputs and exits 0 on valid payloads and 1 with actionable diagnostics on invalid payloads", () => {
    const workspace = createTempWorkspace();

    // Valid Macro -> 0 (both in-process zero stderr and spawned process)
    const inProcValid = invokeCliInProcess([
      "validate",
      resolve(EXAMPLES_DIR, "auth-sequence.macro.json"),
    ]);
    expect(inProcValid.exitCode).toBe(0);
    expect(inProcValid.stderr).toEqual([]);

    const validMacroRes = spawnCompiledCli([
      "validate",
      resolve(EXAMPLES_DIR, "auth-sequence.macro.json"),
    ]);
    expect(validMacroRes.status).toBe(0);
    expect(validMacroRes.stdout).toContain("Valid UDSG macro (sequence)");
    expect(validMacroRes.stderr).not.toContain("[UDSG");

    // Valid Scene Graph -> 0
    const validUdsgRes = spawnCompiledCli([
      "validate",
      resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"),
    ]);
    expect(validUdsgRes.status).toBe(0);
    expect(validUdsgRes.stdout).toContain("Valid UDSG scene graph");

    // Invalid Schema -> 1
    const badSchemaPath = join(workspace, "bad-schema.udsg.json");
    const validGraph = JSON.parse(
      readFileSync(resolve(EXAMPLES_DIR, "auth-sequence.udsg.json"), "utf8")
    ) as Record<string, unknown>;
    writeFileSync(
      badSchemaPath,
      JSON.stringify({ ...validGraph, unexpectedRootProp: true }, null, 2),
      "utf8"
    );

    const badSchemaRes = spawnCompiledCli(["validate", badSchemaPath]);
    expect(badSchemaRes.status).toBe(1);
    expect(badSchemaRes.stderr).toContain("[UDSG Schema]");

    // Broken Referential Integrity -> 1
    const brokenRefPath = join(workspace, "broken-ref.udsg.json");
    const brokenGraph = structuredClone(
      validGraph as unknown as UniversalDiagramSceneGraph
    );
    const firstPathKey = Object.keys(brokenGraph.entities.paths)[0]!;
    brokenGraph.entities.paths[firstPathKey]!.end.targetIds = ["nonexistent_target_id"];
    writeFileSync(brokenRefPath, JSON.stringify(brokenGraph, null, 2), "utf8");

    const brokenRefRes = spawnCompiledCli(["validate", brokenRefPath]);
    expect(brokenRefRes.status).toBe(1);
    expect(brokenRefRes.stderr).toContain("[UDSG ReferentialIntegrity]");
    expect(brokenRefRes.stderr).toContain("nonexistent_target_id");

    // Unsupported Macro -> 1
    const unsupportedMacroPath = join(workspace, "unknown.macro.json");
    writeFileSync(
      unsupportedMacroPath,
      JSON.stringify({ macro: "pie_chart" }),
      "utf8"
    );
    const unsupportedRes = spawnCompiledCli(["validate", unsupportedMacroPath]);
    expect(unsupportedRes.status).toBe(1);
    expect(unsupportedRes.stderr).toContain('Unsupported macro type "pie_chart"');

    // Malformed Macro (missing node id & unknown themeId) -> 1 without RegExp undefined coercion
    const missingNodeIdPath = join(workspace, "missing-node-id.macro.json");
    writeFileSync(
      missingNodeIdPath,
      JSON.stringify({
        macro: "flowchart",
        nodes: [{ label: "Forgot ID" }],
      }),
      "utf8"
    );
    const missingIdRes = invokeCliInProcess(["validate", missingNodeIdPath]);
    expect(missingIdRes.exitCode).toBe(1);
    expect(missingIdRes.stderr.join("\n")).toContain("Invalid node id");

    const typoThemePath = join(workspace, "typo-theme.macro.json");
    writeFileSync(
      typoThemePath,
      JSON.stringify({
        macro: "flowchart",
        themeId: "blueprint-drak",
        nodes: [{ id: "only", label: "Single Node" }],
      }),
      "utf8"
    );
    const typoThemeRes = invokeCliInProcess(["validate", typoThemePath]);
    expect(typoThemeRes.exitCode).toBe(1);
    expect(typoThemeRes.stderr.join("\n")).toContain('Unknown themeId "blueprint-drak"');
  });

  it("applies lossless RFC 6902 JSON Patches via udsg patch, re-renders SVG+PNG, and leaves target untouched on error", () => {
    const workspace = createTempWorkspace();
    const udsgPath = join(workspace, "service.udsg.json");
    const svgPath = join(workspace, "service.svg");
    const pngPath = join(workspace, "service.png");

    // Initial compile
    const compileRes = invokeCliInProcess([
      "compile",
      resolve(EXAMPLES_DIR, "auth-sequence.macro.json"),
      "--out",
      udsgPath,
    ]);
    expect(compileRes.exitCode).toBe(0);

    const beforeGraph = JSON.parse(
      readFileSync(udsgPath, "utf8")
    ) as UniversalDiagramSceneGraph;
    const beforeTrackIds = beforeGraph.entities.fields[
      beforeGraph.rootFieldId
    ]!.tracks!.map((t) => t.id);

    // Surgical RFC 6902 patch: highlight API Gateway header in rose + rename label
    const patchPath = join(workspace, "edits.patch.json");
    writeFileSync(
      patchPath,
      JSON.stringify(
        [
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
            value: "Zero-Trust Gateway v2",
          },
        ],
        null,
        2
      ),
      "utf8"
    );

    const patchRes = spawnCompiledCli([
      "patch",
      udsgPath,
      patchPath,
      "--render",
      "--format",
      "svg,png",
    ]);
    expect(patchRes.status).toBe(0);

    const afterRaw = readFileSync(udsgPath, "utf8");
    const afterGraph = JSON.parse(afterRaw) as UniversalDiagramSceneGraph;
    expect(
      afterGraph.entities.fields[afterGraph.rootFieldId]!.tracks!.map((t) => t.id)
    ).toEqual(beforeTrackIds);
    expect(afterGraph.entities.regions.reg_part_api?.tokenOverrides).toEqual({
      fill: "{primitives.color.rose.50}",
      stroke: "{primitives.color.rose.500}",
    });
    expect(afterGraph.entities.glyphs.glyph_part_api?.content).toEqual({
      contentType: "text",
      text: "Zero-Trust Gateway v2",
      align: "center",
    });

    const updatedSvg = readFileSync(svgPath, "utf8");
    expect(updatedSvg).toContain("Zero-Trust Gateway v2");
    expect(updatedSvg.toLowerCase()).toContain("#fff1f2");
    const pngDims = readPngHeaderDimensions(readFileSync(pngPath));
    expect(pngDims.width).toBeGreaterThan(0);

    // Invalid patch leaves target .udsg.json byte-for-byte untouched
    const invalidPatchPath = join(workspace, "invalid.patch.json");
    writeFileSync(
      invalidPatchPath,
      JSON.stringify([
        {
          op: "remove",
          path: "/entities/regions/reg_part_api",
        },
      ]),
      "utf8"
    );

    const failedPatchRes = spawnCompiledCli(["patch", udsgPath, invalidPatchPath]);
    expect(failedPatchRes.status).toBe(1);
    expect(failedPatchRes.stderr).toContain("[UDSG ReferentialIntegrity]");
    expect(readFileSync(udsgPath, "utf8")).toBe(afterRaw);
  });

  it("switches themes via udsg render --theme without mutating .udsg.json structure", () => {
    const workspace = createTempWorkspace();
    const udsgPath = join(workspace, "diagram.udsg.json");
    const svgPath = join(workspace, "diagram.svg");
    const pngPath = join(workspace, "diagram.png");

    invokeCliInProcess([
      "compile",
      resolve(EXAMPLES_DIR, "auth-sequence.macro.json"),
      "--out",
      udsgPath,
    ]);

    const originalUdsgBytes = readFileSync(udsgPath, "utf8");
    const lightSvg = readFileSync(svgPath, "utf8");

    const darkRes = spawnCompiledCli([
      "render",
      udsgPath,
      "--theme",
      "blueprint-dark",
      "--format",
      "svg,png",
    ]);
    expect(darkRes.status).toBe(0);

    // Sidecar .udsg.json remains completely untouched
    expect(readFileSync(udsgPath, "utf8")).toBe(originalUdsgBytes);

    const darkSvg = readFileSync(svgPath, "utf8");
    expect(darkSvg).not.toBe(lightSvg);

    const darkDict = loadThemeDictionary("blueprint-dark");
    expect(darkDict.themeId).toBe("blueprint-dark");
    expect(lightSvg.toLowerCase()).toMatch(
      /<rect id="canvas_bg"[^>]*fill="#f8fafc"/
    );
    expect(darkSvg.toLowerCase()).toMatch(
      /<rect id="canvas_bg"[^>]*fill="#0f172a"/
    );

    const darkPngDims = readPngHeaderDimensions(readFileSync(pngPath));
    expect(darkPngDims.width).toBeGreaterThan(0);

    // Unknown theme exits 1 with available theme list
    const badThemeRes = spawnCompiledCli([
      "render",
      udsgPath,
      "--theme",
      "neon-cyberpunk",
    ]);
    expect(badThemeRes.status).toBe(1);
    expect(badThemeRes.stderr).toContain("Unknown themeId");
    expect(badThemeRes.stderr).toContain("blueprint-dark");
  });

  it("executes skills/universal-diagram/scripts/validate-and-render.sh end-to-end", () => {
    const workspace = createTempWorkspace();
    const outPrefix = join(workspace, "nested/output-name");

    const okRun = spawnSync(
      "bash",
      [
        VALIDATE_AND_RENDER_SCRIPT,
        resolve(EXAMPLES_DIR, "auth-sequence.macro.json"),
        outPrefix,
        "monochrome-print",
      ],
      {
        cwd: workspace,
        encoding: "utf8",
      }
    );

    expect(okRun.status).toBe(0);
    expect(okRun.stdout).toContain("Valid UDSG macro");
    expect(okRun.stdout).toContain("Compiled");
    expect(existsSync(`${outPrefix}.udsg.json`)).toBe(true);
    expect(existsSync(`${outPrefix}.svg`)).toBe(true);
    expect(existsSync(`${outPrefix}.png`)).toBe(true);

    const savedUdsg = JSON.parse(
      readFileSync(`${outPrefix}.udsg.json`, "utf8")
    ) as UniversalDiagramSceneGraph;
    expect(savedUdsg.themeId).toBe("monochrome-print");

    // Failing validation aborts before writing any output files
    const badInput = join(workspace, "broken.json");
    writeFileSync(badInput, "{ not-valid-json", "utf8");
    const badPrefix = join(workspace, "should-not-exist");

    const failRun = spawnSync(
      "bash",
      [VALIDATE_AND_RENDER_SCRIPT, badInput, badPrefix, "blueprint-light"],
      {
        cwd: workspace,
        encoding: "utf8",
      }
    );

    expect(failRun.status).toBe(1);
    expect(existsSync(`${badPrefix}.udsg.json`)).toBe(false);
    expect(existsSync(`${badPrefix}.svg`)).toBe(false);
    expect(existsSync(`${badPrefix}.png`)).toBe(false);

    // Extra CLI flags forwarded when optional themeId positional is omitted
    const flagOnlyPrefix = join(workspace, "flag-only");
    const flagOnlyRun = spawnSync(
      "bash",
      [
        VALIDATE_AND_RENDER_SCRIPT,
        resolve(EXAMPLES_DIR, "auth-sequence.macro.json"),
        flagOnlyPrefix,
        "--scale",
        "1",
      ],
      {
        cwd: workspace,
        encoding: "utf8",
      }
    );
    expect(flagOnlyRun.status).toBe(0);
    expect(existsSync(`${flagOnlyPrefix}.png`)).toBe(true);

    // Verify all SKILL.md reference catalogs are present and non-empty
    for (const refFile of [
      "macros-catalog.md",
      "semantic-roles.md",
      "udsg-spec.md",
    ]) {
      const refPath = resolve(
        REPO_ROOT,
        "skills/universal-diagram/references",
        refFile
      );
      expect(existsSync(refPath)).toBe(true);
      expect(statSync(refPath).size).toBeGreaterThan(200);
    }
  });
});
