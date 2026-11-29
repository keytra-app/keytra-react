import { useMemo } from "react";
import { scopeTranslate, translatorFor } from "../core/translator";
import type {
  CreateTranslator,
  DotPaths,
  MessageKey,
  Namespace,
  ScopedKey,
  TranslateFn,
} from "../core/types";
import { useKeytraContext } from "./context";

export interface KeytraState<K extends string = MessageKey> {
  locale: string;
  setLocale: (locale: string) => void;
  t: TranslateFn<K>;
  hasKey: (key: K) => boolean;
}

export interface KeytraBindings<K extends string> {
  useT: <N extends Namespace<K> | undefined = undefined>(
    namespace?: N,
  ) => TranslateFn<ScopedKey<K, N>>;
  useKeytra: () => KeytraState<K>;
  createTranslator: CreateTranslator<K>;
}

function useScopedTranslate(namespace?: string): TranslateFn<string> {
  const { lookup } = useKeytraContext();
  return useMemo(() => scopeTranslate(lookup, namespace), [lookup, namespace]);
}

function useKeytraState(): KeytraState<string> {
  const { lookup, setLocale } = useKeytraContext();
  const t = useScopedTranslate();
  return useMemo(
    () => ({ locale: lookup.locale, setLocale, t, hasKey: lookup.has }),
    [lookup, setLocale, t],
  );
}

export const useT: KeytraBindings<MessageKey>["useT"] = useScopedTranslate;
export const useKeytra: KeytraBindings<MessageKey>["useKeytra"] = useKeytraState;

/** Typed hooks without global module augmentation: `createKeytra<typeof en>()`. */
export function createKeytra<TMessages>(): KeytraBindings<DotPaths<TMessages>> {
  return { useT: useScopedTranslate, useKeytra: useKeytraState, createTranslator: translatorFor };
}
