import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import type { SolvedSceneGraph } from "@udsg/solver";
import { renderSvg, type SvgRenderOptions } from "./svg-renderer.js";

// ============================================================================
// PUBLIC PNG RENDERER OPTIONS & BUNDLED FONT LOADER
// ============================================================================

export interface PngRenderOptions extends SvgRenderOptions {
  /** HiDPI rasterization zoom factor (default: 2) */
  scale?: number;
  /** Optional CSS background color override passed to Resvg */
  background?: string;
}

const CURATED_STATIC_FONT_REL_PATHS: readonly string[] = [
  // Inter (18pt static weights -> OpenType family "Inter 18pt")
  "Inter/static/Inter_18pt-Regular.ttf",
  "Inter/static/Inter_18pt-Medium.ttf",
  "Inter/static/Inter_18pt-SemiBold.ttf",
  "Inter/static/Inter_18pt-Bold.ttf",
  "Inter/static/Inter_18pt-Italic.ttf",
  "Inter/static/Inter_18pt-BoldItalic.ttf",
  // Geist (static weights -> OpenType family "Geist")
  "Geist/static/Geist-Regular.ttf",
  "Geist/static/Geist-Medium.ttf",
  "Geist/static/Geist-SemiBold.ttf",
  "Geist/static/Geist-Bold.ttf",
  "Geist/static/Geist-Italic.ttf",
  "Geist/static/Geist-BoldItalic.ttf",
  // JetBrains Mono (static weights -> OpenType family "JetBrains Mono")
  "JetBrains_Mono/static/JetBrainsMono-Regular.ttf",
  "JetBrains_Mono/static/JetBrainsMono-Medium.ttf",
  "JetBrains_Mono/static/JetBrainsMono-SemiBold.ttf",
  "JetBrains_Mono/static/JetBrainsMono-Bold.ttf",
  "JetBrains_Mono/static/JetBrainsMono-Italic.ttf",
  "JetBrains_Mono/static/JetBrainsMono-BoldItalic.ttf",
  // Geist Mono (static weights -> OpenType family "Geist Mono")
  "Geist_Mono/static/GeistMono-Regular.ttf",
  "Geist_Mono/static/GeistMono-Medium.ttf",
  "Geist_Mono/static/GeistMono-SemiBold.ttf",
  "Geist_Mono/static/GeistMono-Bold.ttf",
  "Geist_Mono/static/GeistMono-Italic.ttf",
  "Geist_Mono/static/GeistMono-BoldItalic.ttf",
];

let cachedFontsDir: string | null = null;
let cachedFontFiles: string[] | null = null;

/**
 * Resolves `packages/renderer/fonts/` identically whether executed from source
 * (`./fonts` under Vitest) or compiled ESM output (`../fonts` under `dist/`).
 */
export function getBundledFontsDirectory(): string {
  if (cachedFontsDir) return cachedFontsDir;

  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(moduleDir, "fonts"),
    resolve(moduleDir, "../fonts"),
  ];

  for (const dir of candidates) {
    if (existsSync(resolve(dir, "Inter/static/Inter_18pt-Regular.ttf"))) {
      cachedFontsDir = dir;
      return dir;
    }
  }

  throw new Error(
    `[UDSG Renderer] Unable to locate bundled OFL fonts directory (checked: ${candidates.join(", ")})`
  );
}

/**
 * Returns absolute paths to all curated static OFL `.ttf` font files bundled in `packages/renderer/fonts/`.
 */
export function getBundledFontFiles(): string[] {
  if (cachedFontFiles) return [...cachedFontFiles];

  const fontsDir = getBundledFontsDirectory();
  const files = CURATED_STATIC_FONT_REL_PATHS.map((rel) => {
    const fullPath = resolve(fontsDir, rel);
    if (!existsSync(fullPath)) {
      throw new Error(
        `[UDSG Renderer] Missing bundled static font file: ${fullPath}`
      );
    }
    return fullPath;
  });

  cachedFontFiles = files;
  return [...files];
}

/**
 * Rasterizes an SVG string or `SolvedSceneGraph` deterministically to PNG bytes
 * via `@resvg/resvg-js` with `loadSystemFonts: false` and bundled OFL static fonts.
 */
export function renderPng(
  svgOrSolved: string | SolvedSceneGraph,
  options?: PngRenderOptions
): Uint8Array {
  const svg =
    typeof svgOrSolved === "string"
      ? svgOrSolved
      : renderSvg(svgOrSolved, options);

  const scale =
    options?.scale !== undefined && Number.isFinite(options.scale) && options.scale > 0
      ? options.scale
      : 2;

  const resvg = new Resvg(svg, {
    logLevel: "off",
    fitTo: scale === 1 ? { mode: "original" } : { mode: "zoom", value: scale },
    ...(options?.background ? { background: options.background } : {}),
    font: {
      loadSystemFonts: false,
      fontFiles: getBundledFontFiles(),
      defaultFontFamily: "Inter 18pt",
      sansSerifFamily: "Inter 18pt",
      monospaceFamily: "JetBrains Mono",
    },
  });

  const rendered = resvg.render();
  const pngBuffer = rendered.asPng();
  return new Uint8Array(pngBuffer);
}
