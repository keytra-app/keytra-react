import { createFormatter, getLocaleDirection, type Formatter } from "../core/formatter";
import { createLookup, toCatalog } from "../core/translator";
import type {
  MessageParams,
  MissingKeyHandler,
  Namespace,
  ScopedParams,
  TranslationMessages,
} from "../core/types";
import { richTranslator, type RichTranslateFn } from "../react/rich";
import { resolveLocale } from "./locale";

export interface KeytraServerOptions<L extends string = string> {
  locales: readonly L[];
  defaultLocale: NoInfer<L>;
  loadMessages: (locale: NoInfer<L>) => TranslationMessages | Promise<TranslationMessages>;
  /** Locale used for keys missing in the requested one. */
  fallbackLocale?: NoInfer<L>;
  onMissingKey?: MissingKeyHandler;
}

export interface KeytraServer<L extends string = string, M = MessageParams> {
  locales: readonly L[];
  defaultLocale: L;
  /** Takes an `Accept-Language` string or request headers, e.g. `await headers()` in Next.js. */
  resolveLocale: (input?: string | Pick<Headers, "get"> | null) => L;
  /** Concurrent calls for one locale share a single load; nothing is cached afterwards. */
  getMessages: (locale: L) => Promise<TranslationMessages>;
  getTranslations: <N extends Namespace<M> | undefined = undefined>(
    locale: L,
    namespace?: N,
  ) => Promise<RichTranslateFn<ScopedParams<M, N>>>;
  getFormatter: (locale: L) => Formatter;
  getDirection: (locale: L) => "ltr" | "rtl";
}

export function createKeytraServer<const L extends string>({
  locales,
  defaultLocale,
  loadMessages,
  fallbackLocale,
  onMissingKey,
}: KeytraServerOptions<L>): KeytraServer<L> {
  const pending = new Map<L, Promise<TranslationMessages>>();

  const getMessages = (locale: L): Promise<TranslationMessages> => {
    // Locales often come from the URL, and `loadMessages` may build a path from them.
    if (!locales.includes(locale)) {
      return Promise.reject(new Error(`Unknown locale "${locale}".`));
    }
    let load = pending.get(locale);
    if (!load) {
      load = (async () => loadMessages(locale))().finally(() => pending.delete(locale));
      pending.set(locale, load);
    }
    return load;
  };

  const getTranslations = async (locale: L, namespace?: string) => {
    const [messages, fallback] = await Promise.all([
      getMessages(locale),
      fallbackLocale && fallbackLocale !== locale ? getMessages(fallbackLocale) : undefined,
    ]);
    const lookup = createLookup({
      locale,
      catalog: toCatalog(messages),
      fallback: fallback && toCatalog(fallback),
      onMissingKey,
    });
    return richTranslator(lookup, namespace);
  };

  return {
    locales,
    defaultLocale,
    resolveLocale: (input) =>
      resolveLocale({
        acceptLanguage: typeof input === "string" ? input : input?.get("accept-language"),
        locales,
        defaultLocale,
      }),
    getMessages,
    // The runtime is untyped; the key -> params map only exists at compile time.
    getTranslations: getTranslations as unknown as KeytraServer<L>["getTranslations"],
    getFormatter: createFormatter,
    getDirection: getLocaleDirection,
  };
}
