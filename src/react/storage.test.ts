// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearUserLocale,
  detectBrowserLocale,
  getUserLocale,
  setUserLocale,
  subscribeUserLocale,
} from "./storage";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("locale storage", () => {
  it("reads, writes and clears the default and custom keys", () => {
    expect(getUserLocale()).toBeNull();
    setUserLocale("de");
    setUserLocale("fr", "custom");
    expect(localStorage.getItem("keytra_locale")).toBe("de");
    expect(getUserLocale("custom")).toBe("fr");
    clearUserLocale();
    expect(getUserLocale()).toBeNull();
    expect(getUserLocale("custom")).toBe("fr");
  });

  it("survives a blocked localStorage and still notifies this tab", () => {
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new DOMException("denied", "SecurityError");
    });
    const listener = vi.fn();
    const unsubscribe = subscribeUserLocale("keytra_locale", listener);
    expect(getUserLocale()).toBeNull();
    expect(() => setUserLocale("de")).not.toThrow();
    expect(() => clearUserLocale()).not.toThrow();
    expect(listener.mock.calls).toEqual([["de"], [null]]);
    unsubscribe();
    setUserLocale("fr");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("notifies only listeners of the same key", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeUserLocale("a", listener);
    setUserLocale("de", "b");
    window.dispatchEvent(new StorageEvent("storage", { key: "a", newValue: "fr" }));
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(listener.mock.calls).toEqual([["fr"], [null]]);
    unsubscribe();
  });
});

describe("detectBrowserLocale", () => {
  const languages = (list: string[]) =>
    vi.spyOn(navigator, "languages", "get").mockReturnValue(list);

  it("prefers exact matches, then the base language, in browser order", () => {
    languages(["de-CH", "en"]);
    expect(detectBrowserLocale(["en", "de"], "en")).toBe("de");
    expect(detectBrowserLocale(["en", "de-CH", "de"], "en")).toBe("de-CH");
    languages(["pt_BR"]);
    expect(detectBrowserLocale(["pt-BR", "pt"], "en")).toBe("pt-BR");
  });

  it("matches a regional supported locale by language and falls back otherwise", () => {
    languages(["de"]);
    expect(detectBrowserLocale(["en", "de-DE"], "en")).toBe("de-DE");
    languages(["ja", "ko"]);
    expect(detectBrowserLocale(["en", "de"], "en")).toBe("en");
  });

  it("uses navigator.language when languages is empty", () => {
    languages([]);
    vi.spyOn(navigator, "language", "get").mockReturnValue("fr-FR");
    expect(detectBrowserLocale(["en", "fr"], "en")).toBe("fr");
  });
});
