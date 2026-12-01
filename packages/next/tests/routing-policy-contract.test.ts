// @vitest-environment node
// Node, not happy-dom: `Sec-Fetch-Dest` (which tells a load from a client-router fetch)
// is a forbidden header in a browser-like environment and would be dropped.
/**
 * `@comvi/next` against the shared routing-policy contract
 * (`@comvi/test-utils/routingPolicyContract`): B6 detection precedence, B8 cookie
 * control and the 2.4 response table, each row through `createMiddleware`. A `client`
 * row is a request of Next's client router (`Sec-Fetch-Dest: empty`) followed, when it
 * lands, by the cookie the routing provider writes in the browser.
 *
 * Every row the matrix has is run, except one that names a difference for next; the
 * last test counts them.
 */
import { afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  COOKIE_CONTROL_CASES,
  DEFAULT_COOKIE,
  DETECTION_PRECEDENCE_CASES,
  POLICY_DEFAULT_LOCALE,
  POLICY_LOCALES,
  RESPONSE_CASES,
  type PolicyRequest,
  type PolicyResponse,
  type ResponseSettings,
} from "@comvi/test-utils/routingPolicyContract";
import { alternateLinks, createMiddleware } from "../src/middleware";
import { domains } from "../src/routing/domains";
import { defineRouting } from "../src/routing/defineRouting";
import { cookieAfterNavigation } from "../src/routing/context";
import { isAppNavigation } from "../src/routing/localeSwitch";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nProvider } from "../src/client/I18nProvider";
import { Link, useLocalizedRouter, usePathname } from "../src/index";
import { payloadFor } from "./helpers/payload";

const nav = vi.hoisted(() => ({
  pathname: "/",
  router: {
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.pathname,
  useRouter: () => nav.router,
}));
import {
  compilePathnames,
  extractLocaleFromPath,
  stripLocalePrefix,
  toCanonical,
  type PathnamesMap,
} from "@comvi/locale-routing";
import type { Routing } from "../src/routing/types";

const ORIGIN = "https://example.com";

const cookieName = (settings: ResponseSettings) => {
  const cookie = settings.localeCookie;
  if (cookie === false) return undefined;
  if (typeof cookie === "string") return cookie;
  return cookie?.name ?? DEFAULT_COOKIE;
};

type Kind = "document" | "client" | "switch" | "fetch";

/** The request's origin: its `Host` (5.4, the `host` column), else the matrix's default. */
const originOf = (req: PolicyRequest) => (req.host ? `https://${req.host}` : ORIGIN);

function request(path: string, req: PolicyRequest, kind: Kind) {
  const query = new URLSearchParams(req.query ?? {}).toString();
  const nextRequest = new NextRequest(`${originOf(req)}${path}${query ? `?${query}` : ""}`, {
    headers: {
      // `Host` first: a row's own headers (`X-Forwarded-Host`) come after it
      ...(req.host ? { host: req.host } : {}),
      ...req.headers,
      "sec-fetch-dest": kind === "document" ? "document" : "empty",
    },
  });
  // `cookie` is a forbidden header under happy-dom.
  for (const [name, value] of Object.entries(req.cookies ?? {}))
    nextRequest.cookies.set(name, value);
  // A row that does not reach the middleware as written would test nothing.
  expect(nextRequest.headers.get("sec-fetch-dest")).toBe(
    kind === "document" ? "document" : "empty",
  );
  return nextRequest;
}

/** The locale the row's own `detectLocale` returns (step 1 of 2.4), for the row being run. */
let detectFor: string | undefined;

function run(settings: ResponseSettings, req: PolicyRequest, kind: Kind = "document") {
  const answer = detectFor;
  // D1: the matrix's `domains` is the routing's data with `use: [domains()]`; `alternateLinks`
  // is the middleware's `alternateLinks({ origin })` (`true`: with domains, no origin).
  const { alternateLinks: links, ...rest } = settings;
  const use = [
    ...(settings.domains ? [domains()] : []),
    ...(links ? [alternateLinks(links === true ? undefined : links)] : []),
  ];
  const config = {
    locales: [...POLICY_LOCALES] as string[],
    defaultLocale: POLICY_DEFAULT_LOCALE as string,
    ...rest,
    ...(use.length ? { use } : {}),
    ...(answer === undefined ? {} : { detectLocale: () => answer }),
  };
  const response = createMiddleware(config as Parameters<typeof createMiddleware>[0])(
    request(req.path, req, kind),
  );
  const header = response.headers.get("location");
  let location: string | null = null;
  if (header) {
    // The origin, the path and the query of the redirect, each checked by PARSING it: the
    // request's own origin gives the path and query; any other origin must be a configured
    // domain (5.4), and stays absolute in the answer.
    const url = new URL(header);
    if (url.origin === originOf(req)) location = url.pathname + url.search;
    else {
      expect(
        (settings.domains ?? []).map((d) => `https://${d.domain}`),
        `${header}: another origin is a configured domain`,
      ).toContain(url.origin);
      location = url.origin + url.pathname + url.search;
    }
  }
  const name = cookieName(settings);
  // The complete set of cookie writes: one the row does not expect fails it.
  const strays = response.cookies
    .getAll()
    .map((c) => c.name)
    .filter((n) => n !== name);
  expect(strays, "a cookie the configuration does not name").toEqual([]);
  return {
    response,
    status: response.status,
    location,
    // `null`: i18n bypassed (5.3), no locale header.
    locale: response.headers.get("x-comvi-locale"),
    link: response.headers.get("link"),
    written: (name && response.cookies.get(name)) || undefined,
    config,
  };
}

describe("routing-policy contract (next): B6 detection precedence", () => {
  it.each(DETECTION_PRECEDENCE_CASES)("$why", ({ settings, request: req, expected }) => {
    expect(run(settings, req).locale).toBe(expected);
  });
});

describe("routing-policy contract (next): B8 cookie control", () => {
  it.each(COOKIE_CONTROL_CASES)("$why", ({ settings, request: req, dev, expected, locale }) => {
    if (dev) vi.stubEnv("NODE_ENV", "development");
    const result = run(settings, req);
    const written = result.written
      ? {
          name: result.written.name,
          value: result.written.value,
          maxAge: result.written.maxAge,
          sameSite: result.written.sameSite,
          secure: result.written.secure,
          ...(result.written.domain === undefined ? {} : { domain: result.written.domain }),
        }
      : null;
    expect(written).toEqual(expected);
    expect(result.locale).toBe(locale);
  });
});

let ran = 0;
const named = RESPONSE_CASES.filter((row) => row.differs?.next);

/** One request of a row, as the adapter and (in Next) the browser answer it. */
function respond(
  settings: ResponseSettings,
  req: PolicyRequest,
  kind: Kind,
  from: string | undefined,
  expected: PolicyResponse,
  switchTo?: string,
  switchBy: "link" | "prefetch" | "push" = "link",
): PolicyResponse {
  if (switchTo !== undefined) {
    // An inert switch (5.3): the switcher's URL for `switchTo` on `from` (`usePathname()` +
    // `<Link locale>`, `router.prefetch(href, { locale })` or `router.push(href, { locale })`,
    // each as the adapter computes it: a named switch is op 1 on the all-prefixed routing,
    // a prefetch op 0) has none, so nothing is requested, navigated or written (`""` makes
    // the link inert, and a switch link is never prefetched; the router calls nothing); the
    // answer is the page the browser stays on, as a request that writes nothing sees it.
    expect(req.path).toBe("");
    const routing = defineRouting({
      locales: [...POLICY_LOCALES],
      defaultLocale: POLICY_DEFAULT_LOCALE,
      ...settings,
    } as Parameters<typeof defineRouting>[0]);
    const fromLocale = run(settings, { ...req, path: from! }, "fetch").locale ?? "";
    // The REAL switcher on `from` (fix round item 13): our `usePathname()` and `<Link locale>`,
    // rendered by React on the server; the router wrapper with Next's router mocked.
    nav.pathname = from!;
    for (const f of Object.values(nav.router)) f.mockClear();
    function Switcher() {
      const pathname = usePathname();
      const router = useLocalizedRouter();
      if (switchBy === "push") router.push(pathname, { locale: switchTo });
      if (switchBy === "prefetch") router.prefetch(pathname, { locale: switchTo });
      return React.createElement(Link, {
        href: pathname,
        locale: switchTo,
        "data-testid": "switch",
      } as never);
    }
    const html = renderToStaticMarkup(
      React.createElement(
        I18nProvider,
        { payload: payloadFor(fromLocale || POLICY_DEFAULT_LOCALE), routing } as never,
        React.createElement(Switcher),
      ),
    );
    const tag = /<a [^>]*data-testid="switch"[^>]*>/.exec(html)![0];
    expect(tag, `the switch link (${switchBy})`).not.toMatch(/\shref=/);
    expect(tag).toMatch(/aria-disabled="true"/);
    expect(nav.router.push, "no router call").not.toHaveBeenCalled();
    expect(nav.router.prefetch, "no prefetch").not.toHaveBeenCalled();
    const stay = run(settings, { ...req, path: from! }, "fetch");
    return {
      status: stay.status as 200,
      location: stay.location,
      locale: stay.locale,
      cookie: null,
    };
  }
  const result = run(settings, req, kind);
  let cookie = result.written ? result.written.value : null;
  // 5.6: a prefix the mode uses names the code (inert under `never`)
  const prefixes = settings.localePrefix === "never" ? undefined : settings.localePrefixes;
  if (kind === "switch" && isAppNavigation(req.path)) {
    // `<Link locale>` / `push(href, { locale })` record the named locale in the browser.
    cookie = extractLocaleFromPath(req.path, result.config.locales, prefixes) ?? null;
  }
  if (kind === "client" && result.status === 200 && cookie === null) {
    // What the routing provider writes in the browser once the page has landed.
    const { locales, defaultLocale, localePrefix, localeCookie } = result.config;
    const routing: Routing = defineRouting({
      locales,
      defaultLocale,
      localePrefix: localePrefix as Routing["localePrefix"],
      localeCookie,
    });
    const previous = from
      ? (run(settings, { ...req, path: from }).locale ?? undefined)
      : (expected.locale ?? undefined);
    cookie = cookieAfterNavigation(routing, previous, result.locale!, req.path) ?? null;
  }
  const rewrite = result.response.headers.get("x-middleware-rewrite");
  if (expected.status === 404) {
    // 5.3: Next's own not-found route (probe 1: the app's root not-found, status 404).
    expect(rewrite && new URL(rewrite).pathname, `${req.path}: the 404`).toBe("/_not-found");
    return {
      status: 404,
      location: result.location,
      locale: result.locale,
      cookie: result.written ? result.written.value : null,
      ...(expected.link === undefined ? {} : { link: result.link }),
    };
  }
  if (result.status === 200 && result.locale === null) {
    // 5.3, bypassed: no rewrite, no locale request header; Next serves the path as it is.
    expect(rewrite, `${req.path}: bypassed`).toBeNull();
    expect(result.response.headers.get("x-middleware-request-x-comvi-locale")).toBeNull();
  } else if (result.status === 200) {
    // Fix round C7: the page a 200 dispatches to, not only status and locale. The internal
    // path Next's file router gets is `/<locale>` + the page's canonical path, here from the
    // core's `toCanonical` (not the middleware's own call); `next()` leaves the request path.
    const rest = stripLocalePrefix(req.path, result.config.locales, prefixes);
    const map = compilePathnames(settings.pathnames as PathnamesMap | undefined, false);
    const canonical = toCanonical(map, rest, result.locale!);
    const want = `/${result.locale}${canonical === "/" ? "" : canonical}`;
    // `next()` leaves the request's one trailing slash (5.7: `/de/` is the root of `de`).
    const dispatched = rewrite ? new URL(rewrite).pathname : req.path;
    expect(dispatched.replace(/(.)\/$/, "$1"), `${req.path}: the page dispatched`).toBe(
      want.replace(/(.)\/$/, "$1"),
    );
  }
  const answer: PolicyResponse = {
    status: result.status as PolicyResponse["status"],
    location: result.location,
    locale: result.locale,
    cookie,
    // 5.9: the `Link` header, where the row states it
    ...(expected.link === undefined ? {} : { link: result.link }),
  };
  if (expected.then && result.location) {
    // Follow the redirect once, as the browser would: its URL and the cookie it now holds; on
    // another domain (5.4) that domain's own jar, empty, and its host.
    const target = new URL(result.location, originOf(req));
    const cross = target.origin !== originOf(req);
    const name = cookieName(settings);
    answer.then = respond(
      settings,
      {
        ...req,
        ...(cross ? { host: target.host, headers: {} } : {}),
        path: target.pathname,
        query: Object.fromEntries(target.searchParams),
        cookies: cross ? {} : { ...req.cookies, ...(name && cookie ? { [name]: cookie } : {}) },
      },
      kind === "switch" ? "client" : kind,
      req.path,
      expected.then,
    );
  }
  return answer;
}

/**
 * Next-only rows of the 2.4 table (named limits of this adapter), run by the same runner.
 * Lot C1-Next fix round item 4: the reselection keeps lot A's cookie rule; under `always` its
 * answer is a redirect to a prefixed URL, whose request names its locale by the prefix and
 * records it: one visit to a page without German moves a `de` cookie to `en`.
 */
const NEXT_ONLY: {
  why: string;
  settings: ResponseSettings;
  request: PolicyRequest;
  expected: PolicyResponse;
}[] = [
  {
    why: "named limit, 5.3 reselection under always: /about with a de cookie (de switched off) is one redirect to /en/about, whose request records en in the cookie",
    settings: { localePrefix: "always", pathnames: { "/about": { de: false, fr: "/a-propos" } } },
    request: { path: "/about", cookies: { [DEFAULT_COOKIE]: "de" } },
    expected: {
      status: 307,
      location: "/en/about",
      locale: "en",
      cookie: null,
      then: { status: 200, location: null, locale: "en", cookie: "en" },
    },
  },
];

describe("routing-policy contract (next): Next-only rows", () => {
  it.each(NEXT_ONLY)("$why", ({ settings, request: req, expected }) => {
    expect(respond(settings, req, "document", undefined, expected)).toEqual(expected);
  });
});

describe("routing-policy contract (next): 2.4 the response", () => {
  it.each(RESPONSE_CASES.filter((row) => !row.differs?.next))(
    "$kind: $why",
    ({ settings, request: req, kind, from, expected, switchTo, switchBy, detectLocale }) => {
      detectFor = detectLocale;
      try {
        expect(respond(settings, req, kind, from, expected, switchTo, switchBy)).toEqual(expected);
      } finally {
        detectFor = undefined;
      }
      ran++;
    },
  );

  afterAll(() => {
    // Every row ran, but those that name a difference for next (with a reason).
    expect(ran + named.length).toBe(RESPONSE_CASES.length);
    for (const row of named) expect(row.differs!.next).toMatch(/\S/);
  });
});
