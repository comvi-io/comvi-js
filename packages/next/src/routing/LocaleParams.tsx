"use client";

import { usePathname } from "next/navigation.js";
import { useEffect } from "react";
import { useLocaleParamsStore } from "./context";
import type { LocaleParamsValue } from "./types";

export interface LocaleParamsProps {
  /**
   * The page's parameter values per locale, decoded (`{ de: { slug: "hallo" } }`). A
   * parameter a locale does not name keeps the current value.
   */
  value: LocaleParamsValue;
}

/**
 * Tells the locale switcher (`useSwitchLocalePath`) this page's translated parameter values
 * (routing contract 5.2): render it in the page, anywhere. Renders nothing. The values are
 * for this page's URL only: they are dropped when the page goes, and a switcher on another
 * URL ignores them.
 *
 * Limit: the values arrive after hydration, so a switcher that renders before the page (in a
 * layout) has the untranslated value in the server HTML until then.
 *
 * @example
 * ```tsx
 * <LocaleParams value={{ de: { slug: post.slugDe }, fr: { slug: post.slugFr } }} />
 * ```
 */
export function LocaleParams({ value }: LocaleParamsProps): null {
  const store = useLocaleParamsStore();
  const pathname = usePathname() ?? "/";
  const json = JSON.stringify(value);
  useEffect(() => {
    if (!store) return;
    const entry = { pathname, value: JSON.parse(json) as LocaleParamsValue };
    store.set(entry);
    return () => {
      if (store.get() === entry) store.set(undefined);
    };
  }, [store, pathname, json]);
  return null;
}
