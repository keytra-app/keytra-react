import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { getLocaleDirection, getLocaleDisplayName } from "../core/formatter";
import { useKeytraContext } from "./provider";

export interface LocaleOption {
  code: string;
  /** `labels[code]`, else the native name (or the name in the current locale). */
  label: string;
  /** Name in the locale itself: `Deutsch`, `Français`. */
  nativeLabel: string;
  dir: "ltr" | "rtl";
  isActive: boolean;
}

export interface LocaleSwitcherOptions {
  labels?: Readonly<Record<string, string>>;
  /** `true`: every locale named in its own language. `false`: in the current locale. @default true */
  displayNamesInNativeLocale?: boolean;
}

export interface LocaleSwitcherState {
  /** The selected locale: the one being loaded, else the rendered one. */
  locale: string;
  options: LocaleOption[];
  isLoading: boolean;
  selectLocale: (locale: string) => void;
}

const capitalize = (name: string, locale: string): string =>
  name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);

/** Headless state for building your own switcher. */
export function useLocaleSwitcher({
  labels,
  displayNamesInNativeLocale = true,
}: LocaleSwitcherOptions = {}): LocaleSwitcherState {
  const { locales, requestedLocale, isLoadingLocale, setLocale, lookup } = useKeytraContext();
  const options = useMemo(
    () =>
      locales.map((code) => {
        const nativeLabel = capitalize(getLocaleDisplayName(code), code);
        const label =
          labels?.[code] ??
          (displayNamesInNativeLocale
            ? nativeLabel
            : capitalize(getLocaleDisplayName(code, lookup.locale), lookup.locale));
        return {
          code,
          label,
          nativeLabel,
          dir: getLocaleDirection(code),
          isActive: code === requestedLocale,
        };
      }),
    [locales, labels, displayNamesInNativeLocale, lookup.locale, requestedLocale],
  );
  return { locale: requestedLocale, options, isLoading: isLoadingLocale, selectLocale: setLocale };
}

export interface LanguageSwitcherProps extends LocaleSwitcherOptions {
  /** @default "select" */
  variant?: "select" | "dropdown";
  /** `DE · Deutsch` */
  showCode?: boolean;
  /** @default "Language" */
  ariaLabel?: string;
  className?: string;
  style?: CSSProperties;
  /** Option content. Inside the native `<select>` only text renders. */
  renderOption?: (option: LocaleOption) => ReactNode;
}

const optionText = (option: LocaleOption, showCode: boolean): string =>
  showCode ? `${option.code.toUpperCase()} · ${option.label}` : option.label;

// Zero specificity (`:where`), so any class or Tailwind utility overrides it.
const DROPDOWN_CSS = `
:where([data-keytra-switcher=dropdown]){position:relative;display:inline-block;font:inherit}
:where([data-keytra-trigger]){display:inline-flex;align-items:center;gap:6px;font:inherit;color:inherit;background:transparent;border:1px solid rgba(127,127,127,.35);border-radius:8px;padding:6px 10px;cursor:pointer}
:where([data-keytra-trigger][aria-busy=true]){opacity:.6}
:where([data-keytra-menu]){position:absolute;z-index:50;top:100%;left:0;min-width:100%;margin:4px 0 0;padding:4px;list-style:none;background:Canvas;color:CanvasText;border:1px solid rgba(127,127,127,.35);border-radius:8px;box-shadow:0 8px 24px rgba(0,0,0,.12);outline:none}
:where([data-keytra-option]){display:flex;align-items:center;justify-content:space-between;gap:12px;padding:6px 10px;border-radius:6px;cursor:pointer;white-space:nowrap}
:where([data-keytra-option][data-highlighted]){background:rgba(127,127,127,.15)}
:where([data-keytra-check]){visibility:hidden}
:where([data-keytra-option][aria-selected=true] [data-keytra-check]){visibility:visible}
`;

export function LanguageSwitcher({
  variant = "select",
  showCode = false,
  ariaLabel = "Language",
  className,
  style,
  renderOption,
  ...options
}: LanguageSwitcherProps) {
  const switcher = useLocaleSwitcher(options);
  const content = (option: LocaleOption): ReactNode =>
    renderOption ? renderOption(option) : optionText(option, showCode);

  if (variant === "dropdown") {
    return (
      <Dropdown
        switcher={switcher}
        content={content}
        ariaLabel={ariaLabel}
        className={className}
        style={style}
      />
    );
  }
  return (
    <select
      data-keytra-switcher="select"
      aria-label={ariaLabel}
      aria-busy={switcher.isLoading}
      className={className}
      style={style}
      value={switcher.locale}
      onChange={(event) => switcher.selectLocale(event.target.value)}
    >
      {switcher.options.map((option) => (
        <option key={option.code} value={option.code} lang={option.code} dir={option.dir}>
          {content(option)}
        </option>
      ))}
    </select>
  );
}

interface DropdownProps {
  switcher: LocaleSwitcherState;
  content: (option: LocaleOption) => ReactNode;
  ariaLabel: string;
  className: string | undefined;
  style: CSSProperties | undefined;
}

function Dropdown({ switcher, content, ariaLabel, className, style }: DropdownProps) {
  const { options, selectLocale, isLoading } = switcher;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const activeIndex = Math.max(
    0,
    options.findIndex((option) => option.isActive),
  );
  const active = options[activeIndex];

  useEffect(() => {
    if (!open) return;
    menu.current?.focus();
    const onPointerDown = (event: PointerEvent | MouseEvent): void => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  const openMenu = (index = activeIndex): void => {
    setHighlighted(index);
    setOpen(true);
  };
  const close = (): void => {
    setOpen(false);
    trigger.current?.focus();
  };
  const choose = (index: number): void => {
    const option = options[index];
    if (option) selectLocale(option.code);
    close();
  };

  const onTriggerKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu();
    }
  };
  const onMenuKeyDown = (event: KeyboardEvent): void => {
    const last = options.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: highlighted >= last ? 0 : highlighted + 1,
      ArrowUp: highlighted <= 0 ? last : highlighted - 1,
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      setHighlighted(moves[event.key]!);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(highlighted);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") setOpen(false);
  };

  const optionId = (index: number): string => `${id}-option-${index}`;
  return (
    <div data-keytra-switcher="dropdown" ref={root} className={className} style={style}>
      <style>{DROPDOWN_CSS}</style>
      <button
        type="button"
        ref={trigger}
        data-keytra-trigger=""
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-menu` : undefined}
        aria-label={ariaLabel}
        aria-busy={isLoading}
        onClick={() => (open ? setOpen(false) : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        {active && (
          <span lang={active.code} dir={active.dir}>
            {content(active)}
          </span>
        )}
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <ul
          ref={menu}
          id={`${id}-menu`}
          role="listbox"
          tabIndex={-1}
          data-keytra-menu=""
          aria-label={ariaLabel}
          aria-activedescendant={optionId(highlighted)}
          onKeyDown={onMenuKeyDown}
        >
          {options.map((option, index) => (
            <li
              key={option.code}
              id={optionId(index)}
              role="option"
              lang={option.code}
              dir={option.dir}
              aria-selected={option.isActive}
              data-keytra-option={option.code}
              data-active={option.isActive || undefined}
              data-highlighted={index === highlighted || undefined}
              onMouseEnter={() => setHighlighted(index)}
              onClick={() => choose(index)}
            >
              <span>{content(option)}</span>
              <span data-keytra-check="" aria-hidden="true">
                ✓
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
