/**
 * The contract matrix's D1 rows (5.4 domains with a `Host` column, 5.6 custom prefixes, 5.11
 * `prefix_and_default`, 5.9 the `Link` header), answered by the core alone, before either
 * adapter runs them (both pending): the model of the wired middleware, written once here with
 * the two plugin points (`routingPlugins`: the scope before selection, the hook on continued
 * responses), `incomingOp`, `domainRedirectUrl` and the cookie and status rules of lot A/D2.
 * A redirect's `then` is followed on its own host, with the cookie the response wrote (a
 * redirect to another domain: that domain's jar, empty).
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_COOKIE,
  POLICY_LOCALES,
  RESPONSE_CASES,
  type PolicyRequest,
  type PolicyResponse,
  type ResponseCase,
} from "@comvi/test-utils/routingPolicyContract";
import {
  alternateLinks,
  checkLocalePrefixes,
  customLocale,
  hasUrl,
  checkUse,
  compilePathnames,
  domainRedirectUrl,
  domains,
  finishUrl,
  incomingOp,
  normalizeLocaleDetection,
  pathOf,
  redirectStatus,
  resolveAcceptLanguage,
  resolvePath,
  routingPlugins,
  selectLocale,
  splitLocalePrefix,
  validateDomains,
  validatePathnames,
  type PathnamesMap,
  type RoutingPlugin,
} from "../src/index";

const isD1 = (row: ResponseCase) =>
  !!row.request.host ||
  !!row.settings.domains ||
  !!row.settings.localePrefixes ||
  !!row.settings.alternateLinks ||
  row.settings.localePrefix === "prefix_and_default";
const rows = RESPONSE_CASES.filter(isD1);
const same = (a: string, b: string) => a === b || a + "/" === b || a === b + "/";

function answer(row: ResponseCase, request: PolicyRequest): PolicyResponse {
  const { settings, kind } = row;
  const locales = [...POLICY_LOCALES];
  const mode = settings.localePrefix ?? "as-needed";
  const prefixes = mode === "never" ? undefined : settings.localePrefixes;
  checkLocalePrefixes(settings.localePrefixes, locales, "@comvi/test");
  validateDomains(settings.domains, locales, "@comvi/test");
  const use: RoutingPlugin[] = [
    ...(settings.domains ? [domains] : []),
    ...(settings.alternateLinks
      ? [alternateLinks(settings.alternateLinks === true ? {} : settings.alternateLinks)]
      : []),
  ];
  checkUse({ ...settings, locales, use }, use, "@comvi/test");
  const routing = {
    defaultLocale: "en",
    localePrefix: mode,
    locales,
    localePrefixes: prefixes,
    domains: settings.domains,
    trustForwardedHost: settings.trustForwardedHost,
  };
  const c = settings.pathnames
    ? compilePathnames(settings.pathnames as PathnamesMap, false)
    : undefined;
  const plugins = routingPlugins(use, routing, c);
  validatePathnames(settings.pathnames, locales, "@comvi/test", {
    emptyRest: false,
    unprefixed: plugins.unprefixed,
    prefixes,
  });
  const headers: Record<string, string> = { host: request.host ?? "app.test", ...request.headers };
  const info = { header: (n: string) => headers[n], protocol: "https:" };
  const scope = plugins.scope(info);
  const { locale: urlLocale, rest } = splitLocalePrefix(request.path, locales, prefixes);
  const cookie = request.cookies?.[DEFAULT_COOKIE];
  const read = (source: string, candidates: readonly string[] = locales) =>
    source === "cookie"
      ? cookie
      : source === "accept-language" && request.headers?.["accept-language"]
        ? resolveAcceptLanguage(request.headers["accept-language"], candidates)
        : undefined;
  const config = {
    locales,
    defaultLocale: "en",
    localePrefix: mode,
    localePrefixes: prefixes,
    localeDetection: normalizeLocaleDetection(settings.localeDetection),
  };
  // step 1 (review S4b): the app's detector, the host's default as its fallback
  const selected =
    customLocale(row.detectLocale, locales, "en", scope.scope) ??
    selectLocale(config, request.path, read, undefined, { scope: scope.scope });
  let locale = selected.locale;
  let reselected = false;
  const r = c && resolvePath(c, rest, urlLocale ?? locale, plugins.unprefixed, locale);
  if (r && r.t === 2) throw new Error("no D1 row has a page outside i18n");
  // the routing's own 404 (5.3): a page switched off in the prefix's locale; no Link header
  if (r && r.t === 1 && (urlLocale || row.detectLocale))
    return { status: 404, location: null, locale, cookie: null, link: null };
  let page = r && r.t === 0 ? r : undefined;
  if (r && r.t === 1) {
    // ONE reselection among the host's locales, a candidate kept where the page has a URL at
    // its destination (review S1, S2)
    const ok = (l: string) => hasUrl(c!, routing, r, l, 0, scope.destOf && scope.destOf(l, 0));
    const again = selectLocale(config, request.path, read, undefined, { ok, scope: scope.scope });
    if (!ok(again.locale)) return { status: 404, location: null, locale, cookie: null, link: null };
    locale = again.locale;
    page = { t: 0, key: r.key, captures: r.captures, via: 2 };
    reselected = true;
  }
  const path = page ? pathOf(c!, page, locale)! : rest;
  const dest = scope.destOf && scope.destOf(locale, 0);
  if (dest && dest.o)
    return {
      status: 307,
      location: domainRedirectUrl(routing, path, locale, dest),
      locale,
      cookie: null,
      link: null,
    };
  const want = finishUrl(routing, path, locale, {
    op: incomingOp(routing, urlLocale, locale, dest),
    dest,
  });
  const writes =
    kind !== "fetch" &&
    !reselected &&
    selected.via !== "implied" &&
    settings.localeCookie !== false &&
    cookie !== locale;
  if (same(want, request.path)) {
    const set = plugins.continued(info, scope, { locale, ref: page, path: rest });
    return {
      status: 200,
      location: null,
      locale,
      cookie: writes ? locale : null,
      link: set.Link ?? null,
    };
  }
  const drops = !!urlLocale && !splitLocalePrefix(want, locales, prefixes).locale;
  // Lot D2 (both adapters): a redirect whose locale is the path's and that KEEPS the prefix writes
  // no cookie; the target page's load does (so the configured status reaches every client).
  const deferred = !reselected && selected.via === "path" && !drops;
  const status = redirectStatus(
    reselected ? "detected" : selected.via,
    (writes && !deferred) || drops,
    settings.redirectStatusCode,
  );
  return {
    status,
    location: want,
    locale,
    cookie: writes && !deferred ? locale : null,
    link: null,
  };
}

/** Follow `then` as the matrix says: once per level, on the Location's host, with the written cookie. */
function chain(
  row: ResponseCase,
  request: PolicyRequest,
  expected: PolicyResponse,
): PolicyResponse {
  const got = answer(row, request);
  const out: PolicyResponse = { ...got };
  if (expected.link === undefined) delete out.link;
  if (expected.then && got.location) {
    const cross = /^https?:/.test(got.location);
    const url = new URL(got.location, "https://" + (request.host ?? "app.test"));
    const cookie = cross ? undefined : (got.cookie ?? request.cookies?.[DEFAULT_COOKIE]);
    out.then = chain(
      row,
      {
        path: url.pathname,
        host: cross ? url.host : request.host,
        cookies: cookie ? { [DEFAULT_COOKIE]: cookie } : undefined,
      },
      expected.then,
    );
  }
  return out;
}

describe("matrix rows of D1, through the core", () => {
  it("there are rows for 5.4 (a Host column), 5.6, 5.11 and the Link header, pending in both adapters", () => {
    expect(rows.filter((r) => r.request.host).length).toBeGreaterThanOrEqual(10);
    for (const group of ["5.4", "5.6", "5.11", "5.9"])
      expect(
        rows.some((r) => r.why.startsWith(group)),
        group,
      ).toBe(true);
    for (const row of rows) {
      expect(row.differs?.next).toMatch(/^pending/);
      // lot D1-Nuxt turns its rows on: a Nuxt marker that stays is pending or Next-only
      if (row.differs?.nuxt !== undefined) expect(row.differs.nuxt).toMatch(/^(pending|next only)/);
    }
  });

  it.each(rows)("$why", (row) => {
    expect(chain(row, row.request, row.expected)).toEqual(row.expected);
  });
});
