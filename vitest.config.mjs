import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.mjs"],
    coverage: { include: ["src/**/*.js", "scripts/assets.mjs"] },
  },
});
