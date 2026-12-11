// GENERATED from packages/locale-routing/src/url.ts — do not edit;
// run pnpm --filter @comvi/nuxt vendor
import {
  localizedRef,
  outsideI18n,
  pathIn,
  resolveHref,
  type CompiledPathnames,
  type LocaleParams,
  type PageRef,
} from "./pathnames";

/**
 * Locale prefix strategy shared by all Comvi framework integrations. `prefix-and-default`:
 * the default locale answers with and without its prefix, the
 * unprefixed URL public; every other locale is prefixed.
 */
export type LocalePrefixMode = "always" | "as-needed" | "never" | "prefix-and-default";
/** The four modes, for the configuration checks. */
export const PREFIX_MODES: readonly string[] = [
  "always",
  "as-needed",
  "never",
  "prefix-and-default",
];

/**
 * Custom URL prefixes by locale code: `{ "en-GB": "/uk" }`. Each one
 * segment after its `/`, checked by `checkLocalePrefixes`. A locale without an entry is
 * prefixed by its code.
 */
export type LocalePrefixes = Readonly<Record<string, string>>;

/**
 * THE prefix seam, reading side: the locale a path segment names as a
 * prefix, in any case, the CONFIGURED code coming back (`DE` → `de`), so `/DE/x` is the German
 * URL (one redirect to `/de/x`), never a parameter value, as next-intl's middleware and
 * @nuxtjs/i18n's prefixed routes do. With `prefixes`, a locale that has one is named by it and
 * no longer by its code: with `{ "en-GB": "/uk" }`, `uk` is `en-GB` and `en-GB` is no prefix
 * (`/en-GB/…` goes as written; the framework decides its 404). Codes differing only in case
 * are rejected (`locale_case`), prefixes likewise (`prefix_taken`).
 */
export function localeOf(
  segment: string,
  locales: readonly string[],
  prefixes?: LocalePrefixes,
): string | undefined {
  const lower = segment.toLowerCase();
  return locales.find((l) => prefixOf(l, prefixes).toLowerCase() === lower);
}

/**
 * THE prefix seam, writing side: the URL segment of a locale's prefix (no slash), its
 * custom prefix or its code. The internal rewrite segment, the cookie, hreflang and route
 * names keep the CODE: only {@link finishUrl} writes this.
 */
export const prefixOf = (locale: string, prefixes?: LocalePrefixes): string => {
  const custom =
    prefixes && Object.prototype.hasOwnProperty.call(prefixes, locale) && prefixes[locale];
  return typeof custom === "string" ? custom.slice(1) : locale;
};

/** 0 = no prefix; 1 = prefix required; 2 = both valid, the unprefixed URL is public. */
export type PrefixUse = 0 | 1 | 2;

/**
 * Does a URL in this mode carry the locale's prefix? THE policy: the one
 * table of the modes, and the only place a mode string other than `"never"` is compared.
 * `isDefault`: the locale is the one without a prefix at the destination ({@link impliedLocale}).
 *
 * | mode | default | other |
 * |---|---|---|
 * | `always` | 1 | 1 |
 * | `as-needed` | 0 | 1 |
 * | `prefix-and-default` | 2 | 1 |
 * | `never` | 0 | 0 |
 */
export function prefixUse(mode: LocalePrefixMode, isDefault: boolean): PrefixUse {
  // (a mode outside the table, a hand-built routing's, has no prefix)
  return mode === "always"
    ? 1
    : mode === "as-needed"
      ? isDefault
        ? 0
        : 1
      : mode === "prefix-and-default"
        ? isDefault
          ? 2
          : 1
        : 0;
}

/**
 * Does the mode have prefixes at all (a named switch forces one only then)? Every mode
 * but `never`: read from {@link prefixUse}, not from the mode string.
 */
export const hasPrefixes = (mode: LocalePrefixMode): boolean => prefixUse(mode, false) === 1;

/**
 * The implied default locale and `redirectOn` apply: the mode has a public unprefixed
 * default beside prefixed locales (`as-needed`, `prefix-and-default`). Read from
 * {@link prefixUse}.
 */
export const impliesDefault = (mode: LocalePrefixMode): boolean =>
  prefixUse(mode, true) !== 1 && hasPrefixes(mode);

/**
 * The locales that share the one unprefixed route table, every locale
 * under `never` (the domains plugin adds their defaults); `undefined` otherwise. The SAME list goes
 * to `validatePathnames` (`opts.unprefixed`) and `resolvePath` (`unprefixed`).
 */
export const unprefixedLocales = (
  mode: LocalePrefixMode,
  locales: readonly string[],
): readonly string[] | undefined => (mode === "never" ? locales : undefined);

// The runtime's WHATWG URL parser (every target has one: browsers, Node, Edge); the core's
// own lib has no DOM types.
declare const URL: new (input: string) => { protocol: string; port: string; origin: string };

/**
 * A site origin as a URL parser reads it: `http:` or `https:`, a host and a port only (no user,
 * password, path, query or hash), written as its own origin (`https://a.test`, not
 * `https://a.test:443` or `https://a.test/shop`); a scheme in any case. The one rule of every
 * place an app writes an origin, at build and at runtime.
 */
export function isSiteOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return /^https?:$/.test(url.protocol) && url.port !== "0" && url.origin === value.toLowerCase();
  } catch {
    return false;
  }
}

/** Where a URL is going, chosen before the prefix decision. Absent: this host, no domains. */
export interface Dest {
  /** the locale that is unprefixed at the destination */
  readonly d: string;
  /** origin + base path to prepend; absent = a relative URL */
  readonly o?: string;
  /**
   * the destination domain's own prefix mode (`domains[].localePrefix`, next-intl's per-domain
   * `localePrefix`); absent: the routing's. Read by {@link prefixAt} (and `finishUrl`'s transit
   * prefix to a domain under `never`).
   */
  readonly m?: LocalePrefixMode;
}
/** 0 = navigate; 1 = named switch to a locale; 2 = SEO (canonical, hreflang, `Link`). */
export type UrlOp = 0 | 1 | 2;
/** In `domains.ts`. Without domains the adapters pass no `dest`. */
export type DestOf = (locale: string, op: UrlOp) => Dest;

/** The routing the URL generator reads. */
export interface RoutingShape {
  readonly defaultLocale: string;
  readonly localePrefix: LocalePrefixMode;
  /**
   * The configured locales. Given, {@link pageUrl} drops a URL whose first segment the
   * middleware would read as a locale prefix; absent, it cannot.
   */
  readonly locales?: readonly string[];
  /**
   * `true` ends every generated URL with one `/` (a prefixed
   * root is `/de/`; no slash after a last segment with a literal dot), `false` with none;
   * unset keeps the slash as written.
   */
  readonly trailingSlash?: boolean;
  /** The custom prefix a URL of a locale carries in place of its code. */
  readonly localePrefixes?: LocalePrefixes;
  /**
   * A mode forced on the URL over the destination's and the routing's: `"never"` for a page
   * outside i18n (one URL, its key path, whatever the mode, a domain's own included).
   */
  readonly m?: LocalePrefixMode;
}

/**
 * THE policy "which locale has no prefix": the destination's, else the default.
 * Every prefix decision reads it here, through {@link finishUrl}.
 */
export const impliedLocale = (routing: RoutingShape, dest?: Dest): string =>
  dest ? dest.d : routing.defaultLocale;

/**
 * {@link prefixUse} of a URL in `locale` at its destination, in THE mode of the URL: the one
 * forced on it (`routing.m`, a page outside i18n), else the destination domain's own (`dest.m`;
 * only the `domains` plugin sets it), else the routing's; for the locale unprefixed there
 * ({@link impliedLocale}, written out: the browser's cookie rule reads this function alone).
 */
export const prefixAt = (routing: RoutingShape, locale: string, dest?: Dest): PrefixUse =>
  prefixUse(
    routing.m || (dest && dest.m) || routing.localePrefix,
    locale === (dest ? dest.d : routing.defaultLocale),
  );

export interface FinishOptions {
  /** default 0 */
  op?: UrlOp;
  /** where the URL goes (the domains plugin's) */
  dest?: Dest;
}

/**
 * The prefix decision: does the URL carry the locale's prefix? A named switch (`op` 1) always
 * carries it, under `never` too: the middleware reads the switch's locale from the URL, records
 * it and drops the prefix (one rule for both adapters); under `never` a navigation or a switch to ANOTHER domain (`dest.o`) carries
 * it too, as {@link domainRedirectUrl} does: the destination has no cookie for the locale, so the
 * URL names it, and the destination records it and drops the prefix. SEO URLs
 * (`op` 2) stay unprefixed: one URL per page under `never`. The mode is the destination's
 * (`dest.m`, {@link prefixAt}): a domain's own `localePrefix` decides its URLs.
 */
const prefixed = (routing: RoutingShape, locale: string, o: FinishOptions): boolean =>
  o.op === 1 ||
  // to another domain whose mode is `never` (no locale prefixed there, the default neither: ""),
  // never for a page outside i18n (`m`): its one URL, which the destination serves as it is
  (!routing.m && !!(o.dest && o.dest.o) && o.op !== 2 && !prefixAt(routing, "", o.dest)) ||
  prefixAt(routing, locale, o.dest) === 1;

/**
 * The operation a request's OWN URL is judged by (an incoming prefix where `prefixUse` is
 * 2): `1` keeps the prefix the request carries, so it is answered where it stands (200, no
 * redirect), when the prefix names the selected locale and that locale has both URLs at the
 * destination (`prefixUse` 2: the default under `prefix-and-default`); else `0`, the public
 * URL. The adapter passes it to {@link finishUrl} for the URL it compares the request with:
 * `finishUrl(routing, publicPath, locale, { op: incomingOp(routing, urlLocale, locale, dest), dest })`.
 */
export function incomingOp(
  routing: RoutingShape,
  urlLocale: string | undefined,
  locale: string,
  dest?: Dest,
): UrlOp {
  return urlLocale === locale && prefixAt(routing, locale, dest) === 2 ? 1 : 0;
}

/**
 * An href's end as a URL parser takes it: the trailing run of control characters and spaces of
 * the WHOLE input removed (`/about ?x=1 ` is `/about%20?x=1`). The leading run stays text, so an
 * href the app wrote that does not start with `//` or a scheme stays on the origin.
 */
export const trimHref = (href: string): string => href.slice(0, textEnd(href));

/**
 * Where the trailing run of control characters and spaces starts. A loop, not
 * `/[\0-\x20]+$/`: that regex is quadratic on a long run followed by text.
 */
const textEnd = (s: string): number => {
  let i = s.length;
  // charCodeAt(-1) is NaN, and NaN <= 0x20 is false: the loop stops at 0.
  while (s.charCodeAt(i - 1) <= 0x20) i--;
  return i;
};

/**
 * THE normalization of a path, in its one order:
 * 1. a trailing run of control characters and spaces removed, as a URL parser trims the end
 *    of a whole input (so `/about ` is `/about`, and `/.. ` is the dot segment `/..`); TAB, CR
 *    and LF elsewhere percent-encoded (a browser drops them, so `/\t/evil.com` would read as `//evil.com`, and
 *    `/.\t./` as `/../`);
 * 2. the leading run of `/` and `\` one `/`; a later backslash is `%5C`, text, never a
 *    separator;
 * 3. dot segments resolved as a URL parser resolves them: `.` and `..` in any spelling,
 *    `%2e`/`%2E` included (a WHATWG parser reads `%2e` as a dot in a path segment, so
 *    `/%2e%2e/x` IS `/x` to the browser; keeping it as text would only hide that); a last
 *    dot segment leaves a directory (`/a/..` is `/`, `/a/.` is `/a/`);
 * 4. LAST, the leading run of `/` again, one `/`: `..` can uncover one (`/..//evil.com` is
 *    `//evil.com` after step 3, a protocol-relative URL as text).
 * So a path a link or redirect helper is given becomes a same-origin path that starts with
 * exactly one `/`, before any prefix is joined. Idempotent.
 */
export function cleanPath(path: string): string {
  const out: string[] = [];
  const s = trimHref("/" + path)
    .replace(/[\t\n\r]/g, encodeURIComponent)
    .replace(/^[/\\]+/, "/")
    .replace(/\\/g, "%5C")
    .split("/");
  for (let i = 1; i < s.length; i++) {
    const dots = /^(?:\.|%2e){1,2}$/i.test(s[i]!) ? s[i]!.replace(/%2e/gi, ".").length : 0;
    if (!dots) out.push(s[i]!);
    else {
      if (dots > 1) out.pop();
      if (i === s.length - 1) out.push("");
    }
  }
  return ("/" + out.join("/")).replace(/^\/+/, "/");
}

/**
 * The URL of a prefix-less wire pathname (from `pathOf`, an unmapped href, or the Nuxt
 * router), in order: {@link cleanPath} (dot segments resolved, THEN the leading slash
 * collapse); the prefix, by the operation and {@link prefixUse} (a named switch forces it
 * where the mode has prefixes; a prefixed root is the bare prefix), one encoded segment or
 * none (empty, whitespace, `.`, `..`), joined only after the path is clean, so no `..` can
 * leave it; the trailing slash; the destination's origin. So no relative result leaves the
 * origin or the prefix. The trailing slash is `routing.trailingSlash`: unset, the slash as
 * written.
 */
export function finishUrl(
  routing: RoutingShape,
  path: string,
  locale: string,
  o: FinishOptions = {},
): string {
  let url = cleanPath(path);
  // The trailing slash on the page's path, before the prefix (which never counts for the dot
  // rule): the root first (`/`, then `/de/` below), then no slash after a last segment with
  // a literal dot (`%2E` is not one). Unset: as written.
  // Anything but a boolean is unset: production runs no configuration check.
  const slash = routing.trailingSlash;
  let end = "";
  if (slash === true || slash === false) {
    if (url.length > 1 && url.endsWith("/")) url = url.slice(0, -1);
    if (url === "/") end = slash ? "/" : "";
    else if (slash && !url.slice(url.lastIndexOf("/")).includes(".")) url += "/";
  }
  if (prefixed(routing, locale, o)) {
    // A runtime locale is one encoded segment, or none: empty, whitespace or a dot segment
    // (`.`, `..`, which a URL resolves away) adds no prefix.
    const segment = encodeURIComponent(prefixOf(locale.trim(), routing.localePrefixes));
    if (segment && segment !== "." && segment !== "..")
      // The prefixed root is the prefix alone, so the dot rule reads it there: a dotted prefix
      // (`/v1.2`) gets no slash.
      url = url === "/" ? "/" + segment + (segment.includes(".") ? "" : end) : "/" + segment + url;
  }
  return ((o.dest && o.dest.o) || "") + url;
}

/** The query and hash by operation: kept; on a switch the locale parameter (if present) set; dropped for SEO. */
export function suffixFor(
  suffix: string,
  op: UrlOp,
  queryParam: string | undefined,
  locale: string,
): string {
  if (op === 2) return "";
  return op === 1 && queryParam ? setQueryParamInSuffix(suffix, queryParam, locale, false) : suffix;
}

const isExternal = (href: string) => /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//");

/**
 * The URL of a page identity: its URL in `locale` ({@link pathIn}),
 * prefixed by {@link finishUrl}; `""` when it has none there (the page is `false` in the
 * locale, or its URL there is another page's). A page outside i18n (`false`) has
 * one URL, its key path, never prefixed, for navigation (`op` 0); a named switch to it
 * (`op` 1) and its SEO URL (`op` 2) are `""`: it is in no locale. With `routing.locales`, a
 * URL without a prefix whose first segment is a locale code (any case) is `""` too: the
 * middleware would read that segment as the locale's prefix. So the identity rule of
 * {@link pathIn} holds for the full URL: a URL in `locale` exists only when, read back by the
 * middleware, it is the same page with the same parameters in `locale`. `values`: translated parameter values
 * ({@link localizedRef}). `slash`: one trailing slash, as the href had it.
 */
export function pageUrl(
  c: CompiledPathnames,
  routing: RoutingShape,
  ref: PageRef,
  locale: string,
  o: FinishOptions & { slash?: boolean; values?: LocaleParams } = {},
): string {
  return urlOf(c, routing, ref, locale, o, true);
}

function urlOf(
  c: CompiledPathnames,
  routing: RoutingShape,
  ref: PageRef,
  locale: string,
  o: FinishOptions & { slash?: boolean; values?: LocaleParams },
  rule: boolean,
): string {
  // translated values only here: `hasUrl` (the middleware's) never reaches the encoder
  const found = urlPath(
    c,
    routing,
    o.values ? localizedRef(c, ref, o.values, locale) : ref,
    locale,
    o,
    rule,
  );
  return found ? finishUrl(found[1], found[0] + (o.slash ? "/" : ""), locale, o) : "";
}

/**
 * THE decision of {@link pageUrl} and {@link hasUrl}: the page's prefix-less path in `locale`
 * and the routing that prefixes it (a page outside i18n: `m: "never"`), or `undefined` when it
 * has no URL there. Imports nothing of the parameter encoder, translated values or error text.
 */
function urlPath(
  c: CompiledPathnames,
  routing: RoutingShape,
  ref: PageRef,
  locale: string,
  o: FinishOptions,
  rule: boolean,
): [path: string, routing: RoutingShape] | undefined {
  const outside = outsideI18n(c, ref.key);
  // A page outside i18n is in no locale: a named switch to it is inert, and it has no
  // SEO URL of a locale (no canonical, no hreflang, whichever way alternates are built).
  if (outside && o.op) return;
  const path = pathIn(c, ref, locale);
  if (path === undefined) return;
  const r: RoutingShape = outside ? { ...routing, m: "never" } : routing;
  // An unprefixed URL whose first segment is a locale code (any case) is read back by the
  // middleware as that locale's prefix: the page has no such URL (`/[section]/…` with
  // section "de", default locale, as-needed). The identity rule of `pathIn`, at URL level.
  // A named switch (`op` 1) too, where the locale's PUBLIC URL has no prefix: the middleware
  // drops the prefix and reads the next segment. So does a URL to another domain under `never`:
  // the destination drops the transit prefix, then reads the path. The public URL's prefix is
  // {@link prefixAt}'s.
  if (
    rule &&
    routing.locales &&
    prefixAt(r, locale, o.dest) !== 1 &&
    localeOf(path.split("/")[1]!, routing.locales, routing.localePrefixes)
  )
    return;
  return [path, r];
}

/**
 * {@link pageUrl} without translated values: the same URL, `""` where it has none. For the Edge
 * middleware's `Link` header: it brings no parameter encoder, values or error text.
 */
export function plainPageUrl(
  c: CompiledPathnames,
  routing: RoutingShape,
  ref: PageRef,
  locale: string,
  o: FinishOptions = {},
): string {
  const found = urlPath(c, routing, ref, locale, o, true);
  return found ? finishUrl(found[1], found[0], locale, o) : "";
}

/**
 * Does the page have a URL in `locale` for operation `op` (default 0) at destination `dest` (
 * the domains plugin's)? Exactly `pageUrl(c, routing, ref, locale, { op, dest }) !== ""` (no
 * translated values): `false` where the
 * page is `false` in the locale, for a page outside i18n under a switch or SEO, where its URL
 * there is another page's, and (with `routing.locales`) where the middleware would read its
 * first segment as a locale prefix. For the Edge middleware's reselection: it brings no
 * parameter encoder, values or error text into the bundle.
 */
export function hasUrl(
  c: CompiledPathnames,
  routing: RoutingShape,
  ref: PageRef,
  locale: string,
  op?: UrlOp,
  dest?: Dest,
): boolean {
  return !!urlPath(c, routing, ref, locale, { op, dest }, true);
}

/**
 * THE cookie rule of a page that does not exist in the visitor's language:
 * may a response that shows the page `ref` in `shown` record `shown` over the visitor's
 * `cookie` locale? No when the page has NO URL in the cookie's locale ({@link hasUrl}: it is
 * `false` there, or its URL there is another page's): the visitor cannot have chosen this
 * language from their own version of the page, there is none, so one untranslated page does
 * not turn the whole site. A navigation from ANOTHER locale of the SAME page is a language
 * switch whoever made the link, and records: `previous` is the page being left, its `ref` the
 * page its own locale switch names for `shown` (`localizedRef(c, ref, values, shown)` with the
 * translated parameter values that page registered, else its key and parameters as they are),
 * and the destination is that page: the same key and parameters, a rest element by element.
 * Everything else records as before: no cookie, the cookie's own or an unknown locale, a page
 * off the map. `destOf` (the domains plugin's) decides the cookie locale's destination. A named
 * switch's own client write (`<Link locale>`, the router, Nuxt's `setLocale`) is not asked.
 */
export function recordsLocale(
  c: CompiledPathnames | undefined,
  routing: RoutingShape,
  ref: PageRef | undefined,
  shown: string,
  cookie: string | undefined,
  previous?: { readonly ref: PageRef; readonly locale: string },
  destOf?: DestOf,
): boolean {
  if (!c || !ref || cookie === undefined || cookie === shown) return true;
  if (routing.locales && !routing.locales.includes(cookie)) return true;
  if (previous && previous.locale !== shown && samePage(previous.ref, ref)) return true;
  return hasUrl(c, routing, ref, cookie, 0, destOf && destOf(cookie, 0));
}

/** One page identity: the same key and the same parameters, a rest parameter element by element. */
function samePage(a: PageRef, b: PageRef): boolean {
  if (a.key !== b.key) return false;
  const ka = Object.keys(a.captures);
  return (
    ka.length === Object.keys(b.captures).length &&
    ka.every((k) => {
      const x = a.captures[k];
      const y = b.captures[k];
      return typeof x === "string" || typeof y === "string"
        ? x === y
        : !!x && !!y && x.length === y.length && x.every((s, i) => s === y[i]);
    })
  );
}

/**
 * The URL of an href the app wrote: an external, `?`- or `#`-only
 * href comes back unchanged; a path the map knows becomes {@link pageUrl} (`""` when the
 * page has no URL in `locale`; `values`: translated parameter values); any other path
 * goes through {@link finishUrl}; then {@link suffixFor}. A string href is concrete: its
 * brackets are text; a template href is {@link templateRef} + {@link pageUrl}.
 */
export function formatUrl(
  c: CompiledPathnames | undefined,
  routing: RoutingShape,
  href: string,
  locale: string,
  o: FinishOptions & { queryParam?: string; values?: LocaleParams } = {},
): string {
  href = trimHref(href);
  if (isExternal(href) || href[0] === "?" || href[0] === "#") return href;
  const split = splitPathAndSuffix(href);
  const pathname = cleanPath(split.pathname);
  const ref = c && resolveHref(c, pathname);
  // A concrete href is read as written (the named leading-locale limit); translated
  // values are parameters the core knows, and take the same path through `urlOf`.
  const url = ref
    ? urlOf(
        c!,
        routing,
        ref,
        locale,
        { ...o, slash: pathname.length > 1 && pathname.endsWith("/") },
        !!o.values,
      )
    : finishUrl(routing, pathname, locale, o);
  return url && url + suffixFor(split.suffix, o.op || 0, o.queryParam, locale);
}

/**
 * Split a full path into pathname and query/hash suffix (split at the first
 * `?` or `#`), after {@link trimHref}; a space run just before the `?` or `#` is percent-encoded.
 */
export function splitPathAndSuffix(path: string): { pathname: string; suffix: string } {
  path = trimHref(path);
  const match = path.match(/[?#]/);
  if (!match || match.index === undefined) {
    return { pathname: path, suffix: "" };
  }
  // Spaces before the `?` or `#` are inside the URL, not at its edge: a URL parser keeps them,
  // percent-encoded (`/a/.. ?x=1` is `/a/..%20`, an ordinary segment, never a parent step).
  const end = textEnd(path.slice(0, match.index));
  return {
    pathname: path.slice(0, end) + path.slice(end, match.index).replace(/[^]/g, encodeURIComponent),
    suffix: path.slice(match.index),
  };
}

/**
 * Set one query parameter while preserving unrelated query segments and the
 * hash. Duplicate occurrences of the target parameter are collapsed to one
 * value; malformed unrelated segments are preserved verbatim.
 */
export function setQueryParamInSuffix(
  suffix: string,
  key: string,
  value: string,
  add = true,
): string {
  const hashIndex = suffix.indexOf("#");
  const hash = hashIndex >= 0 ? suffix.slice(hashIndex) : "";
  const queryWithPrefix = hashIndex >= 0 ? suffix.slice(0, hashIndex) : suffix;
  const rawQuery = queryWithPrefix.startsWith("?") ? queryWithPrefix.slice(1) : "";
  const encodedKey = encodeURIComponent(key);
  const encodedValue = encodeURIComponent(value);
  const segments = rawQuery ? rawQuery.split("&") : [];
  const updatedSegments: string[] = [];
  let replaced = false;

  for (const segment of segments) {
    const separatorIndex = segment.indexOf("=");
    const rawKey = separatorIndex >= 0 ? segment.slice(0, separatorIndex) : segment;
    let decodedKey: string | undefined;

    try {
      decodedKey = decodeURIComponent(rawKey.replace(/\+/g, " "));
    } catch {
      // Preserve malformed unrelated query segments verbatim.
    }

    if (decodedKey === key) {
      if (!replaced) {
        updatedSegments.push(`${encodedKey}=${encodedValue}`);
        replaced = true;
      }
      continue;
    }

    updatedSegments.push(segment);
  }

  if (!replaced) {
    // `add: false` sets the parameter only where the suffix already carries it.
    if (!add) return suffix;
    updatedSegments.push(`${encodedKey}=${encodedValue}`);
  }

  return `?${updatedSegments.join("&")}${hash}`;
}

/**
 * THE `Location` of a redirect to another domain (`dest.o` set): absolute on the destination
 * and ALWAYS prefixed, whatever the mode (`never` included, the destination domain's own too),
 * because the destination has no
 * cookie for the locale and its `/` would detect again: the URL carries the locale, the
 * destination selects it by its path and writes the cookie (the destination
 * writes); this response writes none. The request's own path change happens in this SAME
 * response (the page's public path in the locale). Bound: such a request reaches its page in at
 * most two responses, this one and, where the locale is the destination's default under
 * `as-needed` or any locale under `never`, the destination's prefix drop that records the choice
 * (the named switch's redirect); one under `always` and `prefix-and-default`.
 *
 * It is always 307, `redirectStatusCode` notwithstanding: the locale may come from
 * the path, but the destination's next response may drop that prefix and write the cookie, which
 * a cached permanent redirect would shortcut on a later visit; a second status rule for this one
 * case is not worth it. In this module (not `domains.ts`), so the base middleware reaches it
 * without the domains plugin's code.
 */
export function domainRedirectUrl(
  routing: RoutingShape,
  path: string,
  locale: string,
  dest: Dest,
): string {
  return finishUrl(routing, path, locale, { dest: { ...dest, m: "always" } });
}
