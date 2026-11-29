"use client";

import { LanguageSwitcher, useFormatter, useKeytra, useT } from "@keytra/react";
import { useState } from "react";

// A Client Component: it reads the locale from <KeytraProvider> in the layout.
// Switching the language here re-renders only client components; the server half
// above keeps the locale of the request.
export function ClientDemo() {
  const t = useT("client"); // keys below "client.", e.g. t("title") -> "client.title"
  const { locale } = useKeytra();
  const format = useFormatter();
  const [count, setCount] = useState(0);

  return (
    <section className="card">
      <h2>{t("title")}</h2>
      <p>{t("hint")}</p>
      <LanguageSwitcher ariaLabel={t("language")} />
      <p>{t("current", { locale })}</p>
      {/* Plural: "clicks_one" / "clicks_other", picked by Intl.PluralRules. */}
      <button type="button" onClick={() => setCount((c) => c + 1)}>
        {t("clicks", { count })}
      </button>
      <p>{t("price", { price: format.currency(19.99, "EUR") })}</p>
    </section>
  );
}
