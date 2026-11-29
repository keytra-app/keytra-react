import { defineConfig } from "@keytra/react/config";

export default defineConfig({
  // The Keytra instance. The example app itself runs on :3001 so both fit side by side.
  url: "http://localhost:3000",
  // Slug of the project you create in Keytra.
  project: "example",
  sourceLocale: "en",
  // Empty: pull every target locale configured in Keytra.
  locales: [],
  paths: {
    // You edit en.json; `keytra pull` writes de.json etc. next to it.
    source: "locales/{locale}.json",
  },
  // `keytra pull` also writes locales/index.ts (the default, shown for clarity).
  generate: "locales/index.ts",
});
