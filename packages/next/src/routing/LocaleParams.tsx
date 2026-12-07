"use client";

import { usePathname } from "next/navigation.js";
import { useEffect, useRef } from "react";
import { useLocale } from "@comvi/react";
import { useLocaleParamsStore, useRoutingConfig, useRoutingDest } from "./context";
import { pathWithoutLocale } from "./utils";
import { currentPage, unusableLocales } from "./switch";

declare const __DEV__: boolean;
import type { LocaleParamsValue } from "./types";

/** The props of `<LocaleParams>`. */
export interface LocaleParamsProps {
  /**
   * The page's parameter values per locale, decoded (`{ de: { slug: "hallo" } }`). A
   * parameter a locale does not name keeps the current value.
   */
  value: LocaleParamsValue;
}

/**
 * Tells the locale switcher (`useSwitchLocalePath`) this page's translated parameter values:
 * render it in the page, anywhere. Renders nothing. The values are
 * bound to the page they are given on: dropped when it goes, and when the URL changes while
 * this stays mounted with the same `value` (in a layout); a switcher on another URL ignores
 * them. Render one per page: of two, the last mounted wins whole.
 *
 * Limit: the values arrive after hydration, so a switcher that renders before the page (in a
 * layout) has the untranslated value in the server HTML until hydration.
 *
 * @example
 * ```tsx
 * <LocaleParams value={{ de: { slug: post.slugDe }, fr: { slug: post.slugFr } }} />
 * ```
 */
export function LocaleParams({ value }: LocaleParamsProps): null {
  const store = useLocaleParamsStore();
  const pathname = usePathname() ?? "/";
  const routing = useRoutingConfig();
  const locale = useLocale();
  const dest = useRoutingDest();
  // Development: the values are checked against the page's key where they are given (a
  // missing, empty, `.`/`..` or wrongly shaped value, a name the key does not have). Production
  // checks nothing: the switch writes a best-effort URL with the values given.
  if (__DEV__ && routing) {
    const page = currentPage(routing, pathname, locale, dest ? dest.unprefixed : undefined);
    unusableLocales(page.compiled, page.ref, page.rest, value, false);
  }
  const json = JSON.stringify(value);
  // The page the values belong to, without the locale prefix (the `as-needed` strip of
  // `/en/…` is the same page). Bound when the values are given; a new pathname with the same
  // values (a layout or template kept mounted) drops them: they never reach another URL.
  const path = routing ? pathWithoutLocale(routing, pathname, locale) : pathname;
  const bound = useRef<{ json: string; path: string; entry?: object }>(undefined);
  useEffect(() => {
    if (!store) return;
    const was = bound.current;
    if (!was || was.json !== json) {
      const entry = { pathname: path, value: JSON.parse(json) as LocaleParamsValue };
      store.set(entry);
      bound.current = { json, path, entry };
    } else if (was.path !== path) {
      if (was.entry && store.get() === was.entry) store.set(undefined);
      bound.current = { json, path };
    }
  }, [store, path, json]);
  useEffect(
    () => () => {
      const entry = bound.current && bound.current.entry;
      if (store && entry && store.get() === entry) store.set(undefined);
      // Forgotten: a setup after this (Strict Mode's replay) gives the values again
      bound.current = undefined;
    },
    [store],
  );
  return null;
}
