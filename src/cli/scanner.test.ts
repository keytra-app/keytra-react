import { describe, expect, it } from "vitest";
import { scanCode, stripComments } from "./scanner";

const scan = (code: string) => scanCode(code, "a.tsx");
const keys = (code: string) => scan(code).keys.map((k) => k.key);

describe("scanner", () => {
  it("blanks comments but keeps strings, templates, regexes and lines", () => {
    const code =
      'a("//x"); // t("c1")\n/* t("c2")\n */ b(`/*${"//"}*/`); /\\/\\//.test(s) // t("c3")';
    const stripped = stripComments(code);
    expect(stripped).not.toMatch(/c1|c2|c3/);
    expect(stripped).toContain('a("//x");');
    expect(stripped).toContain('b(`/*${"//"}*/`);');
    expect(stripped).toContain("/\\/\\//.test(s)");
    expect(stripped.split("\n")).toHaveLength(3);
  });

  it("finds t(), t.rich() and <Trans> with lines", () => {
    const { keys: found } = scan(`
      t("a.b"); t('c');
      t.rich("d", { b: (c) => c }); t(\`e\`);
      <Trans i18nKey="f" components={{ a: <a href="/x" /> }} />
      <Trans namespace="ns" i18nKey={"g"} />
      i18n.t("not.me"); format("nope");
    `);
    expect(found.map((k) => `${k.key}:${k.line}`)).toEqual([
      "a.b:2",
      "c:2",
      "d:3",
      "e:3",
      "f:4",
      "ns.g:5",
    ]);
  });

  it("resolves namespaces of useT per binding", () => {
    expect(
      keys(`
        const t = useT("auth");
        t("login");
        const tHome = typed.useT("home");
        tHome("title"); tHome.rich("intro", {});
        function Other() { const t = useT(); t("plain"); }
      `),
    ).toEqual(["auth.login", "home.title", "home.intro", "plain"]);
  });

  it("reports dynamic keys with their static prefix", () => {
    const { keys: found, dynamic } = scan(`
      const t = useT("errors");
      t(code);
      t(\`api.\${code}\`);
      <Trans i18nKey={key} />
    `);
    expect(found).toEqual([]);
    expect(dynamic.map((d) => [d.line, d.prefix])).toEqual([
      [3, "errors."],
      [4, "errors.api."],
      [5, ""],
    ]);
    expect(dynamic[1]!.code).toBe("t(`api.${code}`);");
  });
});
