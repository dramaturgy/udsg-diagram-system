import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@udsg/schema": resolve(import.meta.dirname, "packages/schema/index.ts"),
      "@udsg/tokens": resolve(import.meta.dirname, "packages/tokens/index.ts"),
      "@udsg/compiler": resolve(import.meta.dirname, "packages/compiler/index.ts"),
      "@udsg/solver": resolve(import.meta.dirname, "packages/solver/index.ts"),
      "@udsg/renderer": resolve(import.meta.dirname, "packages/renderer/index.ts"),
      "@udsg/cli": resolve(import.meta.dirname, "packages/cli/index.ts"),
      "@udsg/mcp-server": resolve(import.meta.dirname, "packages/mcp-server/index.ts"),
      "opencode-plugin-udsg": resolve(
        import.meta.dirname,
        "packages/opencode-plugin/src/index.ts"
      ),
    },
  },
  test: {
    include: ["packages/**/*.test.ts", "examples/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
  },
});
