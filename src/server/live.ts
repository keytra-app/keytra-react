import { createClient } from "../cli/client";
import type { TranslationMessages } from "../core/types";

const TIMEOUT_MS = 5_000;

export interface FetchKeytraMessagesOptions {
  url: string;
  project: string;
  apiKey: string;
  locale: string;
  namespace?: string;
  /** Wins over `namespace`. With several, each one's messages are nested under its name. */
  namespaces?: readonly string[];
  format?: "nested" | "flat";
  fallback?: "source" | "empty";
  /** @default 5000 */
  timeoutMs?: number;
  /** Passed to `fetch` for the Next.js Data Cache. */
  next?: { revalidate?: number | false; tags?: string[] };
  /** Returned instead of throwing when the request fails. */
  fallbackMessages?: TranslationMessages;
  /** Called when `fallbackMessages` are used. @default console.warn */
  onError?: (error: unknown) => void;
}

const isMessages = (value: object): value is TranslationMessages =>
  Object.values(value).every(
    (entry) =>
      typeof entry === "string" ||
      (typeof entry === "object" && entry !== null && !Array.isArray(entry) && isMessages(entry)),
  );

/** Pulls live translations from a Keytra server. Server only: the API key must stay secret. */
export async function fetchKeytraMessages({
  url,
  project,
  apiKey,
  locale,
  namespace,
  namespaces,
  format,
  fallback,
  timeoutMs = TIMEOUT_MS,
  next,
  fallbackMessages,
  onError = console.warn,
}: FetchKeytraMessagesOptions): Promise<TranslationMessages> {
  try {
    const client = createClient({ url, project, apiKey }, timeoutMs, next && { next });
    const pull = async (name: string | undefined) => {
      const data = await client.pull(locale, {
        ...(name !== undefined && { namespace: name }),
        ...(format && { format }),
        ...(fallback && { fallback }),
      });
      if (!isMessages(data)) throw new Error("Keytra returned non-string translation values.");
      return data;
    };
    const names = namespaces?.length ? [...new Set(namespaces)] : [namespace];
    const results = await Promise.all(names.map(async (name) => [name, await pull(name)] as const));
    // Same key layout as `keytra pull` types: prefixed only with several namespaces.
    return results.length === 1 ? results[0]![1] : Object.fromEntries(results);
  } catch (error) {
    if (!fallbackMessages) throw error;
    onError(error);
    return fallbackMessages;
  }
}
