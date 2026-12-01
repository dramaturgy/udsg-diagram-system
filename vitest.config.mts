import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@udsg/schema": resolve(import.meta.dirname, "packages/schema/index.ts"),
      "@udsg/tokens": resolve(import.meta.dirname, "packages/tokens/index.ts"),
    },
  },
  test: {
    include: ["packages/**/*.test.ts", "examples/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
  },
});
