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

/** Locale prefix strategy shared by all Comvi framework integrations. */
export type LocalePrefixMode = "always" | "as-needed" | "never";

/** 0 = no prefix; 1 = prefix required; 2 = both valid, the unprefixed URL is public (D1). */
export type PrefixUse = 0 | 1 | 2;

/** Does a URL in this mode carry the locale's prefix (design note A.2)? */
export function prefixUse(mode: LocalePrefixMode, isDefault: boolean): PrefixUse {
  return mode === "always" || (mode === "as-needed" && !isDefault) ? 1 : 0;
}

/**
 * `U` of design note B.1: the locales that share the one unprefixed route table, every locale
 * under `never` (domains add their defaults in D1); `undefined` otherwise. The SAME list goes
 * to `validatePathnames` (`opts.unprefixed`) and `resolvePath` (`unprefixed`).
 */
export const unprefixedLocales = (
  mode: LocalePrefixMode,
  locales: readonly string[],
): readonly string[] | undefined => (mode === "never" ? locales : undefined);

/** Where a URL is going, chosen before the prefix decision (D1). Absent: this host, no domains. */
export interface Dest {
  /** the locale that is unprefixed at the destination */
  readonly d: string;
  /** origin + base path to prepend; absent = a relative URL */
  readonly o?: string;
}
/** 0 = navigate; 1 = named switch to a locale; 2 = SEO (canonical, hreflang, `Link`). */
export type UrlOp = 0 | 1 | 2;
/** D1, in `domains.ts`. Without domains the adapters pass no `dest`. */
export type DestOf = (locale: string, op: UrlOp) => Dest;

/** The routing the URL generator reads. */
export interface RoutingShape {
  readonly defaultLocale: string;
  readonly localePrefix: LocalePrefixMode;
}

/**
 * THE policy "which locale has no prefix": the destination's (D1), else the default.
 * Every prefix decision reads it here, through {@link finishUrl}.
 */
export const impliedLocale = (routing: RoutingShape, dest?: Dest): string =>
  dest ? dest.d : routing.defaultLocale;

export interface FinishOptions {
  /** default 0 */
  op?: UrlOp;
  /** D1 */
  dest?: Dest;
  /** the logical path is "/" (remembered before prefixing; D2's slash rule reads it) */
  root?: boolean;
}

/**
 * Stages 4–6 of design note A.3 on a prefix-less wire pathname (from `pathOf`, an unmapped
 * href, or the Nuxt router): 4 the prefix, by the operation and {@link prefixUse} (a named
 * switch forces it where the mode has prefixes; a prefixed root is the bare prefix); 5 the
 * trailing slash, as written; 6 the destination's origin. TAB, CR and LF are percent-encoded
 * first (a browser drops them from a URL, so `/\t/evil.com` would read as `//evil.com`); then a
 * leading run of `/` and `\` becomes one `/` and a later backslash is emitted as `%5C`; the
 * locale prefix is one encoded segment or none (empty, whitespace, `.`, `..`); the collapse
 * runs again last. So no relative result leaves the origin or loses a segment.
 */
export function finishUrl(
  routing: RoutingShape,
  path: string,
  locale: string,
  o: FinishOptions = {},
): string {
  let url = ("/" + path)
    .replace(/[\t\n\r]/g, encodeURIComponent)
    .replace(/^[/\\]+/, "/")
    .replace(/\\/g, "%5C");
  const forced = o.op === 1 && routing.localePrefix !== "never";
  if (forced || prefixUse(routing.localePrefix, locale === impliedLocale(routing, o.dest)) === 1) {
    // A runtime locale is one encoded segment, or none: empty, whitespace or a dot segment
    // (`.`, `..`, which a URL resolves away) adds no prefix (B1r2 item 1).
    const segment = encodeURIComponent(locale.trim());
    if (segment && segment !== "." && segment !== "..")
      url = url === "/" ? "/" + segment : "/" + segment + url;
  }
  // The leading-slash collapse is the last step, after the prefix is joined.
  return ((o.dest && o.dest.o) || "") + url.replace(/^\/+/, "/");
}

/** Stage 7: the query and hash by operation: kept; on a switch the locale parameter (if present) set; dropped for SEO. */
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
 * Stages 2–6 of design note A.3 for a page identity: its URL in `locale` ({@link pathIn}),
 * prefixed by {@link finishUrl}; `""` when it has none there (the page is `false` in the
 * locale, 5.3, or its URL there is another page's, B1r3). A page outside i18n (`false`) has
 * one URL, its key path, never prefixed, for navigation (`op` 0); a named switch to it
 * (`op` 1) and its SEO URL (`op` 2) are `""`: it is in no locale. `values`: translated parameter values (5.2,
 * {@link localizedRef}). `slash`: one trailing slash, as the href had it.
 */
export function pageUrl(
  c: CompiledPathnames,
  routing: RoutingShape,
  ref: PageRef,
  locale: string,
  o: FinishOptions & { slash?: boolean; values?: LocaleParams } = {},
): string {
  const outside = outsideI18n(c, ref.key);
  // A page outside i18n is in no locale: a named switch to it is inert (S1), and it has no
  // SEO URL of a locale (S3: no canonical, no hreflang, whichever way alternates are built).
  if (outside && o.op) return "";
  const path = pathIn(c, localizedRef(c, ref, o.values, locale), locale);
  if (path === undefined) return "";
  return finishUrl(
    outside ? { ...routing, localePrefix: "never" } : routing,
    path + (o.slash ? "/" : ""),
    locale,
    o,
  );
}

/**
 * Stages 0–7 of design note A.3 for an href the app wrote: an external, `?`- or `#`-only
 * href comes back unchanged; a path the map knows becomes {@link pageUrl} (`""` when the
 * page has no URL in `locale`; `values`: translated parameter values, 5.2); any other path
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
  if (isExternal(href) || href[0] === "?" || href[0] === "#") return href;
  const { pathname, suffix } = splitPathAndSuffix(href);
  const ref = c && resolveHref(c, pathname);
  const url = ref
    ? pageUrl(c!, routing, ref, locale, {
        ...o,
        slash: pathname.length > 1 && pathname.endsWith("/"),
      })
    : finishUrl(routing, pathname, locale, { ...o, root: pathname === "/" || pathname === "" });
  return url && url + suffixFor(suffix, o.op || 0, o.queryParam, locale);
}

/**
 * Split a full path into pathname and query/hash suffix (split at the first
 * `?` or `#`).
 */
export function splitPathAndSuffix(path: string): { pathname: string; suffix: string } {
  const match = path.match(/[?#]/);
  if (!match || match.index === undefined) {
    return { pathname: path, suffix: "" };
  }
  return { pathname: path.slice(0, match.index), suffix: path.slice(match.index) };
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
 * The prefix of a path in a mode, without a map or a destination: {@link finishUrl} for
 * navigation. For lot A's callers (Nuxt's runtime, Next without `pathnames`).
 */
export function prefixPath(
  path: string,
  locale: string,
  defaultLocale: string,
  localePrefix: LocalePrefixMode,
): string {
  return finishUrl({ defaultLocale, localePrefix }, path, locale);
}
