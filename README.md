# @keytra/react

React SDK and CLI for [Keytra](https://github.com/keytra-app), the self-hosted, open-source
translation management platform.

- `@keytra/react`: `KeytraProvider`, `useT` and `useKeytra` for client components
- `@keytra/react/server`: `createTranslator` for Server Components and plain Node.js
- `keytra` CLI: push source keys, pull translations, check progress, generate key types

## Installation

```bash
pnpm add @keytra/react
```

React 18 or newer is a peer dependency. The CLI needs Node.js 20 or newer.

## Configuration

Create `keytra.config.ts` with `pnpm keytra init`, or write it by hand:

```ts
import { defineConfig } from "@keytra/react/config";

export default defineConfig({
  url: "https://keytra.example.com",
  project: "my-project",
  sourceLocale: "en",
  // Leave empty to pull every target locale of the project.
  locales: [],
  namespaces: ["default"],
  paths: {
    source: "locales/{locale}.json",
    output: "locales/{locale}.json",
  },
  types: "keytra.d.ts",
});
```

The API key is read from `KEYTRA_API_KEY`. The CLI loads `.env` and `.env.local` next to the
config file. Do not commit the key.

With several namespaces, use `{namespace}` in both paths, e.g. `locales/{locale}/{namespace}.json`.

Other options: `format` (`"nested"` | `"flat"`), `fallback` (`"source"` | `"empty"`), `indent`,
`prune`.

## CLI

```bash
pnpm keytra init      # create keytra.config.ts (--force to overwrite)
pnpm keytra push      # upload source keys (--prune, --namespace <ns>, --dry-run)
pnpm keytra pull      # download translations and key types (--locales de,fr, --no-types)
pnpm keytra status    # show progress per locale (--fail-on-incomplete for CI)
```

Every command accepts `--config <path>`. Run `pnpm keytra --help` for all options.

## React

```tsx
"use client";

import { KeytraProvider, useT } from "@keytra/react";
import en from "./locales/en.json";
import de from "./locales/de.json";

export function App() {
  return (
    <KeytraProvider locale="de" messages={de} fallbackMessages={en}>
      <Greeting name="Ada" />
    </KeytraProvider>
  );
}

function Greeting({ name }: { name: string }) {
  const t = useT();
  return <h1>{t("home.greeting", { name })}</h1>;
}
```

Placeholders use `{name}` or `{{ name }}`. `useT("home")` scopes keys, so `t("greeting")` resolves
`home.greeting`. `useKeytra()` returns `{ locale, setLocale, t, hasKey }`; `setLocale` calls the
provider's `onLocaleChange`, and the parent loads the new messages.

## Next.js Server Components

```tsx
import { createTranslator } from "@keytra/react/server";
import en from "@/locales/en.json";
import de from "@/locales/de.json";

export default function Page() {
  const t = createTranslator({ locale: "de", messages: de, fallbackMessages: en });
  return <h1>{t("home.title")}</h1>;
}
```

`@keytra/react/server` has no `"use client"` directive and no React dependency, so it also works in
Route Handlers, scripts and tests.

## TypeScript autocomplete

Set `types` in `keytra.config.ts`. `pnpm keytra pull` then writes a declaration file with every
source key, and `t()` autocompletes and type-checks keys in both entry points. Make sure the
file is covered by your `tsconfig.json`:

```json
{
  "include": ["keytra.d.ts", "src"]
}
```

Without the CLI, register your source messages yourself:

```ts
// keytra.d.ts
import type en from "./locales/en.json";

declare module "@keytra/react" {
  interface KeytraRegister {
    messages: typeof en;
  }
}
declare module "@keytra/react/server" {
  interface KeytraRegister {
    messages: typeof en;
  }
}
```

## License

[MIT](./LICENSE)
