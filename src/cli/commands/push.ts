import { createClient } from "../client";
import { loadConfig, type GlobalOptions, type ResolvedConfig } from "../load-config";
import { readSources, readTargets } from "../sources";

interface PushOptions extends GlobalOptions {
  prune: boolean;
  namespace: string | undefined;
  dryRun: boolean;
  /** Machine-translate keys still missing in a target locale (server's default provider). */
  translate?: boolean;
}

export async function pushWithConfig(
  config: ResolvedConfig,
  options: Omit<PushOptions, "configPath">,
): Promise<void> {
  const prune = options.prune || config.prune;

  // Read and validate everything first, so a broken file doesn't leave a half-finished push.
  const sources = await readSources(config, options.cwd, options.namespace);
  const empty = sources.find((s) => s.keys === 0);
  // With prune, the empty file would delete every key of its namespace.
  if (prune && empty) throw new Error(`Refusing to prune: ${empty.file} has no keys.`);
  const targets = await readTargets(config, options.cwd, sources);

  if (options.dryRun) {
    for (const { namespace, file, keys } of sources) {
      console.log(`${namespace}: ${keys} keys from ${file}`);
    }
    for (const { locale, namespace, file, keys } of targets) {
      console.log(`${locale}/${namespace}: ${keys} keys from ${file}`);
    }
    const flags = [prune && "prune", options.translate && "translate"].filter(Boolean);
    console.log(`Dry run: nothing pushed${flags.length ? ` (${flags.join(", ")} enabled)` : ""}.`);
    return;
  }

  const client = createClient(config);
  for (const { namespace, body } of sources) {
    const { added, updated, unchanged, pruned } = await client.push(namespace, prune, body);
    console.log(`${namespace}: +${added} ~${updated} =${unchanged} -${pruned}`);
  }
  // After the sources, so new keys exist. Existing translations on the server are kept.
  for (const { locale, namespace, body } of targets) {
    const { added, unchanged } = await client.push(namespace, false, body, { locale });
    console.log(`${locale}/${namespace}: +${added} =${unchanged}`);
  }
  // Last, so local target files win over machine output. Re-pushing the source is a no-op sync.
  if (options.translate) {
    for (const { namespace, body } of sources) {
      const { translated: t } = await client.push(namespace, false, body, { translate: true });
      if (!t) throw new Error("The server does not support --translate (Keytra 1.1 or newer).");
      const limited = t.limited ? " (limit reached, run again for the rest)" : "";
      console.log(`${namespace}: machine-translated ${t.translated}, failed ${t.failed}${limited}`);
      if (t.error) throw new Error(`Machine translation failed: ${t.error}`);
    }
  }
}

export async function push(options: PushOptions): Promise<void> {
  return pushWithConfig(await loadConfig(options), options);
}
