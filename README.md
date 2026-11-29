# @keytra/react

Official React SDK, server translator and sync CLI for [Keytra](https://github.com/keytra-app/keytra). Type-safe `t()`, no runtime dependencies in the React, server and config entry points, generated TypeScript key types.

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![npm](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fregistry.npmjs.org%2F%40keytra%2Freact%2Flatest&query=%24.version&label=npm&color=CB3837&logo=npm)](https://www.npmjs.com/package/@keytra/react)
[![CI](https://github.com/keytra-app/keytra-react/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/keytra-app/keytra-react/actions/workflows/ci.yml)

## Install

```bash
pnpm add @keytra/react
```

```bash
npm install @keytra/react
```

```bash
yarn add @keytra/react
```

React 18 or newer is an optional peer dependency (needed only for `@keytra/react`). The CLI needs Node.js 20 or newer.

## Configuration (`keytra.config.ts`)

Run `pnpm keytra init`, or write it by hand:

```ts
import { defineConfig } from "@keytra/react/config";

export default defineConfig({
  url: "https://keytra.example.com",
  project: "my-project",
  sourceLocale: "en",
  // Empty: pull every target locale of the project.
  locales: [],
  namespaces: ["default"],
  paths: {
    source: "locales/{locale}.json",
    output: "locales/{locale}.json",
  },
  types: "src/keytra.d.ts",
});
```

| Option         | Required | Default            | Description                                                                        |
| -------------- | -------- | ------------------ | ---------------------------------------------------------------------------------- |
| `url`          | Yes      |                    | Base URL of your Keytra instance.                                                  |
| `project`      | Yes      |                    | Project slug.                                                                      |
| `apiKey`       | No       | `KEYTRA_API_KEY`   | Project API key (`ktr_…`). Prefer the env var; never commit the key.               |
| `sourceLocale` | No       | `"en"`             | Locale that `push` uploads.                                                        |
| `locales`      | No       | all target locales | Locales that `pull` downloads.                                                     |
| `namespaces`   | No       | `["default"]`      | Namespaces to push and pull.                                                       |
| `paths.source` | Yes      |                    | Source file pattern with `{locale}` and optional `{namespace}`.                    |
| `paths.output` | No       | `paths.source`     | Output pattern for pulled locales.                                                 |
| `format`       | No       | `"nested"`         | `"nested"` or `"flat"` JSON.                                                       |
| `fallback`     | No       | `"source"`         | Value for missing translations: `"source"` or `"empty"`.                           |
| `indent`       | No       | `2`                | JSON indentation in spaces.                                                        |
| `prune`        | No       | `false`            | `push` deletes server keys (and their translations) missing from the source files. |
| `types`        | No       | `false`            | Path of the generated `.d.ts` key types, or `false` to skip.                       |

The CLI loads `.env` and `.env.local` next to the config file. Variables already set in the environment win. With several namespaces, use `{namespace}` in both paths, e.g. `locales/{locale}/{namespace}.json`.

## CLI commands

| Command         | Description                         | Options                                    |
| --------------- | ----------------------------------- | ------------------------------------------ |
| `keytra init`   | Create `keytra.config.ts`           | `--force`                                  |
| `keytra push`   | Upload source keys                  | `--prune`, `--namespace <ns>`, `--dry-run` |
| `keytra pull`   | Download translations and key types | `--locales <de,fr>`, `--no-types`          |
| `keytra status` | Show progress per locale            | `--fail-on-incomplete`                     |

Global options: `--config <path>` (default: `keytra.config.{ts,mts,js,mjs}`), `-h, --help`, `-v, --version`.

```bash
pnpm keytra push --dry-run
```

```bash
pnpm keytra push --namespace common --prune
```

```bash
pnpm keytra pull --locales de,fr --no-types
```

```bash
pnpm keytra status --fail-on-incomplete
```

`--prune` deletes server keys missing from the source files, including their translations. `--fail-on-incomplete` exits with code 1 if a locale has missing or outdated translations.

## React usage (`@keytra/react`)

```tsx
"use client";

import { useState } from "react";
import { KeytraProvider, useKeytra, useT } from "@keytra/react";
import en from "./locales/en.json";
import de from "./locales/de.json";

const messages = { en, de };

export function App() {
  const [locale, setLocale] = useState<"en" | "de">("de");
  return (
    <KeytraProvider
      locale={locale}
      messages={messages[locale]}
      fallbackMessages={en}
      onLocaleChange={(next) => setLocale(next as "en" | "de")}
    >
      <Greeting name="Ada" />
      <LocaleSwitch />
    </KeytraProvider>
  );
}

function Greeting({ name }: { name: string }) {
  const t = useT();
  const tHome = useT("home");
  return (
    <>
      <h1>{t("home.greeting", { name })}</h1>
      <p>{tHome("intro")}</p>
    </>
  );
}

function LocaleSwitch() {
  const { locale, setLocale, hasKey } = useKeytra();
  if (!hasKey("nav.switch")) return null;
  return <button onClick={() => setLocale(locale === "de" ? "en" : "de")}>{locale}</button>;
}
```

- Placeholders: `{name}` or `{{ name }}`.
- `useT("home")` scopes keys: `t("intro")` resolves `home.intro`.
- `useKeytra()` returns `{ locale, setLocale, t, hasKey }`. `setLocale` calls `onLocaleChange`; the parent owns the locale and loads its messages.
- `onMissingKey` (provider prop) reports keys that are not found.

## Server Components & Edge (`@keytra/react/server`)

```tsx
import { createTranslator } from "@keytra/react/server";
import en from "@/locales/en.json";
import de from "@/locales/de.json";

export default function Page() {
  const t = createTranslator({ locale: "de", messages: de, fallbackMessages: en });
  return <h1>{t("home.title")}</h1>;
}
```

`@keytra/react/server` has no `"use client"` directive and no React dependency. It also works in Route Handlers, Edge runtimes, scripts and tests. Pass `namespace: "home"` to scope keys like `useT("home")`.

## Type-safe autocomplete

Set `types` in `keytra.config.ts`:

```ts
types: "src/keytra.d.ts",
```

`pnpm keytra pull` then writes a declaration file with every source key. It augments `KeytraRegister` in both `@keytra/react` and `@keytra/react/server`, so `t("...")` autocompletes and type-checks keys in client and server code. Make sure `tsconfig.json` includes the file (e.g. `"include": ["src"]`).

Without the CLI, bind typed hooks to your source messages:

```ts
import { createKeytra } from "@keytra/react";
import type en from "./locales/en.json";

export const { useT, useKeytra, createTranslator } = createKeytra<typeof en>();
```

## Package exports

| Export                 | Contents                                                                                                               |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `@keytra/react`        | `KeytraProvider`, `useT`, `useKeytra`, `createKeytra`, plus everything from `./server` (client bundle, `"use client"`) |
| `@keytra/react/server` | `createTranslator` and shared types (no React)                                                                         |
| `@keytra/react/config` | `defineConfig` and config types                                                                                        |
| `bin: keytra`          | CLI: `init`, `push`, `pull`, `status`                                                                                  |

ESM and CommonJS builds are included for every entry point.

---

[Keytra](https://github.com/keytra-app/keytra) · [keytra-action](https://github.com/keytra-app/keytra-action) · [Discussions](https://github.com/keytra-app/keytra/discussions) · [MIT License](LICENSE)
