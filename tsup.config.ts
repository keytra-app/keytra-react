import { defineConfig, type Options } from "tsup";

const shared = {
  format: ["esm", "cjs"],
  target: "es2022",
  outExtension: ({ format }) => ({ js: format === "esm" ? ".mjs" : ".cjs" }),
} satisfies Options;

export default defineConfig([
  {
    ...shared,
    entry: { index: "src/index.ts" },
    external: ["react", "react/jsx-runtime"],
    banner: { js: '"use client";' },
  },
  {
    ...shared,
    entry: { server: "src/server.ts", config: "src/config.ts" },
    // One declaration build for all entries, so KeytraRegister is a single shared interface.
    dts: { entry: { index: "src/index.ts", server: "src/server.ts", config: "src/config.ts" } },
  },
  {
    entry: { cli: "src/cli/index.ts" },
    format: ["esm"],
    platform: "node",
    target: "node20",
    outExtension: () => ({ js: ".mjs" }),
  },
]);
