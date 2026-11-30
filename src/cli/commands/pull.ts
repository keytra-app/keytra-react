import { resolve } from "node:path";
import { createClient } from "../client";
import { writeIfChanged } from "../files";
import { loadConfig, type GlobalOptions, type ResolvedConfig } from "../load-config";
import { writeIndex } from "../codegen";
import { renderTypes } from "../typegen";

interface PullOptions extends GlobalOptions {
  locales: string | undefined;
  types: boolean;
}

type Client = ReturnType<typeof createClient>;

interface Target {
  locale: string;
  namespace: string;
  path: string;
}

async function resolveLocales(
  client: Client,
  config: ResolvedConfig,
  flag: string | undefined,
): Promise<string[]> {
  if (flag !== undefined) {
    const locales = flag
      .split(",")
      .map((l) => l.trim())
      .filter(Boolean);
    if (!locales.length) throw new Error("--locales needs at least one locale code.");
    return locales;
  }
  if (config.locales.length) return config.locales;
  return (await client.status()).locales.map((locale) => locale.code);
}

/** Locales (partly from the server) and namespaces become path segments. */
function assertSafeSegment(kind: string, value: string): void {
  if (/[/\\\0]/.test(value) || value === "." || value === "..") {
    throw new Error(`Unsafe ${kind} "${value}": it can't be used in a file path.`);
  }
}

function planTargets(config: ResolvedConfig, locales: string[]): Target[] {
  const template = config.paths.output;
  if (/[*?]/.test(template) || !template.includes("{locale}")) {
    // Without {locale}, translations would overwrite the source file.
    throw new Error(`paths.output needs {locale} and no wildcards, got "${template}".`);
  }
  const targets = new Map<string, Target>();
  for (const locale of new Set(locales)) {
    assertSafeSegment("locale", locale);
    for (const namespace of new Set(config.namespaces)) {
      assertSafeSegment("namespace", namespace);
      const path = resolve(
        config.root,
        template.replaceAll("{locale}", () => locale).replaceAll("{namespace}", () => namespace),
      );
      if (targets.has(path)) {
        throw new Error(`paths.output "${template}" needs {namespace} for several namespaces.`);
      }
      targets.set(path, { locale, namespace, path });
    }
  }
  return [...targets.values()];
}

/** With several namespaces, keys are prefixed like in `messages={{ auth, common }}`. */
async function sourceMessages(client: Client, config: ResolvedConfig) {
  const messages: Record<string, string> = {};
  const namespaces = [...new Set(config.namespaces)];
  for (const namespace of namespaces) {
    const data = await client.pull(config.sourceLocale, {
      namespace,
      format: "flat",
      fallback: "source",
    });
    const prefix = namespaces.length > 1 ? `${namespace}.` : "";
    for (const [key, value] of Object.entries(data)) {
      if (typeof value === "string") messages[prefix + key] = value;
    }
  }
  return messages;
}

/** `quiet` logs only files that changed (for `keytra watch --poll`). */
export async function pullWithConfig(
  config: ResolvedConfig,
  options: Omit<PullOptions, "configPath">,
  quiet = false,
): Promise<void> {
  const client = createClient(config);
  const targets = planTargets(config, await resolveLocales(client, config, options.locales));
  if (!targets.length) console.warn("The project has no target locales. No translations pulled.");

  // Download everything before writing, so a failed request leaves the project untouched.
  const { format, fallback, indent } = config;
  // One request per locale; per namespace only against servers without `namespace=*`.
  const byLocale = new Map<string, Record<string, unknown>>();
  const download = async (locale: string, namespace: string) => {
    if (!byLocale.has(locale))
      byLocale.set(locale, await client.pullAll(locale, { format, fallback }));
    const all = byLocale.get(locale)!;
    if (Object.keys(all).length) return (all[namespace] ?? {}) as Record<string, unknown>;
    return client.pull(locale, { namespace, format, fallback });
  };
  const files: { path: string; content: string }[] = [];
  for (const { locale, namespace, path } of targets) {
    const data = await download(locale, namespace);
    if (!Object.keys(data).length) {
      // An empty answer usually means a mistyped namespace; keep what is on disk.
      console.warn(`skipped   ${locale}/${namespace}: the server returned no keys.`);
      continue;
    }
    files.push({ path, content: `${JSON.stringify(data, null, indent)}\n` });
  }
  // Key types go to `types` if set, else into the generated index.
  const wantsTypes = options.types && (config.types || config.generate);
  const messages = wantsTypes ? await sourceMessages(client, config) : null;
  if (messages && config.types) {
    files.push({ path: resolve(config.root, config.types), content: renderTypes(messages) });
  }

  for (const { path, content } of files) await writeIfChanged(options.cwd, path, content, quiet);
  // After the JSON files, since the index imports what is on disk. Without types it would lose them.
  if (options.types) await writeIndex(config, options.cwd, messages, quiet);
}

export async function pull(options: PullOptions): Promise<void> {
  return pullWithConfig(await loadConfig(options), options);
}
