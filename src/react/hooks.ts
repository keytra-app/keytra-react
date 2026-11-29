import { useMemo } from "react";
import { getLocaleDirection, type Formatter } from "../core/formatter";
import { translatorFor } from "../core/translator";
import type {
  CreateTranslator,
  DotPaths,
  LooseParams,
  MessageParams,
  Namespace,
  ScopedParams,
} from "../core/types";
import { inspectableRich } from "./dev-tools";
import { useKeytraContext } from "./provider";
import { richTranslator, type RichTranslateFn, type UntypedRichTranslate } from "./rich";

export interface KeytraState<M = MessageParams> {
  /** The rendered locale; it switches once the requested locale's messages are loaded. */
  locale: string;
  locales: readonly string[];
  dir: "ltr" | "rtl";
  isLoadingLocale: boolean;
  setLocale: (locale: string) => void;
  t: RichTranslateFn<M>;
  hasKey: (key: keyof M & string) => boolean;
  format: Formatter;
}

export interface KeytraBindings<M> {
  useT: <N extends Namespace<M> | undefined = undefined>(
    namespace?: N,
  ) => RichTranslateFn<ScopedParams<M, N>>;
  useKeytra: () => KeytraState<M>;
  createTranslator: CreateTranslator<M>;
}

interface UntypedBindings {
  useT: (namespace?: string) => UntypedRichTranslate;
  useKeytra: () => Omit<KeytraState<LooseParams<string>>, "t"> & { t: UntypedRichTranslate };
  createTranslator: typeof translatorFor;
}

export function useScopedTranslate(namespace?: string): UntypedRichTranslate {
  const { lookup, devTools } = useKeytraContext();
  return useMemo(() => {
    const t = richTranslator(lookup, namespace);
    return devTools ? inspectableRich(t, lookup, namespace) : t;
  }, [lookup, namespace, devTools]);
}

function useKeytraState(): ReturnType<UntypedBindings["useKeytra"]> {
  const { lookup, locales, isLoadingLocale, setLocale, format } = useKeytraContext();
  const t = useScopedTranslate();
  return useMemo(
    () => ({
      locale: lookup.locale,
      locales,
      dir: getLocaleDirection(lookup.locale),
      isLoadingLocale,
      setLocale,
      t,
      hasKey: lookup.has,
      format,
    }),
    [lookup, locales, isLoadingLocale, setLocale, t, format],
  );
}

/** `Intl` formatters for the rendered locale, shared by every component under the provider. */
export function useFormatter(): Formatter {
  return useKeytraContext().format;
}

const bindings: UntypedBindings = {
  useT: useScopedTranslate,
  useKeytra: useKeytraState,
  createTranslator: translatorFor,
};

// Casts: with a registered `params` map, the untyped runtime is no longer directly assignable.
export const useT = bindings.useT as unknown as KeytraBindings<MessageParams>["useT"];
export const useKeytra =
  bindings.useKeytra as unknown as KeytraBindings<MessageParams>["useKeytra"];

/** Typed hooks without global module augmentation: `createKeytra<typeof en>()`. */
export function createKeytra<TMessages>(): KeytraBindings<LooseParams<DotPaths<TMessages>>> {
  // The runtime is untyped; the key -> params map only exists at compile time.
  return bindings as unknown as KeytraBindings<LooseParams<DotPaths<TMessages>>>;
}
