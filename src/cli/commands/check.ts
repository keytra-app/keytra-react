import { resolve } from "node:path";
import { writeIfChanged } from "../files";
import { loadConfig, type GlobalOptions, type ResolvedConfig } from "../load-config";
import { scanDirectory, type DynamicUsage } from "../scanner";
import { flatten, isPrefixed, readSources, type Source } from "../sources";
import { pluralBase } from "../typegen";

interface Location {
  file: string;
  line: number;
}

export interface Report {
  files: number;
  missing: { key: string; locations: Location[] }[];
  unused: { key: string; file: string }[];
  dynamic: DynamicUsage[];
}

async function analyze(config: ResolvedConfig, cwd: string) {
  const sources = await readSources(config, cwd);
  const prefixed = isPrefixed(config, sources);
  // Flat source key -> file it lives in.
  const owners = new Map<string, string>();
  for (const source of sources) {
    for (const key of Object.keys(flatten(source.data, prefixed ? `${source.namespace}.` : ""))) {
      owners.set(key, source.file);
    }
  }
  const scan = await scanDirectory(resolve(config.root, config.paths.src), cwd);

  const used = new Map<string, Location[]>();
  for (const { key, file, line } of scan.keys) {
    used.set(key, [...(used.get(key) ?? []), { file, line }]);
  }
  // Same rule as the runtime lookup: `items` is found as `items`, `items.other` or `items_other`.
  const exists = (key: string) => [key, `${key}.other`, `${key}_other`].some((k) => owners.has(k));
  const missing = [...used]
    .filter(([key]) => !exists(key))
    .map(([key, locations]) => ({ key, locations }))
    .sort((a, b) => (a.key < b.key ? -1 : 1));

  const baseOf = pluralBase(owners.keys());
  const unused = new Map<string, string>();
  for (const [key, file] of owners) {
    const base = baseOf(key);
    const reached = used.has(key) || used.has(base);
    // A dynamic key like t(`errors.${code}`) may use anything below its static prefix.
    const maybe = scan.dynamic.some((d) => d.prefix && key.startsWith(d.prefix));
    if (!reached && !maybe) unused.set(base, file);
  }
  const report: Report = {
    files: scan.files,
    missing,
    unused: [...unused]
      .map(([key, file]) => ({ key, file }))
      .sort((a, b) => (a.key < b.key ? -1 : 1)),
    dynamic: scan.dynamic,
  };
  return { report, sources, prefixed };
}

function print(report: Report, config: ResolvedConfig): void {
  const { missing, unused, dynamic } = report;
  if (missing.length) {
    console.log(`Missing keys (used in code, not in the ${config.sourceLocale} source files):`);
    for (const { key, locations } of missing) {
      console.log(`  ${key}`);
      for (const { file, line } of locations) console.log(`    ${file}:${line}`);
    }
  }
  if (unused.length) {
    console.log("Unused keys (in the source files, not found in code):");
    for (const { key, file } of unused) console.log(`  ${key}  ${file}`);
  }
  if (dynamic.length) {
    console.log("Dynamic keys (not checked):");
    for (const { file, line, code } of dynamic) console.log(`  ${file}:${line}  ${code}`);
  }
  console.log(
    `${report.files} files scanned: ${missing.length} missing, ${unused.length} unused, ${dynamic.length} dynamic.`,
  );
}

type Tree = Record<string, unknown>;

function sortDeep(node: Tree): Tree {
  return Object.fromEntries(
    Object.keys(node)
      .sort()
      .map((key) => {
        const value = node[key];
        return [key, typeof value === "string" ? value : sortDeep(value as Tree)];
      }),
  );
}

/** Adds `key` without touching existing values; false if a string sits where an object must go. */
function insert(data: Tree, key: string, value: string): boolean {
  const topLevel = Object.entries(data);
  // A flat file ({"a.b": "..."}) gets flat keys; everything else nested ones.
  const flat =
    topLevel.some(([k]) => k.includes(".")) && topLevel.every(([, v]) => typeof v === "string");
  if (flat) {
    if (data[key] !== undefined) return false;
    data[key] = value;
    return true;
  }
  const segments = key.split(".");
  const last = segments.pop()!;
  let node = data;
  for (const segment of segments) {
    node[segment] ??= {};
    if (typeof node[segment] !== "object") return false;
    node = node[segment] as Tree;
  }
  if (node[last] !== undefined) return false;
  node[last] = value;
  return true;
}

interface CheckOptions extends GlobalOptions {
  failOnMissing: boolean;
  failOnUnused: boolean;
  json: boolean;
  /** Adds keys used in code but missing in the source files. */
  fix: boolean;
  /** With `fix`: the key itself as value instead of "". */
  defaultValue: boolean;
}

/** Adds missing keys to the source files; returns the keys that could not be added. */
async function addMissing(
  config: ResolvedConfig,
  cwd: string,
  { report, sources, prefixed }: Awaited<ReturnType<typeof analyze>>,
  defaultValue: boolean,
): Promise<string[]> {
  const changed = new Set<Source>();
  const skipped: string[] = [];
  for (const { key } of report.missing) {
    const [head = "", ...rest] = key.split(".");
    const source = prefixed ? sources.find((s) => s.namespace === head) : sources[0];
    const path = prefixed ? rest.join(".") : key;
    if (!source || !path) {
      console.warn(`skipped   ${key}: no source file for namespace "${head}".`);
      skipped.push(key);
      continue;
    }
    if (!insert(source.data, path, defaultValue ? key : "")) {
      console.warn(`skipped   ${key}: conflicts with an existing key in ${source.file}.`);
      skipped.push(key);
      continue;
    }
    console.log(`added     ${key} -> ${source.file}`);
    changed.add(source);
  }
  for (const source of changed) {
    const content = `${JSON.stringify(sortDeep(source.data), null, config.indent)}\n`;
    await writeIfChanged(cwd, source.path, content);
  }
  return skipped;
}

export async function check(options: CheckOptions): Promise<void> {
  const config = await loadConfig(options);
  const analysis = await analyze(config, options.cwd);
  const { report } = analysis;
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else print(report, config);

  // After --fix only keys that could not be added still count as missing.
  const missing = options.fix
    ? (await addMissing(config, options.cwd, analysis, options.defaultValue)).length
    : report.missing.length;
  const failures = [
    options.failOnMissing && missing && `${missing} missing`,
    options.failOnUnused && report.unused.length && `${report.unused.length} unused`,
  ].filter(Boolean);
  if (failures.length) throw new Error(`Key check failed: ${failures.join(", ")}.`);
}
