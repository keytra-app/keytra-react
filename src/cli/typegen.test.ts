import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { collectParams, placeholders, renderTypes } from "./typegen";

const messages = {
  "auth.login": "Log in",
  "home.welcome": "Hi {name}, <b>{{ name }}</b> has {{count}} {x.y}",
  "cart.items_one": "One item for {user}",
  "cart.items_other": "{count} items",
  "inbox.one": "One message",
  "inbox.other": "{count} messages",
  "legal.accept": "Accept the <terms>terms</terms>",
  // `_one` without `_other` is not a plural form.
  level_one: "Level 1",
};

describe("typegen", () => {
  it("collects placeholders once, without tags", () => {
    expect(placeholders(messages["home.welcome"])).toEqual(["name", "count", "x.y"]);
    expect(placeholders(messages["legal.accept"])).toEqual([]);
  });

  it("collapses plural forms into a base key with count", () => {
    expect(Object.fromEntries(collectParams(messages))).toEqual({
      "auth.login": [],
      "cart.items": ["count", "user"],
      "home.welcome": ["count", "name", "x.y"],
      inbox: ["count"],
      "legal.accept": [],
      level_one: [],
    });
  });

  it("leaves the register empty without keys", () => {
    expect(renderTypes({})).toContain("interface KeytraRegister {}");
  });

  it("makes tsc reject missing and misnamed params", async () => {
    const repo = resolve(".");
    const dir = await mkdtemp(join(tmpdir(), "keytra-types-"));
    try {
      await writeFile(join(dir, "keytra.d.ts"), renderTypes(messages));
      await writeFile(
        join(dir, "usage.ts"),
        `import { createTranslator, type TranslateFn } from "@keytra/react";
import { createKeytraServer } from "@keytra/react/server";

const t = createTranslator({ locale: "en", messages: {} });
t("auth.login");
t("home.welcome", { name: "Ada", count: 1, "x.y": 2 });
t("cart.items", { count: 2, user: "Ada" });
t("inbox", { count: 0 });
t("legal.accept");
// @ts-expect-error missing params
t("home.welcome");
// @ts-expect-error misnamed param
t("home.welcome", { nom: "Ada", count: 1, "x.y": 2 });
// @ts-expect-error count must be a number
t("inbox", { count: "2" });
// @ts-expect-error plural forms are not keys
t("cart.items_one", { count: 1, user: "Ada" });
// @ts-expect-error no params allowed
t("auth.login", { x: 1 });
// @ts-expect-error unknown key
t("auth.nope");

export async function server() {
  const i18n = createKeytraServer({ locales: ["en"], defaultLocale: "en", loadMessages: () => ({}) });
  const home = await i18n.getTranslations("en", "home");
  home("welcome", { name: "Ada", count: 1, "x.y": 2 });
  // @ts-expect-error missing params on the server too
  home("welcome");
}
export type Check = TranslateFn;
`,
      );
      await writeFile(
        join(dir, "tsconfig.json"),
        JSON.stringify({
          extends: join(repo, "tsconfig.json"),
          compilerOptions: {
            typeRoots: [join(repo, "node_modules/@types")],
            paths: {
              "@keytra/react": [join(repo, "src/index.ts")],
              "@keytra/react/server": [join(repo, "src/server.ts")],
            },
          },
          include: ["*.ts"],
        }),
      );
      const tsc = join(repo, "node_modules/typescript/bin/tsc");
      const result = await new Promise<{ code: number; out: string }>((done) =>
        execFile(process.execPath, [tsc, "--noEmit", "-p", dir], (error, out) =>
          done({ code: error ? Number(error.code ?? 1) : 0, out }),
        ),
      );
      expect(result.out).toBe("");
      expect(result.code).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
