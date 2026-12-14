# Milestone-4 — Theme Catalog & Deterministic SVG/PNG Renderer | status: DONE

**Commit:** `d6a7a54`

### Delivered (`packages/tokens`, `packages/renderer`, and `examples/`)

#### 1. Workspace, Themes & Bundled Font Wiring
- **Built-In Theme Catalog (`packages/tokens/themes/`):**
  - Added `blueprint-dark.json`, `monochrome-print.json`, and `sketch-whiteboard.json` alongside `blueprint-light.json` (using `Inter` / `Geist` + `JetBrains Mono` / `Geist Mono`, all validated against `token.schema.json`).
  - Exported `loadThemeDictionary(themeId)` and `listAvailableThemes()` from `@udsg/tokens` (`packages/tokens/theme-catalog.ts`).
- **Renderer Package & Native Node ESM (`packages/renderer/` — `@udsg/renderer`):**
  - Installed `@resvg/resvg-js` (`^2.6.2`), preserving both `@resvg/resvg-js-darwin-arm64` and `@resvg/resvg-js-linux-arm64-gnu` (plus existing `@rolldown/binding-darwin-arm64`, `lightningcss-darwin-arm64`, and `fsevents`) in `node_modules` with zero spurious `package-lock.json` churn.
  - Registered `@udsg/renderer` in `tsconfig.base.json`, `tsconfig.json`, `tsconfig.test.json`, `vitest.config.mts`, and `package-lock.json`.
  - Normalized `"type": "module"`, JSON import attributes (`with { type: "json" }`), and explicit `.js` relative import specifiers across `@udsg/*` packages so `tsc -b` outputs in `dist/` execute directly under native `node`.
- **Bundled Repository Fonts & Metric Calibration (`packages/renderer/fonts/`, `packages/solver/pass1-measure.ts`):**
  - Loaded curated static weight `.ttf` files (`Regular`, `Medium`, `SemiBold`, `Bold`, `Italic`, `BoldItalic`) from the 4 checked-in OFL font families (`Inter`, `Geist`, `JetBrains_Mono`, `Geist_Mono`), resolving `fonts/` across both Vitest (`./fonts`) and compiled `dist/` (`../fonts`) with `loadSystemFonts: false`.
  - Normalized `"Inter"` in SVG `font-family` stacks to include `"Inter 18pt"` (`sansSerifFamily: "Inter 18pt"`, `monospaceFamily: "JetBrains Mono"`), and calibrated `pass1-measure.ts` character-advance factors (`W`, `M`, digits `0-9`, wide symbols `@`/`%`/`&`, uppercase `A-Z`, and `700` bold weight scale) against real OpenType glyph metrics.

#### 2. Deterministic SVG & PNG Renderer (`packages/renderer/`)
- **`svg-renderer.ts` (`renderSvg(solved: SolvedSceneGraph, options?: SvgRenderOptions): string`):**
  - Emits self-contained `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 W H" width="W" height="H">` with XML-escaped attributes/text and `1e-2`-rounded coordinates.
  - Emits `<defs>` directional `<marker>` definitions (`arrow_filled`, `arrow_open`, `diamond`, `circle`, `bar`) and `<clipPath id="clip_<regionId>">` masks for `Region`s with `clipChildren: true`.
  - Enforces deterministic `(zIndex ASC, primitiveOrder ASC, id ASC)` paint order across rounded `rectangle`s, `ellipse`s, 3D `cylinder` caps, `MultiPolygon` rings (`fill-rule="evenodd"`), `SolvedPath` trajectories, `Path`-anchored edge-label pills, pre-wrapped `<tspan>` text lines, built-in vector icons (`icons.ts`), and `<image>` glyphs.
- **`png-renderer.ts` (`renderPng(svgOrSolved: string | SolvedSceneGraph, options?: PngRenderOptions): Uint8Array`):**
  - Rasterizes SVG strings or `SolvedSceneGraph`s via `@resvg/resvg-js` defaulting to `scale: 2` (2x HiDPI) using the bundled static `.ttf` weights.

#### 3. Golden Artifacts & Test Suites
- Generated and visually verified `examples/auth-sequence.svg` and `examples/auth-sequence.png` from `examples/auth-sequence.macro.json`.
- Added `packages/tokens/__tests__/themes.test.ts`, `packages/renderer/__tests__/renderer.test.ts`, and `examples/__tests__/golden.test.ts`.
- Verified `npm run build`, `npm run typecheck`, `npm test`, and `npm run test:golden` all pass.
