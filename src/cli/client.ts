import type { ResolvedConfig } from "./load-config";

const TIMEOUT_MS = 30_000;
// Machine translation during push can take minutes (up to 500 keys per request on the server).
const TRANSLATE_TIMEOUT_MS = 10 * 60_000;
const EXCERPT_LENGTH = 500;

export const redact = (text: string, apiKey?: string): string =>
  (apiKey ? text.replaceAll(apiKey, "***") : text).replace(/ktr_[0-9a-z]+/gi, "ktr_***");

export class KeytraApiError extends Error {
  override readonly name = "KeytraApiError";

  constructor(
    reason: string,
    readonly endpoint: string,
    /** Undefined when no response arrived (network error, timeout). */
    readonly status?: number,
    readonly details?: string,
  ) {
    super(`Keytra API request to ${endpoint} failed: ${reason}`);
  }
}

export interface PushStats {
  added: number;
  updated: number;
  unchanged: number;
  pruned: number;
  /** Only with `translate`: machine translations of missing keys. */
  translated?: { translated: number; failed: number; limited: boolean; error?: string };
}

export interface LocaleStatus {
  code: string;
  translated: number;
  outdated: number;
  missing: number;
  percentage: number;
}

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const hasNumbers = (value: JsonObject, keys: string[]) =>
  keys.every((key) => typeof value[key] === "number");

const isPushStats = (value: unknown): value is PushStats =>
  isObject(value) && hasNumbers(value, ["added", "updated", "unchanged", "pruned"]);

const isStatus = (value: unknown): value is { locales: LocaleStatus[] } =>
  isObject(value) &&
  Array.isArray(value.locales) &&
  value.locales.every(
    (locale) =>
      isObject(locale) &&
      typeof locale.code === "string" &&
      hasNumbers(locale, ["translated", "outdated", "missing", "percentage"]),
  );

function networkReason(error: unknown, timeoutMs: number): string {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "TimeoutError") return `timed out after ${timeoutMs} ms`;
  // fetch() only says "fetch failed"; the useful part (ECONNREFUSED, ...) is in the cause.
  return (error.cause instanceof Error && error.cause.message) || error.message;
}

interface RequestContext {
  base: string;
  apiKey: string;
  timeoutMs: number;
}

async function request<T>(
  { base, apiKey, timeoutMs }: RequestContext,
  path: string,
  isValid: (value: unknown) => value is T,
  body?: string,
): Promise<T> {
  const endpoint = `${base}/${path}`;
  let response: Response;
  let text: string;
  try {
    response = await fetch(endpoint, {
      method: body === undefined ? "GET" : "POST",
      body: body ?? null,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      // Following a redirect can turn a POST into a GET or drop the Authorization header.
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    text = await response.text();
  } catch (error) {
    throw new KeytraApiError(redact(networkReason(error, timeoutMs), apiKey), endpoint);
  }

  const details = redact(text, apiKey).slice(0, EXCERPT_LENGTH);
  const fail = (reason: string) => new KeytraApiError(reason, endpoint, response.status, details);
  if (response.status >= 300 && response.status < 400) {
    throw fail(`HTTP ${response.status} redirect. Set "url" to the final address.`);
  }
  if (!response.ok) throw fail(`HTTP ${response.status} ${details}`);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw fail(`invalid JSON response: ${details}`);
  }
  if (!isValid(data)) throw fail(`unexpected response: ${details}`);
  return data;
}

export function createClient(
  config: Pick<ResolvedConfig, "url" | "project" | "apiKey">,
  timeoutMs = TIMEOUT_MS,
) {
  const { apiKey } = config;
  if (!apiKey) {
    throw new Error('Missing API key. Set KEYTRA_API_KEY (e.g. in .env.local) or "apiKey".');
  }
  const base = `${config.url.replace(/\/+$/, "")}/api/v1/projects/${encodeURIComponent(config.project)}`;
  const context: RequestContext = { base, apiKey, timeoutMs };

  return {
    /** With `locale`, a target language file: the server only fills missing translations. */
    push: (
      namespace: string,
      prune: boolean,
      body: string,
      { locale, translate = false }: { locale?: string; translate?: boolean } = {},
    ) =>
      request(
        translate ? { ...context, timeoutMs: Math.max(timeoutMs, TRANSLATE_TIMEOUT_MS) } : context,
        `push?${new URLSearchParams({
          namespace,
          prune: String(prune),
          ...(locale && { locale }),
          ...(translate && { translate: "missing" }),
        })}`,
        isPushStats,
        body,
      ),
    pull: (locale: string, query: { namespace?: string; format?: string; fallback?: string }) =>
      request(
        context,
        `pull/${encodeURIComponent(locale)}?${new URLSearchParams(query)}`,
        isObject,
      ),
    /**
     * Every namespace in one request (`namespace=*`), as `{ [namespace]: messages }`.
     * Servers before 1.1 don't know "*" and answer `{}`; callers then fall back to `pull`.
     */
    pullAll: (locale: string, query: { format?: string; fallback?: string }) =>
      request(
        context,
        `pull/${encodeURIComponent(locale)}?${new URLSearchParams({ ...query, namespace: "*" })}`,
        isObject,
      ),
    status: () => request(context, "status", isStatus),
  };
}
