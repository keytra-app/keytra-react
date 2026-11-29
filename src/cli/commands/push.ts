import { createClient } from "../client";
import { loadConfig, type GlobalOptions, type ResolvedConfig } from "../load-config";
import { readSources } from "../sources";

interface PushOptions extends GlobalOptions {
  prune: boolean;
  namespace: string | undefined;
  dryRun: boolean;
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

  if (options.dryRun) {
    for (const { namespace, file, keys } of sources) {
      console.log(`${namespace}: ${keys} keys from ${file}`);
    }
    console.log(`Dry run: nothing pushed${prune ? " (prune enabled)" : ""}.`);
    return;
  }

  const client = createClient(config);
  for (const { namespace, body } of sources) {
    const { added, updated, unchanged, pruned } = await client.push(namespace, prune, body);
    console.log(`${namespace}: +${added} ~${updated} =${unchanged} -${pruned}`);
  }
}

export async function push(options: PushOptions): Promise<void> {
  return pushWithConfig(await loadConfig(options), options);
}
