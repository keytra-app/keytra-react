import { readFile, stat } from "node:fs/promises";
import { basename, relative, resolve } from "node:path";
import { isMissing } from "./files";
import { matchFiles, type Match } from "./glob";
import type { ResolvedConfig } from "./load-config";

export interface Source {
  namespace: string;
  /** Relative to the cwd, for messages. */
  file: string;
  path: string;
  body: string;
  data: Record<string, unknown>;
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

export async function findSources(
  config: ResolvedConfig,
  only?: string,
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

export async function readSource(
  cwd: string,
  { file, namespace }: { file: string; namespace: string },
): Promise<Source> {
  const name = relative(cwd, file);
  const body = (await readFile(file, "utf8")).replace(/^﻿/, "");
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch (error) {
    throw new Error(`${name} is not valid JSON: ${(error as Error).message}`);
  }
  const keys = countKeys(data, "", name);
  return { namespace, file: name, path: file, body, data: data as Source["data"], keys };
}

/** Every source file, validated; two files for one namespace are an error. */
export async function readSources(
  config: ResolvedConfig,
  cwd: string,
  only?: string,
): Promise<Source[]> {
  const sources: Source[] = [];
  for (const found of await findSources(config, only)) {
    const source = await readSource(cwd, found);
    const other = sources.find((s) => s.namespace === source.namespace);
    if (other) {
      throw new Error(
        `${other.file} and ${source.file} both map to namespace "${source.namespace}".`,
      );
    }
    sources.push(source);
  }
  return sources;
}

export interface Target extends Source {
  locale: string;
}

/**
 * Translation files next to the sources: `paths.output` for every locale except the source one
 * (only `config.locales`, if set). Namespaces without a pushed source are left out.
 */
export async function readTargets(
  config: ResolvedConfig,
  cwd: string,
  sources: Source[],
): Promise<Target[]> {
  let pattern = config.paths.output;
  if (!pattern.includes("{locale}")) return [];
  if (!/\.json$/i.test(pattern)) pattern = `${pattern}/*.json`;
  const pushed = new Set(sources.map((s) => s.namespace));
  const [single] = sources.length === 1 ? sources : [];
  const targets: Target[] = [];
  for (const { file, namespace: matched, locale } of await matchFiles(config.root, pattern)) {
    if (!locale || locale === config.sourceLocale) continue;
    if (config.locales.length && !config.locales.includes(locale)) continue;
    const namespace = matched ?? single?.namespace ?? stem(file);
    if (!pushed.has(namespace)) continue;
    targets.push({ ...(await readSource(cwd, { file, namespace })), locale });
  }
  return targets;
}

export function flatten(node: Record<string, unknown>, prefix = ""): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(node)) {
    const path = prefix + key;
    if (typeof value === "string") result[path] = value;
    else Object.assign(result, flatten(value as Record<string, unknown>, `${path}.`));
  }
  return result;
}

/** Same layout as `keytra pull` types and `messages={{ auth, common }}`: prefixed only with several namespaces. */
export const isPrefixed = (config: ResolvedConfig, sources: Source[]): boolean =>
  config.namespaces.length > 1 || new Set(sources.map((s) => s.namespace)).size > 1;

/** Flat key -> source text of every source file. */
export function sourceMessages(config: ResolvedConfig, sources: Source[]): Record<string, string> {
  const prefixed = isPrefixed(config, sources);
  return Object.assign(
    {},
    ...sources.map((s) => flatten(s.data, prefixed ? `${s.namespace}.` : "")),
  );
}
