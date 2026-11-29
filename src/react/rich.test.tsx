// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KeytraProvider } from "./provider";
import { useT } from "./hooks";
import { Trans } from "./trans";

const messages = {
  legal: {
    accept:
      "Akzeptiere die <terms>AGB</terms> und <privacy>Datenschutz</privacy>.<br/>Danke {name}",
    unknown: "<blink>Hi</blink> <script>alert(1)</script>",
    items_one: "<b>{count}</b> Artikel",
    items_other: "<b>{count}</b> Artikel (mehrere)",
  },
};

function Legal({ name }: { name: string }) {
  const t = useT("legal");
  return (
    <p data-testid="out">
      {t.rich(
        "accept",
        {
          terms: <a href="/agb" />,
          privacy: (chunks) => <em>{chunks}</em>,
          br: <br />,
        },
        { name },
      )}
    </p>
  );
}

const wrap = (ui: ReactNode) =>
  render(
    <KeytraProvider locale="de" messages={messages}>
      {ui}
    </KeytraProvider>,
  );

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("rich text", () => {
  it("renders t.rich with elements, functions and self-closing tags without key warnings", () => {
    const error = vi.spyOn(console, "error");
    wrap(<Legal name="Luca" />);
    expect(screen.getByTestId("out").innerHTML).toBe(
      'Akzeptiere die <a href="/agb">AGB</a> und <em>Datenschutz</em>.<br>Danke Luca',
    );
    expect(error).not.toHaveBeenCalled();
  });

  it("escapes param values and unknown tags instead of injecting HTML", () => {
    wrap(<Legal name="<img src=x onerror=alert(1)>" />);
    const out = screen.getByTestId("out");
    expect(out.querySelector("img")).toBeNull();
    expect(out.textContent).toContain("Danke <img src=x onerror=alert(1)>");

    const { container } = wrap(<Trans namespace="legal" i18nKey="unknown" />);
    expect(container.querySelector("script, blink")).toBeNull();
    expect(container.textContent).toBe("<blink>Hi</blink> <script>alert(1)</script>");
  });

  it("renders <Trans> with values, components and plurals", () => {
    const { container } = wrap(
      <Trans i18nKey="legal.items" values={{ count: 3 }} components={{ b: <strong /> }} />,
    );
    expect(container.innerHTML).toBe("<strong>3</strong> Artikel (mehrere)");
  });
});
