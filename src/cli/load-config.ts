import { stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createJiti } from "jiti";
import type { KeytraConfig } from "../config";
import { loadEnv } from "./env";
import { isMissing } from "./files";

export const CONFIG_FILES = ["ts", "mts", "js", "mjs"].map((ext) => `keytra.config.${ext}`);

export interface GlobalOptions {
  cwd: string;
  configPath?: string | undefined;
}

export type ResolvedConfig = Required<Omit<KeytraConfig, "apiKey" | "locales" | "paths">> & {
  apiKey: string | undefined;
  locales: string[];
  paths: { source: string; output: string; src: string };
  /** Directory of the config file; relative paths in the config start here. */
  root: string;
};

export async function fileExists(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

async function findConfig({ cwd, configPath }: GlobalOptions): Promise<string> {
  const candidates = configPath ? [configPath] : CONFIG_FILES;
  for (const candidate of candidates) {
    const path = resolve(cwd, candidate);
    if (await fileExists(path)) return path;
  }
  throw new Error(
    configPath
      ? `Config file not found: ${resolve(cwd, configPath)}`
      : `No ${CONFIG_FILES.join(", ")} found in ${cwd}. Run "keytra init".`,
  );
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

function findProblems(raw: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const check = (ok: boolean, message: string) => void (ok || problems.push(message));
  const optional = (name: string, ok: (value: unknown) => boolean, expected: string) =>
    check(raw[name] === undefined || ok(raw[name]), `"${name}" must be ${expected}`);
  const oneOf =
    (...options: string[]) =>
    (value: unknown) =>
      options.includes(value as string);
  const textList = (value: unknown) => Array.isArray(value) && value.every(isText);
  const paths = isObject(raw.paths) ? raw.paths : {};

  check(
    isText(raw.url) && /^https?:\/\//i.test(raw.url) && URL.canParse(raw.url),
    '"url" is required and must be an http(s) URL',
  );
  check(isText(raw.project), '"project" (project slug) is required');
  check(isText(paths.source), '"paths.source" is required');
  check(paths.output === undefined || isText(paths.output), '"paths.output" must be a string');
  check(paths.src === undefined || isText(paths.src), '"paths.src" must be a string');
  optional("apiKey", (v) => typeof v === "string", "a string");
  optional("sourceLocale", isText, "a non-empty string");
  optional("locales", textList, "an array of locale codes");
  optional("namespaces", (v) => textList(v) && (v as string[]).length > 0, "a non-empty array");
  optional("format", oneOf("nested", "flat"), '"nested" or "flat"');
  optional("fallback", oneOf("source", "empty"), '"source" or "empty"');
  optional(
    "indent",
    (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10,
    "an integer from 0 to 10",
  );
  optional("prune", (v) => typeof v === "boolean", "a boolean");
  optional("types", (v) => v === false || isText(v), "a file path or false");
  optional("generate", (v) => v === false || isText(v), "a file path or false");
  return problems;
}

/** `locales/{locale}/{namespace}.json` -> `locales/index.ts`: the directory before the first placeholder. */
export function defaultIndexPath(output: string): string {
  const fixed: string[] = [];
  for (const part of output.split(/[\\/]/).slice(0, -1)) {
    if (/[{*?]/.test(part)) break;
    fixed.push(part);
  }
  return [...fixed, "index.ts"].join("/");
}

function validate(raw: unknown, root: string): ResolvedConfig {
  if (!isObject(raw)) {
    throw new Error("The config must `export default defineConfig({ ... })` an object.");
  }
  const problems = findProblems(raw);
  if (problems.length) throw new Error(`Invalid config:\n  - ${problems.join("\n  - ")}`);

  const config = raw as unknown as KeytraConfig;
  const output = config.paths.output ?? config.paths.source;
  return {
    url: config.url,
    project: config.project,
    apiKey: (config.apiKey || process.env.KEYTRA_API_KEY)?.trim() || undefined,
    sourceLocale: config.sourceLocale ?? "en",
    locales: config.locales ?? [],
    namespaces: config.namespaces ?? ["default"],
    paths: {
      source: config.paths.source,
      output,
      src: config.paths.src ?? "src",
    },
    format: config.format ?? "nested",
    fallback: config.fallback ?? "source",
    indent: config.indent ?? 2,
    prune: config.prune ?? false,
    types: config.types ?? false,
    generate: config.generate ?? defaultIndexPath(output),
    root,
  };
}

/** Loads `.env*` next to the config first, so the config itself can read those variables. */
export async function loadConfig(options: GlobalOptions): Promise<ResolvedConfig> {
  const file = await findConfig(options);
  const root = dirname(file);
  await loadEnv(root);
  const jiti = createJiti(join(root, "/"), { fsCache: false, moduleCache: false });
  let raw: unknown;
  try {
    raw = await jiti.import(file, { default: true });
  } catch (error) {
    throw new Error(`Could not load ${file}: ${error instanceof Error ? error.message : error}`);
  }
  return validate(raw, root);
}
