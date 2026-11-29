export { getLocaleDirection, getLocaleDisplayName } from "../core/formatter";

export interface AcceptLanguageEntry {
  locale: string;
  q: number;
}

export interface ResolveLocaleOptions<L extends string = string> {
  acceptLanguage?: string | null | undefined;
  /** Explicit choice (cookie, URL segment, user setting); wins if it is in `locales`. */
  preferredLocale?: string | null | undefined;
  locales: readonly L[];
  defaultLocale: NoInfer<L>;
}

const TAG_RE = /^(\*|[a-z]{1,8}(-[a-z0-9]{1,8})*)$/i;
const Q_RE = /^q\s*=\s*(0(\.\d{0,3})?|1(\.0{0,3})?)$/i;

/** Highest quality first (ties keep header order); malformed tokens are dropped. */
export function parseAcceptLanguage(header: string | null | undefined): AcceptLanguageEntry[] {
  const entries: AcceptLanguageEntry[] = [];
  for (const token of header?.split(",") ?? []) {
    const [locale = "", weight, ...rest] = token.split(";").map((part) => part.trim());
    const q = weight === undefined ? 1 : Number(Q_RE.exec(weight)?.[1] ?? NaN);
    if (TAG_RE.test(locale) && !Number.isNaN(q) && !rest.length) entries.push({ locale, q });
  }
  return entries.sort((a, b) => b.q - a.q);
}

const normalize = (locale: string): string => locale.toLowerCase().replaceAll("_", "-");

/** Case-insensitive match that drops subtags from the right: `zh-Hant-TW`, `zh-Hant`, `zh`. */
function match<L extends string>(tag: string, locales: readonly L[]): L | undefined {
  const parts = normalize(tag).split("-");
  for (; parts.length; parts.pop()) {
    const candidate = parts.join("-");
    const found = locales.find((locale) => normalize(locale) === candidate);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** `preferredLocale`, then `Accept-Language` (exact, then language prefix), then `defaultLocale`. */
export function resolveLocale<L extends string>({
  acceptLanguage,
  preferredLocale,
  locales,
  defaultLocale,
}: ResolveLocaleOptions<L>): L {
  const preferred =
    preferredLocale && locales.find((locale) => normalize(locale) === normalize(preferredLocale));
  if (preferred) return preferred;
  for (const { locale, q } of parseAcceptLanguage(acceptLanguage)) {
    const found = q > 0 ? match(locale, locales) : undefined;
    if (found !== undefined) return found;
  }
  return defaultLocale;
}
