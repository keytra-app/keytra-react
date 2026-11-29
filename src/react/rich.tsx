import { cloneElement, Fragment, isValidElement, type ReactNode } from "react";
import { parseRich, renderRich } from "../core/rich-text";
import { scopeTemplate, scopeTranslate, type Lookup } from "../core/translator";
import type {
  MessageParams,
  ParamsArgs,
  TranslateFn,
  TranslationParams,
  UntypedTranslate,
} from "../core/types";

/** An element gets the tag's content as children; a function receives it as `chunks`. */
export type RichComponent = ReactNode | ((chunks: ReactNode) => ReactNode);
export type RichComponents = Readonly<Record<string, RichComponent>>;

export type RichTranslateFn<M = MessageParams> = TranslateFn<M> & {
  rich: <K extends keyof M & string>(
    key: K,
    components: RichComponents,
    ...params: ParamsArgs<M[K]>
  ) => ReactNode[];
};

export type UntypedRichTranslate = UntypedTranslate & {
  rich: (key: string, components: RichComponents, params?: TranslationParams) => ReactNode[];
};

function renderTag(component: RichComponent, children: ReactNode[] | null, key: string): ReactNode {
  if (typeof component === "function") return <Fragment key={key}>{component(children)}</Fragment>;
  if (!isValidElement(component)) return <Fragment key={key}>{component}</Fragment>;
  return children
    ? cloneElement(component, { key }, ...children)
    : cloneElement(component, { key });
}

export function renderRichText(
  message: string,
  components: RichComponents,
  params?: TranslationParams,
): ReactNode[] {
  return renderRich<RichComponent, ReactNode>(parseRich(message), components, renderTag, params);
}

export function richTranslator(lookup: Lookup, namespace?: string): UntypedRichTranslate {
  const template = scopeTemplate(lookup, namespace);
  return Object.assign(scopeTranslate(lookup, namespace), {
    rich: (key: string, components: RichComponents, params?: TranslationParams) =>
      renderRichText(template(key, params), components, params),
  });
}
