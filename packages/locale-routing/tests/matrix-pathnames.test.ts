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

const rows = RESPONSE_CASES.filter((row) => row.settings.pathnames && row.request.path !== "/");

function answer({ settings, request, detectLocale }: ResponseCase) {
  const map = settings.pathnames as PathnamesMap;
  const mode = settings.localePrefix ?? "as-needed";
  // `U` of design note B.1: every locale under `never`, the one unprefixed route table.
  const unprefixed = unprefixedLocales(mode, POLICY_LOCALES);
  validatePathnames(map, POLICY_LOCALES, "@comvi/test", { emptyRest: false, unprefixed });
  const c = compilePathnames(map, false)!;
  const routing = { defaultLocale: "en", localePrefix: mode };
  const { locale: urlLocale, rest } = splitLocalePrefix(request.path, POLICY_LOCALES);
  const config = {
    locales: [...POLICY_LOCALES],
    defaultLocale: "en",
    localePrefix: mode,
    localeDetection: normalizeLocaleDetection(settings.localeDetection),
  };
  const read = (source: string) =>
    source === "cookie"
      ? request.cookies?.[DEFAULT_COOKIE]
      : source === "accept-language" && request.headers?.["accept-language"]
        ? resolveAcceptLanguage(request.headers["accept-language"], POLICY_LOCALES)
        : undefined;
  const slug = mode === "never" && !urlLocale ? slugLocale(c, rest) : undefined;
  // step 1 of 2.4: the app's own detector (Next), else the shared steps
  let { locale } = detectLocale
    ? { locale: detectLocale }
    : selectLocale(config, request.path, read, slug);
  const r = resolvePath(c, rest, urlLocale ?? locale, unprefixed, locale);
  if (r && r.t === 2) {
    if (urlLocale) return { status: 404, location: null, locale };
    const own = pathOf(c, r, locale)!;
    return own === rest
      ? { status: 200, location: null, locale: null }
      : { status: 307, location: own, locale: null };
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
  }
  const want = finishUrl(routing, page ? pathOf(c, page, locale)! : rest, locale);
  return {
    status: want === request.path ? 200 : 307,
    location: want === request.path ? null : want,
    locale,
  };
}

describe("matrix rows with pathnames, through the core", () => {
  it("there are such rows: prefixed ones, unprefixed ones under never, and the rows of 5.3", () => {
    expect(rows.length).toBeGreaterThanOrEqual(12);
    expect(rows.some((row) => row.settings.localePrefix === "never")).toBe(true);
    expect(
      rows.filter((row) => JSON.stringify(row.settings.pathnames).includes("false")).length,
    ).toBe(21);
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
    const routing = { defaultLocale: "en", localePrefix: row.settings.localePrefix ?? "as-needed" };
    const ref = resolveHref(c, splitLocalePrefix(row.from!, POLICY_LOCALES).rest)!;
    expect(pageUrl(c, routing, ref, row.switchTo!, { op: 1 })).toBe("");
    expect(row.request.path).toBe("");
    expect(row.expected.status).toBe(200);
  });
});
