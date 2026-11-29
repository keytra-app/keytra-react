import { readdir } from "node:fs/promises";
import { join, parse, resolve, sep } from "node:path";
import { isMissing } from "./files";

export interface Match {
  file: string;
  /** Text matched by `{namespace}`, if the pattern contains it. */
  namespace: string | undefined;
  /** Text matched by `{locale}`, if the pattern contains it. */
  locale: string | undefined;
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const PLACEHOLDER = /\{(namespace|locale)\}|\*|\?/;

function segmentRegex(segment: string): RegExp {
  const named = new Set<string>();
  const source = segment
    .split(/(\{namespace\}|\{locale\}|\*|\?)/)
    .map((part) => {
      if (part === "*") return "[^/]*";
      if (part === "?") return "[^/]";
      const name = /^\{(namespace|locale)\}$/.exec(part)?.[1];
      if (name === undefined) return escape(part);
      if (named.has(name)) return `\\k<${name}>`;
      named.add(name);
      return `(?<${name}>[^/]+)`;
    })
    .join("");
  return new RegExp(`^${source}$`);
}

async function entries(directory: string) {
  try {
    return await readdir(directory, { withFileTypes: true });
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

// shortcut: `*`, `?`, `{namespace}` and `{locale}` only, no `**` or braces; fs.glob once Node 22 is the minimum.
/** Files matching a path pattern, sorted by path. */
export async function matchFiles(root: string, pattern: string): Promise<Match[]> {
  const absolute = resolve(root, pattern);
  const base = parse(absolute).root;
  const segments = absolute.slice(base.length).split(sep).filter(Boolean);
  if (segments.includes("**")) throw new Error(`"**" is not supported in "${pattern}".`);

  let found: Match[] = [{ file: base, namespace: undefined, locale: undefined }];
  for (const [index, segment] of segments.entries()) {
    const isLast = index === segments.length - 1;
    // Literal directories need no listing (and may not be readable).
    if (!isLast && !PLACEHOLDER.test(segment)) {
      found = found.map((match) => ({ ...match, file: join(match.file, segment) }));
      continue;
    }
    const regex = segmentRegex(segment);
    const next: Match[] = [];
    for (const match of found) {
      for (const entry of await entries(match.file)) {
        const result = regex.exec(entry.name);
        const hidden = entry.name.startsWith(".") && !segment.startsWith(".");
        if (!result || hidden || (isLast && entry.isDirectory())) continue;
        const { namespace, locale } = result.groups ?? {};
        if (namespace && match.namespace && namespace !== match.namespace) continue;
        if (locale && match.locale && locale !== match.locale) continue;
        next.push({
          file: join(match.file, entry.name),
          namespace: namespace ?? match.namespace,
          locale: locale ?? match.locale,
        });
      }
    }
    found = next;
  }
  return found.sort((a, b) => a.file.localeCompare(b.file));
}
