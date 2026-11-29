export const DEFAULT_STORAGE_KEY = "keytra_locale";

const CHANGE_EVENT = "keytra:locale-change";

interface ChangeDetail {
  key: string;
  locale: string | null;
}

/** `null` on the server and when storage is blocked (private mode, sandboxed iframes). */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function notify(key: string, locale: string | null): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<ChangeDetail>(CHANGE_EVENT, { detail: { key, locale } }));
}

export function getUserLocale(storageKey = DEFAULT_STORAGE_KEY): string | null {
  try {
    return storage()?.getItem(storageKey) || null;
  } catch {
    return null;
  }
}

/** Persists the locale and switches every `KeytraProvider` using `storageKey` in this tab. */
export function setUserLocale(locale: string, storageKey = DEFAULT_STORAGE_KEY): void {
  try {
    storage()?.setItem(storageKey, locale);
  } catch {
    // Quota or SecurityError: still switch this tab.
  }
  notify(storageKey, locale);
}

export function clearUserLocale(storageKey = DEFAULT_STORAGE_KEY): void {
  try {
    storage()?.removeItem(storageKey);
  } catch {
    // Nothing stored that could be removed.
  }
  notify(storageKey, null);
}

/** Calls `listener` for changes from `setUserLocale` (same tab) and `storage` events (other tabs). */
export function subscribeUserLocale(
  storageKey: string,
  listener: (locale: string | null) => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent): void => {
    // `key === null` means another tab called `localStorage.clear()`.
    if (event.key === storageKey || event.key === null) listener(event.newValue || null);
  };
  const onChange = (event: Event): void => {
    const { detail } = event as CustomEvent<ChangeDetail>;
    if (detail.key === storageKey) listener(detail.locale);
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

const baseLanguage = (locale: string): string => locale.toLowerCase().split(/[-_]/, 1)[0] ?? "";

/** Best supported match for `navigator.languages`: exact (`de-CH`), then by language (`de-CH` -> `de`). */
export function detectBrowserLocale(supportedLocales: readonly string[], fallback: string): string {
  if (typeof navigator === "undefined") return fallback;
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const wanted of preferred) {
    if (!wanted) continue;
    const lower = wanted.toLowerCase().replace("_", "-");
    const base = baseLanguage(lower);
    const match =
      supportedLocales.find((locale) => locale.toLowerCase().replace("_", "-") === lower) ??
      supportedLocales.find((locale) => locale.toLowerCase() === base) ??
      supportedLocales.find((locale) => baseLanguage(locale) === base);
    if (match) return match;
  }
  return fallback;
}
