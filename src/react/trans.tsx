import type { TranslationParams } from "../core/types";
import { useScopedTranslate } from "./hooks";
import type { RichComponents } from "./rich";

export interface TransProps {
  i18nKey: string;
  namespace?: string;
  values?: TranslationParams;
  components?: RichComponents;
}

const NO_COMPONENTS: RichComponents = {};

/** `<Trans i18nKey="legal.accept" components={{ terms: <a href="/agb" /> }} />` */
export function Trans({ i18nKey, namespace, values, components = NO_COMPONENTS }: TransProps) {
  const t = useScopedTranslate(namespace);
  return <>{t.rich(i18nKey, components, values)}</>;
}
