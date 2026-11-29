export interface KeytraPaths {
  /** Source-locale file pattern, e.g. `locales/{locale}/{namespace}.json`. */
  source: string;
  /** Target-locale file pattern; defaults to `source`. */
  output?: string;
  /** Code directory that `keytra check` and `keytra extract` scan. @default "src" */
  src?: string;
}

export interface KeytraConfig {
  url: string;
  project: string;
  /** Falls back to `KEYTRA_API_KEY` in the CLI. */
  apiKey?: string;
  /** @default "en" */
  sourceLocale?: string;
  /** Empty or omitted pulls every target locale configured on the Keytra server. */
  locales?: string[];
  /** @default ["default"] */
  namespaces?: string[];
  paths: KeytraPaths;
  /** @default "nested" */
  format?: "nested" | "flat";
  /** @default "source" */
  fallback?: "source" | "empty";
  /** @default 2 */
  indent?: number;
  /** `push` deletes server keys (and their translations) missing from the source files. @default false */
  prune?: boolean;
  /** Path for a separate `.d.ts` with the key types; by default they live in `generate`. */
  types?: string | false;
  /**
   * Generated module with `keytra` props for `<KeytraProvider {...keytra}>`, server helpers
   * and key types, or `false` to skip it. @default "<output directory>/index.ts"
   */
  generate?: string | false;
}

export function defineConfig(config: KeytraConfig): KeytraConfig {
  return config;
}
