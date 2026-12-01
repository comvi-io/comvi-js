"use client";

import NextLink from "next/link.js";
import { useLocale } from "@comvi/react";
import React, { forwardRef } from "react";
import type { ComponentProps, ReactElement, ReactNode, RefAttributes } from "react";
import type { UrlObject } from "url";
import type { HrefObject, HrefPathname } from "./types";
import { useRoutingConfig } from "./context";
import { localizeHref, localizeUrlObject, warnNoUrl } from "./utils";

/** What the inert link drops besides `on*` handlers (design note D.6). */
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
import { getSwitchRouting, isAppNavigation, writeLocaleCookie } from "./localeSwitch";

export interface LocalizedLinkProps<K extends string = string> extends Omit<
  ComponentProps<typeof NextLink>,
  "locale" | "href"
> {
  /**
   * A path (`"/about"`), Next's URL object, or a template (`{ pathname: "/blog/[slug]",
   * params: { slug } }`, routing contract 5.5). A string is always a concrete path.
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
 * import { Link } from '@comvi/next';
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

  // A link to ANOTHER locale is a locale switch (see `localeSwitch.ts`). It
  // goes to the locale-prefixed URL, and it is never prefetched: a prefetch is
  // a real request through the middleware, which would move the locale cookie
  // to that locale without a click.
  const isLocaleSwitch = targetLocale !== undefined && targetLocale !== currentLocale;
  const hrefRouting =
    routing && isLocaleSwitch ? getSwitchRouting(routing) : (routing ?? undefined);

  const op = isLocaleSwitch ? 1 : 0;
  const localizedHref =
    typeof href === "string"
      ? localizeHref(href, locale, hrefRouting, op)
      : localizeUrlObject(href as UrlObject, locale, hrefRouting, op);

  // No URL in this locale (`""`: its URL there is another page's, core round 3): the inert
  // link of design note D.6, a plain `<a>` without `href` that does nothing when activated.
  // Kept: children, `ref`, class, style and `aria-*`/`data-*`/global attributes; dropped:
  // every `on*` handler and the navigation props.
  // `href=""` WITH a `locale` is a path function's "no URL" (`useSwitchLocalePath`): inert.
  // Without `locale` it keeps its meaning (the current locale's root).
  const pathname =
    href === "" && targetLocale !== undefined
      ? ""
      : typeof localizedHref === "string"
        ? localizedHref
        : localizedHref.pathname;
  if (pathname === "") {
    if (href !== "")
      if (href !== "")
        warnNoUrl(routing, typeof href === "string" ? href : String(href.pathname), locale);
    const kept: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(props))
      if (!/^on[A-Z]/.test(key) && !INERT_DROPPED.has(key)) kept[key] = value;
    return <a ref={ref} role="link" aria-disabled="true" data-comvi-disabled="" {...kept} />;
  }

  // A link that names a locale records it in the locale cookie when clicked.
  const handleClick: LocalizedLinkProps["onClick"] = (event) => {
    onClick?.(event);
    if (
      targetLocale !== undefined &&
      !event.defaultPrevented &&
      isAppNavigation(href as UrlObject | string)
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

/** The link, generic in its template pathname: a registered key autocompletes (5.5). */
export const Link = LocalizedLink as (<K extends HrefPathname = string>(
  props: LocalizedLinkProps<K> & RefAttributes<HTMLAnchorElement>,
) => ReactElement | null) & { displayName?: string };
