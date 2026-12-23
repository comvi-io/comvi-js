"use client";

import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import {
  extractLocaleFromPath,
  normalizeLocaleCookie,
  prefixAt,
  splitLocalePrefix,
} from "@comvi/locale-routing";
import type {
  LocaleParamsValue,
  LocalePrefixMode,
  Pathnames,
  Routing,
  RoutingConfig,
} from "./types";
import { defineRouting } from "./defineRouting";
import { makeRouting } from "./makeRouting";
import { withTable } from "./table";
import { writeLocaleCookie } from "./localeSwitch";
import { basePath } from "./headers";

declare const __DEV__: boolean;

const RoutingContext = createContext<Routing | null>(null);

/** Where a URL of a locale goes: the locale unprefixed there, the origin, the domain's own mode. */
export interface Dest {
  readonly d: string;
  readonly o?: string;
  readonly m?: LocalePrefixMode;
}
/** The destination of a locale's URL by operation: 0 navigate, 1 named switch, 2 SEO. */
export type DestOf = (locale: string, op: 0 | 1 | 2) => Dest;

/**
 * With domains, what the server provider computed for the request's domain (data, so a
 * server render and the hydrating render agree): per locale the destination of its URL (`t`; a
 * navigation and a named switch go to the same place), and the locales that share one
 * unprefixed route table (`u`).
 */
export interface DestTable {
  t: Record<string, Dest>;
  u?: readonly string[];
}

/** The routing's destinations in the browser, or `null` without domains. */
export interface RoutingDest {
  destOf: DestOf;
  unprefixed?: readonly string[];
}
const DestContext = createContext<RoutingDest | null>(null);

/** The destinations of the routing provider above, `null` without domains. */
export function useRoutingDest(): RoutingDest | null {
  return useContext(DestContext);
}

/** Translated parameter values a page gave (`<LocaleParams>`), with the path they are for. */
export interface LocaleParamsEntry {
  pathname: string;
  value: LocaleParamsValue<string>;
  /** How many `<LocaleParams>` that give values it is inside. */
  depth: number;
}

/** A `<LocaleParams>`: its place among the others, kept while React hides it (`<Activity>`). */
export interface ParamsInstance {
  place?: number;
}
let places = 0;

/**
 * Where every mounted `<LocaleParams>` keeps its own values for the switchers outside it: one
 * per routing provider. The values of a path are those of the innermost instance that has some,
 * of several the last that came. An instance changes its own entry only, so the answer follows
 * from what is mounted, not from the order React ran the effects in. Nothing is set during a
 * render, so a server render and the hydrating render have none.
 */
export interface LocaleParamsStore {
  get: (pathname: string) => LocaleParamsEntry | undefined;
  /** An instance's values now (`null`: none). It keeps its place, unless it `comes` again. */
  put: (instance: ParamsInstance, entry: LocaleParamsEntry | null, comes: boolean) => void;
  /** The instance is unmounted. */
  drop: (instance: ParamsInstance) => void;
  subscribe: (listener: () => void) => () => void;
}

function createParamsStore(): LocaleParamsStore {
  const entries = new Map<ParamsInstance, LocaleParamsEntry | null>();
  const listeners = new Set<() => void>();
  const top = (pathname?: string) => {
    let found: LocaleParamsEntry | undefined;
    let place = 0;
    for (const [instance, e] of entries)
      if (e && (pathname === undefined || e.pathname === pathname))
        if (!found || (e.depth - found.depth || instance.place! - place) > 0) {
          found = e;
          place = instance.place!;
        }
    return found;
  };
  // Values went from the page still on screen (a navigation has moved the URL before React
  // cleans the departing page up): with none left a switch keeps the slug. What went stays too,
  // until new values are given: the click on a switch may be what removed it (a menu that closes).
  const gone = (instance: ParamsInstance) => {
    const e = held.get(instance);
    held.delete(instance);
    if (e && !top(e.pathname) && pagePath() === seen.cur)
      given = [...given, { e: { ...e, value: {} }, v: visit }];
  };
  const changed = () => {
    for (const listener of listeners) listener();
  };
  return {
    get: top,
    put: (instance, next, comes) => {
      if (comes || !instance.place) instance.place = ++places;
      entries.set(instance, next);
      if (next) {
        held.set(instance, next);
        noteHeld();
      } else gone(instance);
      changed();
    },
    drop: (instance) => {
      if (!entries.delete(instance)) return;
      gone(instance);
      changed();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

const ParamsContext = createContext<LocaleParamsStore | null>(null);

/**
 * The values of the `<LocaleParams>` a switcher is rendered inside: known during the render, so
 * a server render and the hydrating render have them.
 */
export const GivenParams = createContext<LocaleParamsEntry | null>(null);

export interface RoutingProviderProps {
  routing: RoutingConfig;
  /** With domains: the server's table of destinations for the request's domain. */
  dest?: DestTable;
  /** The locale the tree renders in: a new one means a navigation landed. */
  locale: string;
  children: React.ReactNode;
}

/**
 * The core's cookie rule for an app WITH `pathnames` (`recordsLocale`: a page with no URL in
 * the cookie's locale keeps it, unless the navigation came from another locale of the same
 * page). Its module (`client/MapCookieRule`, the pathnames matcher with it) is a client
 * reference the routed server provider renders when the routing has a map, and sets this on
 * import: an app without locale routing (the root's provider) ships none of it. With domains it reads the cookie locale
 * at its destination and the page with the shared unprefixed locales (`dest`), as the
 * middleware does.
 */
export type MapCookieRule = (
  routing: Routing,
  locale: string,
  pathname: string,
  cookie: string,
  previous: string,
  previousPath: string | undefined,
  given: readonly Omit<LocaleParamsEntry, "depth">[],
  dest: RoutingDest | null | undefined,
) => boolean;
let mapRule: MapCookieRule | undefined;
let mapRuleUsers = 0;
/**
 * Registered by a mounted `<MapCookieRule/>` (its effect); the cleanup unregisters, and the
 * rule ends when the last mounted one does.
 */
export function addMapCookieRule(rule: MapCookieRule): () => void {
  mapRule = rule;
  mapRuleUsers++;
  return () => {
    if (!--mapRuleUsers) mapRule = undefined;
  };
}

/**
 * The locale the browser records after a client navigation landed (the routing rules,
 * "the client write in Next"): the page's locale changed and the URL names it by its
 * prefix. Next's middleware records document loads only (a client-router fetch may be a
 * prefetch), so a plain link `/about` → `/de/about`, and back or forward to another
 * locale's prefixed URL, is recorded here. So is back or forward (`traversal`) to the URL a
 * named switch to the default locale lands on, that locale's unprefixed URL in a mode with
 * prefixes. Any other unprefixed URL records nothing, and nor does the first page of a
 * document (`previous` unknown: the server recorded it). With a map the core's rule decides
 * (above); without one every such navigation records.
 */
export function cookieAfterNavigation(
  routing: Routing,
  previous: string | undefined,
  locale: string,
  pathname: string,
  previousPath?: string,
  cookie?: string,
  dest?: RoutingDest | null,
  traversal?: boolean,
): string | undefined {
  const named = extractLocaleFromPath(pathname, routing.locales, prefixesOf(routing));
  const to = (dest && dest.destOf(locale, 0)) || undefined;
  if (
    previous === undefined ||
    previous === locale ||
    (named !== locale &&
      // the locale shown is the unprefixed one, and another locale's URL has a prefix ("" is
      // never a locale)
      !(traversal && !named && prefixAt(routing, locale, to) !== 1 && prefixAt(routing, "", to)))
  )
    return undefined;
  return cookie === undefined ||
    !mapRule ||
    mapRule(
      routing,
      locale,
      pathname,
      cookie,
      previous,
      previousPath,
      // the values the page being left gave on ITS visit (the one before this landing): a page
      // revisited without `<LocaleParams>` gave none, whatever an earlier visit gave
      given.filter((g) => g.v === visit - 1).map((g) => g.e),
      dest,
    )
    ? locale
    : undefined;
}

/**
 * The locale cookie's value in the browser: `undefined` without one, without a cookie, or when
 * its value is not a readable percent-encoding (`%`, `%E0%A4%A`): an unreadable cookie is no
 * cookie, as on the server.
 */
function cookieValue(routing: Routing): string | undefined {
  const options = normalizeLocaleCookie(routing.localeCookie);
  if (!options || typeof document === "undefined") return undefined;
  for (const part of document.cookie.split(";")) {
    const at = part.indexOf("=");
    if (part.slice(0, at).trim() === options.name)
      try {
        return decodeURIComponent(part.slice(at + 1).trim());
      } catch {
        return undefined;
      }
  }
  return undefined;
}

/** The path in the address bar, the deployment base path off; `undefined` outside it. */
function pagePath(): string | undefined {
  const base = basePath();
  const full = location.pathname;
  return base === "" || full === base || full.startsWith(`${base}/`)
    ? full.slice(base.length) || "/"
    : undefined;
}

/** The routing's custom prefixes, typed as the core reads them. */
const prefixesOf = (routing: Routing) => routing.localePrefixes;

/**
 * The last locale this document showed. Module state, not component state: Next remounts
 * the `[locale]` segment, and this provider with it, when the locale changes.
 */
let committed: string | undefined;
/**
 * The path (base path off) of the page on screen and of the one before it. `MapCookieRule`
 * tracks every navigation (`trackPath`), a same-locale one included, so the page a switch
 * leaves is the page actually on screen; without it the provider notes the path it saw when the
 * locale changed.
 */
let seen: { prev?: string; cur?: string } = {};
let tracked = false;
/** The visits so far: one more on every landed navigation to another path (`trackPath`). */
let visit = 0;
/**
 * The values the switchers of this visit's page and of the one before had from any
 * `<LocaleParams>` (none: `{}`), with the path each is for and its visit.
 */
let given: { e: LocaleParamsEntry; v: number }[] = [];
/** The values every `<LocaleParams>` holds now (bound to its page until it drops them). */
const held = new Map<ParamsInstance, LocaleParamsEntry>();
/**
 * This visit's values are those held now, of every instance: a switcher inside one uses its
 * values, not the innermost ones. (One without `children` that is not the innermost counts too,
 * though no switcher uses it: such a landing is in the locale of its URL, so recording it is
 * right enough.) By visit: the landing page's never replace the departing page's, even for the
 * same path without the prefix (`/en/blog/hello`, `/uk/blog/hello`).
 */
function noteHeld(): void {
  given = given.filter((g) => g.v === visit - 1);
  for (const e of held.values()) given.push({ e, v: visit });
}

/** The URL the last back or forward (`popstate`) landed on, until a landing reads it. */
let popped: string | undefined;
if (typeof window != "undefined") addEventListener("popstate", () => (popped = location.href));

/** The provider's last canonical replace (`as-needed` strip): from the path, to the path. */
let canonical: { from: string; to: string } | undefined;

/**
 * Keep the public URL in the address bar. A locale switch navigates to the locale-prefixed URL
 * and the middleware redirects it to the public one (`/en/about` → `/about` under `as-needed`),
 * but Next 16 answers a repeated switch from its client cache and keeps the URL that was asked
 * for: the right page under a URL the middleware would never leave standing. Only a prefix the
 * mode does not want is removed, so this is that same redirect. Only where the public URL has no
 * prefix (`prefixUse` 0): under `prefix-and-default` the default's prefixed URL is a 200 URL of
 * its own and stays. With domains the locale without a prefix is this domain's default, in this
 * domain's mode (its own `localePrefix`). The deployment base path is put back exactly once.
 * Called by the provider after a landed navigation is recorded, with the page's path (base path
 * off), so the cookie is read from the URL as it landed.
 */
function canonicalReplace(
  routing: Routing,
  dest: RoutingDest | null,
  base: string,
  pathname: string,
): void {
  if (settled === undefined) {
    settled = false;
    setTimeout(() => (settled = true));
  }
  const { locales, localePrefixes } = routing;
  // the one prefix parse: a prefix only at the very start (`//en/about` has none)
  const { locale, rest } = splitLocalePrefix(pathname, locales, localePrefixes);
  const to = locale && dest?.destOf(locale, 0);
  // a locale whose URLs live on another domain keeps its prefix on this host
  if (!locale || (to && to.o) || prefixAt(routing, locale, to || undefined) !== 0) return;
  // `//` collapsed, as the middleware does: `/en//about` would otherwise become `//about`, which
  // the History API reads as a host
  const stripped = rest.replace(/\/{2,}/g, "/");
  const at = location.pathname;
  const replace = () => {
    // a navigation moved the URL to another path meanwhile: not the URL to put right. A query or
    // a hash set meanwhile (an effect during hydration) is kept: the target is built now.
    if (location.pathname !== at) return;
    const target =
      // the base path's root as the middleware writes it: `/shop/` where the landed URL kept its
      // trailing slash (`trailingSlash: true`), `/shop` where it did not
      (base && stripped === "/" && !pathname.endsWith("/") ? base : base + stripped) +
      location.search +
      location.hash;
    // only a path on this origin, never one the URL parser reads as a host (`//…`, `/\…`)
    if (/^\/[/\\]/.test(target) || new URL(target, location.href).origin !== location.origin)
      return;
    // its replace, from `pathname` to `stripped`, is the visit on screen (`trackPath`)
    canonical = { from: pathname, to: stripped };
    const state = history.state as Record<string, unknown> | null;
    window.history.replaceState(
      // the entry's own state (an app's modal, its scroll position) stays. An entry of Next's
      // (its markers `__NA`, `_N`) goes without Next's fields: Next's History API takes a call
      // with its markers for its own and skips the URL sync, and it copies its fields (the
      // markers, the tree) from the entry itself. Any other entry stays whole.
      state && typeof state == "object" && (state.__NA || state._N)
        ? (({ __NA: _a, _N: _n, __PRIVATE_NEXTJS_INTERNALS_TREE: _t, ...own }) => own)(state)
        : state,
      "",
      target,
    );
  };
  // The App Router installs its History API in an effect of its root, which on the first render
  // runs after this provider's: a replace before it would bypass Next's router (and a wrapper an
  // analytics script installed before hydration is not Next's). So the document's first replace
  // waits a task, until the root's effects have run.
  if (settled) replace();
  else setTimeout(replace);
}

/**
 * The App Router's root has run its effects (its History API is in place): a task after the
 * document's first provider effect. `undefined`: no effect yet.
 */
let settled: boolean | undefined;

/**
 * A navigation landed on `path` (base path off): called by `MapCookieRule` on every one. The
 * provider's own canonical replace of the page on screen is the same visit.
 */
export function trackPath(path: string): void {
  tracked = true;
  const same = canonical && canonical.from === seen.cur && canonical.to === path;
  canonical = undefined;
  if (same) seen = { prev: seen.prev, cur: path };
  else if (path !== seen.cur) {
    seen = { prev: seen.cur, cur: path };
    visit++;
    // Values still held when a navigation lands were given on this visit too (the same page
    // under another URL, `/blog/hello` → `/en/blog/hello`, keeps `<LocaleParams>` mounted with
    // the same values): the page this visit shows gave them, unless it gives new ones.
    noteHeld();
  }
}

/** Tests only: a new document. */
export function resetCommittedLocale(): void {
  committed = undefined;
  seen = {};
  tracked = false;
  visit = 0;
  given = [];
  held.clear();
  canonical = undefined;
  settled = undefined;
  popped = undefined;
}

/**
 * The `pathnames` map this document saw last, with its JSON. The core compiles a map once
 * per object, but Next hands this provider a NEW object with the same content after a
 * locale switch (the `[locale]` layout renders again and its props are deserialized again).
 * The first object with that content is kept, so the map compiles once.
 */
let lastMap: { json: string; map: Pathnames } | undefined;

function sameMap(routing: RoutingConfig): RoutingConfig {
  const map = routing.pathnames;
  if (!map) return routing;
  const json = JSON.stringify(map);
  if (lastMap && lastMap.json === json) return { ...routing, pathnames: lastMap.map };
  lastMap = { json, map };
  return routing;
}

export function RoutingProvider({ routing, dest, locale, children }: RoutingProviderProps) {
  // The routing `withComvi()` generated was checked at build (the server's `defineRouting`): a
  // production build only normalizes it and reads the table it carries (`t`, the engine's,
  // computed at build); a development build checks it again, with the prose, and computes the
  // table from the map with the engine.
  const value = useMemo(() => {
    if (!__DEV__) return makeRouting(sameMap(routing));
    // `h`: the generated module's hash, which only the staleness check reads; `p`: the
    // prefix-only mark, which only the check of a mapped routing reads (`./Boundary`)
    const {
      t: _table,
      h: _hash,
      p: _prefixOnly,
      ...config
    } = routing as RoutingConfig & { t?: unknown; h?: unknown; p?: unknown };
    return withTable(defineRouting(sameMap(config)));
  }, [routing]);
  const json = dest && JSON.stringify(dest);
  const destination = useMemo<RoutingDest | null>(() => {
    if (!json) return null;
    const table = JSON.parse(json) as DestTable;
    return {
      destOf: (l) => table.t[l] || { d: routing.defaultLocale },
      unprefixed: table.u,
    };
  }, [json, routing.defaultLocale]);
  const [params] = useState(createParamsStore);

  // After a navigation lands (`locale` changed): record its locale (above), then its canonical
  // replace. It reads the browser's URL, not
  // `usePathname()`: this module is in the client entry's static graph, which must import in
  // plain Node ESM, and `next/navigation` does not resolve there. The deployment base path is
  // taken off before the prefix is read.
  useEffect(() => {
    const pathname = pagePath();
    if (!pathname) return;
    // The cookie is read only where the map's rule decides: a landed switch with a map.
    const decides = mapRule && committed !== undefined && committed !== locale;
    if (!tracked && pathname !== seen.cur) seen = { prev: seen.cur, cur: pathname };
    const record = cookieAfterNavigation(
      value,
      committed,
      locale,
      pathname,
      seen.prev,
      decides ? cookieValue(value) : undefined,
      destination,
      // back or forward: React renders one Next restores from its cache inside Next's own
      // `popstate` listener, before this module's (`popped`) has run, while the event is
      // still being dispatched; a render that ends later reads `popped`
      (window.event && window.event.type) == "popstate" || popped === location.href,
    );
    popped = undefined;
    committed = locale;
    if (record) writeLocaleCookie(value, record);
    canonicalReplace(value, destination, basePath(), pathname);
  }, [locale, value, destination]);
  return (
    <RoutingContext.Provider value={value}>
      <DestContext.Provider value={destination}>
        <ParamsContext.Provider value={params}>{children}</ParamsContext.Provider>
      </DestContext.Provider>
    </RoutingContext.Provider>
  );
}

export function useLocaleParamsStore(): LocaleParamsStore | null {
  return useContext(ParamsContext);
}

export function useRoutingConfig(): Routing | null {
  return useContext(RoutingContext);
}
