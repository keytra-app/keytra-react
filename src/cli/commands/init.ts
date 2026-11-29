import { writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { CONFIG_FILES, fileExists, type GlobalOptions } from "../load-config";

const TEMPLATE = `import { defineConfig } from "@keytra/react/config";

export default defineConfig({
  url: "http://localhost:3000",
  project: "my-project",
  // The API key is read from KEYTRA_API_KEY (e.g. in .env.local). Do not commit it.
  sourceLocale: "en",
  // Leave empty to pull every target locale of the project.
  locales: [],
  namespaces: ["default"],
  paths: {
    source: "locales/{locale}.json",
    // With several namespaces: "locales/{locale}/{namespace}.json" for both paths.
    output: "locales/{locale}.json",
  },
  // "keytra pull" writes locales/index.ts: provider props, server helpers and key types.
  // generate: "locales/index.ts",
});
`;

export async function init({
  cwd,
  configPath,
  force,
}: GlobalOptions & { force: boolean }): Promise<void> {
  const target = resolve(cwd, configPath ?? "keytra.config.ts");
  if (!force) {
    // Any default config counts: a new .ts file would silently shadow an existing .js one.
    for (const file of configPath ? [target] : CONFIG_FILES.map((name) => resolve(cwd, name))) {
      if (await fileExists(file)) {
        throw new Error(`${relative(cwd, file)} already exists. Use --force to overwrite.`);
      }
    }
  }
  await writeFile(target, TEMPLATE, { flag: force ? "w" : "wx" });
  console.log(`Created ${relative(cwd, target)}`);
}
