import { describe, expect, it } from "vitest";
import { createFormatter, getLocaleDirection, getLocaleDisplayName } from "./formatter";

const NBSP = / /g;
const now = Date.UTC(2026, 0, 15, 12);

describe("createFormatter", () => {
  it("formats numbers and currencies per locale", () => {
    const de = createFormatter("de-DE");
    expect(de.number(1234567.891)).toBe("1.234.567,891");
    expect(de.number(0.5, { style: "percent" })).toBe("50 %".replace(" ", " "));
    expect(de.currency(1234.5, "EUR").replace(NBSP, " ")).toBe("1.234,50 €");
    expect(createFormatter("en-US").currency(1234.5, "USD")).toBe("$1,234.50");
  });

  it("formats dates from Date, number and string", () => {
    const en = createFormatter("en-US");
    const options = { dateStyle: "medium", timeZone: "UTC" } as const;
    expect(en.date(new Date(now), options)).toBe("Jan 15, 2026");
    expect(en.date(now, options)).toBe("Jan 15, 2026");
    expect(en.date("2026-01-15T12:00:00Z", options)).toBe("Jan 15, 2026");
  });

  it("picks the relative time unit automatically", () => {
    const en = createFormatter("en");
    const at = (seconds: number) => en.relativeTime(now + seconds * 1000, now);
    expect(at(0)).toBe("now");
    expect(at(-30)).toBe("30 seconds ago");
    expect(at(5 * 60)).toBe("in 5 minutes");
    expect(at(-3 * 3600)).toBe("3 hours ago");
    expect(at(-86_400)).toBe("yesterday");
    expect(at(3 * 86_400)).toBe("in 3 days");
    expect(at(14 * 86_400)).toBe("in 2 weeks");
    expect(at(-60 * 86_400)).toBe("2 months ago");
    expect(at(3 * 365 * 86_400)).toBe("in 3 years");
    expect(createFormatter("de").relativeTime(new Date(now - 2 * 86_400_000), new Date(now))).toBe(
      "vorgestern",
    );
  });
});

describe("locale helpers", () => {
  it("detects RTL languages including region subtags", () => {
    for (const locale of [
      "ar",
      "ar-SA",
      "he",
      "fa-IR",
      "ur",
      "ps",
      "sd",
      "yi",
      "dv",
      "ckb",
      "AR_eg",
    ]) {
      expect(getLocaleDirection(locale)).toBe("rtl");
    }
    for (const locale of ["en", "de-DE", "arn", "fr", ""])
      expect(getLocaleDirection(locale)).toBe("ltr");
  });

  it("returns display names with an uppercase fallback", () => {
    expect(getLocaleDisplayName("de")).toBe("Deutsch");
    expect(getLocaleDisplayName("de", "en")).toBe("German");
    expect(getLocaleDisplayName("xx")).toBe("XX");
    expect(getLocaleDisplayName("not a locale!")).toBe("NOT A LOCALE!");
  });
});
