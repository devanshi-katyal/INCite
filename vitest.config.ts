import path from "node:path";

import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    {
      name: "mock-server-only",
      enforce: "pre",
      resolveId(id) {
        if (id === "server-only") {
          return "\0server-only";
        }
        return null;
      },
      load(id) {
        if (id === "\0server-only") {
          return "export {};";
        }
        return null;
      },
    },
  ],
  test: {
    environment: "jsdom",
    include: ["tests/unit/**/*.test.ts", "tests/unit/**/*.test.tsx"],
    server: {
      deps: {
        inline: ["server-only"],
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
