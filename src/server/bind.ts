import { createFormatter, getLocaleDirection, type Formatter } from "../core/formatter";
import { createLookup, toCatalog, type Catalog } from "../core/translator";
import type {
  MessageParams,
  MissingKeyHandler,
  Namespace,
  ScopedParams,
  TranslationMessages,
} from "../core/types";
import { richTranslator, type RichTranslateFn } from "../react/rich";
import { resolveLocale } from "./locale";

/** A locale (`"de"`), an `Accept-Language` value, or request headers (`await headers()`). */
export type LocaleInput<L extends string = string> =
  L | (string & {}) | Pick<Headers, "get"> | null | undefined;

export interface BindKeytraServerOptions<L extends string = string> {
  defaultLocale: NoInfer<L>;
  locales: readonly L[];
  catalog: Readonly<Record<NoInfer<L>, TranslationMessages>>;
  /** Locale used for keys missing in the requested one. */
  fallbackLocale?: NoInfer<L>;
  onMissingKey?: MissingKeyHandler;
}

export interface BoundKeytraServer<L extends string = string, M = MessageParams> {
  /** Exact locale or `Accept-Language` match, else `defaultLocale`. */
  resolveLocale: (input?: LocaleInput<L>) => L;
  getTranslations: <N extends Namespace<M> | undefined = undefined>(
    input?: LocaleInput<L>,
    namespace?: N,
  ) => RichTranslateFn<ScopedParams<M, N>>;
  getFormatter: (input?: LocaleInput<L>) => Formatter;
  getDirection: (input?: LocaleInput<L>) => "ltr" | "rtl";
}

/** Synchronous server helpers over bundled messages; `keytra pull` generates the call. */
export function bindKeytraServer<const L extends string>({
  defaultLocale,
  locales,
  catalog,
  fallbackLocale,
  onMissingKey,
}: BindKeytraServerOptions<L>): BoundKeytraServer<L> {
  const catalogs = new Map<L, Catalog>();
  const catalogOf = (locale: L): Catalog => {
    let found = catalogs.get(locale);
    if (!found) {
      found = toCatalog(Object.hasOwn(catalog, locale) ? catalog[locale] : undefined);
      catalogs.set(locale, found);
    }
    return found;
  };

  // A string is tried as an exact locale first, then parsed as an Accept-Language header.
  const resolve = (input?: LocaleInput<L>): L => {
    const text = typeof input === "string" ? input : input?.get("accept-language");
    return resolveLocale({ preferredLocale: text, acceptLanguage: text, locales, defaultLocale });
  };

  const getTranslations = (input?: LocaleInput<L>, namespace?: string) => {
    const locale = resolve(input);
    const lookup = createLookup({
      locale,
      catalog: catalogOf(locale),
      fallback:
        fallbackLocale !== undefined && fallbackLocale !== locale
          ? catalogOf(fallbackLocale)
          : undefined,
      onMissingKey,
    });
    return richTranslator(lookup, namespace);
  };

  return {
    resolveLocale: resolve,
    // The runtime is untyped; the key -> params map only exists at compile time.
    getTranslations: getTranslations as unknown as BoundKeytraServer<L>["getTranslations"],
    getFormatter: (input) => createFormatter(resolve(input)),
    getDirection: (input) => getLocaleDirection(resolve(input)),
  };
}
