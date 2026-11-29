import { createClient, type LocaleStatus } from "../client";
import { loadConfig, type GlobalOptions } from "../load-config";

function table(locales: LocaleStatus[]): string {
  const rows = [
    ["LOCALE", "PROGRESS", "TRANSLATED", "OUTDATED", "MISSING"],
    ...locales.map((l) =>
      [l.code, `${l.percentage}%`, l.translated, l.outdated, l.missing].map(String),
    ),
  ];
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((row) => row[i]!.length)));
  // Locale left-aligned, numbers right-aligned.
  return rows
    .map((row) => row.map((c, i) => (i ? c.padStart(widths[i]!) : c.padEnd(widths[i]!))).join("  "))
    .join("\n");
}

export async function status({
  failOnIncomplete,
  ...options
}: GlobalOptions & { failOnIncomplete: boolean }): Promise<void> {
  const { locales } = await createClient(await loadConfig(options)).status();
  console.log(locales.length ? table(locales) : "The project has no target locales.");

  const incomplete = locales.filter((l) => l.missing > 0 || l.outdated > 0);
  if (failOnIncomplete && incomplete.length) {
    throw new Error(`Incomplete translations: ${incomplete.map((l) => l.code).join(", ")}`);
  }
}
