/**
 * The contract matrix's `pathnames` rows, answered by the core alone (design note D.1
 * steps 2, 4, 6, 7; B.4 for `false`), before either adapter runs them: the rows an adapter lot
 * turns on already state what the shared matcher answers. Status, `Location` and locale; the
 * cookie is the adapters' (lot A's rule). Selection is the real `selectLocale`; 5.3 is the
 * adapter's recipe written once: a page outside i18n bypassed without a prefix and 404 with
 * one, a page switched off 404 for a prefix, else ONE reselection with `ok = pathIn(...)`.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_COOKIE,
  RESPONSE_CASES,
  POLICY_LOCALES,
  type ResponseCase,
} from "@comvi/test-utils/routingPolicyContract";
import {
  compilePathnames,
  finishUrl,
  hasUrl,
  normalizeLocaleDetection,
  pageUrl,
  pathOf,
  prefixUse,
  redirectStatus,
  resolveAcceptLanguage,
  resolveHref,
  resolvePath,
  selectLocale,
  slugLocale,
  splitLocalePrefix,
  unprefixedLocales,
  validatePathnames,
  type PathnamesMap,
} from "../src/index";

// (lot D1's rows, with a host, domains or the Link header, are matrix-d1.test.ts's)
const rows = RESPONSE_CASES.filter(
  (row) =>
    row.settings.pathnames &&
    row.request.path !== "/" &&
    !row.request.host &&
    !row.settings.domains &&
    !row.settings.alternateLinks,
);

function answer({ settings, request, detectLocale, kind }: ResponseCase) {
  const map = settings.pathnames as PathnamesMap;
  const mode = settings.localePrefix ?? "as-needed";
  // `U` of design note B.1: every locale under `never`, the one unprefixed route table.
  const unprefixed = unprefixedLocales(mode, POLICY_LOCALES);
  validatePathnames(map, POLICY_LOCALES, "@comvi/test", { emptyRest: false, unprefixed });
  const c = compilePathnames(map, false)!;
  // 5.7: the slash policy; 5.9: the configured status
  const routing = {
    defaultLocale: "en",
    localePrefix: mode,
    trailingSlash: settings.trailingSlash,
  };
  const code = settings.redirectStatusCode;
  const { locale: urlLocale, rest } = splitLocalePrefix(request.path, POLICY_LOCALES);
  const config = {
    locales: [...POLICY_LOCALES],
    defaultLocale: "en",
    localePrefix: mode,
    localeDetection: normalizeLocaleDetection(settings.localeDetection),
  };
  // the adapters' reader: Accept-Language matched against the candidates given (X1)
  const read = (source: string, candidates: readonly string[] = POLICY_LOCALES) =>
    source === "cookie"
      ? request.cookies?.[DEFAULT_COOKIE]
      : source === "accept-language" && request.headers?.["accept-language"]
        ? resolveAcceptLanguage(request.headers["accept-language"], candidates)
        : undefined;
  const slug = mode === "never" && !urlLocale ? slugLocale(c, rest) : undefined;
  // step 1 of 2.4: the app's own detector (Next), else the shared steps
  const selected = detectLocale
    ? { locale: detectLocale, via: "custom" as const }
    : selectLocale(config, request.path, read, slug);
  let { locale } = selected;
  let reselected = false;
  const r = resolvePath(c, rest, urlLocale ?? locale, unprefixed, locale);
  if (r && r.t === 2) {
    if (urlLocale) return { status: 404, location: null, locale };
    const own = finishUrl({ ...routing, localePrefix: "never" }, pathOf(c, r, locale)!, locale);
    return same(own, rest)
      ? { status: 200, location: null, locale: null }
      : { status: redirectStatus(selected.via, false, code), location: own, locale: null };
  }
  let page = r && r.t === 0 ? r : undefined;
  if (r && r.t === 1) {
    if (urlLocale || detectLocale) return { status: 404, location: null, locale };
    // the adapter's recipe: a candidate whose URL exists (hasUrl, S2 included)
    const ok = (l: string) => hasUrl(c, { ...routing, locales: POLICY_LOCALES }, r, l);
    const again = selectLocale(config, request.path, read, slug, { ok });
    if (!ok(again.locale)) return { status: 404, location: null, locale };
    locale = again.locale;
    page = { t: 0, key: r.key, captures: r.captures, via: 2 };
    reselected = true;
  }
  // one trailing slash as written (the adapters put it back; the policy then decides)
  const slash = rest.length > 1 && rest.endsWith("/") ? "/" : "";
  const want = finishUrl(routing, page ? pathOf(c, page, locale)! + slash : rest, locale);
  if (same(want, request.path)) return { status: 200, location: null, locale };
  // 5.9 after the cookie decision (the adapters' rule): a document load records a choice
  // that is not implied or reselected; a redirect that drops the prefix counts as writing.
  // S2: a redirect whose locale is the path's and that keeps the prefix writes no cookie.
  const drops = !!urlLocale && prefixUse(mode, locale === "en") !== 1;
  const keeps = selected.via === "path" && !reselected && !drops;
  const writes =
    kind !== "fetch" &&
    !reselected &&
    !keeps &&
    selected.via !== "implied" &&
    settings.localeCookie !== false &&
    request.cookies?.[DEFAULT_COOKIE] !== locale;
  const status = redirectStatus(reselected ? "detected" : selected.via, writes || drops, code);
  return { status, location: want + (request.query ? queryOf(request.query) : ""), locale };
}

/** Two paths a request answers alike: one trailing slash apart at most. */
const same = (a: string, b: string) => a === b || a + "/" === b || a === b + "/";
const queryOf = (q: Record<string, string>) => "?" + new URLSearchParams(q).toString();

describe("matrix rows with pathnames, through the core", () => {
  it("there are such rows: prefixed ones, unprefixed ones under never, and the rows of 5.3", () => {
    expect(rows.length).toBeGreaterThanOrEqual(12);
    expect(rows.some((row) => row.settings.localePrefix === "never")).toBe(true);
    expect(
      rows.filter((row) => JSON.stringify(row.settings.pathnames).includes("false")).length,
    ).toBe(26);
  });

  it.each(rows.filter((row) => row.switchTo === undefined))("$why", (row) => {
    const { expected } = row;
    expect(answer(row)).toEqual({
      status: expected.status,
      location: expected.location,
      locale: expected.locale,
    });
  });

  it.each(rows.filter((row) => row.switchTo !== undefined))("$why", (row) => {
    // an inert link: the URL of the page the browser is on, in the named locale, is ""
    const c = compilePathnames(row.settings.pathnames as PathnamesMap, false)!;
    // with `locales`: the locale-code rule reads them (review R2b N4)
    const routing = {
      locales: POLICY_LOCALES,
      defaultLocale: "en",
      localePrefix: row.settings.localePrefix ?? "as-needed",
    };
    const ref = resolveHref(c, splitLocalePrefix(row.from!, POLICY_LOCALES).rest)!;
    expect(pageUrl(c, routing, ref, row.switchTo!, { op: 1 })).toBe("");
    expect(row.request.path).toBe("");
    expect(row.expected.status).toBe(200);
  });
});
