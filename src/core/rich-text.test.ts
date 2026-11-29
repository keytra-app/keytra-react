import { describe, expect, it } from "vitest";
import { parseRich, renderRich, type RenderTag } from "./rich-text";

type Wrap = (inner: string) => string;
const toHtml: RenderTag<Wrap, string> = (wrap, children) => wrap(children?.join("") ?? "");
const render = (input: string, components: Record<string, Wrap>, params = {}) =>
  renderRich(parseRich(input), components, toHtml, params).join("");

describe("parseRich", () => {
  it("parses tags, self-closing tags and nesting", () => {
    expect(parseRich("A <b>bold <i>it</i></b><br/> end")).toEqual([
      "A ",
      { tag: "b", children: ["bold ", { tag: "i", children: ["it"] }] },
      { tag: "br", children: null },
      " end",
    ]);
    expect(parseRich("<br />")).toEqual([{ tag: "br", children: null }]);
  });

  it("keeps stray, mismatched and unclosed tags as text", () => {
    expect(parseRich("a </b> c")).toEqual(["a ", "</b>", " c"]);
    expect(parseRich("<b>open")).toEqual(["<b>", "open"]);
    expect(parseRich("<a><b></a></b>")).toEqual(["<a>", { tag: "b", children: ["</a>"] }]);
  });

  it("does not treat tags with attributes or comparisons as tags", () => {
    expect(parseRich('<a href="x">y</a>')).toEqual(['<a href="x">y', "</a>"]);
    expect(parseRich("1 < 2 > 0")).toEqual(["1 < 2 > 0"]);
  });
});

describe("renderRich", () => {
  const components = { terms: (s: string) => `[T:${s}]`, br: () => "|" };

  it("renders known tags with stable keys and interpolates text", () => {
    expect(
      render("Akzeptiere die <terms>AGB von {name}</terms><br/>", components, { name: "X" }),
    ).toBe("Akzeptiere die [T:AGB von X]|");
    const keys: string[] = [];
    renderRich(parseRich("<terms>a<br/></terms><br/>"), components, (_c, _ch, key) => {
      keys.push(key);
      return "";
    });
    expect(keys).toEqual(["0.1", "0", "1"]);
  });

  it("renders unknown tags as plain text and still renders their content", () => {
    expect(render("<privacy>P <terms>T</terms></privacy> <x/>", components)).toBe(
      "<privacy>P [T:T]</privacy> <x/>",
    );
  });

  it("ignores inherited properties and never turns param values into tags", () => {
    expect(render("<constructor>c</constructor><__proto__>p</__proto__>", components)).toBe(
      "<constructor>c</constructor><__proto__>p</__proto__>",
    );
    expect(render("Hi {name}", components, { name: "<terms>x</terms>" })).toBe(
      "Hi <terms>x</terms>",
    );
  });
});
