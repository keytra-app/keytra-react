export type DateInput = Date | number | string;

export interface Formatter {
  number: (value: number, options?: Intl.NumberFormatOptions) => string;
  currency: (value: number, currency: string, options?: Intl.NumberFormatOptions) => string;
  date: (value: DateInput, options?: Intl.DateTimeFormatOptions) => string;
  /** Picks the unit (second ... year) from the distance to `now`: "in 3 days", "yesterday". */
  relativeTime: (value: DateInput, now?: Date | number) => string;
}

/** One `Intl` instance per distinct options object; they are expensive to construct. */
function cached<O, T>(create: (options: O | undefined) => T): (options?: O) => T {
  const cache = new Map<string, T>();
  return (options) => {
    const key = JSON.stringify(options ?? {});
    let instance = cache.get(key);
    if (instance === undefined) cache.set(key, (instance = create(options)));
    return instance;
  };
}

const toTime = (value: DateInput): number =>
  value instanceof Date ? value.getTime() : new Date(value).getTime();

const UNITS: ReadonlyArray<readonly [Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 31_557_600],
  ["month", 2_629_800],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
];

function relativeUnit(seconds: number): [Intl.RelativeTimeFormatUnit, number] {
  const [unit, size] = UNITS.find(([, size]) => Math.abs(seconds) >= size) ?? ["second", 1];
  return [unit, Math.round(seconds / size)];
}

export function createFormatter(locale: string): Formatter {
  const numberFormat = cached<Intl.NumberFormatOptions, Intl.NumberFormat>(
    (options) => new Intl.NumberFormat(locale, options),
  );
  const dateFormat = cached<Intl.DateTimeFormatOptions, Intl.DateTimeFormat>(
    (options) => new Intl.DateTimeFormat(locale, options),
  );
  const relativeFormat = cached<Intl.RelativeTimeFormatOptions, Intl.RelativeTimeFormat>(
    (options) => new Intl.RelativeTimeFormat(locale, options),
  );
  return {
    number: (value, options) => numberFormat(options).format(value),
    currency: (value, currency, options) =>
      numberFormat({ ...options, style: "currency", currency }).format(value),
    date: (value, options) => dateFormat(options).format(toTime(value)),
    relativeTime: (value, now = Date.now()) => {
      const [unit, amount] = relativeUnit((toTime(value) - toTime(now)) / 1000);
      return relativeFormat({ numeric: "auto" }).format(amount, unit);
    },
  };
}

const RTL_LANGUAGES = new Set(["ar", "he", "iw", "fa", "ur", "ps", "sd", "yi", "dv", "ckb"]);

export function getLocaleDirection(locale: string): "ltr" | "rtl" {
  const [language = ""] = locale.toLowerCase().split(/[-_]/, 1);
  return RTL_LANGUAGES.has(language) ? "rtl" : "ltr";
}

/** `"de"` -> `"Deutsch"`; unknown or invalid codes fall back to `"XX"`. */
export function getLocaleDisplayName(locale: string, displayLocale = locale): string {
  try {
    const names = new Intl.DisplayNames([displayLocale], { type: "language", fallback: "none" });
    return names.of(locale) ?? locale.toUpperCase();
  } catch {
    return locale.toUpperCase();
  }
}
