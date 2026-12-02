import {
  checkFrameworkSlash,
  checkLocalePrefixes,
  checkRequiredRouting,
  checkRoutingOptions,
  checkStaticBuild,
  checkUse,
  compilePathnames,
  DEFINE_ROUTING_KEYS,
  resolvePath,
  routingPlugins,
  validatePathnames,
  type PathnamesMap,
  type PluginRouting,
} from "@comvi/locale-routing";
import type { Routing } from "./types";
import { checkReserved } from "./reserved";

declare const __DEV__: boolean;

/**
 * Check a routing config against the schema of `defineRouting`.
 * A module of its own: the production client build never imports it.
 */
export function checkRouting(config: Routing, raw: object): void {
  // the object as the app wrote it (`makeRouting` spreads `locales`: a string would be letters)
  checkRequiredRouting(raw, "@comvi/next");
  const localePrefixes = (raw as { localePrefixes?: unknown }).localePrefixes;
  // The options as written, before `makeRouting`'s defaults: a `null` is refused, not "unset"
  checkRoutingOptions(raw, DEFINE_ROUTING_KEYS, "@comvi/next");
  // The map as written (the routing drops it under `never`, where it is inert)
  checkLocalePrefixes(localePrefixes, config.locales, "@comvi/next");
  checkReserved({ localePrefixes, pathnames: config.pathnames });
  // Each entry of `use` a built-in plugin, none middleware-only (`use_place`), the
  // `domains` data with its plugin (`use_missing`), then the plugins' own checks (the domains)
  const routing = config as unknown as PluginRouting;
  checkUse(routing, config.use, "@comvi/next", "routing");
  // Next inlines next.config `output` under this name; "export" is a static build
  if (String(process.env.__NEXT_CONFIG_OUTPUT as unknown) === "export")
    checkStaticBuild(config.domains, "@comvi/next", "", 'next.config `output: "export"`');
  // Next's own trailing-slash redirect runs before the middleware. Next inlines its
  // setting into every bundle under this name (`define-env`, Next 15 and 16); unset outside
  // a Next build (tests), where nothing is checked. With `skipTrailingSlashRedirect` (inlined
  // as `__NEXT_MANUAL_TRAILING_SLASH`, same file) Next redirects nothing: no check.
  const next = process.env.__NEXT_TRAILING_SLASH as unknown;
  const manual = String(process.env.__NEXT_MANUAL_TRAILING_SLASH as unknown) === "true";
  checkFrameworkSlash(
    "@comvi/next",
    config.trailingSlash,
    next === undefined || manual ? undefined : String(next) === "true",
    "next.config `trailingSlash`",
  );
  warnDottedPaths(config);
  validatePathnames(config.pathnames, config.locales, "@comvi/next", {
    emptyRest: false,
    // `U`: under `never` every locale, with domains also the domains' defaults (the plugin's)
    unprefixed: routingPlugins(routing.use, routing, undefined).unprefixed,
    prefixes: config.localePrefixes,
    domains: config.domains,
    defaultLocale: config.defaultLocale,
  });
  warnDisplacedKeys(config);
}

/**
 * Development only: the matcher the README documents skips a path with a dot in any
 * segment (a file), so the middleware never sees such a `pathnames` URL. Not an error: a wider
 * matcher serves it. One warning per entry.
 */
export function warnDottedPaths(config: Routing): void {
  if (!__DEV__) return;
  // a literal segment with a dot (a parameter's value is not the path's text)
  const dotted = (path: string) =>
    path.split("/").some((segment) => segment.includes(".") && !segment.startsWith("["));
  for (const [key, page] of Object.entries(config.pathnames)) {
    const entries: [string, string][] = [[`\`pathnames["${key}"]\``, key]];
    if (page)
      for (const [l, v] of Object.entries(page))
        if (typeof v === "string") entries.push([`\`pathnames["${key}"]["${l}"]\``, v]);
    for (const [where, path] of entries)
      if (dotted(path))
        console.warn(
          `[@comvi/next] ${where} ("${path}") has a segment with a dot: the documented middleware matcher skips such paths, so the middleware will not see this URL. Widen the matcher (README, "Localized pathnames") or rename it.`,
        );
  }
}

/**
 * Development only (a named limit): a key displaced in a locale whose path is
 * ANOTHER page's URL in that locale. Next renders a prerendered page at its internal path
 * (`/de` + the key) and its `usePathname` gives that path on the server, where it reads as
 * the other page: the server's and the browser's `usePathname()` differ (a hydration
 * mismatch). Runs after validation, on a valid map.
 */
export function warnDisplacedKeys(config: Routing): void {
  if (!__DEV__) return;
  const compiled = compilePathnames(config.pathnames as PathnamesMap, false);
  if (!compiled) return;
  for (const [key, page] of Object.entries(config.pathnames)) {
    if (!page) continue;
    for (const [locale, value] of Object.entries(page)) {
      if (typeof value !== "string" || value === key) continue;
      const found = resolvePath(compiled, key, locale);
      if (found && found.t === 0 && found.via === 1 && found.key !== key)
        console.warn(
          `[@comvi/next] \`pathnames["${key}"]\` is displaced in "${locale}" by "${value}", and "${key}" is the "${locale}" URL of \`pathnames["${found.key}"]\`: a prerendered page of "${key}" gets the other page's path from usePathname() on the server, which does not match the browser. Give one of the two pages another path.`,
        );
    }
  }
}
