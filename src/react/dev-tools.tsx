import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { Lookup } from "../core/translator";
import { useKeytraContext } from "./provider";
import type { UntypedRichTranslate } from "./rich";

export interface DevToolsOptions {
  /** Defaults to `true`, except when `NODE_ENV === "production"`. */
  enabled?: boolean;
  /** Keytra app URL, e.g. `https://keytra.example.com`. Links need it and `project`. */
  keytraUrl?: string;
  project?: string;
  /** Outline `t.rich` / `<Trans>` output whose key is missing in the current locale. */
  highlightMissing?: boolean;
}

/** Keys resolved on this page for the current locale; `true` = missing. */
export interface DevRegistry {
  track: (locale: string, key: string, missing: boolean) => void;
  entries: () => Array<[key: string, missing: boolean]>;
  subscribe: (listener: () => void) => () => void;
}

export interface DevToolsConfig {
  keytraUrl: string | undefined;
  project: string | undefined;
  highlightMissing: boolean;
  registry: DevRegistry;
}

function isProduction(): boolean {
  try {
    // Bundlers inline this; without one `process` is undefined and we are not in a production build.
    return process.env.NODE_ENV === "production";
  } catch {
    return false;
  }
}

export function createDevRegistry(): DevRegistry {
  let locale = "";
  const keys = new Map<string, boolean>();
  const listeners = new Set<() => void>();
  let scheduled = false;
  // `track` runs during render; listeners update state, so they must run after it.
  const emit = (): void => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      for (const listener of listeners) listener();
    });
  };
  return {
    track(nextLocale, key, missing) {
      if (nextLocale !== locale) {
        locale = nextLocale;
        keys.clear();
      }
      const known = keys.get(key);
      if (known === true || known === missing) return;
      keys.set(key, missing);
      emit();
    },
    entries: () => [...keys],
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useDevTools(option: boolean | DevToolsOptions | undefined): DevToolsConfig | null {
  const options = option === true ? {} : option || undefined;
  const enabled = options ? (options.enabled ?? !isProduction()) : false;
  const { keytraUrl, project, highlightMissing = false } = options ?? {};
  const [registry] = useState(createDevRegistry);
  return useMemo(
    () => (enabled ? { keytraUrl, project, highlightMissing, registry } : null),
    [enabled, keytraUrl, project, highlightMissing, registry],
  );
}

/** Wraps a lookup so every resolved key (and every miss) lands in the registry. */
export function trackLookup(lookup: Lookup, registry: DevRegistry): Lookup {
  return {
    ...lookup,
    resolve: (key, count) => {
      registry.track(lookup.locale, key, false);
      return lookup.resolve(key, count);
    },
  };
}

export function keytraKeyUrl(
  config: Pick<DevToolsConfig, "keytraUrl" | "project">,
  locale: string,
  key: string,
): string | null {
  if (!config.keytraUrl || !config.project) return null;
  const base = config.keytraUrl.replace(/\/+$/, "");
  return `${base}/projects/${encodeURIComponent(config.project)}/translate/${encodeURIComponent(locale)}?key=${encodeURIComponent(key)}`;
}

/** `t.rich` output gets a `data-keytra-key` wrapper for Alt+click; `t()` keeps returning strings. */
export function inspectableRich(
  t: UntypedRichTranslate,
  lookup: Lookup,
  namespace?: string,
): UntypedRichTranslate {
  const prefix = namespace ? `${namespace}.` : "";
  const rich = t.rich;
  return Object.assign(t, {
    rich: (...args: Parameters<typeof rich>) => {
      const key = prefix + args[0];
      const nodes = rich(...args);
      return [
        <span
          key={key}
          data-keytra-key={key}
          data-keytra-missing={lookup.has(key) ? undefined : ""}
        >
          {nodes}
        </span>,
      ];
    },
  });
}

const css = (highlightMissing: boolean): string => `
html[data-keytra-inspect] [data-keytra-key]{outline:1px dashed #6366f1;outline-offset:2px;cursor:pointer}
html[data-keytra-inspect] [data-keytra-key]:hover{outline:2px solid #6366f1}
${highlightMissing ? "[data-keytra-missing]{outline:2px solid #ef4444;outline-offset:2px}" : ""}
[data-keytra-devtools] *{box-sizing:border-box}
[data-keytra-devtools] button{font:inherit;color:inherit;background:none;border:0;padding:6px 10px;border-radius:999px;cursor:pointer}
[data-keytra-devtools] button[aria-pressed=true]{background:#6366f1}
[data-keytra-devtools] a{color:#a5b4fc;text-decoration:none}
[data-keytra-devtools] a:hover{text-decoration:underline}
`;

const surface: CSSProperties = {
  background: "#111827",
  color: "#f9fafb",
  boxShadow: "0 8px 24px rgba(0,0,0,.25)",
};

const rootStyle: CSSProperties = {
  position: "fixed",
  right: 16,
  bottom: 16,
  zIndex: 2147483647,
  display: "flex",
  flexDirection: "column",
  alignItems: "flex-end",
  gap: 8,
  font: "12px/1.4 ui-sans-serif, system-ui, sans-serif",
};

const panelStyle: CSSProperties = {
  ...surface,
  width: 360,
  maxHeight: "60vh",
  display: "flex",
  flexDirection: "column",
  borderRadius: 12,
  padding: 8,
  gap: 8,
};

const inputStyle: CSSProperties = {
  font: "inherit",
  width: "100%",
  padding: "6px 8px",
  borderRadius: 6,
  border: "1px solid #374151",
  background: "#1f2937",
  color: "inherit",
};

const listStyle: CSSProperties = { listStyle: "none", margin: 0, padding: 0, overflowY: "auto" };
const itemStyle: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: 8,
  padding: "4px 6px",
  wordBreak: "break-all",
};
const missingBadge: CSSProperties = { color: "#fca5a5", whiteSpace: "nowrap" };
const pillStyle: CSSProperties = { ...surface, display: "flex", borderRadius: 999, padding: 2 };

/** Floating pill + key inspector. Rendered by `KeytraProvider` only when `devTools` is enabled. */
export function DevTools() {
  const { devTools, lookup } = useKeytraContext();
  const locale = lookup.locale;
  const [mounted, setMounted] = useState(false);
  const [keys, setKeys] = useState<Array<[string, boolean]>>([]);
  const [open, setOpen] = useState(false);
  const [inspectToggle, setInspectToggle] = useState(false);
  const [altHeld, setAltHeld] = useState(false);
  const [query, setQuery] = useState("");
  const inspecting = inspectToggle || altHeld;

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!devTools) return;
    const sync = (): void => setKeys(devTools.registry.entries());
    sync();
    return devTools.registry.subscribe(sync);
  }, [devTools]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => setAltHeld(event.altKey);
    const release = (): void => setAltHeld(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("blur", release);
    };
  }, []);

  useEffect(() => {
    if (!inspecting) return;
    const root = document.documentElement;
    root.setAttribute("data-keytra-inspect", "");
    return () => root.removeAttribute("data-keytra-inspect");
  }, [inspecting]);

  useEffect(() => {
    if (!devTools) return;
    const onClick = (event: MouseEvent): void => {
      if (!inspecting && !event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const key = event.target.closest("[data-keytra-key]")?.getAttribute("data-keytra-key");
      const url = key && keytraKeyUrl(devTools, locale, key);
      if (!url) return;
      event.preventDefault();
      event.stopPropagation();
      window.open(url, "_blank", "noopener,noreferrer");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [devTools, inspecting, locale]);

  const sorted = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return keys
      .filter(([key]) => key.toLowerCase().includes(needle))
      .sort(
        ([a, aMissing], [b, bMissing]) => Number(bMissing) - Number(aMissing) || a.localeCompare(b),
      );
  }, [keys, query]);

  // Not on the server or during hydration: the key list only exists after rendering.
  if (!devTools || !mounted) return null;
  const missing = keys.filter(([, isMissing]) => isMissing).length;

  return (
    <div data-keytra-devtools="" style={rootStyle}>
      <style>{css(devTools.highlightMissing)}</style>
      {open && (
        <div
          data-keytra-devtools-panel=""
          role="dialog"
          aria-label="Keytra keys"
          style={panelStyle}
        >
          <input
            type="search"
            aria-label="Search keys"
            placeholder={`Search ${keys.length} keys`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            style={inputStyle}
          />
          <ul style={listStyle}>
            {sorted.map(([key, isMissing]) => {
              const url = keytraKeyUrl(devTools, locale, key);
              return (
                <li key={key} data-keytra-devtools-key={key} style={itemStyle}>
                  {url ? (
                    <a href={url} target="_blank" rel="noopener noreferrer">
                      {key}
                    </a>
                  ) : (
                    <span>{key}</span>
                  )}
                  {isMissing && <span style={missingBadge}>missing</span>}
                </li>
              );
            })}
          </ul>
          {sorted.length === 0 && <p style={{ margin: 0, opacity: 0.7 }}>No keys.</p>}
          {!devTools.project && (
            <p style={{ margin: 0, opacity: 0.7 }}>Set keytraUrl and project to link keys.</p>
          )}
        </div>
      )}
      <div style={pillStyle}>
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
          Keytra · {locale} · {missing} missing
        </button>
        <button
          type="button"
          aria-pressed={inspecting}
          title="Inspect mode (or hold Alt): click a translation to open it in Keytra"
          onClick={() => setInspectToggle(!inspectToggle)}
        >
          Inspect
        </button>
      </div>
    </div>
  );
}
