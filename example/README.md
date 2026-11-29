# Keytra × Next.js example

A minimal Next.js App Router app that uses `@keytra/react` with a Keytra instance on **http://localhost:3000**. The app itself runs on **http://localhost:3001**, so both fit side by side.

## Files

```text
example/
├── keytra.config.ts   Which Keytra instance and project, where the JSON files live
├── locales/
│   ├── en.json        Source strings: you edit these
│   ├── de.json        Written by `keytra pull`
│   └── index.ts       Written by `keytra pull`: provider props and key types
└── app/
    ├── layout.tsx     <KeytraProvider {...keytra}> (a Server Component, no "use client")
    ├── page.tsx       Server Component without text, renders <Demo />
    └── demo.tsx       Client Component: useT(), <LanguageSwitcher />, plurals, currency
```

That is the whole setup: no `i18n.ts`, no `keytra.d.ts`, no `"use client"` wrapper.

## How it fits together

```text
 en.json ──keytra push──▶ Keytra (:3000) ──translate──▶ keytra pull ──▶ de.json + index.ts
                                                                             │
                                                                             ▼
                                               layout.tsx: <KeytraProvider {...keytra}>
                                                                             │
                                                                             ▼
                                               demo.tsx: useT(), <LanguageSwitcher />
```

1. **`locales/index.ts`** imports every JSON file and exports `keytra = { defaultLocale, locales, catalog }`, plus key types: `t("title")` is checked, `t("nope")` or a missing `{count}` is a compile error.
2. **`app/layout.tsx`** renders `<KeytraProvider {...keytra}>`. `keytra` is plain data, so the layout can stay a Server Component. The provider gets all locales up front, so switching is instant.
3. **`app/demo.tsx`** is a Client Component. It reads the locale from the provider and re-renders when it changes. The choice is remembered in `localStorage`.

**Why is all text in a Client Component?** The server cannot see the language the user picked (it lives in the browser) and does not re-render when it changes. Text from a Server Component would stay in the old language after a switch. See [Why no server-side translation?](../README.md#why-no-server-side-translation).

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
