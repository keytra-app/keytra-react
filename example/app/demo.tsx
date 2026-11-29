"use client";

import { LanguageSwitcher, useFormatter, useKeytra, useT } from "@keytra/react";
import { useState } from "react";

// A Client Component: it reads the locale from <KeytraProvider> in the layout and
// re-renders as soon as the language changes.
export function Demo() {
  const t = useT();
  const { locale } = useKeytra();
  const format = useFormatter();
  const [count, setCount] = useState(0);

  return (
    <>
      <h1>{t("title")}</h1>
      <p>{t("intro")}</p>

      <section className="card">
        <LanguageSwitcher ariaLabel={t("language")} />
        <p>{t("current", { locale })}</p>
        {/* Plural: "clicks_one" / "clicks_other", picked by Intl.PluralRules. */}
        <button type="button" onClick={() => setCount((c) => c + 1)}>
          {t("clicks", { count })}
        </button>
        <p>{t("price", { price: format.currency(19.99, "EUR") })}</p>
        <p className="muted">{t.rich("note", { code: <code /> })}</p>
      </section>
    </>
  );
}
