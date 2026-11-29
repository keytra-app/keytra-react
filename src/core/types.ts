export type TranslationParams = Record<string, string | number>;

export interface TranslationMessages {
  [key: string]: string | TranslationMessages;
}

/**
 * Augment with your source messages to type every `t()` call:
 *
 * declare module "@keytra/react" {
 *   interface KeytraRegister {
 *     messages: typeof import("./locales/en/default.json");
 *   }
 * }
 */
export interface KeytraRegister {}

export type DotPaths<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : T[K] extends object
      ? `${K}.${DotPaths<T[K]>}`
      : never;
}[keyof T & string];

export type MessageKey = KeytraRegister extends { messages: infer M } ? DotPaths<M> : string;

type Prefixes<K extends string> = K extends `${infer Head}.${infer Rest}`
  ? Head | `${Head}.${Prefixes<Rest>}`
  : never;

type StripPrefix<K extends string, N extends string> = K extends `${N}.${infer Rest}`
  ? Rest
  : never;

export type Namespace<K extends string = MessageKey> = string extends K ? string : Prefixes<K>;

export type ScopedKey<K extends string, N extends string | undefined> = N extends string
  ? string extends K
    ? string
    : StripPrefix<K, N>
  : K;

export type TranslateFn<K extends string = MessageKey> = (
  key: K,
  params?: TranslationParams,
) => string;

export type MissingKeyHandler = (key: string, locale: string) => void;

export interface TranslatorOptions<N extends string | undefined = undefined> {
  locale: string;
  messages: TranslationMessages;
  fallbackMessages?: TranslationMessages;
  onMissingKey?: MissingKeyHandler;
  /** Prefix for every key: `namespace: "auth"` makes `t("login")` resolve `auth.login`. */
  namespace?: N;
}

export type CreateTranslator<K extends string = MessageKey> = <
  N extends Namespace<K> | undefined = undefined,
>(
  options: TranslatorOptions<N>,
) => TranslateFn<ScopedKey<K, N>>;
