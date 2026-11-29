import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { isMissing } from "./files";

export interface KeyUsage {
  key: string;
  file: string;
  line: number;
}

export interface DynamicUsage {
  file: string;
  line: number;
  code: string;
  /** Static start of the key (namespace and template head), e.g. `errors.` for `t(\`errors.${code}\`)`. */
  prefix: string;
}

export interface ScanResult {
  keys: KeyUsage[];
  dynamic: DynamicUsage[];
  files: number;
}

const SKIPPED_DIRS = new Set(["node_modules", "dist", ".next"]);
const CODE_FILE = /\.(?:tsx?|jsx?)$/;
// After these characters, `/` starts a regex literal instead of a division.
const REGEX_PRECEDER = /[(,=:[!&|?{};+\-*%<>~^]/;

/**
 * Replaces comments with spaces (newlines kept, so offsets and lines stay valid). Strings,
 * template literals and regex literals are skipped so `"//"` inside them survives.
 */
export function stripComments(code: string): string {
  const out = code.split("");
  const blank = (from: number, to: number) => {
    for (let i = from; i < to; i++) if (out[i] !== "\n") out[i] = " ";
  };
  // Each entry is the brace depth of a `${` inside a template literal.
  const templates: number[] = [];
  let depth = 0;
  let last = ""; // last non-space code character
  let i = 0;
  const skipString = (quote: string) => {
    // shortcut: a quote cannot span lines, so an apostrophe in JSX text only skips its own line.
    for (i++; i < code.length && code[i] !== quote && code[i] !== "\n"; i++) {
      if (code[i] === "\\") i++;
    }
    i++;
  };
  const skipTemplate = () => {
    for (i++; i < code.length; i++) {
      if (code[i] === "\\") i++;
      else if (code[i] === "`") return void i++;
      else if (code[i] === "$" && code[i + 1] === "{") {
        templates.push(depth++);
        return void (i += 2);
      }
    }
  };
  while (i < code.length) {
    const char = code[i]!;
    const next = code[i + 1];
    if (char === "/" && next === "/") {
      const end = code.indexOf("\n", i);
      blank(i, end === -1 ? code.length : end);
      i = end === -1 ? code.length : end;
      continue;
    }
    if (char === "/" && next === "*") {
      const end = code.indexOf("*/", i + 2);
      blank(i, end === -1 ? code.length : end + 2);
      i = end === -1 ? code.length : end + 2;
      continue;
    }
    if (char === '"' || char === "'") skipString(char);
    else if (char === "`") skipTemplate();
    else if (char === "/" && (last === "" || REGEX_PRECEDER.test(last))) {
      let inClass = false;
      for (i++; i < code.length && code[i] !== "\n"; i++) {
        if (code[i] === "\\") i++;
        else if (code[i] === "[") inClass = true;
        else if (code[i] === "]") inClass = false;
        else if (code[i] === "/" && !inClass) break;
      }
      i++;
    } else {
      if (char === "{") depth++;
      else if (char === "}") {
        depth--;
        // Closing a `${ ... }`: continue inside the template literal.
        if (templates.at(-1) === depth) {
          templates.pop();
          skipTemplate();
          last = "`";
          continue;
        }
      }
      i++;
    }
    if (!/\s/.test(char)) last = char;
  }
  return out.join("");
}

/** A string or template literal at `index`: its static text, and whether it has `${}`. */
function literalAt(code: string, index: number): { text: string; dynamic: boolean } | null {
  const match =
    /^(?:"((?:\\.|[^"\\\n])*)"|'((?:\\.|[^'\\\n])*)'|`((?:\\.|[^`\\$]|\$(?!\{))*)(`|\$\{))/.exec(
      code.slice(index, index + 500),
    );
  if (!match) return null;
  const text = (match[1] ?? match[2] ?? match[3] ?? "").replace(/\\(.)/g, "$1");
  return { text, dynamic: match[4] === "${" };
}

/** Index after the comma that ends the call argument starting at `at`, or -1 if it is the last. */
function afterFirstArgument(code: string, at: number): number {
  for (let depth = 0, i = at; i < code.length && i < at + 500; i++) {
    const char = code[i]!;
    if ("([{".includes(char)) depth++;
    else if (")]}".includes(char) && depth-- === 0) return -1;
    else if (char === "," && depth === 0) return i + 1;
  }
  return -1;
}

const join2 = (namespace: string | undefined, key: string) =>
  namespace ? `${namespace}.${key}` : key;

const BINDING_RE =
  /\b(?:const|let|var)\s+([\w$]+)\s*=\s*(?:await\s+)?(?:[\w$]+\.)*(useT|getTranslations)\s*\(/g;

/** Finds `t("key")`, `t.rich("key")`, `<Trans i18nKey="key">` and namespaces from `useT("ns")`. */
export function scanCode(source: string, file: string): Omit<ScanResult, "files"> {
  const code = stripComments(source);
  const lineStarts = [0];
  for (let i = 0; i < code.length; i++) if (code[i] === "\n") lineStarts.push(i + 1);
  const lineAt = (index: number) => {
    let low = 0;
    let high = lineStarts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (lineStarts[mid]! <= index) low = mid;
      else high = mid - 1;
    }
    return low + 1;
  };
  const snippet = (index: number) => {
    const line = lineAt(index);
    return source
      .slice(lineStarts[line - 1], lineStarts[line] ?? source.length)
      .trim()
      .slice(0, 100);
  };

  // shortcut: bindings are per file by name, the nearest one above a call wins (no real scopes).
  const bindings: { name: string; namespace: string | undefined; index: number }[] = [];
  for (const match of code.matchAll(BINDING_RE)) {
    const [whole, name = "", fn] = match;
    let at = match.index + whole.length;
    if (fn === "getTranslations") at = afterFirstArgument(code, at);
    const literal = at === -1 ? null : literalAt(code, code.slice(at).search(/\S/) + at);
    bindings.push({
      name,
      namespace: literal && !literal.dynamic ? literal.text || undefined : undefined,
      index: match.index,
    });
  }
  const namespaceOf = (name: string, index: number) => {
    let namespace: string | undefined;
    for (const b of bindings) if (b.name === name && b.index < index) namespace = b.namespace;
    return namespace;
  };

  const keys: KeyUsage[] = [];
  const dynamic: DynamicUsage[] = [];
  const record = (index: number, namespace: string | undefined, at: number) => {
    const literal = literalAt(code, at);
    if (literal && !literal.dynamic)
      keys.push({ key: join2(namespace, literal.text), file, line: lineAt(index) });
    else {
      const head = literal?.text ?? "";
      const prefix = namespace ? `${namespace}.${head}` : head;
      dynamic.push({ file, line: lineAt(index), code: snippet(index), prefix });
    }
  };

  const names = new Set(["t", ...bindings.map((b) => b.name)]);
  const escaped = [...names].map((n) => n.replace(/\$/g, "\\$"));
  const callRe = new RegExp(`(?<![\\w$.])(${escaped.join("|")})(?:\\.rich)?\\s*\\(\\s*`, "g");
  for (const match of code.matchAll(callRe)) {
    const at = match.index + match[0].length;
    if (code[at] === ")") continue;
    record(match.index, namespaceOf(match[1]!, match.index), at);
  }

  for (const match of code.matchAll(/<Trans\b/g)) {
    // The tag ends at the first `>` outside of `{ ... }` and quotes.
    let end = match.index + match[0].length;
    for (let braces = 0, quote = ""; end < code.length; end++) {
      const char = code[end]!;
      if (quote) {
        if (char === quote) quote = "";
      } else if (char === '"' || char === "'" || char === "`") quote = char;
      else if (char === "{") braces++;
      else if (char === "}") braces--;
      else if (char === ">" && braces === 0) break;
    }
    const tag = code.slice(match.index, end);
    const attr = (name: string) => {
      const found = new RegExp(`\\b${name}\\s*=\\s*\\{?\\s*`).exec(tag);
      return found ? match.index + found.index + found[0].length : -1;
    };
    const keyAt = attr("i18nKey");
    if (keyAt === -1) continue;
    const nsAt = attr("namespace");
    const ns = nsAt === -1 ? undefined : literalAt(code, nsAt);
    record(match.index, ns && !ns.dynamic ? ns.text || undefined : undefined, keyAt);
  }
  return { keys, dynamic };
}

async function codeFiles(directory: string): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name) && !entry.name.startsWith(".")) {
        files.push(...(await codeFiles(path)));
      }
    } else if (CODE_FILE.test(entry.name) && !entry.name.endsWith(".d.ts")) files.push(path);
  }
  return files;
}

/** Scans every `.ts`, `.tsx`, `.js` and `.jsx` file below `directory`; paths relative to `cwd`. */
export async function scanDirectory(directory: string, cwd: string): Promise<ScanResult> {
  let files: string[];
  try {
    files = (await codeFiles(directory)).sort();
  } catch (error) {
    if (isMissing(error))
      throw new Error(`paths.src "${relative(cwd, directory)}" does not exist.`);
    throw error;
  }
  const result: ScanResult = { keys: [], dynamic: [], files: files.length };
  for (const file of files) {
    const found = scanCode(await readFile(file, "utf8"), relative(cwd, file));
    result.keys.push(...found.keys);
    result.dynamic.push(...found.dynamic);
  }
  return result;
}
