import { interpolate } from "./translator";
import type { TranslationParams } from "./types";

export type RichNode = string | RichElement;

export interface RichElement {
  tag: string;
  /** `null` for self-closing tags like `<br/>`. */
  children: RichNode[] | null;
}

export type RenderTag<C, T> = (component: C, children: Array<string | T> | null, key: string) => T;

// Only bare tags (`<b>`, `</b>`, `<br/>`): anything with attributes stays plain text.
const TAG_RE = /<(\/?)([A-Za-z][\w-]*)\s*(\/?)>/g;

interface OpenTag {
  tag: string;
  raw: string;
  children: RichNode[];
}

/** Parses tags into a tree; stray closing tags and unclosed tags stay plain text. */
export function parseRich(input: string): RichNode[] {
  const root: RichNode[] = [];
  const stack: OpenTag[] = [];
  const current = (): RichNode[] => stack.at(-1)?.children ?? root;
  let last = 0;
  for (const match of input.matchAll(TAG_RE)) {
    const [raw, closing, tag = "", selfClosing] = match;
    if (match.index > last) current().push(input.slice(last, match.index));
    last = match.index + raw.length;
    const open = stack.at(-1);
    if (selfClosing && !closing) current().push({ tag, children: null });
    else if (!closing) stack.push({ tag, raw, children: [] });
    else if (open?.tag === tag) {
      stack.pop();
      current().push({ tag, children: open.children });
    } else current().push(raw);
  }
  if (last < input.length) current().push(input.slice(last));
  for (let open = stack.pop(); open; open = stack.pop()) current().push(open.raw, ...open.children);
  return root;
}

/**
 * Renders a parsed tree. Params are interpolated per text node, after parsing, so a param
 * value can never become a tag. Tags without an own entry in `components` render as text.
 */
export function renderRich<C, T>(
  nodes: readonly RichNode[],
  components: Readonly<Record<string, C>>,
  render: RenderTag<C, T>,
  params?: TranslationParams,
  keyPrefix = "",
): Array<string | T> {
  return nodes.flatMap((node, index): Array<string | T> => {
    if (typeof node === "string") return [interpolate(node, params)];
    const key = keyPrefix + index;
    const children =
      node.children && renderRich(node.children, components, render, params, `${key}.`);
    if (!Object.hasOwn(components, node.tag)) {
      return children ? [`<${node.tag}>`, ...children, `</${node.tag}>`] : [`<${node.tag}/>`];
    }
    return [render(components[node.tag] as C, children, key)];
  });
}
