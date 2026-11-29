import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createFormatter, getLocaleDirection, type Formatter } from "../core/formatter";
import { createLookup, toCatalog, type Lookup } from "../core/translator";
import type { MissingKeyHandler, TranslationMessages } from "../core/types";
import {
  DevTools,
  trackLookup,
  useDevTools,
  type DevToolsConfig,
  type DevToolsOptions,
} from "./dev-tools";
import {
  DEFAULT_STORAGE_KEY,
  detectBrowserLocale as detectLocale,
  getUserLocale,
  setUserLocale,
  subscribeUserLocale,
} from "./storage";

/** What `loadMessages` may resolve to: messages, or a module like `import("./de.json")`. */
export type LoadedMessages = TranslationMessages | { default: TranslationMessages };

export interface KeytraProviderProps {
  /**
   * Controlled mode: the parent owns the locale and gets requests via `onLocaleChange`.
   * The stored/browser locale is then not applied on mount.
   */
  locale?: string;
  /** Locale for SSR and the first client render, until the stored/browser locale is applied. */
  defaultLocale?: string;
  /** Supported locales. Enables browser detection; other locales are ignored. */
  locales?: readonly string[];
  /** Messages for `locale ?? defaultLocale`, available on the server and the first paint. */
  messages?: TranslationMessages;
  /**
   * Messages of every locale, e.g. `{ en, de }` from the generated `locales/index.ts`.
   * Serializable, so a Server Component can render the provider. Switching is synchronous,
   * and `locales` defaults to its keys.
   */
  catalog?: Readonly<Record<string, TranslationMessages>>;
  fallbackMessages?: TranslationMessages;
  /** Loads locales missing from `catalog` on demand. Results are cached; only the latest request is applied. */
  loadMessages?: (locale: string) => Promise<LoadedMessages>;
  /** Remember the locale in `localStorage` and sync it across tabs. @default true */
  persist?: boolean;
  /** @default "keytra_locale" */
  storageKey?: string;
  /** Use `navigator.languages` when nothing is stored (needs `locales`). @default true */
  detectBrowserLocale?: boolean;
  /** Keep `<html lang dir>` in sync with the rendered locale. @default true */
  syncDocumentAttributes?: boolean;
  /** In-context dev overlay: missing keys, Alt+click to open a key in Keytra. */
  devTools?: boolean | DevToolsOptions;
  /** Called with every locale change request (in controlled mode: the only effect of one). */
  onLocaleChange?: (locale: string) => void;
  onMissingKey?: MissingKeyHandler;
  children: ReactNode;
}

export interface KeytraContextState {
  lookup: Lookup;
  locales: readonly string[];
  /** The locale being loaded, else the rendered one. */
  requestedLocale: string;
  isLoadingLocale: boolean;
  setLocale: (locale: string) => void;
  format: Formatter;
  devTools: DevToolsConfig | null;
}

interface Shown {
  locale: string;
  messages: TranslationMessages;
}

const KeytraContext = createContext<KeytraContextState | null>(null);

const EMPTY: TranslationMessages = {};

// shortcut: a top-level namespace literally called "default" is read as a module default export.
const unwrap = (loaded: LoadedMessages): TranslationMessages =>
  typeof loaded.default === "object" ? loaded.default : (loaded as TranslationMessages);

export function KeytraProvider({
  locale: controlledLocale,
  defaultLocale,
  locales: localesProp,
  messages,
  catalog: messagesByLocale,
  fallbackMessages,
  loadMessages,
  persist = true,
  storageKey = DEFAULT_STORAGE_KEY,
  detectBrowserLocale = true,
  syncDocumentAttributes = true,
  devTools: devToolsOption,
  onLocaleChange,
  onMissingKey,
  children,
}: KeytraProviderProps) {
  const isControlled = controlledLocale !== undefined;
  const catalogLocales = useMemo(
    () => messagesByLocale && Object.keys(messagesByLocale),
    [messagesByLocale],
  );
  const supportedLocales = localesProp ?? catalogLocales;
  const homeLocale = defaultLocale ?? supportedLocales?.[0] ?? controlledLocale ?? "en";
  // The locale `messages` belongs to. Identical on server and client, so hydration never mismatches.
  const baseLocale = controlledLocale ?? homeLocale;
  const [requested, setRequested] = useState(baseLocale);
  const target = controlledLocale ?? requested;
  const cache = useRef(new Map<string, TranslationMessages>());
  const [failed, setFailed] = useState<string | null>(null);

  const resolve = (code: string): Shown | undefined => {
    if (code === baseLocale && messages) return { locale: code, messages };
    if (messagesByLocale && Object.hasOwn(messagesByLocale, code)) {
      return { locale: code, messages: messagesByLocale[code]! };
    }
    const cached = cache.current.get(code);
    if (cached) return { locale: code, messages: cached };
    return loadMessages ? undefined : { locale: code, messages: messages ?? EMPTY };
  };
  const next = resolve(target);
  const [shown, setShown] = useState<Shown>(() => next ?? { locale: target, messages: EMPTY });
  // While `target` loads, keep rendering the last resolved locale instead of raw keys.
  if (next && (next.locale !== shown.locale || next.messages !== shown.messages)) setShown(next);
  const display = next ?? shown;
  const needsLoad = !next && failed !== target;

  const latest = useRef({ target, display, isControlled, supportedLocales, onLocaleChange });
  latest.current = { target, display, isControlled, supportedLocales, onLocaleChange };
  const loader = useRef(loadMessages);
  loader.current = loadMessages;

  const isSupported = useCallback(
    (code: string) =>
      !latest.current.supportedLocales || latest.current.supportedLocales.includes(code),
    [],
  );

  const apply = useCallback(
    (code: string) => {
      const { target, isControlled, onLocaleChange } = latest.current;
      if (code === target || !isSupported(code)) return;
      if (!isControlled) setRequested(code);
      onLocaleChange?.(code);
    },
    [isSupported],
  );

  const setLocale = useCallback(
    (code: string) => {
      if (!isSupported(code)) return;
      // The change event reaches this provider (and every other one on `storageKey`).
      if (persist) setUserLocale(code, storageKey);
      else apply(code);
    },
    [persist, storageKey, apply, isSupported],
  );

  const detect = (fallback: string): string | null =>
    detectBrowserLocale && supportedLocales ? detectLocale(supportedLocales, fallback) : null;
  const detectRef = useRef(detect);
  detectRef.current = detect;

  // After hydration only: stored locale, else browser locale; then follow other tabs and setUserLocale().
  // A controlled locale (e.g. from the URL) is never overridden on mount.
  useEffect(() => {
    if (!latest.current.isControlled) {
      const stored = persist ? getUserLocale(storageKey) : null;
      const preferred =
        stored && isSupported(stored) ? stored : detectRef.current(latest.current.target);
      if (preferred) apply(preferred);
    }
    if (!persist) return;
    return subscribeUserLocale(storageKey, (code) =>
      apply(code ?? detectRef.current(homeLocale) ?? homeLocale),
    );
  }, [persist, storageKey, homeLocale, apply, isSupported]);

  const requestId = useRef(0);
  useEffect(() => {
    const id = ++requestId.current;
    const load = loader.current;
    if (!needsLoad || !load) return;
    const code = target;
    load(code).then(
      (loaded) => {
        const loadedMessages = unwrap(loaded);
        cache.current.set(code, loadedMessages);
        if (id === requestId.current) setShown({ locale: code, messages: loadedMessages });
      },
      (error: unknown) => {
        if (id !== requestId.current) return;
        console.error(`[keytra] Could not load messages for "${code}".`, error);
        setFailed(code);
        if (!latest.current.isControlled) {
          const fallback = latest.current.display.locale;
          setRequested((current) => (current === code ? fallback : current));
        }
      },
    );
  }, [target, needsLoad]);

  useEffect(() => {
    if (!syncDocumentAttributes || typeof document === "undefined") return;
    document.documentElement.lang = display.locale;
    document.documentElement.dir = getLocaleDirection(display.locale);
  }, [syncDocumentAttributes, display.locale]);

  const devTools = useDevTools(devToolsOption);
  const catalog = useMemo(() => toCatalog(display.messages), [display.messages]);
  const fallback = useMemo(
    () => fallbackMessages && toCatalog(fallbackMessages),
    [fallbackMessages],
  );
  const lookup = useMemo(() => {
    const registry = devTools?.registry;
    const missingHandler: MissingKeyHandler | undefined = registry
      ? (key, locale) => {
          registry.track(locale, key, true);
          onMissingKey?.(key, locale);
        }
      : onMissingKey;
    const base = createLookup({
      locale: display.locale,
      catalog,
      fallback,
      onMissingKey: missingHandler,
    });
    return registry ? trackLookup(base, registry) : base;
  }, [display.locale, catalog, fallback, onMissingKey, devTools]);
  const format = useMemo(() => createFormatter(display.locale), [display.locale]);
  const locales = useMemo(
    () => supportedLocales ?? [display.locale],
    [supportedLocales, display.locale],
  );

  const value = useMemo(
    () => ({
      lookup,
      locales,
      requestedLocale: target,
      isLoadingLocale: needsLoad,
      setLocale,
      format,
      devTools,
    }),
    [lookup, locales, target, needsLoad, setLocale, format, devTools],
  );
  return (
    <KeytraContext.Provider value={value}>
      {children}
      {devTools && <DevTools />}
    </KeytraContext.Provider>
  );
}

export function useKeytraContext(): KeytraContextState {
  const context = useContext(KeytraContext);
  if (!context) throw new Error("Keytra hooks must be used inside <KeytraProvider>.");
  return context;
}
