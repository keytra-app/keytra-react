import { describe, expect, it } from "vitest";
import { createTranslator } from "./translator";
import type { DotPaths, Namespace, ScopedParams, TranslateFn, UntypedTranslate } from "./types";

// Compile-time checks: `tsc --noEmit` fails if a `@ts-expect-error` line stops being an error.
type Params = {
  "home.welcome": { name: string | number };
  "nav.save": never;
  "auth.login": never;
  "auth.hello": { user: string };
  "auth.form.ok": never;
  "cart.items": { count: number };
};

const untyped: UntypedTranslate = createTranslator({
  locale: "en",
  messages: { home: { welcome: "Hi {name}" }, nav: { save: "Save" } },
});
const t = untyped as unknown as TranslateFn<Params>;
const auth = untyped as unknown as TranslateFn<ScopedParams<Params, "auth">>;

function compileTimeChecks() {
  t("nav.save");
  t("home.welcome", { name: "Luca" });
  t("cart.items", { count: 2 });
  // @ts-expect-error missing required params
  t("home.welcome");
  // @ts-expect-error wrong param name
  t("home.welcome", { nom: "Luca" });
  // @ts-expect-error key without placeholders takes no params
  t("nav.save", { x: 1 });
  // @ts-expect-error unknown key
  t("nav.nope");
  auth("login");
  auth("hello", { user: "a" });
  auth("form.ok");
  // @ts-expect-error scoped params are kept
  auth("hello");
  // @ts-expect-error keys outside the namespace are gone
  auth("nav.save");

  const ns: Namespace<Params>[] = ["auth", "auth.form", "home"];
  // @ts-expect-error not a prefix
  const badNs: Namespace<Params> = "auth.login";
  const plural: DotPaths<{ a: { one: string; other: string }; b_one: string; c: { d: string } }>[] =
    ["a", "b", "c.d"];
  // @ts-expect-error plural forms collapse to their base key
  const pluralForm: DotPaths<{ a: { one: string; other: string } }> = "a.one";
  const loose: TranslateFn<Record<string, undefined>> = untyped;
  loose(String(Math.random()), undefined);
  return [ns, badNs, plural, pluralForm];
}

describe("types", () => {
  it("keeps typed calls working at runtime", () => {
    expect(typeof compileTimeChecks).toBe("function");
    expect(t("home.welcome", { name: "Luca" })).toBe("Hi Luca");
    expect(t("nav.save")).toBe("Save");
  });
});
