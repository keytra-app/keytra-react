export type TranslationParams = Record<string, string | number>;

export interface TranslationMessages {
  [key: string]: string | TranslationMessages;
}

/**
 * Augment to type every `t()` call. `pnpm keytra pull` generates this; any one field is enough:
 *
 * declare module "@keytra/react" {
 *   interface KeytraRegister {
 *     // Strictest: keys plus their placeholders. `never` means "no params".
 *     params: { "home.welcome": { name: string | number }; "nav.save": never };
 *     // Or keys only (params stay optional and untyped):
 *     keys: "home.welcome" | "nav.save";
 *     // Or the source messages themselves:
 *     messages: typeof import("./locales/en/default.json");
 *   }
 * }
 */
export interface KeytraRegister {}

export type PluralCategory = Intl.LDMLPluralRule;

/** `items_one` and `items_other` are both called as `t("items", { count })`. */
type PluralBase<K extends string> = K extends `${infer Base}_${PluralCategory}` ? Base : K;

/** Dot paths of a message tree; plural objects (`{ one, other }`) and `_one` suffixes collapse to their base key. */
export type DotPaths<T> = {
  [K in keyof T & string]: T[K] extends string
    ? PluralBase<K>
    : T[K] extends object
      ? keyof T[K] extends PluralCategory
        ? K
        : `${K}.${DotPaths<T[K]>}`
      : never;
}[keyof T & string];

/** Key -> params map for keys whose placeholders are unknown: params stay optional. */
export type LooseParams<K extends string> = Record<K, TranslationParams | undefined>;

/** Key -> params map of the registered messages (`never` = no params, `undefined` in the type = optional). */
export type MessageParams = KeytraRegister extends { params: infer P }
  ? P
  : KeytraRegister extends { keys: infer K extends string }
    ? LooseParams<K>
    : KeytraRegister extends { messages: infer M }
      ? LooseParams<DotPaths<M>>
      : LooseParams<string>;

export type MessageKey = keyof MessageParams & string;

/** The arguments after the key: none, optional or required params. */
export type ParamsArgs<P> = [P] extends [never]
  ? []
  : undefined extends P
    ? [params?: P]
    : [params: P];

type Prefixes<K extends string> = K extends `${infer Head}.${infer Rest}`
  ? Head | `${Head}.${Prefixes<Rest>}`
  : never;

export type Namespace<M = MessageParams> = string extends keyof M
  ? string
  : Prefixes<keyof M & string>;

/** Keys under `N.`, with the prefix stripped and their params kept. */
export type ScopedParams<M, N extends string | undefined> = N extends string
  ? string extends keyof M
    ? M
    : { [K in keyof M & string as K extends `${N}.${infer Rest}` ? Rest : never]: M[K] }
  : M;

export type TranslateFn<M = MessageParams> = <K extends keyof M & string>(
  key: K,
  ...params: ParamsArgs<M[K]>
) => string;

/** Runtime shape behind every typed `TranslateFn`. */
export type UntypedTranslate = (key: string, params?: TranslationParams) => string;

export type MissingKeyHandler = (key: string, locale: string) => void;

export interface TranslatorOptions<N extends string | undefined = undefined> {
  locale: string;
  messages: TranslationMessages;
  fallbackMessages?: TranslationMessages;
  onMissingKey?: MissingKeyHandler;
  /** Prefix for every key: `namespace: "auth"` makes `t("login")` resolve `auth.login`. */
  namespace?: N;
}

export type CreateTranslator<M = MessageParams> = <N extends Namespace<M> | undefined = undefined>(
  options: TranslatorOptions<N>,
) => TranslateFn<ScopedParams<M, N>>;
