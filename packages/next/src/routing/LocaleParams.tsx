"use client";

import { usePathname } from "next/navigation.js";
import {
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { useLocale } from "@comvi/react";
import {
  GivenParams,
  useLocaleParamsStore,
  useRoutingConfig,
  useRoutingDest,
  type LocaleParamsEntry,
  type ParamsInstance,
} from "./context";
import { pathWithoutLocale } from "./utils";
import { currentPage, unusableLocales, type Identity } from "./switch";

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

/** The page's path down to a parameter, with its value: `/blog/[slug]` on `hello`. */
function downTo(ref: Identity | undefined, name: string): string | undefined {
  if (!ref) return undefined;
  const path: unknown[] = [];
  for (const part of ref.key.split("/")) {
    const param = /^\[+(?:\.{3})?([^\].]+)\]+$/.exec(part)?.[1];
    path.push(part, param && ref.captures[param]);
    if (param === name) return JSON.stringify(path);
  }
  return undefined;
}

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
 * With `children` the values are for the page it was mounted on and the pages under the same
 * parameters (a layout of `/blog/[slug]` keeps it on `/blog/[slug]/comments`), and `value` can be `null` or
 * `undefined`: it gives nothing then. One that stays mounted while its page changes needs
 * `key={pathname}`. Without `children` they are for the page they are given on: a new `value` is
 * for the page on screen then, and the same `value` on a new URL is dropped.
 *
 * Of several, a switcher uses the nearest one around it that has values. A switcher outside uses
 * the innermost one with values and, of several beside each other, the last mounted (without
 * `children`: the last given a new `value`), whole.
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
export function LocaleParams(props: {
  value: LocaleParamsValue | null | undefined;
  children?: ReactNode;
}): ReactElement | null {
  const store = useLocaleParamsStore();
  const pathname = usePathname() ?? "/";
  const routing = useRoutingConfig();
  const locale = useLocale();
  const dest = useRoutingDest();
  const outer = useContext(GivenParams);
  const json = JSON.stringify(props.value ?? none);
  // Without the parameters that are `undefined`: those give nothing
  const given = useMemo(() => JSON.parse(json) as LocaleParamsValue, [json]);
  // The page the values belong to, without the locale prefix (the `as-needed` strip of
  // `/en/…` is the same page).
  const path = routing ? pathWithoutLocale(routing, pathname, locale) : pathname;
  // The prop, not its value: `{condition ? <Header /> : undefined}` is around nothing for now.
  // From a Server Component that is no prop at all: `null` gives nothing either way.
  const around = "children" in props;
  const page = routing
    ? currentPage(routing, pathname, locale, dest ? dest.unprefixed : undefined)
    : undefined;
  const ref = page?.ref;
  const [mountedOn] = useState(ref);
  const names = Object.values(given).flatMap((params) => Object.keys(params ?? {}));
  /**
   * Whether it has values for the page on screen. With `children`: some, and the parameters they
   * name are those of the page it was mounted on. (Without: the effect.)
   */
  const gives = around
    ? names.length > 0 && names.every((name) => downTo(mountedOn, name) === downTo(ref, name))
    : !!props.value;
  // Development: the values are checked against the page's key where they are given (a
  // missing, empty, `.`/`..` or wrongly shaped value, a name the key does not have). Production
  // checks nothing: the switch writes a best-effort URL with the values given.
  if (__DEV__ && page && gives) unusableLocales(page.compiled, page.ref, page.rest, given, false);
  const depth = outer ? outer.depth + 1 : 0;
  const entry = useMemo<LocaleParamsEntry | null>(
    () => (gives ? { pathname: path, value: given, depth } : null),
    [gives, path, given, depth],
  );
  // Without `children` the values are bound to the page they were given on: a new pathname with
  // the same values (a layout or template kept mounted) drops them, for good.
  const bound = useRef<{ json: string; path: string; left?: boolean }>(undefined);
  const [instance] = useState<ParamsInstance>(() => ({}));
  useEffect(() => {
    if (!store) return;
    const was = bound.current;
    const same = was && was.json === json;
    const left = !around && same && (was.left || was.path !== path);
    bound.current = { json, path, left };
    // Without `children` a new value comes last, as if mounted again
    store.put(instance, left ? null : entry, !around && !!was && !same);
  }, [store, instance, path, json, entry, around]);
  useEffect(
    () => () => {
      if (store) store.drop(instance);
      bound.current = undefined;
    },
    [store, instance],
  );
  return around ? (
    <GivenParams.Provider value={entry || outer}>{props.children}</GivenParams.Provider>
  ) : null;
}
