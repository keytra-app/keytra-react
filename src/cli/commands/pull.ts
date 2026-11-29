import { resolve } from "node:path";
import { createClient } from "../client";
import { writeIfChanged } from "../files";
import { loadConfig, type GlobalOptions, type ResolvedConfig } from "../load-config";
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
async function sourceKeys(client: Client, config: ResolvedConfig): Promise<string[]> {
  const keys: string[] = [];
  const namespaces = [...new Set(config.namespaces)];
  for (const namespace of namespaces) {
    const data = await client.pull(config.sourceLocale, {
      namespace,
      format: "flat",
      fallback: "source",
    });
    const prefix = namespaces.length > 1 ? `${namespace}.` : "";
    keys.push(...Object.keys(data).map((key) => prefix + key));
  }
  return keys;
}

export async function pull(options: PullOptions): Promise<void> {
  const config = await loadConfig(options);
  const client = createClient(config);
  const targets = planTargets(config, await resolveLocales(client, config, options.locales));
  if (!targets.length) console.warn("The project has no target locales. No translations pulled.");

  // Download everything before writing, so a failed request leaves the project untouched.
  const files: { path: string; content: string }[] = [];
  for (const { locale, namespace, path } of targets) {
    const { format, fallback, indent } = config;
    const data = await client.pull(locale, { namespace, format, fallback });
    if (!Object.keys(data).length) {
      // An empty answer usually means a mistyped namespace; keep what is on disk.
      console.warn(`skipped   ${locale}/${namespace}: the server returned no keys.`);
      continue;
    }
    files.push({ path, content: `${JSON.stringify(data, null, indent)}\n` });
  }
  if (options.types && config.types) {
    const content = renderTypes(await sourceKeys(client, config));
    files.push({ path: resolve(config.root, config.types), content });
  }

  for (const { path, content } of files) await writeIfChanged(options.cwd, path, content);
}
