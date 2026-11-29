import { describe, expect, it, vi } from "vitest";
import { createTranslator } from "./translator";

const objectForm = {
  items: { zero: "Keine Artikel", one: "{count} Artikel", other: "{count} Artikel (viele)" },
};

describe("pluralization", () => {
  it("uses zero for 0 when present, else the locale category, else other (object form)", () => {
    const t = createTranslator({ locale: "de", messages: objectForm });
    expect(t("items", { count: 0 })).toBe("Keine Artikel");
    expect(t("items", { count: 1 })).toBe("1 Artikel");
    expect(t("items", { count: 5 })).toBe("5 Artikel (viele)");
  });

  it("selects English one/other from suffix keys and skips zero when missing", () => {
    const t = createTranslator({
      locale: "en",
      messages: { cart: { items_one: "{{count}} item", items_other: "{{count}} items" } },
    });
    expect(t("cart.items", { count: 0 })).toBe("0 items");
    expect(t("cart.items", { count: 1 })).toBe("1 item");
    expect(t("cart.items", { count: 2 })).toBe("2 items");
  });

  it("selects Polish one/few/many from flat suffix keys", () => {
    const t = createTranslator({
      locale: "pl",
      messages: {
        files_one: "{count} plik",
        files_few: "{count} pliki",
        files_many: "{count} plików",
        files_other: "{count} pliku",
      },
    });
    expect(t("files", { count: 1 })).toBe("1 plik");
    expect(t("files", { count: 3 })).toBe("3 pliki");
    expect(t("files", { count: 22 })).toBe("22 pliki");
    expect(t("files", { count: 5 })).toBe("5 plików");
    expect(t("files", { count: 0 })).toBe("0 plików");
    expect(t("files", { count: 1.5 })).toBe("1.5 pliku");
  });

  it("falls back to other when the locale category is missing", () => {
    const t = createTranslator({
      locale: "pl",
      messages: { files: { one: "{count} plik", other: "{count} plików" } },
    });
    expect(t("files", { count: 3 })).toBe("3 plików");
  });

  it("uses the plain key without count, or when no plural form exists", () => {
    const t = createTranslator({ locale: "de", messages: { ...objectForm, plain: "{count} x" } });
    expect(t("plain", { count: 2 })).toBe("2 x");
    expect(t("items.one", { count: 9 })).toBe("9 Artikel");
    expect(t("items")).toBe("items");
    expect(t("items", { count: "3" })).toBe("items");
  });

  it("works with namespaces and fallback messages", () => {
    const onMissingKey = vi.fn();
    const t = createTranslator({
      locale: "de",
      messages: {},
      fallbackMessages: { shop: { items_one: "one item", items_other: "{count} items" } },
      onMissingKey,
      namespace: "shop",
    });
    expect(t("items", { count: 1 })).toBe("one item");
    expect(t("items", { count: 4 })).toBe("4 items");
    expect(onMissingKey).toHaveBeenCalledWith("shop.items", "de");
  });
});
