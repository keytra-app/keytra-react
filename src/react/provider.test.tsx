// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TranslationMessages } from "../core/types";
import { useFormatter, useKeytra } from "./hooks";
import { LanguageSwitcher } from "./language-switcher";
import { KeytraProvider, type KeytraProviderProps } from "./provider";
import { clearUserLocale, getUserLocale, setUserLocale } from "./storage";

const catalogs: Record<string, TranslationMessages> = {
  en: { hello: "Hello" },
  de: { hello: "Hallo" },
  fr: { hello: "Bonjour" },
  ar: { hello: "مرحبا" },
};

function Consumer() {
  const { locale, t, isLoadingLocale, dir, locales, setLocale } = useKeytra();
  const format = useFormatter();
  return (
    <>
      <p data-testid="out">{`${locale}|${t("hello")}|${dir}|${isLoadingLocale}|${locales.join(",")}`}</p>
      <p data-testid="num">{format.number(1234.5)}</p>
      <button onClick={() => setLocale("fr")}>fr</button>
      <button onClick={() => setLocale("xx")}>xx</button>
    </>
  );
}

type Props = Partial<Omit<KeytraProviderProps, "children">>;
const LOCALES = ["en", "de", "fr", "ar"] as const;

function App(props: Props) {
  return (
    <KeytraProvider defaultLocale="en" locales={LOCALES} messages={catalogs.en!} {...props}>
      <Consumer />
    </KeytraProvider>
  );
}

const out = () => screen.getByTestId("out").textContent;
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};

beforeEach(() => {
  vi.spyOn(navigator, "languages", "get").mockReturnValue(["en-US"]);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute("lang");
  document.documentElement.removeAttribute("dir");
  vi.restoreAllMocks();
});

describe("KeytraProvider locale management", () => {
  it("persists setLocale in localStorage and ignores unsupported locales", async () => {
    const loadMessages = vi.fn(async (locale: string) => catalogs[locale]!);
    render(<App loadMessages={loadMessages} />);
    expect(out()).toBe("en|Hello|ltr|false|en,de,fr,ar");

    await act(async () => fireEvent.click(screen.getByText("fr")));
    expect(out()).toBe("fr|Bonjour|ltr|false|en,de,fr,ar");
    expect(getUserLocale()).toBe("fr");
    expect(document.documentElement.lang).toBe("fr");

    fireEvent.click(screen.getByText("xx"));
    expect(getUserLocale()).toBe("fr");
  });

  it("restores the stored locale after mount and syncs <html dir>", async () => {
    localStorage.setItem("keytra_locale", "ar");
    render(<App loadMessages={async (locale) => ({ default: catalogs[locale]! })} />);
    await act(async () => {});
    expect(out()).toBe("ar|مرحبا|rtl|false|en,de,fr,ar");
    expect(document.documentElement.dir).toBe("rtl");
    expect(screen.getByTestId("num").textContent).toBe(new Intl.NumberFormat("ar").format(1234.5));
  });

  it("ignores unsupported stored values and uses a custom storageKey", async () => {
    localStorage.setItem("keytra_locale", "<script>");
    localStorage.setItem("app_lang", "de");
    render(<App storageKey="app_lang" />);
    await act(async () => {});
    expect(out()).toMatch(/^de\|/);
  });

  it("switches on setUserLocale() called outside React, and on clearUserLocale()", async () => {
    render(<App loadMessages={async (locale) => catalogs[locale]!} />);
    await act(async () => setUserLocale("de"));
    expect(out()).toBe("de|Hallo|ltr|false|en,de,fr,ar");
    await act(async () => clearUserLocale());
    expect(out()).toBe("en|Hello|ltr|false|en,de,fr,ar");
  });

  it("follows storage events from other tabs", async () => {
    render(<App loadMessages={async (locale) => catalogs[locale]!} />);
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "keytra_locale", newValue: "fr" }));
    });
    expect(out()).toMatch(/^fr\|Bonjour/);
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "other", newValue: "de" }));
    });
    expect(out()).toMatch(/^fr\|/);
  });

  it("detects the browser locale when nothing is stored", async () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["de-CH", "en"]);
    render(<App loadMessages={async (locale) => catalogs[locale]!} />);
    await act(async () => {});
    expect(out()).toMatch(/^de\|Hallo/);
    expect(getUserLocale()).toBeNull();
  });

  it("does not touch storage or the browser locale when disabled", async () => {
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["de"]);
    localStorage.setItem("keytra_locale", "fr");
    render(<App persist={false} detectBrowserLocale={false} />);
    await act(async () => {});
    expect(out()).toMatch(/^en\|/);
    fireEvent.click(screen.getByText("fr"));
    expect(out()).toMatch(/^fr\|/);
    expect(getUserLocale()).toBe("fr");
  });

  it("hydrates the server markup without a mismatch, then applies the stored locale", async () => {
    const html = renderToString(<App />);
    expect(html).toContain("en|Hello");
    localStorage.setItem("keytra_locale", "de");
    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.append(container);
    const onRecoverableError = vi.fn();
    const error = vi.spyOn(console, "error");
    const loadMessages = vi.fn(async (locale: string) => catalogs[locale]!);
    const root = await act(async () =>
      hydrateRoot(container, <App loadMessages={loadMessages} />, { onRecoverableError }),
    );
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(container.textContent).toContain("de|Hallo");
    act(() => root.unmount());
    container.remove();
  });
});

describe("loadMessages", () => {
  it("keeps the old locale while loading, then caches the result", async () => {
    const pending = deferred<TranslationMessages>();
    const loadMessages = vi.fn((locale: string) =>
      locale === "fr" ? pending.promise : Promise.resolve(catalogs[locale]!),
    );
    render(<App loadMessages={loadMessages} persist={false} />);

    fireEvent.click(screen.getByText("fr"));
    expect(out()).toBe("en|Hello|ltr|true|en,de,fr,ar");
    await act(async () => pending.resolve(catalogs.fr!));
    expect(out()).toBe("fr|Bonjour|ltr|false|en,de,fr,ar");
    expect(loadMessages).toHaveBeenCalledTimes(1);
  });

  it("reuses cached messages without calling the loader again", async () => {
    const loadMessages = vi.fn(async (locale: string) => catalogs[locale]!);
    render(<App loadMessages={loadMessages} />);
    await act(async () => setUserLocale("de"));
    await act(async () => setUserLocale("en"));
    await act(async () => setUserLocale("de"));
    expect(out()).toMatch(/^de\|Hallo/);
    expect(loadMessages.mock.calls.map(([locale]) => locale)).toEqual(["de"]);
  });

  it("applies only the latest request when responses arrive out of order", async () => {
    const requests: Record<string, ReturnType<typeof deferred<TranslationMessages>>> = {
      de: deferred(),
      fr: deferred(),
    };
    render(<App loadMessages={(locale) => requests[locale]!.promise} />);
    await act(async () => setUserLocale("de"));
    await act(async () => setUserLocale("fr"));
    await act(async () => requests.fr!.resolve(catalogs.fr!));
    await act(async () => requests.de!.resolve(catalogs.de!));
    expect(out()).toBe("fr|Bonjour|ltr|false|en,de,fr,ar");
  });

  it("stays on the current locale when loading fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<App loadMessages={() => Promise.reject(new Error("offline"))} persist={false} />);
    await act(async () => fireEvent.click(screen.getByText("fr")));
    expect(out()).toBe("en|Hello|ltr|false|en,de,fr,ar");
    expect(error).toHaveBeenCalledWith(expect.stringContaining('"fr"'), expect.any(Error));
  });
});

describe("catalog", () => {
  const keytra = { defaultLocale: "en", locales: ["en", "de", "fr"], catalog: catalogs } as const;
  const Switcher = () => (
    <KeytraProvider {...keytra}>
      <Consumer />
      <LanguageSwitcher />
    </KeytraProvider>
  );

  it("switches synchronously, derives locales and restores localStorage", async () => {
    localStorage.setItem("keytra_locale", "de");
    render(<Switcher />);
    await act(async () => {});
    expect(out()).toBe("de|Hallo|ltr|false|en,de,fr");

    fireEvent.click(screen.getByText("fr"));
    expect(out()).toBe("fr|Bonjour|ltr|false|en,de,fr");
    expect(getUserLocale()).toBe("fr");

    act(() => setUserLocale("en"));
    expect(out()).toBe("en|Hello|ltr|false|en,de,fr");

    fireEvent.change(screen.getByRole("combobox"), { target: { value: "de" } });
    expect(out()).toMatch(/^de\|Hallo/);
  });

  it("derives locales from the catalog keys", async () => {
    render(
      <KeytraProvider catalog={{ de: catalogs.de!, ar: catalogs.ar! }}>
        <Consumer />
      </KeytraProvider>,
    );
    expect(out()).toBe("de|Hallo|ltr|false|de,ar");
    await act(async () => setUserLocale("ar"));
    expect(out()).toBe("ar|مرحبا|rtl|false|de,ar");
  });
});

describe("controlled mode", () => {
  it("routes requests through onLocaleChange and never overrides the locale on mount", async () => {
    localStorage.setItem("keytra_locale", "en");
    const onLocaleChange = vi.fn();
    render(<App locale="de" messages={catalogs.de!} onLocaleChange={onLocaleChange} />);
    expect(out()).toMatch(/^de\|Hallo/);
    await act(async () => {});
    expect(onLocaleChange).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByText("fr")));
    expect(onLocaleChange).toHaveBeenCalledExactlyOnceWith("fr");
    expect(out()).toMatch(/^de\|Hallo/);
  });
});
