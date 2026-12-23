"use client";

import { useRouter, usePathname as useNextPathname } from "next/navigation.js";
import { useLocale } from "@comvi/react";
import { unprefixedLocales } from "@comvi/locale-routing";
import { useCallback, useContext, useLayoutEffect, useReducer, useSyncExternalStore } from "react";
import {
  GivenParams,
  useLocaleParamsStore,
  useRoutingConfig,
  useRoutingDest,
  type LocaleParamsStore,
} from "./context";
import {
  crossDomain,
  getCanonicalPathname,
  isNoUrl,
  pathWithoutLocale,
  urlOf,
  warnNoUrl,
} from "./utils";
import { switchLocalePath } from "./switch";
import type { Href, HrefPathname } from "./types";
import { isAppNavigation, writeLocaleCookie } from "./localeSwitch";

declare const __DEV__: boolean;

/**
 * Get pathname without locale prefix.
 *
 * @example
 * ```tsx
 * import { usePathname } from '@comvi/next/navigation';
 *
 * function MyComponent() {
 *   const pathname = usePathname();
 *   // If URL is /en/about, pathname is /about
 *   return <p>Current page: {pathname}</p>;
 * }
 * ```
 */
export function usePathname(): string {
  const pathname = useNextPathname() ?? "/";
  const routing = useRoutingConfig();
  const dest = useRoutingDest();
  const locale = useLocale();

  if (routing) {
    // the shared unprefixed table, as the switcher reads the page (`currentPage`)
    return getCanonicalPathname(
      pathWithoutLocale(routing, pathname, locale),
      routing,
      locale,
      dest ? dest.unprefixed : unprefixedLocales(routing.localePrefix, routing.locales),
    );
  }

  // No routing config: strip the current locale only.
  if (pathname.startsWith(`/${locale}/`)) {
    return pathname.slice(locale.length + 1);
  }
  if (pathname === `/${locale}`) {
    return "/";
  }
  return pathname;
}

type NextRouter = ReturnType<typeof useRouter>;
/** Next's own options of `push` / `replace`: `scroll` (Next 15 and 16), `transitionTypes` (16). */
export type NextNavigateOptions = NonNullable<Parameters<NextRouter["push"]>[1]>;
/** Next's own options of `prefetch`: `kind`, `onInvalidate`. */
export type NextPrefetchOptions = NonNullable<Parameters<NextRouter["prefetch"]>[1]>;

/** The options of `push` and `replace`: Next's own, passed through, plus the target `locale`. */
export type LocalizedNavigateOptions = NextNavigateOptions & {
  /** Navigate to this locale's URL; it is recorded in the locale cookie. */
  locale?: string;
};

/** The options of `prefetch`: Next's own, passed through, plus the target `locale`. */
export type LocalizedPrefetchOptions = Partial<NextPrefetchOptions> & {
  /** Prefetch this locale's URL. @default the current locale */
  locale?: string;
};

/** What `useLocalizedRouter()` returns: Next's router with localized `push`, `replace` and `prefetch`. */
export interface LocalizedRouter {
  /** Navigate to a localized path or template href (`{ pathname: "/blog/[slug]", params }`) */
  push: <K extends HrefPathname = string>(
    href: Href<K>,
    options?: LocalizedNavigateOptions,
  ) => void;
  /** Replace current history entry with a localized path or template href */
  replace: <K extends HrefPathname = string>(
    href: Href<K>,
    options?: LocalizedNavigateOptions,
  ) => void;
  back: () => void;
  forward: () => void;
  refresh: () => void;
  /** Prefetch a localized path or template href */
  prefetch: <K extends HrefPathname = string>(
    href: Href<K>,
    options?: LocalizedPrefetchOptions,
  ) => void;
}

/**
 * 0.7 took the locale as a second string argument; say where it went (the sentence in
 * development, the code `router_options` in production: O6).
 */
function options<O extends object>(method: string, value: O | string | undefined): O {
  if (typeof value === "string") {
    throw new TypeError(
      __DEV__
        ? `[@comvi/next] router.${method}(href, "${value}") is not a signature: use router.${method}(href, { locale: "${value}" }).`
        : "[@comvi/next] router." + method + " (router_options).",
    );
  }
  return value ?? ({} as O);
}

/**
 * Wraps Next.js useRouter and adds locale prefixes to the navigation methods.
 *
 * `push` and `replace` with a `locale` record it in the locale cookie, and with
 * another locale than the current one they navigate to the locale-prefixed URL,
 * which the middleware redirects to the public one. That is what lets a switch
 * to the default locale win under `localePrefix: "as-needed"`. `prefetch`
 * does neither.
 *
 * @example
 * ```tsx
 * import { useLocalizedRouter } from '@comvi/next/navigation';
 *
 * function MyComponent() {
 *   const router = useLocalizedRouter();
 *
 *   const handleClick = () => {
 *     router.push('/about'); // Navigates to /about in the current locale
 *   };
 *
 *   const handleGerman = () => {
 *     router.push('/about', { locale: 'de' }); // Navigates to /de/about
 *   };
 *
 *   return <button onClick={handleClick}>Go to About</button>;
 * }
 * ```
 */
export function useLocalizedRouter(): LocalizedRouter {
  const router = useRouter();
  const locale = useLocale();
  const routing = useRoutingConfig();
  // With domains, where each locale's URL goes from this page's domain (the server's data)
  const destOf = useRoutingDest()?.destOf;

  // The href to navigate to. Naming a locale records it in the locale cookie,
  // and naming ANOTHER locale is a switch, which goes to the locale-prefixed
  // URL: see `localeSwitch.ts`.
  // `""` (no URL: a `javascript:` href, or its URL in the locale is another page's) → `null`:
  // no router call and no cookie write, a development warning.
  const localizeNavigation = useCallback(
    (href: Href, targetLocale?: string): string | null => {
      const target = targetLocale ?? locale;
      // `""` is a path function's "no URL" (`useSwitchLocalePath`): nothing, with or without a
      // locale.
      if (isNoUrl(href)) return null;
      const isSwitch = routing !== null && targetLocale !== undefined && targetLocale !== locale;
      const url = urlOf(routing, href, target, isSwitch ? 1 : 0, destOf);
      if (url === "") {
        warnNoUrl(routing, href, target);
        return null;
      }
      // Another domain's jar is not this one's: its middleware records the locale
      // judged on the destination, normalised (`{ pathname: "//catalog" }` is `/de/catalog`)
      if (targetLocale !== undefined && isAppNavigation(url) && !crossDomain(url, href))
        writeLocaleCookie(routing, targetLocale);
      return url;
    },
    [locale, routing, destOf],
  );

  const push = useCallback(
    (href: Href, value?: LocalizedNavigateOptions) => {
      const { locale: target, ...rest } = options("push", value);
      const url = localizeNavigation(href, target);
      // A page on another domain is a full navigation (Next's router stays on its origin)
      if (url !== null && crossDomain(url, href)) location.assign(url);
      else if (url !== null) router.push(url, rest);
    },
    [router, localizeNavigation],
  );

  const replace = useCallback(
    (href: Href, value?: LocalizedNavigateOptions) => {
      const { locale: target, ...rest } = options("replace", value);
      const url = localizeNavigation(href, target);
      if (url !== null && crossDomain(url, href)) location.replace(url);
      else if (url !== null) router.replace(url, rest);
    },
    [router, localizeNavigation],
  );

  const prefetch = useCallback(
    (href: Href, value?: LocalizedPrefetchOptions) => {
      const { locale: target, ...rest } = options("prefetch", value);
      if (isNoUrl(href)) return; // "no URL"
      const localizedHref = urlOf(routing, href, target ?? locale, 0, destOf);
      if (localizedHref === "") warnNoUrl(routing, href, target ?? locale);
      // Another domain's page is not prefetched
      else if (!crossDomain(localizedHref, href))
        router.prefetch(localizedHref, rest as NextPrefetchOptions);
    },
    [router, locale, routing, destOf],
  );

  return {
    push,
    replace,
    back: router.back,
    forward: router.forward,
    refresh: router.refresh,
    prefetch,
  };
}

const NO_STORE: LocaleParamsStore = {
  get: () => undefined,
  put: () => {},
  drop: () => {},
  subscribe: () => () => {},
};
const none = () => undefined;
const noSuffix = () => "";
const readSuffix = () => location.search + location.hash;
// `pushState` and `replaceState` fire no event but the Navigation API's `currententrychange`
// (where the browser has it), synchronously: Next calls them in an insertion effect, which must
// not schedule a render, so the store reads the URL in a microtask.
// Without the API `window.navigation` can still be an element of that id or name, which has
// `addEventListener` too but no `navigate`.
function subscribeLocation(listener: () => void): () => void {
  const named = (globalThis as { navigation?: Partial<EventTarget> & { navigate?: unknown } })
    .navigation;
  const nav =
    named && typeof named.navigate == "function" && typeof named.addEventListener == "function"
      ? (named as EventTarget)
      : 0;
  const later = () => queueMicrotask(listener);
  addEventListener("popstate", listener);
  addEventListener("hashchange", listener);
  if (nav) nav.addEventListener("currententrychange", later);
  return () => {
    removeEventListener("popstate", listener);
    removeEventListener("hashchange", listener);
    if (nav) nav.removeEventListener("currententrychange", later);
  };
}

/**
 * The current page's URL in another locale, for a locale switcher (the routing rules,
 * the signature of `@nuxtjs/i18n`'s): `switchLocalePath("de")`. Another locale gets its
 * prefixed URL (a named switch, which the middleware records and redirects to the public
 * one); the current locale its public URL. The page's translated parameter values come from
 * `<LocaleParams value>`. `""` where the page has no URL in that locale (it is
 * `false` there, or the page is outside i18n): `<Link href={…} locale={…}>` renders it as the
 * inert link, or leave the item out.
 *
 * The current URL's query and hash are kept (as `@nuxtjs/i18n` keeps them).
 *
 * Limits: a switcher rendered inside `<LocaleParams>` has the values in the server HTML, one
 * outside it gets them after hydration; the query and the hash arrive after hydration; a change of the query alone (a `router.push("?x=1")`) shows at once where the
 * browser has the Navigation API, and elsewhere at the switcher's next render.
 *
 * @example
 * ```tsx
 * const switchLocalePath = useSwitchLocalePath();
 * <Link href={switchLocalePath("de")} locale="de">Deutsch</Link> // inert where ""
 * ```
 */
export function useSwitchLocalePath(): (locale: string) => string {
  const pathname = useNextPathname() ?? "/";
  const routing = useRoutingConfig();
  const current = useLocale();
  const store = useLocaleParamsStore() ?? NO_STORE;
  const dest = useRoutingDest();
  // Values are for the page they were given on only.
  const path = routing ? pathWithoutLocale(routing, pathname, current) : pathname;
  const stored = useSyncExternalStore(store.subscribe, () => store.get(path), none);
  const around = useContext(GivenParams);
  const entry = around && around.pathname === path ? around : stored;
  const values = entry && entry.value;
  // The current query and hash, kept as Nuxt keeps them: read from the browser's URL after
  // hydration (the server has no hash, and `useSearchParams` would need a Suspense boundary).
  const suffix = useSyncExternalStore(subscribeLocation, readSuffix, noSuffix);
  // A client navigation fires no event: Next writes the new URL with `pushState` in an
  // insertion effect of the commit that rendered this switcher. A layout effect runs after it
  // and renders again where the URL's suffix is not the one this render read (a browser
  // without the Navigation API has no other signal).
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  useLayoutEffect(() => {
    if (readSuffix() !== suffix) rerender();
  }, [pathname, suffix]);
  return useCallback(
    (target: string) => {
      const url = switchLocalePath(
        routing,
        pathname,
        current,
        target,
        values,
        dest ? dest.destOf : undefined,
        dest ? dest.unprefixed : undefined,
      );
      return url && url + suffix;
    },
    [routing, pathname, current, values, suffix, dest],
  );
}
