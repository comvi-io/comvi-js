"use client";

import { usePathname } from "next/navigation.js";
import { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from "react";
import { useLocale } from "@comvi/react";
import {
  GivenParams,
  useLocaleParamsStore,
  useRoutingConfig,
  useRoutingDest,
  type LocaleParamsEntry,
} from "./context";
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

const none: LocaleParamsValue = {};

/**
 * Tells the locale switcher (`useSwitchLocalePath`) this page's translated parameter values.
 *
 * Put it around what contains a switcher: the values are there during the render, so the server
 * HTML has the translated URLs, streamed or not. For a header in a layout, which Next renders
 * without the page's params, render the switcher in a parallel route (`@switcher`) with a file
 * for the page, and a `page` and a `[...page]` file for the others (where the app has a catch-all
 * page there, the slot's has the same folder name). After hydration the values reach the switchers
 * outside it too; without `children` that is all it does, and it renders nothing.
 *
 * With `children` the values are for the pages that have the parameters it was mounted with (a
 * layout of `/blog/[slug]` keeps it on `/blog/[slug]/comments`), and `value` can be `null` or
 * `undefined`. One that stays mounted while its page changes needs `key={pathname}`. Without `children` they are for the page they are given on: a new `value` is for
 * the page on screen then, and the same `value` on a new URL is dropped. Of two on one page a
 * switcher uses the one around it, and one outside both the last mounted, whole.
 *
 * @example
 * ```tsx
 * // app/[locale]/@switcher/post/[slug]/page.tsx
 * export default async function Page({ params }) {
 *   const post = await getPost((await params).slug);
 *   return (
 *     <LocaleParams value={post?.slugs}>
 *       <LocaleSwitcher />
 *     </LocaleParams>
 *   );
 * }
 * ```
 */
export function LocaleParams(props: {
  /** The page's parameter values per locale; `null` or `undefined` keeps the current ones. */
  value: LocaleParamsValue | null | undefined;
  /** What contains a locale switcher. */
  children: ReactNode;
}): ReactElement;
export function LocaleParams(props: LocaleParamsProps): null;
export function LocaleParams({
  value,
  children,
}: {
  value: LocaleParamsValue | null | undefined;
  children?: ReactNode;
}): ReactElement | null {
  const store = useLocaleParamsStore();
  const pathname = usePathname() ?? "/";
  const routing = useRoutingConfig();
  const locale = useLocale();
  const dest = useRoutingDest();
  const given = value ?? none;
  const json = JSON.stringify(given);
  // The page the values belong to, without the locale prefix (the `as-needed` strip of
  // `/en/…` is the same page).
  const path = routing ? pathWithoutLocale(routing, pathname, locale) : pathname;
  const around = children !== undefined;
  const page =
    routing && (around || __DEV__)
      ? currentPage(routing, pathname, locale, dest ? dest.unprefixed : undefined)
      : undefined;
  const captures = page?.ref?.captures;
  const [mountedWith] = useState(captures);
  /** Whether the page on screen is one the values are for (without `children`: the effect). */
  const here =
    !around ||
    Object.values(given).every((params) =>
      Object.keys(params ?? {}).every(
        (name) => JSON.stringify(mountedWith?.[name]) === JSON.stringify(captures?.[name]),
      ),
    );
  /** With `children`, a missing `value` gives nothing: the page's own values, if any, are used. */
  const some = here && (!around || !!value);
  // Development: the values are checked against the page's key where they are given (a
  // missing, empty, `.`/`..` or wrongly shaped value, a name the key does not have). Production
  // checks nothing: the switch writes a best-effort URL with the values given.
  if (__DEV__ && page && here) unusableLocales(page.compiled, page.ref, page.rest, given, false);
  const entry = useMemo<LocaleParamsEntry | null>(
    () => (some ? { pathname: path, value: JSON.parse(json) as LocaleParamsValue } : null),
    [some, path, json],
  );
  // Bound when the values are given. Without `children` a new pathname with the same values (a
  // layout or template kept mounted) drops them: they never reach another URL. With `children`
  // they follow to the pages they are for, unless another `<LocaleParams>` has given its own.
  const bound = useRef<{ json: string; path: string; entry?: LocaleParamsEntry }>(undefined);
  useEffect(() => {
    if (!store) return;
    const was = bound.current;
    const stored = store.get();
    if (
      entry &&
      (!was ||
        was.json !== json ||
        (around && was.entry !== entry && (!stored || stored === was.entry)))
    ) {
      store.set(entry);
      bound.current = { json, path, entry };
    } else if (was && (!entry || was.path !== path)) {
      if (was.entry && stored === was.entry) store.set(undefined);
      bound.current = { json, path };
    }
  }, [store, path, json, entry, around]);
  useEffect(
    () => () => {
      const mine = bound.current && bound.current.entry;
      if (store && mine && store.get() === mine) store.set(undefined);
      // Forgotten: a setup after this (Strict Mode's replay) gives the values again
      bound.current = undefined;
    },
    [store],
  );
  return around ? <GivenParams.Provider value={entry}>{children}</GivenParams.Provider> : null;
}
