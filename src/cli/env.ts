import { join } from "node:path";
import { readOptional } from "./files";

// shortcut: single-line values only, no `${VAR}` expansion; use a real dotenv if projects need it.
export function parseEnv(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][\w.]*)\s*=(.*)$/);
    if (!match) continue;
    const [, key = "", raw = ""] = match;
    const value = raw.trim();
    const quoted = value.match(/^(?:"((?:\\.|[^"\\])*)"|'([^']*)')\s*(?:#.*)?$/);
    if (quoted?.[1] !== undefined) {
      result[key] = quoted[1].replace(/\\(.)/g, (_, c: string) =>
        c === "n" ? "\n" : c === "r" ? "\r" : c,
      );
    } else {
      // A `#` starts a comment only after whitespace, so `a#b` stays intact.
      result[key] = quoted?.[2] ?? raw.replace(/(^|\s)#.*$/, "").trim();
    }
  }
  return result;
}

/** `.env.local` beats `.env`; variables already in `process.env` beat both. */
export async function loadEnv(root: string): Promise<void> {
  const merged: Record<string, string> = {};
  for (const file of [".env", ".env.local"]) {
    Object.assign(merged, parseEnv((await readOptional(join(root, file))) ?? ""));
  }
  for (const [key, value] of Object.entries(merged)) process.env[key] ??= value;
}
