# Keytra × Next.js example

A minimal Next.js App Router app that uses `@keytra/react` with a Keytra instance on **http://localhost:3000**. The app itself runs on **http://localhost:3001**, so both fit side by side.

The page has two halves, so you can see both ways of translating:

| Half                 | Where it runs       | Locale comes from                    | API                                  |
| -------------------- | ------------------- | ------------------------------------ | ------------------------------------ |
| **Server Component** | Server, per request | `Accept-Language` header             | `getTranslations()` from `@/locales` |
| **Client Component** | Browser             | `<LanguageSwitcher />`, localStorage | `useT()` from `@keytra/react`        |

## Files

```text
example/
├── keytra.config.ts      Which Keytra instance and project, where the JSON files live
├── locales/
│   ├── en.json           Source strings: you edit these
│   ├── de.json           Written by `keytra pull`
│   └── index.ts          Written by `keytra pull`: provider props, server helpers, key types
└── app/
    ├── layout.tsx        <KeytraProvider {...keytra}> (a Server Component, no "use client")
    ├── page.tsx          Server half: getTranslations(locale)
    └── client-demo.tsx   Client half: useT(), <LanguageSwitcher />, plurals, currency
```

That is the whole setup: no `i18n.ts`, no `keytra.d.ts`, no `"use client"` wrapper.

## How it fits together

```text
 en.json ──keytra push──▶ Keytra (:3000) ──translate──▶ keytra pull ──▶ de.json + index.ts
                                                                             │
                     ┌───────────────────────────────────────────────────────┤
                     ▼                                                       ▼
          layout.tsx: <KeytraProvider {...keytra}>              page.tsx: getTranslations(locale)
                     │                                          (server, Accept-Language)
                     ▼
          client-demo.tsx: useT("client")
          (browser, LanguageSwitcher + localStorage)
```

1. **`locales/index.ts`** imports every JSON file and exports:
   - `keytra = { defaultLocale, locales, catalog }`: plain data, so the layout can pass it to the client provider.
   - `getTranslations`, `getFormatter`, `resolveLocale`, `getDirection`: synchronous server helpers bound to those messages.
   - Key types: `t("server.title")` is checked, `t("nope")` or a missing `{locale}` param is a compile error.
2. **`app/layout.tsx`** renders `<KeytraProvider {...keytra}>`. The provider gets all locales up front, so switching is instant.
3. **`app/page.tsx`** picks the locale from the request and translates on the server. It never ships to the browser.
4. **`app/client-demo.tsx`** reads the locale from the provider. Switching it re-renders client components only; the server half keeps the request's locale until you reload with another browser language.

## Run it

This folder installs the SDK from the parent folder (`"@keytra/react": "file:.."`), so build that first. Use pnpm: it gives the SDK this app's copy of React.

```bash
pnpm --dir .. install
```

```bash
pnpm --dir .. build
```

```bash
pnpm install
```

```bash
pnpm dev
```

Open http://localhost:3001. The translations in `locales/` are already committed, so this works without Keytra.

## Connect to your Keytra instance

1. Start Keytra on http://localhost:3000 and create a project with the slug `example` and the target locale `de` (add more if you like).
2. Create an API key in the project and put it in `.env.local`:

   ```bash
   cp .env.example .env.local
   ```

3. Upload the source strings, translate them in Keytra, then download the result:

   ```bash
   pnpm push
   ```

   ```bash
   pnpm pull
   ```

   `pull` writes one JSON file per locale and regenerates `locales/index.ts`. New locales appear in the switcher without code changes.

After a rebuild of the SDK, run `pnpm install --force` here to pick up the new `dist`.
