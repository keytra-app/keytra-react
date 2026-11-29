// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DevToolsOptions } from "./dev-tools";
import { useT } from "./hooks";
import { KeytraProvider } from "./provider";
import { Trans } from "./trans";

const messages = { home: { title: "Willkommen", terms: "Lies die <b>AGB</b>" } };

function Page() {
  const t = useT("home");
  return (
    <>
      <input data-testid="input" placeholder={t("title")} title={t("subtitle")} />
      <p data-testid="rich">{t.rich("terms", { b: <b /> })}</p>
      <Trans i18nKey="home.cta" />
    </>
  );
}

const devTools: DevToolsOptions = { keytraUrl: "https://keytra.test/", project: "web" };
const wrap = (option: boolean | DevToolsOptions = devTools) =>
  render(
    <KeytraProvider locale="de" messages={messages} devTools={option}>
      <Page />
    </KeytraProvider>,
  );

const flush = () => act(async () => {});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("dev tools", () => {
  it("adds nothing when disabled, and is off in production unless enabled", async () => {
    const { container, unmount } = wrap(false);
    expect(container.querySelector("[data-keytra-key]")).toBeNull();
    expect(screen.queryByText(/Keytra ·/)).toBeNull();
    unmount();

    vi.stubEnv("NODE_ENV", "production");
    wrap(true).unmount();
    await flush();
    expect(screen.queryByText(/Keytra ·/)).toBeNull();
    wrap({ ...devTools, enabled: true });
    await flush();
    expect(screen.getByText(/Keytra ·/)).toBeTruthy();
  });

  it("keeps t() a string and marks rich output with data-keytra-key", async () => {
    const { container } = wrap();
    const input = screen.getByTestId("input");
    expect(input.getAttribute("placeholder")).toBe("Willkommen");
    expect(input.getAttribute("title")).toBe("home.subtitle");
    const rich = container.querySelector('[data-keytra-key="home.terms"]');
    expect(rich?.innerHTML).toBe("Lies die <b>AGB</b>");
    expect(rich?.hasAttribute("data-keytra-missing")).toBe(false);
    expect(
      container.querySelector('[data-keytra-key="home.cta"]')?.hasAttribute("data-keytra-missing"),
    ).toBe(true);
  });

  it("counts missing keys and lists them with links and search", async () => {
    wrap();
    await flush();
    const pill = screen.getByRole("button", { name: "Keytra · de · 2 missing" });
    fireEvent.click(pill);
    const links = screen.getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
    expect(links).toEqual([
      ["home.cta", "https://keytra.test/projects/web/translate/de?key=home.cta"],
      ["home.subtitle", "https://keytra.test/projects/web/translate/de?key=home.subtitle"],
      ["home.terms", "https://keytra.test/projects/web/translate/de?key=home.terms"],
      ["home.title", "https://keytra.test/projects/web/translate/de?key=home.title"],
    ]);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search keys" }), {
      target: { value: "SUB" },
    });
    expect(screen.getAllByRole("link").map((a) => a.textContent)).toEqual(["home.subtitle"]);
  });

  it("opens the key in Keytra on Alt+click and in inspect mode", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const { container } = wrap();
    await flush();
    const rich = container.querySelector<HTMLElement>('[data-keytra-key="home.terms"] b')!;

    fireEvent.click(rich);
    expect(open).not.toHaveBeenCalled();
    fireEvent.click(rich, { altKey: true });
    expect(open).toHaveBeenLastCalledWith(
      "https://keytra.test/projects/web/translate/de?key=home.terms",
      "_blank",
      "noopener,noreferrer",
    );

    fireEvent.click(screen.getByRole("button", { name: "Inspect" }));
    expect(document.documentElement.hasAttribute("data-keytra-inspect")).toBe(true);
    fireEvent.click(container.querySelector('[data-keytra-key="home.cta"]')!);
    expect(open).toHaveBeenLastCalledWith(
      "https://keytra.test/projects/web/translate/de?key=home.cta",
      "_blank",
      "noopener,noreferrer",
    );
  });
});
