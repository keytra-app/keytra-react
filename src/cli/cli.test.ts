import { execFile, spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createClient, KeytraApiError } from "./client";
import { parseEnv } from "./env";

const KEY = `ktr_${"a".repeat(32)}`;
const cli = resolve("src/cli/index.ts");
const register = pathToFileURL(resolve("node_modules/jiti/lib/jiti-register.mjs")).href;

let server: Server;
let url: string;
let dir: string;
let requests: { method: string; path: string; body: string }[] = [];
let incomplete = true;
/** Simulates a server before 1.1, which treats `namespace=*` as an unknown namespace. */
let legacyServer = false;

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      const { pathname, searchParams } = new URL(req.url!, "http://localhost");
      requests.push({ method: req.method!, path: req.url!, body });
      const send = (status: number, data: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(JSON.stringify(data));
      };
      if (pathname === "/slow") return;
      // Echoes the header to prove that the CLI redacts it.
      if (req.headers.authorization !== `Bearer ${KEY}`) {
        return send(401, { error: `bad key ${req.headers.authorization}` });
      }
      const route = pathname.replace("/api/v1/projects/demo/", "");
      if (route === "push") {
        const stats = { added: 2, updated: 1, unchanged: 0, pruned: 0 };
        const translated = { translated: 3, failed: 0, limited: false };
        return send(200, searchParams.has("translate") ? { ...stats, translated } : stats);
      }
      if (route === "status") {
        const open = incomplete ? 1 : 0;
        const locale = { code: "de", translated: 2 - open, outdated: 0, missing: open };
        return send(200, { locales: [{ ...locale, percentage: incomplete ? 50 : 100 }] });
      }
      const ns = searchParams.get("namespace");
      const flat = searchParams.get("format") === "flat";
      const messages = (n: string | null) =>
        flat ? { "z.b": "B", a: "A" } : { greeting: `${route} ${n}` };
      if (ns === "*") {
        return send(
          200,
          legacyServer ? {} : { auth: messages("auth"), common: messages("common") },
        );
      }
      return send(200, messages(ns));
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

beforeEach(async () => {
  requests = [];
  incomplete = true;
  legacyServer = false;
  dir = await mkdtemp(join(tmpdir(), "keytra-"));
  // Stand-in for the installed package, so the config import resolves without a build.
  const pkg = join(dir, "node_modules/@keytra/react");
  await mkdir(pkg, { recursive: true });
  await writeFile(
    join(pkg, "package.json"),
    JSON.stringify({ type: "module", exports: { "./config": "./config.js" } }),
  );
  await writeFile(join(pkg, "config.js"), "export const defineConfig = (c) => c;\n");
});

afterEach(() => rm(dir, { recursive: true, force: true }));

function keytra(args: string[], env: Record<string, string> = {}) {
  return new Promise<{ code: number; out: string; err: string }>((done) => {
    execFile(
      process.execPath,
      ["--no-deprecation", "--import", register, cli, ...args],
      { cwd: dir, env: { PATH: process.env.PATH, ...env } },
      (error, out, err) => done({ code: error ? Number(error.code ?? 1) : 0, out, err }),
    );
  });
}

async function put(path: string, content: string) {
  await mkdir(dirname(join(dir, path)), { recursive: true });
  await writeFile(join(dir, path), content);
}

const read = (path: string) => readFile(join(dir, path), "utf8");

async function config(extra = "", source = "locales/{locale}/{namespace}.json") {
  await put(
    "keytra.config.ts",
    `import { defineConfig } from "@keytra/react/config";
const url: string = process.env.TEST_URL!;
export default defineConfig({
  url,
  project: "demo",
  namespaces: ["common", "auth"],
  paths: { source: "${source}", output: "locales/{locale}/{namespace}.json" },
  ${extra}
});\n`,
  );
  await put(".env", `TEST_URL=${url}\nKEYTRA_API_KEY=wrong\n`);
  await put(".env.local", `KEYTRA_API_KEY="${KEY}" # local\n`);
}

describe("parseEnv", () => {
  it("handles quotes, comments and export", () => {
    expect(
      parseEnv(`# c\nexport A=1 # c\nB="x # y\\n" # c\nC='$z'\nD=a#b\nE=\n=bad\nF= # c`),
    ).toEqual({ A: "1", B: "x # y\n", C: "$z", D: "a#b", E: "", F: "" });
  });
});

describe("client", () => {
  it("times out with a KeytraApiError", async () => {
    const client = createClient({ url: `${url}/slow?`, project: "demo", apiKey: KEY }, 50);
    const error = await client.status().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KeytraApiError);
    expect((error as Error).message).toContain("timed out");
  });
});

describe("keytra", () => {
  it("prints help and version, rejects unknown input", async () => {
    expect((await keytra(["-h"])).out).toContain("Usage: keytra");
    expect((await keytra(["-v"])).out).toMatch(/^\d+\.\d+\.\d+/);
    expect((await keytra(["nope"])).code).toBe(1);
    expect((await keytra(["status", "--prune"])).err).toContain("--prune is not valid");
  });

  it("init creates a loadable config and refuses to overwrite", async () => {
    expect((await keytra(["init"])).code).toBe(0);
    await put("locales/en.json", '{"a":"A"}');
    expect((await keytra(["push", "--dry-run"])).out).toContain("default: 1 keys");
    expect((await keytra(["init"])).err).toContain("already exists");
    expect((await keytra(["init", "--force"])).code).toBe(0);
  });

  it("reports missing config fields and a missing API key", async () => {
    await put("keytra.config.mjs", "export default { paths: {} };");
    const invalid = await keytra(["status"]);
    expect(invalid.code).toBe(1);
    expect(invalid.err).toMatch(/"url"[\s\S]*"project"[\s\S]*"paths.source"/);
    await config();
    await rm(join(dir, ".env.local"));
    await put(".env", `TEST_URL=${url}\n`);
    expect((await keytra(["status"])).err).toContain("Missing API key");
  });

  it("push sends one request per file; dry run sends none", async () => {
    await config();
    await put("locales/en/auth.json", '{"login":"Log in","x":{"y":"Y"}}');
    await put("locales/en/common.json", '{"ok":"OK"}');

    const dry = await keytra(["push", "--dry-run"]);
    expect(dry.out).toContain("auth: 2 keys");
    expect(dry.out).toContain("common: 1 keys");
    expect(requests).toHaveLength(0);

    const result = await keytra(["push", "--prune"]);
    expect(result.out).toContain("auth: +2 ~1 =0 -0");
    expect(requests.map((r) => `${r.method} ${r.path}`)).toEqual([
      "POST /api/v1/projects/demo/push?namespace=auth&prune=true",
      "POST /api/v1/projects/demo/push?namespace=common&prune=true",
    ]);

    requests = [];
    await keytra(["push", "--namespace", "common"]);
    expect(requests).toHaveLength(1);
  });

  it("push also sends existing target translations, after the sources", async () => {
    await config('locales: ["de"],');
    await put("locales/en/auth.json", '{"login":"Log in"}');
    await put("locales/de/auth.json", '{"login":"Anmelden"}');
    await put("locales/fr/auth.json", '{"login":"Connexion"}');
    await put("locales/de/other.json", '{"x":"X"}');

    expect((await keytra(["push", "--dry-run"])).out).toContain(
      "de/auth: 1 keys from locales/de/auth.json",
    );
    expect(requests).toHaveLength(0);

    const result = await keytra(["push"]);
    expect(result.out).toContain("de/auth: +2 =0");
    expect(requests.map((r) => r.path)).toEqual([
      "/api/v1/projects/demo/push?namespace=auth&prune=false",
      "/api/v1/projects/demo/push?namespace=auth&prune=false&locale=de",
    ]);
    expect(JSON.parse(requests[1]!.body)).toEqual({ login: "Anmelden" });
  });

  it.each(["locales/en", "locales/en/*.json"])("push accepts %s", async (source) => {
    await config("", source);
    await put("locales/en/a.json", '{"a":"A"}');
    await put("locales/en/b.json", '{"b":"B"}');
    const { out } = await keytra(["push", "--dry-run"]);
    expect(out).toContain("a: 1 keys");
    expect(out).toContain("b: 1 keys");
  });

  it("push validates every file before the first request", async () => {
    await config();
    await put("locales/en/a.json", '{"a":"A"}');
    await put("locales/en/b.json", '{"b":1}');
    expect((await keytra(["push"])).err).toContain('value of "b"');
    expect(requests).toHaveLength(0);
  });

  it("pull writes files and types, then leaves them unchanged", async () => {
    await config('types: "types/keytra.d.ts",');
    const first = await keytra(["pull"]);
    expect(first.err).toBe("");
    expect(first.out).toContain("created   locales/de/common.json");
    expect(JSON.parse(await read("locales/de/auth.json"))).toEqual({ greeting: "pull/de auth" });
    const types = await read("types/keytra.d.ts");
    expect(types.startsWith("/* Auto-generated by @keytra/react. Do not edit. */")).toBe(true);
    expect(types).toContain('declare module "@keytra/react" {');
    expect(types).not.toContain("@keytra/react/server");
    expect(types.indexOf('"auth.a"')).toBeLessThan(types.indexOf('"auth.z.b"'));
    expect(types.indexOf('"auth.z.b"')).toBeLessThan(types.indexOf('"common.a"'));

    const before = (await stat(join(dir, "locales/de/auth.json"))).mtimeMs;
    await put("locales/de/common.json", "{}");
    const second = await keytra(["pull"]);
    expect(second.out).toContain("unchanged locales/de/auth.json");
    expect(second.out).toContain("updated   locales/de/common.json");
    expect((await stat(join(dir, "locales/de/auth.json"))).mtimeMs).toBe(before);
  });

  it("pull generates a locales/index.ts that compiles with tsc", async () => {
    await config();
    await put("locales/en/auth.json", '{"a":"A","z":{"b":"B"}}');
    await put("locales/en/common.json", '{"a":"A","z":{"b":"B"}}');
    const result = await keytra(["pull"]);
    expect(result.err).toBe("");
    expect(result.out).toContain("created   locales/index.ts");
    const index = await read("locales/index.ts");
    expect(index.startsWith("/* Auto-generated by @keytra/react. Do not edit. */")).toBe(true);
    expect(index).toContain('import m0 from "./en/auth.json";');
    expect(index).toContain('"de": { "auth": m2, "common": m3 },');
    expect(index).toContain('locales: ["en", "de"],');
    expect(index).toContain('declare module "@keytra/react" {');
    expect(index).not.toContain("server");
    expect((await keytra(["pull"])).out).toContain("unchanged locales/index.ts");

    await put(
      "usage.ts",
      `import { keytra } from "./locales";
import { createTranslator, type KeytraProviderProps } from "@keytra/react";
export const props: Omit<KeytraProviderProps, "children"> = keytra;
const t = createTranslator({ locale: "de", messages: keytra.catalog.de });
t("auth.z.b");
t("common.a");
// @ts-expect-error unknown key
t("nope");
`,
    );
    const repo = resolve(".");
    await put(
      "tsconfig.json",
      JSON.stringify({
        extends: join(repo, "tsconfig.json"),
        compilerOptions: {
          typeRoots: [join(repo, "node_modules/@types")],
          paths: {
            "@keytra/react": [join(repo, "src/index.ts")],
          },
        },
        include: ["usage.ts", "locales/index.ts"],
      }),
    );
    const tsc = await new Promise<{ code: number; out: string }>((done) =>
      execFile(
        process.execPath,
        [join(repo, "node_modules/typescript/bin/tsc"), "--noEmit", "-p", dir],
        (error, out) => done({ code: error ? Number(error.code ?? 1) : 0, out }),
      ),
    );
    expect(tsc.out).toBe("");
    expect(tsc.code).toBe(0);

    // A file keytra did not write is never overwritten; `generate: false` skips it.
    await put("locales/index.ts", "export const mine = 1;\n");
    expect((await keytra(["pull"])).err).toContain("not generated by keytra");
    expect(await read("locales/index.ts")).toBe("export const mine = 1;\n");
    await rm(join(dir, "locales/index.ts"));
    await config("generate: false,");
    await keytra(["pull"]);
    await expect(read("locales/index.ts")).rejects.toThrow();
  }, 60_000);

  it("pull honours --locales and --no-types", async () => {
    await config('types: "keytra.d.ts",');
    expect((await keytra(["pull", "--locales", "fr,es", "--no-types"])).code).toBe(0);
    // One request per locale for all namespaces.
    expect(requests.map((r) => r.path)).toEqual([
      "/api/v1/projects/demo/pull/fr?format=nested&fallback=source&namespace=*",
      "/api/v1/projects/demo/pull/es?format=nested&fallback=source&namespace=*",
    ]);
    await expect(read("locales/fr/auth.json")).resolves.toContain("pull/fr auth");
    await expect(read("keytra.d.ts")).rejects.toThrow();
  });

  it("pull falls back to one request per namespace on older servers", async () => {
    legacyServer = true;
    await config();
    expect((await keytra(["pull", "--locales", "fr", "--no-types"])).code).toBe(0);
    expect(requests).toHaveLength(3);
    await expect(read("locales/fr/common.json")).resolves.toContain("pull/fr common");
  });

  it("push --translate asks the server to fill missing translations after the sync", async () => {
    await config();
    await put("locales/en/auth.json", '{"a":"A"}');
    const result = await keytra(["push", "--translate"]);
    expect(result.err).toBe("");
    expect(result.out).toContain("auth: machine-translated 3, failed 0");
    expect(requests.map((r) => r.path).at(-1)).toBe(
      "/api/v1/projects/demo/push?namespace=auth&prune=false&translate=missing",
    );
  });

  it("pull refuses unsafe locales and outputs that would hit the source", async () => {
    await config();
    expect((await keytra(["pull", "--locales", ".."])).err).toContain("Unsafe locale");
    await put(
      "other.config.mjs",
      `export default { url: "${url}", project: "demo", paths: { source: "en.json" } };`,
    );
    const result = await keytra(["pull", "--config", "other.config.mjs", "--locales", "de"]);
    expect(result.err).toContain("needs {locale}");
  });

  it("status prints a table and fails on incomplete only with the flag", async () => {
    await config();
    const result = await keytra(["status"]);
    expect(result.code).toBe(0);
    expect(result.out).toContain("LOCALE  PROGRESS  TRANSLATED  OUTDATED  MISSING");
    expect((await keytra(["status", "--fail-on-incomplete"])).code).toBe(1);
    incomplete = false;
    expect((await keytra(["status", "--fail-on-incomplete"])).code).toBe(0);
  });

  it("check reports missing, unused and dynamic keys", async () => {
    await config();
    await put(
      "locales/en/auth.json",
      '{"login":"Log in","old":"Old","items_one":"1 item","items_other":"{count} items"}',
    );
    await put("locales/en/common.json", '{"ok":"OK","errors":{"a":"A"}}');
    await put(
      "src/app.tsx",
      'const t = useT("auth");\nt("login"); t("items", { count: 2 });\nt("logout");\n// t("old")\n',
    );
    await put(
      "src/lib/b.ts",
      'const c = useT();\nc("common.ok"); c("common.new"); c(`common.errors.${x}`);',
    );
    await put("src/node_modules/x.ts", 't("common.ignored");');

    const result = await keytra(["check"]);
    expect(result.code).toBe(1);
    expect(result.err).toContain("Key check failed: 2 missing.");
    expect(result.out).toMatch(/auth\.logout\n\s+src\/app\.tsx:3/);
    expect(result.out).toContain("common.new");
    expect(result.out).toContain("auth.old  locales/en/auth.json");
    expect(result.out).not.toMatch(/ignored|auth\.items|common\.errors\.a/);
    expect(result.out).toContain('src/lib/b.ts:2  c("common.ok");');
    expect(result.out).toContain("2 files scanned: 2 missing, 1 unused, 1 dynamic.");

    expect((await keytra(["check", "--no-fail-on-missing"])).code).toBe(0);
    const json = await keytra(["check", "--no-fail-on-missing", "--fail-on-unused", "--json"]);
    expect(json.code).toBe(1);
    const report = JSON.parse(json.out);
    expect(report.missing.map((m: { key: string }) => m.key)).toEqual([
      "auth.logout",
      "common.new",
    ]);
    expect(report.unused).toEqual([{ key: "auth.old", file: "locales/en/auth.json" }]);
  });

  it("check --fix adds missing keys sorted; plain check changes nothing", async () => {
    await config();
    await put("locales/en/auth.json", '{"z":"Z","login":"Log in"}');
    await put("locales/en/common.json", "{}");
    await put("src/a.ts", 't("auth.form.title"); t("auth.login"); t("common.ok"); t("other.x");');

    const plain = await keytra(["check", "--no-fail-on-missing"]);
    expect(plain.out).toContain("3 missing");
    expect(await read("locales/en/auth.json")).toBe('{"z":"Z","login":"Log in"}');

    const fixed = await keytra(["check", "--fix"]);
    expect(fixed.err).toContain('other.x: no source file for namespace "other"');
    // Only the key without a source file is left, so the check still fails.
    expect(fixed.err).toContain("Key check failed: 1 missing.");
    expect(await read("locales/en/auth.json")).toBe(
      '{\n  "form": {\n    "title": ""\n  },\n  "login": "Log in",\n  "z": "Z"\n}\n',
    );
    await put("src/b.ts", 't("common.zz");');
    await keytra(["check", "--fix", "--default-value", "--no-fail-on-missing"]);
    expect(JSON.parse(await read("locales/en/common.json"))).toEqual({ ok: "", zz: "common.zz" });
  });

  it("watch --push pushes changed sources, regenerates types, polls and stops on SIGINT", async () => {
    await config('types: "keytra.d.ts",');
    await put("locales/en/auth.json", '{"login":"Log in"}');
    await put("locales/en/common.json", '{"ok":"OK"}');
    expect((await keytra(["watch", "--local-only"])).err).toContain("local-only");
    expect((await keytra(["watch", "--poll", "0"])).err).toContain("at least 1");

    const child = spawn(
      process.execPath,
      ["--no-deprecation", "--import", register, cli, "watch", "--push", "--poll", "1"],
      { cwd: dir, env: { PATH: process.env.PATH } },
    );
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    const until = async (ok: () => boolean) => {
      for (let i = 0; i < 100 && !ok(); i++) await new Promise((r) => setTimeout(r, 50));
      expect(ok()).toBe(true);
    };
    const exit = new Promise<number | null>((done) => child.on("exit", done));
    try {
      await until(() => out.includes("Watching locales/en"));
      await put("locales/en/auth.json", '{"login":"Log in","hello":"Hi {name}"}');
      const pushes = () => requests.filter((r) => r.method === "POST").map((r) => r.path);
      await until(() => pushes().length === 2);
      expect(pushes()).toEqual([
        "/api/v1/projects/demo/push?namespace=auth&prune=false",
        "/api/v1/projects/demo/push?namespace=common&prune=false",
      ]);
      await until(() => requests.some((r) => r.path.startsWith("/api/v1/projects/demo/pull/de")));
      await until(() => out.includes("keytra.d.ts"));
    } finally {
      child.kill("SIGINT");
    }
    expect(await exit).toBe(0);
    expect(out).toContain("Stopped.");
  }, 15_000);

  it("never prints the API key, and process.env beats .env files", async () => {
    await config();
    const other = `ktr_${"b".repeat(32)}`;
    const result = await keytra(["status"], { KEYTRA_API_KEY: other });
    expect(result.code).toBe(1);
    expect(result.err).toContain("HTTP 401");
    expect(result.out + result.err).not.toContain(other);
  });
});
