"use client";

import NextLink from "next/link.js";
import { useLocale } from "@comvi/react";
import React, { forwardRef } from "react";
import type { ComponentProps, ReactElement, ReactNode, RefAttributes } from "react";
import type { UrlObject } from "url";
import type { HrefObject, HrefPathname } from "./types";
import { useRoutingConfig, useRoutingDest } from "./context";
import { crossDomain, isExternalObject, isNoUrl, linkHref, warnNoUrl } from "./utils";

/** What the inert link drops besides `on*` handlers. */
const INERT_DROPPED = new Set([
  "href",
  "target",
  "rel",
  "download",
  "prefetch",
  "replace",
  "scroll",
  "shallow",
  "passHref",
  "legacyBehavior",
  "locale",
]);
import { isAppNavigation, writeLocaleCookie } from "./localeSwitch";

/** What only Next's `<Link>` takes: left off a plain `<a>` to another domain. */
const NEXT_ONLY = new Set([
  "as",
  "replace",
  "scroll",
  "shallow",
  "passHref",
  "legacyBehavior",
  "locale",
  "onNavigate",
]);

/** The props of Comvi's `<Link>`: Next's `<Link>` props, an href in the routing's terms, and the target `locale`. */
export interface LocalizedLinkProps<K extends string = string> extends Omit<
  ComponentProps<typeof NextLink>,
  "locale" | "href"
> {
  /**
   * A key of `pathnames` or a path without a locale prefix (`"/about"`), or an object
   * (`{ pathname: "/blog/[slug]", params: { slug }, query, hash }`: a bracketed key is a
   * template). An external URL, a relative href and a localized URL go to Next as written.
   */
  href: string | HrefObject<K> | (UrlObject & { pathname?: null });
  /** Target locale (defaults to current locale) */
  locale?: string;
  children?: ReactNode;
}

/**
 * Wraps Next.js Link and prepends the locale, using the localePrefix /
 * pathnames rules from the routing configuration.
 *
 * @example
 * ```tsx
 * import { Link } from '@comvi/next/navigation';
 *
 * // Uses current locale
 * <Link href="/about">About</Link>
 *
 * // Specify different locale
 * <Link href="/about" locale="de">German About</Link>
 * ```
 *
 * A link that names a locale records it in the locale cookie when clicked. A
 * link to another locale than the current one points at the locale-prefixed
 * URL, which the middleware redirects to the public one, and is not prefetched.
 */
const LocalizedLink = forwardRef<HTMLAnchorElement, LocalizedLinkProps>(function Link(
  { href, locale: targetLocale, onClick, prefetch, ...props },
  ref,
) {
  const currentLocale = useLocale();
  const locale = targetLocale ?? currentLocale;
  const routing = useRoutingConfig();
  // With domains, where each locale's URL goes from this page's domain (the server's data)
  const destOf = useRoutingDest()?.destOf;

  // A link to ANOTHER locale is a locale switch (see `localeSwitch.ts`). It
  // goes to the locale-prefixed URL, and it is never prefetched: a prefetch is
  // a real request through the middleware, which would move the locale cookie
  // to that locale without a click.
  const isLocaleSwitch = targetLocale !== undefined && targetLocale !== currentLocale;
  // The href contract (`./utils`): a key or `{ pathname: key, params, query, hash }`, its URL in
  // the locale; anything else is handed to Next's link as written.
  const localizedHref = linkHref(routing, href, locale, isLocaleSwitch ? 1 : 0, destOf);

  // No URL (`""`: a `javascript:` href, or a page whose URL in this locale is another page's):
  // the inert link: a plain `<a>` without `href` that does nothing when activated.
  // Kept: children, `ref`, class, style and `aria-*`/`data-*`/global attributes; dropped:
  // every `on*` handler and the navigation props.
  // `href=""` is a path function's "no URL" (`useSwitchLocalePath`, `getPathname`): inert, with
  // or without a `locale` (as NuxtLink renders `to=""`, so both adapters agree).
  if (localizedHref === "") {
    // An object with an origin has no URL only for its protocol: no warning (as before).
    if (!isNoUrl(href) && !isExternalObject(href)) warnNoUrl(routing, href, locale);
    const kept: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props))
      if (!/^on[A-Z]/.test(key) && !INERT_DROPPED.has(key)) kept[key] = value;
    return <a ref={ref} role="link" aria-disabled="true" data-comvi-disabled="" {...kept} />;
  }

  // A page on another domain (an absolute URL the domains made): a plain `<a>`, a full
  // navigation that Next neither prefetches nor routes, and no cookie (another domain's jar:
  // the destination's middleware reads the locale from the prefix and records it).
  if (typeof localizedHref === "string" && crossDomain(localizedHref, href)) {
    const kept: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props))
      if (!NEXT_ONLY.has(key) && !key.startsWith("unstable_")) kept[key] = value;
    return <a ref={ref} href={localizedHref} onClick={onClick} {...kept} />;
  }

  // A link that names a locale records it in the locale cookie when clicked.
  const handleClick: LocalizedLinkProps["onClick"] = (event) => {
    onClick?.(event);
    if (
      targetLocale !== undefined &&
      !event.defaultPrevented &&
      // the destination, normalised: `{ pathname: "//catalog" }` is the local `/de/catalog`
      isAppNavigation(localizedHref as UrlObject | string)
    ) {
      writeLocaleCookie(routing, targetLocale);
    }
  };

  return (
    <NextLink
      ref={ref}
      href={localizedHref as UrlObject | string}
      prefetch={isLocaleSwitch ? false : prefetch}
      onClick={handleClick}
      {...props}
    />
  );
});

LocalizedLink.displayName = "LocalizedLink";

/** The link, generic in its template pathname: a registered key autocompletes. */
export const Link = LocalizedLink as (<K extends HrefPathname = string>(
  props: LocalizedLinkProps<K> & RefAttributes<HTMLAnchorElement>,
) => ReactElement | null) & { displayName?: string };
