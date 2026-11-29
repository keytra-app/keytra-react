import { headers } from "next/headers";
import { getDirection, getFormatter, getTranslations, resolveLocale } from "@/locales";
import { ClientDemo } from "./client-demo";

// A Server Component: it runs on every request and never ships to the browser.
export default async function Page() {
  // 1. Pick the locale from the request's Accept-Language header ("de-DE,de;q=0.9" -> "de").
  const locale = resolveLocale(await headers());
  // 2. Get a type-checked `t` for that locale. Synchronous: the messages are bundled.
  const t = getTranslations(locale);
  const format = getFormatter(locale);

  return (
    <main>
      <h1>{t("title")}</h1>
      <p>{t("intro")}</p>

      <section className="card" dir={getDirection(locale)}>
        <h2>{t("server.title")}</h2>
        <p>{t("server.detected", { locale })}</p>
        <p>{t("server.today", { date: format.date(new Date(), { dateStyle: "full" }) })}</p>
        <p className="muted">{t.rich("server.explain", { code: <code /> })}</p>
      </section>

      <ClientDemo />
    </main>
  );
}
