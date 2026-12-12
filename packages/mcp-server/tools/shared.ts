import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import {
  validateSceneGraph,
  type UniversalDiagramSceneGraph,
} from "@udsg/schema";
import {
  DesignTokenResolver,
  loadThemeDictionary,
} from "@udsg/tokens";
import {
  compileMacro,
  isMacroInput,
  validateReferentialIntegrity,
  type JsonPatchOperation,
} from "@udsg/compiler";
import {
  roundCoord,
  solveSceneGraph,
  type BoundingBox,
  type LayoutWarning,
  type SolvedSceneGraph,
} from "@udsg/solver";
import { renderPng, renderSvg } from "@udsg/renderer";
import { z } from "zod";

export type RenderFormat = "svg" | "png";

export const DEFAULT_RENDER_FORMATS: readonly RenderFormat[] = ["svg", "png"];
export const DEFAULT_PNG_SCALE = 2;

export const renderFormatSchema = z.enum(["svg", "png"]);

const DIAGRAM_SUFFIXES = [
  ".macro.json",
  ".udsg.json",
  ".json",
  ".svg",
  ".png",
] as const;

export interface DiagramEntitySummary {
  fields: number;
  regions: number;
  paths: number;
  glyphs: number;
  booleans: number;
  constraints: number;
}

export interface DiagramEntityIds {
  fields: string[];
  regions: string[];
  paths: string[];
  glyphs: string[];
}

/** Compact `1e-2`-rounded geometry so agents can target RFC 6902 patches precisely. */
export interface DiagramLayoutPathSummary {
  startPort: string;
  endPort: string;
  bendCount: number;
}

export interface DiagramLayoutSummary {
  regions: Record<string, BoundingBox>;
  glyphs: Record<string, BoundingBox>;
  paths: Record<string, DiagramLayoutPathSummary>;
}

export interface DiagramArtifactMetadata {
  [key: string]: unknown;
  operation: "create_diagram" | "patch_diagram" | "switch_theme";
  themeId: string;
  udsgPath: string;
  svgPath: string | null;
  pngPath: string | null;
  renderedFiles: string[];
  canvasBounds: BoundingBox;
  layout: DiagramLayoutSummary;
  warnings: LayoutWarning[];
  scale: number;
  entityCounts: DiagramEntitySummary;
  entityIds: DiagramEntityIds;
}

/**
 * Builds a compact, `1e-2`-rounded layout summary (Region/Glyph AABBs plus resolved
 * Path ports and bend counts) from a solved scene graph without touching `.svg` files.
 */
export function buildLayoutSummary(solved: SolvedSceneGraph): DiagramLayoutSummary {
  const regions: Record<string, BoundingBox> = {};
  for (const regionId of Object.keys(solved.regions).sort()) {
    const bounds = solved.regions[regionId]!.bounds;
    regions[regionId] = {
      x: roundCoord(bounds.x),
      y: roundCoord(bounds.y),
      width: roundCoord(bounds.width),
      height: roundCoord(bounds.height),
    };
  }

  const glyphs: Record<string, BoundingBox> = {};
  for (const glyphId of Object.keys(solved.glyphs).sort()) {
    const bounds = solved.glyphs[glyphId]!.bounds;
    glyphs[glyphId] = {
      x: roundCoord(bounds.x),
      y: roundCoord(bounds.y),
      width: roundCoord(bounds.width),
      height: roundCoord(bounds.height),
    };
  }

  const paths: Record<string, DiagramLayoutPathSummary> = {};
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

export function isPlainObject(value: unknown): value is Record<string, unknown> {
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
 * Resolves canonical `<stem>.udsg.json` sidecar path and `<stem>` prefix from `outputPath`.
 */
export function resolveDiagramArtifactPaths(
  outputPath: string,
  cwd: string
): { udsgPath: string; stemPath: string } {
  const trimmed = outputPath.trim();
  if (trimmed.length === 0) {
    throw new Error("[UDSG MCP] outputPath must be a non-empty file path.");
  }

  const absOut = resolve(cwd, trimmed);
  const stemPath = stripDiagramSuffix(absOut);
  return {
    udsgPath: `${stemPath}.udsg.json`,
    stemPath,
  };
}

/**
 * Resolves an existing `.udsg.json` sidecar path and its companion `<stem>` prefix.
 */
export function resolveExistingUdsgPaths(
  udsgPathInput: string,
  cwd: string
): { udsgPath: string; stemPath: string } {
  const trimmed = udsgPathInput.trim();
  if (trimmed.length === 0) {
    throw new Error("[UDSG MCP] udsgPath must be a non-empty file path.");
  }

  const candidate = resolve(cwd, trimmed);
  if (existsSync(candidate)) {
    return {
      udsgPath: candidate,
      stemPath: stripDiagramSuffix(candidate),
    };
  }

  const stemPath = stripDiagramSuffix(candidate);
  const normalizedUdsgPath = `${stemPath}.udsg.json`;
  if (normalizedUdsgPath !== candidate && existsSync(normalizedUdsgPath)) {
    return {
      udsgPath: normalizedUdsgPath,
      stemPath,
    };
  }

  return {
    udsgPath: candidate,
    stemPath,
  };
}

export function normalizeFormats(
  formats: readonly RenderFormat[] | undefined
): RenderFormat[] {
  if (!formats || formats.length === 0) {
    return [...DEFAULT_RENDER_FORMATS];
  }
  const unique: RenderFormat[] = [];
  for (const fmt of formats) {
    if (!unique.includes(fmt)) {
      unique.push(fmt);
    }
  }
  return unique;
}

export function normalizeScale(scale: number | undefined): number {
  const resolved = scale ?? DEFAULT_PNG_SCALE;
  if (!Number.isFinite(resolved) || resolved <= 0) {
    throw new Error(
      `[UDSG MCP] Invalid scale "${String(scale)}". Expected a positive finite number.`
    );
  }
  return resolved;
}

export function readJsonFile(filePath: string, label: string): unknown {
  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`[UDSG MCP] Unable to read ${label} "${filePath}": ${detail}`);
  }

  try {
    return JSON.parse(raw) as unknown;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`[UDSG MCP] Invalid JSON in ${label} "${filePath}": ${detail}`);
  }
}

export function writeSceneGraphFile(
  udsgPath: string,
  graph: UniversalDiagramSceneGraph
): void {
  mkdirSync(dirname(udsgPath), { recursive: true });
  writeFileSync(udsgPath, `${JSON.stringify(graph, null, 2)}\n`, "utf8");
}

export function validateRawSceneGraph(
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

export function compileOrValidateDiagramInput(
  rawInput: unknown,
  sourceLabel: string
): {
  inputKind: "macro" | "scene_graph";
  macro?: "flowchart" | "sequence" | "ring" | "tree" | "structure" | "usecase" | "activity" | "state" | "communication" | "timing";
  sceneGraph: UniversalDiagramSceneGraph;
} {
  let payload: unknown = rawInput;
  if (typeof rawInput === "string") {
    try {
      payload = JSON.parse(rawInput) as unknown;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(`[UDSG MCP] Invalid JSON in ${sourceLabel}: ${detail}`);
    }
  }

  if (!isPlainObject(payload)) {
    throw new Error(`[UDSG MCP] Expected a JSON object in ${sourceLabel}.`);
  }

  if ("macro" in payload && payload.macro !== undefined && !("entities" in payload)) {
    if (!isMacroInput(payload)) {
      throw new Error(
        `[UDSG MacroCompiler] Unsupported macro type "${String(payload.macro)}" in ${sourceLabel}. Supported macros: flowchart, sequence, ring, tree, structure, usecase, activity, state, communication, timing.`
      );
    }
    const sceneGraph = compileMacro(payload);
    return {
      inputKind: "macro",
      macro: payload.macro,
      sceneGraph,
    };
  }

  const sceneGraph = validateRawSceneGraph(payload, sourceLabel);
  return {
    inputKind: "scene_graph",
    sceneGraph,
  };
}

export function parsePatchOperations(
  rawPatch: unknown,
  sourceLabel: string
): JsonPatchOperation[] {
  let payload: unknown = rawPatch;
  if (typeof rawPatch === "string") {
    try {
      payload = JSON.parse(rawPatch) as unknown;
    } catch (err) {
      const detail = err instanceof Error ? err.message : String(err);
      throw new Error(`[UDSG MCP] Invalid JSON in ${sourceLabel}: ${detail}`);
    }
  }

  if (!Array.isArray(payload)) {
    throw new Error(
      `[UDSG MCP] Invalid JSON Patch in ${sourceLabel}: expected an array of RFC 6902 patch operations.`
    );
  }

  payload.forEach((entry, index) => {
    if (
      !isPlainObject(entry) ||
      typeof entry.op !== "string" ||
      typeof entry.path !== "string"
    ) {
      throw new Error(
        `[UDSG MCP] Invalid JSON Patch operation #${index} in ${sourceLabel}: each operation must contain string "op" and "path" properties.`
      );
    }

    if (
      (entry.op === "move" || entry.op === "copy") &&
      typeof entry.from !== "string"
    ) {
      throw new Error(
        `[UDSG MCP] Invalid JSON Patch operation #${index} in ${sourceLabel}: "${entry.op}" requires a string "from" pointer.`
      );
    }

    if (
      (entry.op === "add" || entry.op === "replace" || entry.op === "test") &&
      !("value" in entry)
    ) {
      throw new Error(
        `[UDSG MCP] Invalid JSON Patch operation #${index} in ${sourceLabel}: "${entry.op}" requires a "value" property.`
      );
    }
  });

  return payload as JsonPatchOperation[];
}

export function summarizeEntities(graph: UniversalDiagramSceneGraph): {
  entityCounts: DiagramEntitySummary;
  entityIds: DiagramEntityIds;
} {
  const fields = Object.keys(graph.entities.fields);
  const regions = Object.keys(graph.entities.regions);
  const paths = Object.keys(graph.entities.paths);
  const glyphs = Object.keys(graph.entities.glyphs);

  return {
    entityCounts: {
      fields: fields.length,
      regions: regions.length,
      paths: paths.length,
      glyphs: glyphs.length,
      booleans: graph.operators.booleans.length,
      constraints: graph.operators.constraints.length,
    },
    entityIds: {
      fields,
      regions,
      paths,
      glyphs,
    },
  };
}

/**
 * Solves `sceneGraph` under `activeThemeId`, writes requested `.svg` / `.png` files,
 * and always produces `pngBytes` (matching `<stem>.png` byte-for-byte when `"png"` is written)
 * so the MCP response includes an immediate visual-inspection `image/png` block.
 */
export function solveAndRenderDiagramArtifacts(
  sceneGraph: UniversalDiagramSceneGraph,
  stemPath: string,
  options: {
    themeOverride?: string;
    formats: readonly RenderFormat[];
    scale: number;
  }
): {
  solved: SolvedSceneGraph;
  activeThemeId: string;
  svgPath: string | null;
  pngPath: string | null;
  renderedFiles: string[];
  pngBase64: string;
} {
  const activeThemeId = options.themeOverride ?? sceneGraph.themeId;
  const dictionary = loadThemeDictionary(activeThemeId);
  const resolver = new DesignTokenResolver(dictionary);
  const graphToSolve =
    activeThemeId === sceneGraph.themeId
      ? sceneGraph
      : { ...sceneGraph, themeId: activeThemeId };

  const solved = solveSceneGraph(graphToSolve, resolver);
  const svgMarkup = renderSvg(solved);
  const pngBytes = renderPng(svgMarkup, { scale: options.scale });

  const renderedFiles: string[] = [];
  let svgPath: string | null = null;
  let pngPath: string | null = null;

  if (options.formats.includes("svg")) {
    svgPath = `${stemPath}.svg`;
    mkdirSync(dirname(svgPath), { recursive: true });
    writeFileSync(svgPath, svgMarkup, "utf8");
    renderedFiles.push(svgPath);
  }

  if (options.formats.includes("png")) {
    pngPath = `${stemPath}.png`;
    mkdirSync(dirname(pngPath), { recursive: true });
    writeFileSync(pngPath, pngBytes);
    renderedFiles.push(pngPath);
  }

  return {
    solved,
    activeThemeId,
    svgPath,
    pngPath,
    renderedFiles,
    pngBase64: Buffer.from(pngBytes).toString("base64"),
  };
}

export function buildDiagramToolResponse<T extends DiagramArtifactMetadata>(
  metadata: T,
  pngBase64: string
): CallToolResult {
  return {
    structuredContent: metadata,
    content: [
      {
        type: "text",
        text: JSON.stringify(metadata, null, 2),
      },
      {
        type: "image",
        data: pngBase64,
        mimeType: "image/png",
      },
    ],
  };
}
