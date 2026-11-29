// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeytraProvider } from "./provider";
import { useKeytra, useT } from "./hooks";

const catalogs: Record<string, { auth: { login: string } }> = {
  de: { auth: { login: "Anmelden" } },
  fr: { auth: { login: "Connexion" } },
};

function Consumer() {
  const t = useT("auth");
  const { locale, setLocale, hasKey } = useKeytra();
  return (
    <>
      <p data-testid="out">{`${locale}|${t("login")}|${hasKey("auth.login")}|${hasKey("x")}`}</p>
      <button onClick={() => setLocale("fr")}>switch</button>
    </>
  );
}

function App() {
  const [locale, setLocale] = useState("de");
  return (
    <KeytraProvider locale={locale} messages={catalogs[locale]!} onLocaleChange={setLocale}>
      <Consumer />
    </KeytraProvider>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("react bindings", () => {
  it("provides translations and switches the locale", () => {
    render(<App />);
    expect(screen.getByTestId("out").textContent).toBe("de|Anmelden|true|false");
    fireEvent.click(screen.getByText("switch"));
    expect(screen.getByTestId("out").textContent).toBe("fr|Connexion|true|false");
  });

  it("uses fallbackMessages", () => {
    render(
      <KeytraProvider locale="de" messages={{}} fallbackMessages={catalogs.fr!}>
        <Consumer />
      </KeytraProvider>,
    );
    expect(screen.getByTestId("out").textContent).toBe("de|Connexion|false|false");
  });

  it("throws outside the provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Consumer />)).toThrow("inside <KeytraProvider>");
  });
});
