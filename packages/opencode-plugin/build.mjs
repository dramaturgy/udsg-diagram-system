#!/usr/bin/env node
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const PLUGIN_ROOT = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(PLUGIN_ROOT, "../..");

const DIST_DIR = resolve(PLUGIN_ROOT, "dist");
const FONTS_DEST_DIR = resolve(PLUGIN_ROOT, "fonts");
const SKILLS_DEST_DIR = resolve(PLUGIN_ROOT, "skills");

const FONTS_SRC_DIR = resolve(REPO_ROOT, "packages/renderer/fonts");
const SKILL_SRC_DIR = resolve(REPO_ROOT, "skills/universal-diagram");
const SKILL_DEST_DIR = resolve(SKILLS_DEST_DIR, "universal-diagram");

const WORKSPACE_SOURCE_ALIASES = {
  "@udsg/schema": resolve(REPO_ROOT, "packages/schema/index.ts"),
  "@udsg/tokens": resolve(REPO_ROOT, "packages/tokens/index.ts"),
  "@udsg/compiler": resolve(REPO_ROOT, "packages/compiler/index.ts"),
  "@udsg/solver": resolve(REPO_ROOT, "packages/solver/index.ts"),
  "@udsg/renderer": resolve(REPO_ROOT, "packages/renderer/index.ts"),
  "@udsg/cli": resolve(REPO_ROOT, "packages/cli/index.ts"),
  "@udsg/mcp-server": resolve(REPO_ROOT, "packages/mcp-server/index.ts"),
};

/**
 * Native/binary dependencies kept external in `packages/opencode-plugin/package.json`.
 */
const EXTERNAL_NATIVE_PACKAGES = ["@resvg/resvg-js", "@resvg/*"];

/**
 * Ensures `#!/usr/bin/env node` appears once on line 1 alongside an ESM `createRequire`
 * shim so bundled CommonJS dependencies (`ajv`, `@dagrejs/dagre`, etc.) can `require()`
 * Node built-ins cleanly under native Node ESM.
 */
function finalizeExecutableEsmBundle(outfilePath) {
  const raw = readFileSync(outfilePath, "utf8");
  const withoutShebangs = raw.replace(/^#!.*\r?\n/gm, "");
  const cjsRequireShim =
    'import { createRequire as __udsgCreateRequire } from "node:module";\n' +
    "const require = __udsgCreateRequire(import.meta.url);\n";
  const finalSource = `#!/usr/bin/env node\n${cjsRequireShim}${withoutShebangs}`;
  writeFileSync(outfilePath, finalSource, "utf8");
  chmodSync(outfilePath, 0o755);
}

async function buildPluginPackage() {
  // 1. Clean only generated JS bundles & copied asset directories (preserve tsc .d.ts if already emitted)
  mkdirSync(DIST_DIR, { recursive: true });
  for (const generated of ["index.js", "index.js.map", "mcp-server.js", "cli.js"]) {
    rmSync(resolve(DIST_DIR, generated), { force: true });
  }
  rmSync(FONTS_DEST_DIR, { recursive: true, force: true });
  rmSync(SKILLS_DEST_DIR, { recursive: true, force: true });

  const sharedBuildOptions = {
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node20",
    sourcemap: false,
    legalComments: "none",
    logLevel: "warning",
    tsconfig: resolve(REPO_ROOT, "tsconfig.base.json"),
    alias: WORKSPACE_SOURCE_ALIASES,
    external: EXTERNAL_NATIVE_PACKAGES,
  };

  // 2. Bundle OpenCode plugin entry point (`src/index.ts` -> `dist/index.js`)
  const pluginIndexOutfile = resolve(DIST_DIR, "index.js");
  await esbuild.build({
    ...sharedBuildOptions,
    entryPoints: [resolve(PLUGIN_ROOT, "src/index.ts")],
    outfile: pluginIndexOutfile,
  });

  // 3. Bundle standalone stdio MCP server (`packages/mcp-server/index.ts` -> `dist/mcp-server.js`)
  const mcpOutfile = resolve(DIST_DIR, "mcp-server.js");
  await esbuild.build({
    ...sharedBuildOptions,
    entryPoints: [resolve(REPO_ROOT, "packages/mcp-server/index.ts")],
    outfile: mcpOutfile,
  });
  finalizeExecutableEsmBundle(mcpOutfile);

  // 4. Bundle standalone CLI (`packages/cli/udsg.ts` -> `dist/cli.js`)
  const cliOutfile = resolve(DIST_DIR, "cli.js");
  await esbuild.build({
    ...sharedBuildOptions,
    entryPoints: [resolve(REPO_ROOT, "packages/cli/udsg.ts")],
    outfile: cliOutfile,
  });
  finalizeExecutableEsmBundle(cliOutfile);

  // 5. Copy bundled OFL fonts (`packages/renderer/fonts/` -> `packages/opencode-plugin/fonts/`)
  if (!existsSync(FONTS_SRC_DIR)) {
    throw new Error(`[opencode-plugin-udsg] Missing source fonts directory: ${FONTS_SRC_DIR}`);
  }
  cpSync(FONTS_SRC_DIR, FONTS_DEST_DIR, { recursive: true });

  // 6. Copy universal-diagram skill (`skills/universal-diagram/` -> `packages/opencode-plugin/skills/universal-diagram/`)
  if (!existsSync(SKILL_SRC_DIR)) {
    throw new Error(`[opencode-plugin-udsg] Missing source skill directory: ${SKILL_SRC_DIR}`);
  }
  mkdirSync(SKILLS_DEST_DIR, { recursive: true });
  cpSync(SKILL_SRC_DIR, SKILL_DEST_DIR, { recursive: true });

  const copiedScriptPath = resolve(SKILL_DEST_DIR, "scripts/validate-and-render.sh");
  if (existsSync(copiedScriptPath)) {
    chmodSync(copiedScriptPath, 0o755);
  }

  // 7. Post-build integrity assertions
  const expectedFontProbe = resolve(
    DIST_DIR,
    "../fonts/Inter/static/Inter_18pt-Regular.ttf"
  );
  if (!existsSync(expectedFontProbe)) {
    throw new Error(
      `[opencode-plugin-udsg] Font path "../fonts" failed to resolve from dist/: ${expectedFontProbe}`
    );
  }

  const expectedSkillProbe = resolve(SKILL_DEST_DIR, "SKILL.md");
  if (!existsSync(expectedSkillProbe)) {
    throw new Error(
      `[opencode-plugin-udsg] Missing bundled SKILL.md after copy: ${expectedSkillProbe}`
    );
  }

  const expectedCorpusProbe = resolve(SKILL_DEST_DIR, "references/corpus/README.md");
  if (!existsSync(expectedCorpusProbe)) {
    throw new Error(
      `[opencode-plugin-udsg] Missing bundled reference corpus after copy: ${expectedCorpusProbe}`
    );
  }

  for (const bundlePath of [pluginIndexOutfile, mcpOutfile, cliOutfile]) {
    const code = readFileSync(bundlePath, "utf8");
    if (/from\s+["']@udsg\//.test(code) || /import\(["']@udsg\//.test(code)) {
      throw new Error(
        `[opencode-plugin-udsg] Unbundled @udsg/* workspace import leaked into ${bundlePath}`
      );
    }
  }
}

await buildPluginPackage();
