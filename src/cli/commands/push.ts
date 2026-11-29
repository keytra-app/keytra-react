import { readFile, stat } from "node:fs/promises";
import { basename, relative, resolve } from "node:path";
import { createClient } from "../client";
import { isMissing } from "../files";
import { matchFiles, type Match } from "../glob";
import { loadConfig, type GlobalOptions, type ResolvedConfig } from "../load-config";

interface PushOptions extends GlobalOptions {
  prune: boolean;
  namespace: string | undefined;
  dryRun: boolean;
}

interface Source {
  namespace: string;
  file: string;
  body: string;
  keys: number;
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

const stem = (file: string) => basename(file).replace(/\.json$/i, "");

async function findSources(
  config: ResolvedConfig,
  only: string | undefined,
): Promise<{ file: string; namespace: string }[]> {
  let pattern = config.paths.source.replaceAll("{locale}", () => config.sourceLocale);
  if (await isDirectory(resolve(config.root, pattern))) pattern = `${pattern}/*.json`;
  const matches: Match[] = await matchFiles(config.root, pattern);
  if (!matches.length) throw new Error(`No files match paths.source "${pattern}".`);

  const [first] = matches;
  // A single plain file has no namespace in its name: --namespace or the configured one decides.
  if (matches.length === 1 && first && first.namespace === undefined) {
    const configured = config.namespaces.length === 1 ? config.namespaces[0] : undefined;
    return [{ file: first.file, namespace: only ?? configured ?? stem(first.file) }];
  }
  const named = matches.map(({ file, namespace }) => ({
    file,
    namespace: namespace ?? stem(file),
  }));
  const selected = only === undefined ? named : named.filter((s) => s.namespace === only);
  if (!selected.length) throw new Error(`No source file for namespace "${only}".`);
  return selected;
}

/** Counts leaf strings; anything else would be rejected by the server. */
function countKeys(node: unknown, path: string, file: string): number {
  if (typeof node === "string" && path) return 1;
  if (typeof node !== "object" || node === null || Array.isArray(node)) {
    throw new Error(
      path
        ? `${file}: value of "${path}" must be a string or object.`
        : `${file} must contain a JSON object.`,
    );
  }
  return Object.entries(node).reduce(
    (sum, [key, value]) => sum + countKeys(value, path ? `${path}.${key}` : key, file),
    0,
  );
}

async function readSource(
  cwd: string,
  { file, namespace }: { file: string; namespace: string },
): Promise<Source> {
  const name = relative(cwd, file);
  const body = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch (error) {
    throw new Error(`${name} is not valid JSON: ${(error as Error).message}`);
  }
  return { namespace, file: name, body, keys: countKeys(data, "", name) };
}

export async function push(options: PushOptions): Promise<void> {
  const config = await loadConfig(options);
  const prune = options.prune || config.prune;

  // Read and validate everything first, so a broken file doesn't leave a half-finished push.
  const sources: Source[] = [];
  for (const found of await findSources(config, options.namespace)) {
    const source = await readSource(options.cwd, found);
    const other = sources.find((s) => s.namespace === source.namespace);
    // With prune, the second file would delete the keys of the first.
    if (other) {
      throw new Error(
        `${other.file} and ${source.file} both map to namespace "${source.namespace}".`,
      );
    }
    if (prune && source.keys === 0) {
      throw new Error(`Refusing to prune: ${source.file} has no keys.`);
    }
    sources.push(source);
  }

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
