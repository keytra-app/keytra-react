import { afterEach, describe, expect, it, vi } from "vitest";
import {
  bindKeytraServer,
  createKeytraServer,
  fetchKeytraMessages,
  KeytraApiError,
  parseAcceptLanguage,
  resolveLocale,
} from "../server";

const locales = ["en", "de", "fr"] as const;

describe("parseAcceptLanguage", () => {
  it("sorts by weight", () => {
    expect(parseAcceptLanguage("en;q=0.5, de-AT, fr; q=0.9, *;q=0.1")).toEqual([
      { locale: "de-AT", q: 1 },
      { locale: "fr", q: 0.9 },
      { locale: "en", q: 0.5 },
      { locale: "*", q: 0.1 },
    ]);
  });

  it("drops broken tokens", () => {
    expect(parseAcceptLanguage(",, ;q=1, de;q=2, fr;q=abc, en;x=1, e n, it;q=, es")).toEqual([
      { locale: "es", q: 1 },
    ]);
    for (const header of [null, undefined, ""]) expect(parseAcceptLanguage(header)).toEqual([]);
  });
});

describe("resolveLocale", () => {
  const resolve = (acceptLanguage?: string, preferredLocale?: string) =>
    resolveLocale({ acceptLanguage, preferredLocale, locales, defaultLocale: "en" });

  it("prefers the explicit locale, then the header, then the default", () => {
    expect(resolve("de", "fr")).toBe("fr");
    expect(resolve("de", "xx")).toBe("de");
    expect(resolve("es, it;q=0.5")).toBe("en");
    expect(resolve()).toBe("en");
  });

  it("matches exact tags and language prefixes in weight order", () => {
    expect(resolve("de-AT, fr;q=0.8")).toBe("de");
    expect(resolve("de;q=0, FR-ch;q=0.5")).toBe("fr");
    expect(
      resolveLocale({
        acceptLanguage: "de-ch",
        locales: ["de", "de-CH"],
        defaultLocale: "de",
      }),
    ).toBe("de-CH");
  });
});

describe("createKeytraServer", () => {
  const messages = {
    en: {
      home: { title: "Hello {name}", onlyEn: "English" },
      items: { one: "1", other: "{count}" },
    },
    de: { home: { title: "Hallo {name}", bold: "<b>Fett</b>" } },
    fr: {},
  };
  const setup = () => {
    const loadMessages = vi.fn(async (locale: (typeof locales)[number]) => messages[locale]);
    const i18n = createKeytraServer({
      locales,
      defaultLocale: "en",
      fallbackLocale: "en",
      loadMessages,
    });
    return { i18n, loadMessages };
  };

  it("translates with namespace, fallback, plurals and rich text", async () => {
    const { i18n } = setup();
    const t = await i18n.getTranslations("de", "home");
    expect(t("title", { name: "Luca" })).toBe("Hallo Luca");
    expect(t("onlyEn")).toBe("English");
    expect(t.rich("bold", { b: (chunks) => chunks })).toHaveLength(1);
    expect((await i18n.getTranslations("en"))("items", { count: 3 })).toBe("3");
  });

  it("deduplicates in-flight loads only, and retries after a failure", async () => {
    const { i18n, loadMessages } = setup();
    await Promise.all([i18n.getMessages("de"), i18n.getMessages("de")]);
    expect(loadMessages).toHaveBeenCalledTimes(1);
    loadMessages.mockRejectedValueOnce(new Error("boom"));
    await expect(i18n.getMessages("de")).rejects.toThrow("boom");
    await expect(i18n.getMessages("de")).resolves.toBe(messages.de);
  });

  it("rejects unknown locales without calling the loader", async () => {
    const { i18n, loadMessages } = setup();
    await expect(i18n.getMessages("../x" as "en")).rejects.toThrow("Unknown locale");
    expect(loadMessages).not.toHaveBeenCalled();
  });

  it("resolves locales from strings and Headers, and formats", () => {
    const { i18n } = setup();
    expect(i18n.resolveLocale(new Headers({ "Accept-Language": "fr-FR" }))).toBe("fr");
    expect(i18n.resolveLocale("de")).toBe("de");
    expect(i18n.resolveLocale(new Headers())).toBe("en");
    expect(i18n.resolveLocale(null)).toBe("en");
    expect(i18n.getFormatter("de").number(1.5)).toBe("1,5");
    expect(i18n.getDirection("de")).toBe("ltr");
  });
});

describe("bindKeytraServer", () => {
  const keytra = {
    defaultLocale: "en",
    locales,
    catalog: {
      en: {
        home: { title: "Hello {name}", onlyEn: "English" },
        items: { one: "1", other: "{count}" },
      },
      de: { home: { title: "Hallo {name}", bold: "<b>Fett</b>" } },
      fr: {},
    },
  } as const;
  const server = bindKeytraServer({ ...keytra, fallbackLocale: "en" });

  it("translates synchronously for nothing, a locale or request headers", () => {
    expect(server.getTranslations()("home.title", { name: "Ada" })).toBe("Hello Ada");
    expect(server.getTranslations("de", "home")("title", { name: "Ada" })).toBe("Hallo Ada");
    const headers = new Headers({ "accept-language": "de-DE,de;q=0.9" });
    const t = server.getTranslations(headers, "home");
    expect(t("title", { name: "Ada" })).toBe("Hallo Ada");
    expect(t("onlyEn")).toBe("English");
    expect(t.rich("bold", { b: (chunks) => chunks })).toHaveLength(1);
    expect(server.getTranslations("en")("items", { count: 3 })).toBe("3");
  });

  it("resolves locales and formats", () => {
    expect(server.resolveLocale()).toBe("en");
    expect(server.resolveLocale("fr-CA, de;q=0.5")).toBe("fr");
    expect(server.resolveLocale(new Headers({ "accept-language": "es" }))).toBe("en");
    expect(server.getFormatter().number(1.5)).toBe("1.5");
    expect(server.getFormatter("de").number(1.5)).toBe("1,5");
    expect(server.getDirection("de")).toBe("ltr");
  });
});

describe("fetchKeytraMessages", () => {
  afterEach(() => vi.unstubAllGlobals());

  const options = {
    url: "https://keytra.test/",
    project: "web",
    apiKey: "ktr_secret",
    locale: "de",
  };
  const stub = (handler: (url: string, init: RequestInit) => Response) => {
    const mock = vi.fn(async (url: string, init: RequestInit) => handler(url, init));
    vi.stubGlobal("fetch", mock);
    return mock;
  };

  it("pulls with auth and Next.js cache options", async () => {
    const mock = stub(() => Response.json({ a: "A" }));
    const next = { revalidate: 60, tags: ["i18n"] };
    await expect(
      fetchKeytraMessages({ ...options, namespace: "common", format: "flat", next }),
    ).resolves.toEqual({ a: "A" });
    const [url, init] = mock.mock.calls[0]!;
    expect(url).toBe(
      "https://keytra.test/api/v1/projects/web/pull/de?namespace=common&format=flat",
    );
    expect(init).toMatchObject({ next, headers: { Authorization: "Bearer ktr_secret" } });
  });

  it("nests several namespaces under their names", async () => {
    stub((url) => Response.json({ key: new URL(url).searchParams.get("namespace") }));
    await expect(
      fetchKeytraMessages({ ...options, namespaces: ["auth", "common"] }),
    ).resolves.toEqual({ auth: { key: "auth" }, common: { key: "common" } });
  });

  it.each([
    [
      "offline",
      () => {
        throw new TypeError("fetch failed");
      },
    ],
    ["HTTP error", () => new Response("down", { status: 503 })],
    ["invalid body", () => Response.json({ a: null })],
  ])("returns local fallback messages: %s", async (_, handler) => {
    stub(handler);
    const onError = vi.fn();
    const fallbackMessages = { a: "local" };
    await expect(fetchKeytraMessages({ ...options, fallbackMessages, onError })).resolves.toBe(
      fallbackMessages,
    );
    expect(onError).toHaveBeenCalledOnce();
  });

  it("throws without fallback messages and redacts the key", async () => {
    stub(() => new Response("bad key ktr_secret", { status: 401 }));
    const error = await fetchKeytraMessages(options).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(KeytraApiError);
    expect(JSON.stringify(error) + String(error)).not.toContain("ktr_secret");
  });
});
