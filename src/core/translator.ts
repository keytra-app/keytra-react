import { pluralKeys } from "./plural";
import type {
  CreateTranslator,
  MissingKeyHandler,
  TranslationMessages,
  TranslationParams,
  TranslatorOptions,
  UntypedTranslate,
} from "./types";

export type Catalog = ReadonlyMap<string, string>;

export interface Lookup {
  locale: string;
  has: (key: string) => boolean;
  /** With `count`, plural forms of `key` win over `key` itself. */
  resolve: (key: string, count?: number) => string;
}

interface LookupOptions {
  locale: string;
  catalog: Catalog;
  fallback?: Catalog | undefined;
  onMissingKey?: MissingKeyHandler | undefined;
}

export const PLACEHOLDER_RE = /\{\{\s*([\w.-]+)\s*\}\}|\{([\w.-]+)\}/g;

/** Flattens nested, flat or mixed messages into dot-path keys. */
export function toCatalog(messages: TranslationMessages = {}): Catalog {
  const catalog = new Map<string, string>();
  const visit = (node: TranslationMessages, prefix: string): void => {
    for (const [key, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (typeof value === "string") catalog.set(path, value);
      else visit(value, path);
    }
  };
  visit(messages, "");
  return catalog;
}

export function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(PLACEHOLDER_RE, (match, double?: string, single?: string) => {
    const value = params[double ?? single ?? ""];
    return value === undefined ? match : String(value);
  });
}

function pick(catalog: Catalog | undefined, keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const message = catalog?.get(key);
    if (message !== undefined) return message;
  }
  return undefined;
}

export function createLookup({ locale, catalog, fallback, onMissingKey }: LookupOptions): Lookup {
  let rules: Intl.PluralRules | undefined;
  const candidates = (key: string, count?: number): string[] =>
    count === undefined
      ? [key]
      : [...pluralKeys(key, count, (rules ??= new Intl.PluralRules(locale))), key];
  return {
    locale,
    has: (key) => [key, `${key}.other`, `${key}_other`].some((path) => catalog.has(path)),
    resolve: (key, count) => {
      const keys = candidates(key, count);
      const message = pick(catalog, keys);
      if (message !== undefined) return message;
      onMissingKey?.(key, locale);
      return pick(fallback, keys) ?? key;
    },
  };
}

const countOf = (params?: TranslationParams): number | undefined =>
  typeof params?.count === "number" ? params.count : undefined;

/** Resolves the raw (plural-selected, not yet interpolated) message for a scoped key. */
export function scopeTemplate(lookup: Lookup, namespace?: string): UntypedTranslate {
  const prefix = namespace ? `${namespace}.` : "";
  return (key, params) => lookup.resolve(prefix + key, countOf(params));
}

export function scopeTranslate(lookup: Lookup, namespace?: string): UntypedTranslate {
  const template = scopeTemplate(lookup, namespace);
  return (key, params) => interpolate(template(key, params), params);
}

export function translatorFor({
  locale,
  messages,
  fallbackMessages,
  onMissingKey,
  namespace,
}: TranslatorOptions<string | undefined>): UntypedTranslate {
  const lookup = createLookup({
    locale,
    catalog: toCatalog(messages),
    fallback: fallbackMessages && toCatalog(fallbackMessages),
    onMissingKey,
  });
  return scopeTranslate(lookup, namespace);
}

// The runtime is untyped; the key -> params map only exists at compile time.
export const createTranslator = translatorFor as unknown as CreateTranslator;
