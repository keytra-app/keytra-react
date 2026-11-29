import type {
  CreateTranslator,
  MissingKeyHandler,
  TranslateFn,
  TranslationMessages,
  TranslationParams,
  TranslatorOptions,
} from "./types";

export type Catalog = ReadonlyMap<string, string>;

export interface Lookup {
  locale: string;
  has: (key: string) => boolean;
  resolve: (key: string) => string;
}

interface LookupOptions {
  locale: string;
  catalog: Catalog;
  fallback?: Catalog | undefined;
  onMissingKey?: MissingKeyHandler | undefined;
}

const PLACEHOLDER_RE = /\{\{\s*([\w.-]+)\s*\}\}|\{([\w.-]+)\}/g;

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

export function createLookup({ locale, catalog, fallback, onMissingKey }: LookupOptions): Lookup {
  return {
    locale,
    has: (key) => catalog.has(key),
    resolve: (key) => {
      const message = catalog.get(key);
      if (message !== undefined) return message;
      onMissingKey?.(key, locale);
      return fallback?.get(key) ?? key;
    },
  };
}

export function scopeTranslate(lookup: Lookup, namespace?: string): TranslateFn<string> {
  const prefix = namespace ? `${namespace}.` : "";
  return (key, params) => interpolate(lookup.resolve(prefix + key), params);
}

export function translatorFor({
  locale,
  messages,
  fallbackMessages,
  onMissingKey,
  namespace,
}: TranslatorOptions<string | undefined>): TranslateFn<string> {
  const lookup = createLookup({
    locale,
    catalog: toCatalog(messages),
    fallback: fallbackMessages && toCatalog(fallbackMessages),
    onMissingKey,
  });
  return scopeTranslate(lookup, namespace);
}

export const createTranslator: CreateTranslator = translatorFor;
