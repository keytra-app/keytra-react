import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createLookup, toCatalog, type Lookup } from "../core/translator";
import type { MissingKeyHandler, TranslationMessages } from "../core/types";

export interface KeytraProviderProps {
  locale: string;
  messages: TranslationMessages;
  fallbackMessages?: TranslationMessages;
  /** Called by `setLocale`; the parent owns the locale and loads its messages. */
  onLocaleChange?: (locale: string) => void;
  onMissingKey?: MissingKeyHandler;
  children: ReactNode;
}

export interface KeytraContextState {
  lookup: Lookup;
  setLocale: (locale: string) => void;
}

const KeytraContext = createContext<KeytraContextState | null>(null);

const ignoreLocaleChange = (): void => {};

export function KeytraProvider({
  locale,
  messages,
  fallbackMessages,
  onLocaleChange = ignoreLocaleChange,
  onMissingKey,
  children,
}: KeytraProviderProps) {
  const catalog = useMemo(() => toCatalog(messages), [messages]);
  const fallback = useMemo(
    () => fallbackMessages && toCatalog(fallbackMessages),
    [fallbackMessages],
  );
  const value = useMemo(
    () => ({
      lookup: createLookup({ locale, catalog, fallback, onMissingKey }),
      setLocale: onLocaleChange,
    }),
    [locale, catalog, fallback, onMissingKey, onLocaleChange],
  );
  return <KeytraContext.Provider value={value}>{children}</KeytraContext.Provider>;
}

export function useKeytraContext(): KeytraContextState {
  const context = useContext(KeytraContext);
  if (!context) throw new Error("Keytra hooks must be used inside <KeytraProvider>.");
  return context;
}
