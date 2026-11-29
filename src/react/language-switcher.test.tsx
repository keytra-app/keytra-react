// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useKeytra } from "./hooks";
import { LanguageSwitcher, useLocaleSwitcher } from "./language-switcher";
import { KeytraProvider } from "./provider";

const messages = { hello: "Hello" };

function Locale() {
  return <p data-testid="locale">{useKeytra().locale}</p>;
}

const wrap = (ui: ReactNode) =>
  render(
    <KeytraProvider
      defaultLocale="en"
      locales={["en", "de", "fr"]}
      messages={messages}
      detectBrowserLocale={false}
    >
      {ui}
      <Locale />
    </KeytraProvider>,
  );

const locale = () => screen.getByTestId("locale").textContent;

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("useLocaleSwitcher", () => {
  it("lists native names, overrides and the active locale", () => {
    let state!: ReturnType<typeof useLocaleSwitcher>;
    function Probe() {
      state = useLocaleSwitcher({ labels: { fr: "French!" } });
      return null;
    }
    wrap(<Probe />);
    expect(state.options).toEqual([
      { code: "en", label: "English", nativeLabel: "English", dir: "ltr", isActive: true },
      { code: "de", label: "Deutsch", nativeLabel: "Deutsch", dir: "ltr", isActive: false },
      { code: "fr", label: "French!", nativeLabel: "Français", dir: "ltr", isActive: false },
    ]);
    act(() => state.selectLocale("de"));
    expect(state.locale).toBe("de");
    expect(state.options[1]!.isActive).toBe(true);
  });

  it("names locales in the current locale when displayNamesInNativeLocale is false", () => {
    let labels: string[] = [];
    function Probe() {
      labels = useLocaleSwitcher({ displayNamesInNativeLocale: false }).options.map((o) => o.label);
      return null;
    }
    wrap(<Probe />);
    expect(labels).toEqual(["English", "German", "French"]);
  });
});

describe("<LanguageSwitcher />", () => {
  it("variant=select switches and persists the locale", () => {
    wrap(<LanguageSwitcher showCode ariaLabel="Sprache" className="sw" />);
    const select = screen.getByLabelText("Sprache") as HTMLSelectElement;
    expect(select.className).toBe("sw");
    expect([...select.options].map((o) => o.textContent)).toEqual([
      "EN · English",
      "DE · Deutsch",
      "FR · Français",
    ]);
    fireEvent.change(select, { target: { value: "de" } });
    expect(locale()).toBe("de");
    expect(select.value).toBe("de");
    expect(localStorage.getItem("keytra_locale")).toBe("de");
  });

  it("variant=dropdown supports keyboard, checkmark, Escape and outside clicks", () => {
    wrap(
      <>
        <LanguageSwitcher variant="dropdown" />
        <button>outside</button>
      </>,
    );
    const trigger = screen.getByRole("button", { name: "Language" });
    expect(trigger.textContent).toContain("English");
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    const listbox = screen.getByRole("listbox");
    expect(document.activeElement).toBe(listbox);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const selected = screen.getByRole("option", { selected: true });
    expect(selected.getAttribute("data-keytra-option")).toBe("en");
    expect(selected.querySelector("[data-keytra-check]")).not.toBeNull();

    fireEvent.keyDown(listbox, { key: "ArrowDown" });
    fireEvent.keyDown(listbox, { key: "ArrowDown" });
    expect(listbox.getAttribute("aria-activedescendant")).toBe(
      screen.getAllByRole("option")[2]!.id,
    );
    fireEvent.keyDown(listbox, { key: "Enter" });
    expect(locale()).toBe("fr");
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(trigger);

    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.click(trigger);
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(screen.queryByRole("listbox")).toBeNull();

    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("option", { name: /Deutsch/ }));
    expect(locale()).toBe("de");
  });

  it("uses renderOption", () => {
    wrap(<LanguageSwitcher variant="dropdown" renderOption={(o) => <b>{o.code}!</b>} />);
    expect(screen.getByRole("button", { name: "Language" }).querySelector("b")?.textContent).toBe(
      "en!",
    );
  });
});
