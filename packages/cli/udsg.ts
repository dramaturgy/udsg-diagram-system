#!/usr/bin/env node
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  validateSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import {
  DesignTokenResolver,
  listAvailableThemes,
  loadThemeDictionary,
} from "@udsg/tokens";
import {
  applySceneGraphPatch,
  compileMacro,
  isMacroInput,
  validateReferentialIntegrity,
  type JsonPatchOperation,
} from "@udsg/compiler";
import { solveSceneGraph, type SolvedSceneGraph } from "@udsg/solver";
import { renderPng, renderSvg } from "@udsg/renderer";

// ============================================================================
// 1. CLI TYPES & CONSTANTS
// ============================================================================

export const CLI_VERSION = "1.3.3";

export type RenderFormat = "svg" | "png";

export type CliSubcommand = "compile" | "patch" | "render" | "validate";

export interface CliIo {
  stdout: (line: string) => void;
  stderr: (line: string) => void;
  cwd: string;
}

export interface ParsedCliArgs {
  help: boolean;
  version: boolean;
  subcommand?: CliSubcommand;
  positionals: string[];
  out?: string;
  theme?: string;
  formats: RenderFormat[];
  hasExplicitFormat: boolean;
  scale: number;
  hasExplicitScale: boolean;
  render: boolean;
  hasExplicitRenderFlag: boolean;
}

const DEFAULT_FORMATS: readonly RenderFormat[] = ["svg", "png"];
const DEFAULT_PNG_SCALE = 2;

const DIAGRAM_SUFFIXES = [
  ".macro.json",
  ".udsg.json",
  ".json",
  ".svg",
  ".png",
] as const;

export const CLI_USAGE_TEXT = `Universal Diagram Scene Graph (UDSG) CLI v${CLI_VERSION}

Usage:
  udsg compile <input.json> [--out <name.udsg.json>] [--theme <themeId>] [--format svg,png] [--scale <n>] [--no-render]
  udsg patch <target.udsg.json> <patch.json> [--out <out.udsg.json>] [--render|--no-render] [--theme <themeId>] [--format svg,png] [--scale <n>]
  udsg render <input.udsg.json> [--out <prefix>] [--theme <themeId>] [--format svg,png] [--scale <n>]
  udsg validate <input.json>

Options:
  -o, --out <path>       Output .udsg.json path or artifact stem prefix
  -t, --theme <themeId>  Theme dictionary (${listAvailableThemes().join(", ")})
  -f, --format <list>    Comma-separated output formats: svg,png (default: svg,png)
  -s, --scale <number>   PNG HiDPI rasterization scale factor (default: 2)
      --render           Solve & render SVG/PNG outputs (default for compile & patch)
      --no-render        Skip SVG/PNG rendering and write only .udsg.json
  -h, --help             Show this usage guide
  -v, --version          Print CLI version`;

// ============================================================================
// 2. PATH & OPTION PARSING HELPERS
// ============================================================================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Strips known UDSG diagram extensions (`.macro.json`, `.udsg.json`, `.json`, `.svg`, `.png`)
 * from a file path to derive its canonical artifact stem `<dir>/<name>`.
 */
export function stripDiagramSuffix(filePath: string): string {
  const base = basename(filePath);
  const lowerBase = base.toLowerCase();

  for (const suffix of DIAGRAM_SUFFIXES) {
    if (lowerBase.endsWith(suffix) && base.length > suffix.length) {
      return filePath.slice(0, -suffix.length);
    }
  }

  return filePath;
}

/**
 * Resolves both the target `.udsg.json` sidecar path and the `<stem>` used for `.svg` / `.png`
 * outputs on `compile` and `patch`.
 */
export function resolveSidecarAndStemPaths(
  defaultInputPath: string,
  outOption: string | undefined,
  cwd: string,
  preserveDefaultExactUdsgPath: boolean
): { udsgPath: string; stemPath: string } {
  if (outOption !== undefined) {
    const absOut = resolve(cwd, outOption);
    const lowerBase = basename(absOut).toLowerCase();

    if (lowerBase.endsWith(".udsg.json") && basename(absOut).length > ".udsg.json".length) {
      return {
        udsgPath: absOut,
        stemPath: absOut.slice(0, -".udsg.json".length),
      };
    }

    if (lowerBase.endsWith(".json") && basename(absOut).length > ".json".length) {
      return {
        udsgPath: absOut,
        stemPath: absOut.slice(0, -".json".length),
      };
    }

    const stemPath = stripDiagramSuffix(absOut);
    return {
      udsgPath: `${stemPath}.udsg.json`,
      stemPath,
    };
  }

  const absDefault = resolve(cwd, defaultInputPath);
  const stemPath = stripDiagramSuffix(absDefault);
  return {
    udsgPath: preserveDefaultExactUdsgPath ? absDefault : `${stemPath}.udsg.json`,
    stemPath,
  };
}

/**
 * Parses comma-separated `--format` values (`svg`, `png`, `svg,png`).
 */
export function parseRenderFormats(rawFormats: readonly string[]): RenderFormat[] {
  const collected: RenderFormat[] = [];

  for (const chunk of rawFormats) {
    const parts = chunk
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter((part) => part.length > 0);

    if (parts.length === 0) {
      throw new Error(
        `[UDSG CLI] Invalid --format value "${chunk}". Expected "svg", "png", or "svg,png".`
      );
    }

    for (const part of parts) {
      if (part !== "svg" && part !== "png") {
        throw new Error(
          `[UDSG CLI] Unsupported render format "${part}". Supported formats: svg, png.`
        );
      }
      if (!collected.includes(part)) {
        collected.push(part);
      }
    }
  }

  return collected;
}

/**
 * Parses CLI argv tokens into typed command + option fields without external dependencies.
 */
export function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  let help = false;
  let version = false;
  let out: string | undefined;
  let theme: string | undefined;
  const formatChunks: string[] = [];
  let scale = DEFAULT_PNG_SCALE;
  let hasExplicitScale = false;
  let render = true;
  let hasExplicitRenderFlag = false;
  const positionals: string[] = [];

  const readFlagValue = (flag: string, inlineValue: string | undefined, index: number): { value: string; nextIndex: number } => {
    if (inlineValue !== undefined) {
      if (inlineValue.length === 0) {
        throw new Error(`[UDSG CLI] Option ${flag} requires a non-empty value.`);
      }
      return { value: inlineValue, nextIndex: index };
    }
    const nextToken = argv[index + 1];
    if (nextToken === undefined || nextToken.startsWith("-")) {
      throw new Error(`[UDSG CLI] Option ${flag} requires a value.`);
    }
    return { value: nextToken, nextIndex: index + 1 };
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;

    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }

    if (token === "-h" || token === "--help") {
      help = true;
      continue;
    }

    if (token === "-v" || token === "--version") {
      version = true;
      continue;
    }

    if (token === "--render") {
      render = true;
      hasExplicitRenderFlag = true;
      continue;
    }

    if (token === "--no-render") {
      render = false;
      hasExplicitRenderFlag = true;
      continue;
    }

    if (token.startsWith("-")) {
      const eqIdx = token.indexOf("=");
      const flagName = eqIdx >= 0 ? token.slice(0, eqIdx) : token;
      const inlineValue = eqIdx >= 0 ? token.slice(eqIdx + 1) : undefined;

      switch (flagName) {
        case "-o":
        case "--out": {
          const parsed = readFlagValue(flagName, inlineValue, i);
          out = parsed.value;
          i = parsed.nextIndex;
          break;
        }
        case "-t":
        case "--theme": {
          const parsed = readFlagValue(flagName, inlineValue, i);
          theme = parsed.value;
          i = parsed.nextIndex;
          break;
        }
        case "-f":
        case "--format": {
          const parsed = readFlagValue(flagName, inlineValue, i);
          formatChunks.push(parsed.value);
          i = parsed.nextIndex;
          break;
        }
        case "-s":
        case "--scale": {
          const parsed = readFlagValue(flagName, inlineValue, i);
          const numeric = Number(parsed.value);
          if (!Number.isFinite(numeric) || numeric <= 0) {
            throw new Error(
              `[UDSG CLI] Invalid --scale value "${parsed.value}". Expected a positive finite number.`
            );
          }
          scale = numeric;
          hasExplicitScale = true;
          i = parsed.nextIndex;
          break;
        }
        default: {
          throw new Error(`[UDSG CLI] Unknown option "${flagName}". Run "udsg --help" for usage.`);
        }
      }
      continue;
    }

    positionals.push(token);
  }

  if (positionals[0] === "help") {
    help = true;
    positionals.shift();
  }

  let subcommand: CliSubcommand | undefined;
  if (positionals.length > 0) {
    const candidate = positionals[0]!;
    if (
      candidate === "compile" ||
      candidate === "patch" ||
      candidate === "render" ||
      candidate === "validate"
    ) {
      subcommand = candidate;
      positionals.shift();
    } else if (!help && !version) {
      throw new Error(
        `[UDSG CLI] Unknown subcommand "${candidate}". Expected one of: compile, patch, render, validate.`
      );
    }
  }

  const formats =
    formatChunks.length > 0 ? parseRenderFormats(formatChunks) : [...DEFAULT_FORMATS];

  return {
    help,
    version,
    subcommand,
    positionals,
    out,
    theme,
    formats,
    hasExplicitFormat: formatChunks.length > 0,
    scale,
    hasExplicitScale,
    render,
    hasExplicitRenderFlag,
  };
}

// ============================================================================
// 3. JSON IO, VALIDATION & SOLVE/RENDER PIPELINE
// ============================================================================

function readJsonFile(filePath: string, label: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`[UDSG CLI] Unable to read ${label} "${filePath}": ${detail}`);
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`[UDSG CLI] Invalid JSON in ${label} "${filePath}": ${detail}`);
  }
}

function writeSceneGraphFile(udsgPath: string, graph: UniversalDiagramSceneGraph): void {
  mkdirSync(dirname(udsgPath), { recursive: true });
  writeFileSync(udsgPath, `${JSON.stringify(graph, null, 2)}\n`, "utf8");
}

function validateRawSceneGraph(
  payload: unknown,
  sourceLabel: string
): UniversalDiagramSceneGraph {
  const schemaResult = validateSceneGraph(payload);
  if (!schemaResult.valid) {
    throw new Error(
      `[UDSG Schema] Invalid scene graph in ${sourceLabel}: ${schemaResult.message}`
    );
  }

  const integrityResult = validateReferentialIntegrity(schemaResult.data);
  if (!integrityResult.valid) {
    throw new Error(
      `[UDSG ReferentialIntegrity] Broken references in ${sourceLabel}: ${integrityResult.message}`
    );
  }

  return structuredClone(schemaResult.data);
}

function compileOrValidateInputPayload(
  payload: unknown,
  sourceLabel: string
): { kind: "macro" | "scene_graph"; macroName?: string; sceneGraph: UniversalDiagramSceneGraph } {
  if (!isPlainObject(payload)) {
    throw new Error(`[UDSG CLI] Expected a JSON object in ${sourceLabel}.`);
  }

  if ("macro" in payload && payload.macro !== undefined && !("entities" in payload)) {
    if (!isMacroInput(payload)) {
      throw new Error(
        `[UDSG MacroCompiler] Unsupported macro type "${String(payload.macro)}" in ${sourceLabel}. Supported macros: flowchart, sequence, ring, tree, structure, usecase, activity, state, communication, timing.`
      );
    }
    const sceneGraph = compileMacro(payload);
    return {
      kind: "macro",
      macroName: payload.macro,
      sceneGraph,
    };
  }

  const sceneGraph = validateRawSceneGraph(payload, sourceLabel);
  return {
    kind: "scene_graph",
    sceneGraph,
  };
}

function parsePatchOperations(payload: unknown, sourceLabel: string): JsonPatchOperation[] {
  if (!Array.isArray(payload)) {
    throw new Error(
      `[UDSG CLI] Invalid JSON Patch in ${sourceLabel}: expected a JSON array of RFC 6902 patch operations.`
    );
  }

  payload.forEach((entry, index) => {
    if (!isPlainObject(entry) || typeof entry.op !== "string" || typeof entry.path !== "string") {
      throw new Error(
        `[UDSG CLI] Invalid JSON Patch operation #${index} in ${sourceLabel}: each operation must be an object with string "op" and "path" properties.`
      );
    }
    if (
      (entry.op === "move" || entry.op === "copy") &&
      typeof entry.from !== "string"
    ) {
      throw new Error(
        `[UDSG CLI] Invalid JSON Patch operation #${index} in ${sourceLabel}: "${entry.op}" requires a string "from" pointer.`
      );
    }
    if (
      (entry.op === "add" || entry.op === "replace" || entry.op === "test") &&
      !("value" in entry)
    ) {
      throw new Error(
        `[UDSG CLI] Invalid JSON Patch operation #${index} in ${sourceLabel}: "${entry.op}" requires a "value" property.`
      );
    }
  });

  return payload as JsonPatchOperation[];
}

function solveAndWriteRenderOutputs(
  sceneGraph: UniversalDiagramSceneGraph,
  stemPath: string,
  options: {
    themeOverride?: string;
    formats: readonly RenderFormat[];
    scale: number;
  }
): { solved: SolvedSceneGraph; activeThemeId: string; renderedFiles: string[] } {
  const activeThemeId = options.themeOverride ?? sceneGraph.themeId;
  const dictionary = loadThemeDictionary(activeThemeId);
  const resolver = new DesignTokenResolver(dictionary);
  const graphToSolve =
    activeThemeId === sceneGraph.themeId
      ? sceneGraph
      : { ...sceneGraph, themeId: activeThemeId };

  const solved = solveSceneGraph(graphToSolve, resolver);
  const renderedFiles: string[] = [];

  let cachedSvg: string | undefined;
  if (options.formats.includes("svg")) {
    cachedSvg = renderSvg(solved);
    const svgPath = `${stemPath}.svg`;
    mkdirSync(dirname(svgPath), { recursive: true });
    writeFileSync(svgPath, cachedSvg, "utf8");
    renderedFiles.push(svgPath);
  }

  if (options.formats.includes("png")) {
    const pngBytes = renderPng(cachedSvg ?? solved, { scale: options.scale });
    const pngPath = `${stemPath}.png`;
    mkdirSync(dirname(pngPath), { recursive: true });
    writeFileSync(pngPath, pngBytes);
    renderedFiles.push(pngPath);
  }

  return { solved, activeThemeId, renderedFiles };
}

// ============================================================================
// 4. SUBCOMMAND RUNNERS & PUBLIC `runCli` DISPATCHER
// ============================================================================

function executeCompileCommand(args: ParsedCliArgs, io: CliIo): void {
  if (args.positionals.length !== 1) {
    throw new Error(
      `[UDSG CLI] "udsg compile" expects exactly 1 argument: <input.json>.`
    );
  }

  const inputPath = resolve(io.cwd, args.positionals[0]!);
  if (args.theme !== undefined) {
    loadThemeDictionary(args.theme);
  }

  const rawPayload = readJsonFile(inputPath, "input file");
  const { sceneGraph } = compileOrValidateInputPayload(rawPayload, inputPath);

  if (args.theme !== undefined) {
    sceneGraph.themeId = args.theme;
  }

  // Always verify that the scene graph's themeId resolves in the token catalog, even with --no-render.
  loadThemeDictionary(sceneGraph.themeId);

  const { udsgPath, stemPath } = resolveSidecarAndStemPaths(
    inputPath,
    args.out,
    io.cwd,
    false
  );

  // If rendering is enabled, solve & render before/alongside writing so invalid themeIds fail cleanly.
  if (args.render) {
    const { solved, activeThemeId, renderedFiles } = solveAndWriteRenderOutputs(
      sceneGraph,
      stemPath,
      {
        themeOverride: args.theme,
        formats: args.formats,
        scale: args.scale,
      }
    );
    writeSceneGraphFile(udsgPath, sceneGraph);
    io.stdout(
      `Compiled ${udsgPath} and rendered ${renderedFiles.join(", ")} [theme=${activeThemeId}, ${solved.canvasBounds.width}x${solved.canvasBounds.height}]`
    );
    return;
  }

  writeSceneGraphFile(udsgPath, sceneGraph);
  io.stdout(`Compiled ${udsgPath}`);
}

function executePatchCommand(args: ParsedCliArgs, io: CliIo): void {
  if (args.positionals.length !== 2) {
    throw new Error(
      `[UDSG CLI] "udsg patch" expects exactly 2 arguments: <target.udsg.json> <patch.json>.`
    );
  }

  const targetPath = resolve(io.cwd, args.positionals[0]!);
  const patchPath = resolve(io.cwd, args.positionals[1]!);

  if (args.theme !== undefined) {
    loadThemeDictionary(args.theme);
  }

  const rawTarget = readJsonFile(targetPath, "target scene graph");
  const baseSceneGraph = validateRawSceneGraph(rawTarget, targetPath);

  const rawPatch = readJsonFile(patchPath, "patch file");
  const operations = parsePatchOperations(rawPatch, patchPath);

  const patchedSceneGraph = applySceneGraphPatch(baseSceneGraph, operations);
  loadThemeDictionary(args.theme ?? patchedSceneGraph.themeId);

  const { udsgPath, stemPath } = resolveSidecarAndStemPaths(
    targetPath,
    args.out,
    io.cwd,
    true
  );

  if (args.render) {
    const { solved, activeThemeId, renderedFiles } = solveAndWriteRenderOutputs(
      patchedSceneGraph,
      stemPath,
      {
        themeOverride: args.theme,
        formats: args.formats,
        scale: args.scale,
      }
    );
    writeSceneGraphFile(udsgPath, patchedSceneGraph);
    io.stdout(
      `Patched ${udsgPath} (${operations.length} op${operations.length === 1 ? "" : "s"}) and rendered ${renderedFiles.join(", ")} [theme=${activeThemeId}, ${solved.canvasBounds.width}x${solved.canvasBounds.height}]`
    );
    return;
  }

  writeSceneGraphFile(udsgPath, patchedSceneGraph);
  io.stdout(
    `Patched ${udsgPath} (${operations.length} op${operations.length === 1 ? "" : "s"})`
  );
}

function executeRenderCommand(args: ParsedCliArgs, io: CliIo): void {
  if (args.positionals.length !== 1) {
    throw new Error(
      `[UDSG CLI] "udsg render" expects exactly 1 argument: <input.udsg.json>.`
    );
  }

  if (args.hasExplicitRenderFlag && !args.render) {
    throw new Error(
      `[UDSG CLI] "--no-render" cannot be used with "udsg render".`
    );
  }

  const inputPath = resolve(io.cwd, args.positionals[0]!);
  const rawPayload = readJsonFile(inputPath, "scene graph");

  if (
    isPlainObject(rawPayload) &&
    "macro" in rawPayload &&
    rawPayload.macro !== undefined &&
    !("entities" in rawPayload)
  ) {
    throw new Error(
      `[UDSG CLI] "${inputPath}" is a Macro input ("${String(rawPayload.macro)}"). Run "udsg compile ${args.positionals[0]!}" first to generate its .udsg.json scene graph.`
    );
  }

  const sceneGraph = validateRawSceneGraph(rawPayload, inputPath);
  const stemPath = stripDiagramSuffix(
    args.out !== undefined ? resolve(io.cwd, args.out) : inputPath
  );

  const { solved, activeThemeId, renderedFiles } = solveAndWriteRenderOutputs(
    sceneGraph,
    stemPath,
    {
      themeOverride: args.theme,
      formats: args.formats,
      scale: args.scale,
    }
  );

  io.stdout(
    `Rendered ${renderedFiles.join(", ")} [theme=${activeThemeId}, ${solved.canvasBounds.width}x${solved.canvasBounds.height}]`
  );
}

function executeValidateCommand(args: ParsedCliArgs, io: CliIo): void {
  if (args.positionals.length !== 1) {
    throw new Error(
      `[UDSG CLI] "udsg validate" expects exactly 1 argument: <input.json>.`
    );
  }

  if (
    args.out !== undefined ||
    args.hasExplicitFormat ||
    args.hasExplicitScale ||
    args.hasExplicitRenderFlag
  ) {
    throw new Error(
      `[UDSG CLI] "udsg validate" does not accept output/render options (--out, --format, --scale, --render, --no-render).`
    );
  }

  if (args.theme !== undefined) {
    loadThemeDictionary(args.theme);
  }

  const inputPath = resolve(io.cwd, args.positionals[0]!);
  const rawPayload = readJsonFile(inputPath, "input file");
  const { kind, macroName, sceneGraph } = compileOrValidateInputPayload(
    rawPayload,
    inputPath
  );
  loadThemeDictionary(args.theme ?? sceneGraph.themeId);

  const entitySummary = [
    `${Object.keys(sceneGraph.entities.fields).length} fields`,
    `${Object.keys(sceneGraph.entities.regions).length} regions`,
    `${Object.keys(sceneGraph.entities.paths).length} paths`,
    `${Object.keys(sceneGraph.entities.glyphs).length} glyphs`,
  ].join(", ");

  if (kind === "macro") {
    io.stdout(`Valid UDSG macro (${macroName}): ${inputPath} (${entitySummary})`);
  } else {
    io.stdout(`Valid UDSG scene graph: ${inputPath} (${entitySummary})`);
  }
}

/**
 * Executes the UDSG CLI for the given `argv` slice (`process.argv.slice(2)`),
 * returning exit code `0` on success or `1` on validation/argument/runtime failure.
 */
export function runCli(
  argv: readonly string[],
  ioOverrides?: Partial<CliIo>
): number {
  const io: CliIo = {
    stdout: ioOverrides?.stdout ?? ((line) => process.stdout.write(`${line}\n`)),
    stderr: ioOverrides?.stderr ?? ((line) => process.stderr.write(`${line}\n`)),
    cwd: ioOverrides?.cwd ?? process.cwd(),
  };

  try {
    const parsed = parseCliArgs(argv);

    if (parsed.help) {
      io.stdout(CLI_USAGE_TEXT);
      return 0;
    }

    if (parsed.version) {
      io.stdout(CLI_VERSION);
      return 0;
    }

    if (!parsed.subcommand) {
      io.stderr(CLI_USAGE_TEXT);
      return 1;
    }

    switch (parsed.subcommand) {
      case "compile": {
        executeCompileCommand(parsed, io);
        return 0;
      }
      case "patch": {
        executePatchCommand(parsed, io);
        return 0;
      }
      case "render": {
        executeRenderCommand(parsed, io);
        return 0;
      }
      case "validate": {
        executeValidateCommand(parsed, io);
        return 0;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    io.stderr(message);
    return 1;
  }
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
  process.exitCode = runCli(process.argv.slice(2));
}
