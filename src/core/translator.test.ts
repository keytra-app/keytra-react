import { describe, expect, it, vi } from "vitest";
import { createTranslator, interpolate, toCatalog } from "./translator";

const messages = {
  auth: { login: "Anmelden", hello: "Hallo {{ name }}, {count} neu", form: { ok: "OK" } },
  "flat.key": "Flach",
};

describe("translator", () => {
  it("resolves nested, flat and mixed keys", () => {
    const t = createTranslator({ locale: "de", messages });
    expect(t("auth.login")).toBe("Anmelden");
    expect(t("auth.form.ok")).toBe("OK");
    expect(t("flat.key")).toBe("Flach");
    expect(toCatalog({ a: { "b.c": "x" } }).get("a.b.c")).toBe("x");
  });

  it("scopes keys by namespace", () => {
    expect(createTranslator({ locale: "de", messages, namespace: "auth" })("login")).toBe(
      "Anmelden",
    );
    expect(createTranslator({ locale: "de", messages, namespace: "auth.form" })("ok")).toBe("OK");
  });

  it("interpolates {{var}} and {var}, keeping unknown placeholders", () => {
    const t = createTranslator({ locale: "de", messages });
    expect(t("auth.hello", { name: "Ada", count: 0 })).toBe("Hallo Ada, 0 neu");
    expect(t("auth.hello", { name: "Ada" })).toBe("Hallo Ada, {count} neu");
    expect(interpolate("{{a}} {a}")).toBe("{{a}} {a}");
  });

  it("falls back to fallbackMessages, then the key, and reports misses", () => {
    const onMissingKey = vi.fn();
    const t = createTranslator({
      locale: "de",
      messages,
      fallbackMessages: { only: { en: "English {n}" } },
      onMissingKey,
    });
    expect(t("only.en", { n: 1 })).toBe("English 1");
    expect(t("nope")).toBe("nope");
    expect(onMissingKey.mock.calls).toEqual([
      ["only.en", "de"],
      ["nope", "de"],
    ]);
  });
});
