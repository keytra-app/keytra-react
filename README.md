# @keytra/react

Official React SDK, server translator and sync CLI for [Keytra](https://github.com/keytra-app/keytra).

- Type-safe `t()`: generated types check keys **and** placeholder params.
- Remembered locale (`localStorage`), browser detection, `<LanguageSwitcher />`, lazy-loaded locales.
- Rich text (`t.rich()`, `<Trans>`), plurals, `Intl` formatting with `useFormatter()`.
- Server Components and Edge: `@keytra/react/server`, live messages from Keytra.
- Dev-mode inspector: missing keys, Alt+click opens a key in Keytra.
- CLI: `init`, `push`, `pull`, `status`, `check`, `extract`, `watch`.

No runtime dependencies in the React, server and config entry points besides React.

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

React 18 or newer is an optional peer dependency (needed by `@keytra/react` and `@keytra/react/server`). The CLI needs Node.js 20 or newer.

## Quick start

```bash
pnpm keytra init
```

```bash
pnpm keytra push
```

```bash
pnpm keytra pull
```

`init` writes `keytra.config.ts`. `push` uploads your source strings, `pull` downloads translations and writes `src/keytra.d.ts`. Put `KEYTRA_API_KEY=ktr_…` in `.env.local` and never commit it.

## Configuration (`keytra.config.ts`)

```ts
import { defineConfig } from "@keytra/react/config";

export default defineConfig({
  url: "https://keytra.example.com",
  project: "my-project",
  sourceLocale: "en",
  locales: [], // empty: every target locale of the project
  namespaces: ["common", "auth"],
  paths: {
    source: "locales/{locale}/{namespace}.json",
    output: "locales/{locale}/{namespace}.json",
    src: "src",
  },
  types: "src/keytra.d.ts",
});
```

| Option         | Required | Default            | Description                                                                        |
| -------------- | -------- | ------------------ | ---------------------------------------------------------------------------------- |
| `url`          | Yes      |                    | Base URL of your Keytra instance.                                                  |
| `project`      | Yes      |                    | Project slug.                                                                      |
| `apiKey`       | No       | `KEYTRA_API_KEY`   | Project API key (`ktr_…`). Prefer the env var.                                     |
| `sourceLocale` | No       | `"en"`             | Locale that `push` uploads and `check` compares against.                           |
| `locales`      | No       | all target locales | Locales that `pull` downloads.                                                     |
| `namespaces`   | No       | `["default"]`      | Namespaces to push and pull.                                                       |
| `paths.source` | Yes      |                    | Source file pattern with `{locale}` and optional `{namespace}`.                    |
| `paths.output` | No       | `paths.source`     | Output pattern for pulled locales.                                                 |
| `paths.src`    | No       | `"src"`            | Code directory that `check` and `extract` scan.                                    |
| `format`       | No       | `"nested"`         | `"nested"` or `"flat"` JSON.                                                       |
| `fallback`     | No       | `"source"`         | Value for missing translations: `"source"` or `"empty"`.                           |
| `indent`       | No       | `2`                | JSON indentation in spaces.                                                        |
| `prune`        | No       | `false`            | `push` deletes server keys (and their translations) missing from the source files. |
| `types`        | No       | `false`            | Path of the generated `.d.ts`, or `false` to skip.                                 |

The CLI loads `.env` and `.env.local` next to the config file; variables already set in the environment win. With several namespaces, keys are prefixed with the namespace (`auth.login`), exactly like `messages={{ auth, common }}`.

## React (`@keytra/react`)

```tsx
"use client";

import { KeytraProvider, LanguageSwitcher, useT } from "@keytra/react";
import en from "./locales/en.json";

export function App() {
  return (
    <KeytraProvider
      defaultLocale="en"
      locales={["en", "de", "fr"]}
      messages={en}
      fallbackMessages={en}
      loadMessages={(locale) => import(`./locales/${locale}.json`)}
      devTools={{ keytraUrl: "https://keytra.example.com", project: "my-project" }}
    >
      <LanguageSwitcher />
      <Home name="Ada" />
    </KeytraProvider>
  );
}

function Home({ name }: { name: string }) {
  const t = useT("home"); // keys under "home."
  return <h1>{t("welcome", { name })}</h1>;
}
```

### Locale persistence and detection

The provider remembers the chosen locale in `localStorage` (`keytra_locale`) and syncs it across tabs. Without a stored choice it picks the best match of `navigator.languages` from `locales`. The first render uses `defaultLocale`, so SSR output matches hydration.

```ts
import { clearUserLocale, getUserLocale, setUserLocale } from "@keytra/react";

setUserLocale("de"); // persists and switches every provider in this tab
getUserLocale(); // "de", or null on the server or when storage is blocked
clearUserLocale();
```

Provider options: `persist` (default `true`), `storageKey`, `detectBrowserLocale` (default `true`), `syncDocumentAttributes` (keeps `<html lang dir>` in sync, default `true`). Pass `locale` and `onLocaleChange` for controlled mode, e.g. when the locale lives in the URL.

### Lazy loading

`loadMessages(locale)` loads a locale on demand. It may return messages or a module such as `import("./de.json")`. Results are cached, only the latest request wins, and the current locale stays on screen until the new one is ready. `useKeytra().isLoadingLocale` tells you when a switch is in flight.

### `<LanguageSwitcher />`

```tsx
<LanguageSwitcher variant="dropdown" showCode labels={{ de: "Deutsch (DE)" }} />
```

Renders a native `<select>` (default) or an accessible dropdown with native locale names (`Deutsch`, `Français`). Props: `variant`, `showCode`, `labels`, `displayNamesInNativeLocale`, `ariaLabel`, `className`, `style`, `renderOption`. For a custom UI, use the headless hook:

```tsx
const { options, selectLocale, isLoading } = useLocaleSwitcher();
```

### Placeholders, plurals and rich text

```json
{
  "welcome": "Hi {name}",
  "items_one": "{count} item",
  "items_other": "{count} items",
  "legal": "I accept the <terms>terms</terms>.<br/>"
}
```

```tsx
t("welcome", { name: "Ada" }); // {name} or {{ name }}
t("items", { count: 3 }); // "3 items", via Intl.PluralRules
t.rich("legal", { terms: <a href="/terms" />, br: <br /> });
t.rich("legal", { terms: (chunks) => <strong>{chunks}</strong>, br: <br /> });
<Trans i18nKey="home.legal" components={{ terms: <a href="/terms" />, br: <br /> }} />;
```

Plural forms can be suffixes (`items_one`, `items_other`) or objects (`"items": { "one": "…", "other": "…" }`). `zero` is used for `count: 0` when present. In rich text, only bare tags (`<b>`, `</b>`, `<br/>`) are parsed, and params are inserted after parsing, so user input never becomes markup.

### `useFormatter()`

```tsx
const format = useFormatter();
format.number(1234.5); // "1.234,5" in de
format.currency(9.99, "EUR");
format.date(new Date(), { dateStyle: "long" });
format.relativeTime(Date.now() - 86_400_000); // "yesterday"
```

`useKeytra()` returns `{ locale, locales, dir, isLoadingLocale, setLocale, t, hasKey, format }`.

### Dev-mode inspector

`devTools` (or `devTools={true}`) adds an overlay that lists the keys used on the page and flags missing ones. Alt+click a translated text to open its key in Keytra (needs `keytraUrl` and `project`). `highlightMissing` outlines rich text whose key is missing. It is off when `NODE_ENV === "production"` unless you pass `enabled: true`.

## Server Components & Edge (`@keytra/react/server`)

```ts
// src/lib/i18n.ts
import { createKeytraServer } from "@keytra/react/server";

export const i18n = createKeytraServer({
  locales: ["en", "de", "fr"],
  defaultLocale: "en",
  fallbackLocale: "en",
  loadMessages: (locale) => import(`../locales/${locale}.json`).then((m) => m.default),
});
```

```tsx
import { headers } from "next/headers";
import { i18n } from "@/lib/i18n";

export default async function Page() {
  const locale = i18n.resolveLocale(await headers()); // or an Accept-Language string
  const t = await i18n.getTranslations(locale, "home");
  const format = i18n.getFormatter(locale);
  return (
    <main dir={i18n.getDirection(locale)}>
      <h1>{t("title")}</h1>
      <p>{t.rich("intro", { b: <strong /> })}</p>
      <p>{format.date(new Date())}</p>
    </main>
  );
}
```

The entry has no `"use client"` directive and uses no Node or browser APIs, so it runs in Server Components, Route Handlers and Edge runtimes. It imports `react` only for `t.rich`. For a one-off translator, use `createTranslator({ locale, messages, fallbackMessages, namespace })`. For a cookie or URL choice, use `resolveLocale({ preferredLocale, acceptLanguage, locales, defaultLocale })`.

### Live messages from Keytra

```ts
import { fetchKeytraMessages } from "@keytra/react/server";
import local from "../locales/de.json";

const messages = await fetchKeytraMessages({
  url: process.env.KEYTRA_URL!,
  project: "my-project",
  apiKey: process.env.KEYTRA_API_KEY!, // server only
  locale: "de",
  namespaces: ["common", "auth"],
  next: { revalidate: 60, tags: ["i18n"] },
  fallbackMessages: local, // used if the request fails (reported to onError)
});
```

## Type safety

With `types` in the config, `keytra pull` (and `keytra watch`) write a declaration file that registers every source key and its placeholders for both `@keytra/react` and `@keytra/react/server`:

```ts
interface KeytraRegister {
  keys: "auth.login" | "cart.items" | "home.welcome";
  params: {
    "auth.login": never;
    "cart.items": { count: number }; // from cart.items_one / cart.items_other
    "home.welcome": { name: string | number };
  };
}
```

```ts
t("auth.login"); // ok
t("home.welcome", { name: "Ada" }); // ok
t("home.welcome"); // error: missing params
t("home.welcome", { nom: "Ada" }); // error: unknown param
t("cart.items", { count: 2 }); // plural keys require count: number
```

Make sure `tsconfig.json` includes the file (e.g. `"include": ["src"]`). Without the CLI, bind typed hooks to your source messages (keys only, params stay optional):

```ts
import { createKeytra } from "@keytra/react";
import type en from "./locales/en.json";

export const { useT, useKeytra, createTranslator } = createKeytra<typeof en>();
```

## CLI

| Command          | Description                                        | Options                                              |
| ---------------- | -------------------------------------------------- | ---------------------------------------------------- |
| `keytra init`    | Create `keytra.config.ts`                          | `--force`                                            |
| `keytra push`    | Upload source keys                                 | `--prune`, `--namespace <ns>`, `--dry-run`           |
| `keytra pull`    | Download translations and types                    | `--locales <de,fr>`, `--no-types`                    |
| `keytra status`  | Show progress per locale                           | `--fail-on-incomplete`                               |
| `keytra check`   | Compare keys used in code with the source files    | `--no-fail-on-missing`, `--fail-on-unused`, `--json` |
| `keytra extract` | Add keys used in code to the source files          | `--write`, `--default-value`                         |
| `keytra watch`   | Push and retype on source changes, optionally pull | `--local-only`, `--poll <seconds>`                   |

Global options: `--config <path>` (default: `keytra.config.{ts,mts,js,mjs}`), `-h, --help`, `-v, --version`.

### `push`, `pull`, `status`

```bash
pnpm keytra push --dry-run
```

```bash
pnpm keytra pull --locales de,fr
```

```bash
pnpm keytra status --fail-on-incomplete
```

`--prune` deletes server keys missing from the source files, including their translations. `--fail-on-incomplete` exits with code 1 if a locale has missing or outdated translations.

### `check` and `extract`

Both scan `.ts`, `.tsx`, `.js` and `.jsx` files in `paths.src` (skipping comments, `node_modules`, `dist` and `.next`) for `t("key")`, `t.rich("key")` and `<Trans i18nKey="key" />`. Namespaces from `useT("ns")` and `getTranslations(locale, "ns")` are resolved per file.

```bash
pnpm keytra check
```

```text
Missing keys (used in code, not in the en source files):
  auth.logout
    src/app/account.tsx:12
Unused keys (in the source files, not found in code):
  auth.legacy  locales/en/auth.json
Dynamic keys (not checked):
  src/app/error.tsx:8  t(`errors.${code}`);
42 files scanned: 1 missing, 1 unused, 1 dynamic.
```

Missing keys fail the run (disable with `--no-fail-on-missing`); `--fail-on-unused` also fails on unused keys. `--json` prints a machine-readable report for CI. Dynamic keys like `t(code)` are listed, not reported as errors; keys below their static prefix (`errors.`) do not count as unused.

```bash
pnpm keytra extract --write
```

`extract` adds every missing key to the matching source file (by namespace), sorted alphabetically, keeping existing values. New values are empty strings, or the key itself with `--default-value`. Without `--write` it only prints what it would add.

### `watch`

```bash
pnpm keytra watch --poll 15
```

Watches the source files. On a change (debounced), it pushes them to Keytra (never with prune) and regenerates `types`. `--local-only` only regenerates the types, without network access. `--poll <seconds>` also pulls translations and types in the background, so texts translated in Keytra land in your project while you work. Stop with Ctrl+C.

## Package exports

| Export                 | Contents                                                                                                                                  |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `@keytra/react`        | `KeytraProvider`, `useT`, `useKeytra`, `useFormatter`, `Trans`, `LanguageSwitcher`, `useLocaleSwitcher`, storage helpers (`"use client"`) |
| `@keytra/react/server` | `createKeytraServer`, `fetchKeytraMessages`, `createTranslator`, `resolveLocale`, `createFormatter`                                       |
| `@keytra/react/config` | `defineConfig` and config types                                                                                                           |
| `bin: keytra`          | CLI                                                                                                                                       |

ESM and CommonJS builds are included for every entry point.

## Releases

Versions and git tags are plain SemVer without a prefix (`1.0.0`). Pushing a tag like `1.0.0` publishes to npm with provenance via GitHub Actions trusted publishing.

---

[Keytra](https://github.com/keytra-app/keytra) · [keytra-action](https://github.com/keytra-app/keytra-action) · [Discussions](https://github.com/keytra-app/keytra/discussions) · [MIT License](LICENSE)
