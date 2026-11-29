import type { PluralCategory } from "./types";

/**
 * Message keys to try for `count`, most specific first: `zero` (only for 0), the locale's
 * category, then `other`. Each in object form (`items.one`) and suffix form (`items_one`).
 */
export function pluralKeys(key: string, count: number, rules: Intl.PluralRules): string[] {
  const categories = new Set<PluralCategory>(count === 0 ? ["zero"] : []);
  categories.add(rules.select(count)).add("other");
  return [...categories].flatMap((category) => [`${key}.${category}`, `${key}_${category}`]);
}
