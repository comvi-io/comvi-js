/**
 * `@comvi/nuxt` against the shared routing-policy contract
 * (`@comvi/test-utils/routingPolicyContract`). Every row runs through the
 * global route middleware on the server, and through `useTranslation(event)`
 * on an event carrying the same URL, cookies and headers. Settings go through
 * the shared `normalizeRoutingOptions`, as the module's do, so a row tests what
 * an app writing those options in `nuxt.config` gets.
 */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COOKIE_CONTROL_CASES,
  DETECTION_PRECEDENCE_CASES,
  POLICY_DEFAULT_LOCALE,
  POLICY_LOCALES,
  RESPONSE_CASES,
  type PolicyRequest,
  type PolicyResponse,
  type ResponseSettings,
} from "@comvi/test-utils/routingPolicyContract";
import { ACCEPT_LANGUAGE_CASES } from "@comvi/test-utils/acceptLanguageTable";
import {
  endNavigation,
  fakeInstance,
  getMockCookieOptions,
  getMockCookieNames,
  getMockCookieWrites,
  mockRuntimeConfig,
  resetMocks,
  setMockCookie,
  setMockI18n,
  setMockRequestHeaders,
  useNuxtApp,
} from "./mocks/nuxt-app";
import { setNitroRuntimeConfig } from "./mocks/nitro-imports";
import { setComviOptions } from "./mocks/comvi-options";
import { setPathnames } from "./mocks/comvi-pathnames";
import { createMemoryHistory, createRouter, type RouteRecordRaw } from "vue-router";
import type { NuxtPage } from "@nuxt/schema";
import { generateRoutes, unprefixedOf } from "../src/routes";
import { runtimeLocaleKeys } from "./mocks/locale-options";
import middleware from "../src/runtime/middleware/i18n.global";
import { useLocaleUrl } from "../src/runtime/composables/useLocalePath";
import { useSwitchLocalePath } from "../src/runtime/composables/useSwitchLocalePath";
import NuxtLinkLocale from "../src/runtime/components/NuxtLinkLocale";
import { mount } from "@vue/test-utils";
import { setMockRoute, setRouterOverride } from "./mocks/nuxt-app";
import { useState } from "#app";
import { useTranslation } from "../src/runtime/server/utils/useTranslation";
import type { RoutingData } from "../src/types";
import { hasPrefixes } from "../src/runtime/_vendor/locale-routing";
import { setHosts } from "./mocks/comvi-hosts";

/** What h3 would read off a real event: the request this row describes. */
interface ContractEvent {
  request: PolicyRequest;
}
vi.mock("h3", () => ({
  getCookie: (event: ContractEvent, name: string) => cookiesOf(event.request)[name],
  getHeader: (event: ContractEvent, name: string) => event.request.headers?.[name.toLowerCase()],
  getQuery: (event: ContractEvent) => event.request.query ?? {},
}));

const cookiesOf = (request: PolicyRequest) => request.cookies ?? {};

const search = (query: Record<string, string> = {}) => {
  const params = new URLSearchParams(query).toString();
  return params ? `?${params}` : "";
};

const runtimeComvi = (
  settings: ResponseSettings,
  locales: readonly string[] = POLICY_LOCALES,
): RoutingData => {
  const { localeCookie, localeDetection } = runtimeLocaleKeys(settings);
  return {
    locales: [...locales],
    localeObjects: {},
    defaultLocale: locales[0] ?? POLICY_DEFAULT_LOCALE,
    localePrefix: settings.localePrefix ?? "as-needed",
    // As the module writes it: only where the mode has prefixes (5.6: inert under `never`).
    ...(settings.localePrefixes && hasPrefixes(settings.localePrefix ?? "as-needed")
      ? { localePrefixes: settings.localePrefixes }
      : {}),
    localeCookie,
    localeDetection,
    ...(settings.trailingSlash === undefined ? {} : { trailingSlash: settings.trailingSlash }),
    ...(settings.redirectStatusCode === undefined
      ? {}
      : { redirectStatusCode: settings.redirectStatusCode }),
  };
};

/** The host a row's request names; absent, the adapter's test host (no configured domain). */
const TEST_HOST = "nuxt.invalid";

/** `U` by the module's own function (5.4: with domains, the domains' defaults). */
const uOf = (comvi: RoutingData, settings: ResponseSettings) =>
  unprefixedOf({ ...comvi, domains: settings.domains });

/** The locale the route middleware rendered (on the server), and the cookie it wrote, if any. */
const runMiddleware = async (
  comvi: RoutingData,
  request: PolicyRequest,
  startLocale = comvi.defaultLocale,
  pathnames?: ResponseSettings["pathnames"],
  real = false,
  settings: ResponseSettings = {},
  fromPath?: string,
) => {
  resetMocks();
  // The module keys `domains` and `alternateLinks` (lot D1), as the build template selects them:
  // the browser's build has no `alternateLinks`.
  const server = (globalThis as { __COMVI_TEST_SERVER__?: boolean }).__COMVI_TEST_SERVER__;
  setHosts(
    {
      domains: settings.domains,
      trustForwardedHost: settings.trustForwardedHost,
      alternateLinks: settings.alternateLinks,
    },
    !!server,
  );
  // The host: the request's on the server, the one the server handed over in the browser.
  if (!server) useState("comvi:host", () => request.host ?? TEST_HOST);
  // The server's response, whose headers the middleware sets (5.9: `Link`).
  const headers: Record<string, string> = {};
  if (server)
    (useNuxtApp() as { ssrContext?: unknown }).ssrContext = {
      event: {
        node: { res: { setHeader: (name: string, value: string) => (headers[name] = value) } },
        context: {},
      },
    };
  let route: Record<string, unknown> = {};
  let router: ReturnType<typeof createRouter> | undefined;
  // The row's map as the module writes it into `#build/comvi.pathnames` (a copy, as the
  // template's JSON is), with the locales sharing the unprefixed table.
  if (pathnames && real) {
    // The module's table for the row's map in a real vue-router: the middleware sees the
    // route that router matched (name, params, matched records), as in an app.
    const pages: NuxtPage[] = [
      { name: "index", path: "/" },
      ...Object.keys(pathnames).map((key, i) => ({
        name: `p${i}`,
        path: key
          .replace(/\[\[(\w+)\]\]/g, ":$1?")
          .replace(/\[\.\.\.(\w+)\]/g, ":$1(.*)*")
          .replace(/\[(\w+)\]/g, ":$1()"),
      })),
    ];
    const { map, tables } = generateRoutes(
      pages,
      {
        pathnames,
        locales: comvi.locales,
        defaultLocale: comvi.defaultLocale,
        localePrefix: comvi.localePrefix,
        localePrefixes: comvi.localePrefixes,
        domains: settings.domains,
      },
      {},
    );
    setPathnames(structuredClone(map), {
      unprefixed: uOf(comvi, settings),
      names: tables.names,
    });
    router = createRouter({
      history: createMemoryHistory(),
      routes: pages.map((p) => ({
        path: p.path,
        name: p.name,
        component: {},
        ...(p.alias ? { alias: p.alias } : {}),
        ...((p.meta?.comvi as { key?: string } | undefined)?.key ? { sensitive: true } : {}),
      })) as RouteRecordRaw[],
    });
    const r = router.resolve(request.path);
    route = { name: r.name, params: r.params as Record<string, string>, matched: r.matched };
  } else if (pathnames)
    setPathnames(structuredClone(pathnames), { unprefixed: uOf(comvi, settings) });
  const instance = fakeInstance(startLocale);
  const calls: string[] = [];
  const setLocale = instance.setLocale;
  instance.setLocale = (l: string) => (calls.push(l), setLocale(l));
  setMockI18n(instance);
  mockRuntimeConfig.public.comvi = comvi;
  const cookies = cookiesOf(request);
  for (const [name, value] of Object.entries(cookies)) setMockCookie(name, value);
  const setupWrites = Object.fromEntries(
    Object.keys(cookies).map((name) => [name, getMockCookieWrites(name).length]),
  );
  setMockRequestHeaders({ host: request.host ?? TEST_HOST, ...request.headers });

  // A client navigation's `from`: the page on screen, as the app's router matched it.
  let fromRoute: Record<string, unknown> | undefined;
  if (fromPath !== undefined) {
    const f = router?.resolve(fromPath);
    fromRoute = {
      params: {},
      ...(f ? { name: f.name, params: f.params, matched: f.matched } : {}),
      path: fromPath,
      fullPath: fromPath,
      query: {},
    };
  }
  const result = (await middleware(
    {
      params: {},
      ...route,
      path: request.path,
      fullPath: `${request.path}${search(request.query)}`,
      query: request.query ?? {},
    },
    fromRoute as never,
  )) as { path: string; redirectCode: number; aborted?: { statusCode: number } } | undefined;
  // In the browser the navigation commits (the router's afterEach) when it lands, and what
  // its guard decided to record is written then; a redirect is not a commit.
  if (result === undefined) endNavigation();
  // The route this request rendered (for a switch row: the page the browser stays on).
  if (router) setRouterOverride(router);

  const name = comvi.localeCookie ? comvi.localeCookie.name : undefined;
  // In the browser a redirect's choice is written when the redirected navigation lands:
  // it is this navigation's record all the same.
  const pending = (useNuxtApp() as { _comviCookie?: { value: string } })._comviCookie;
  // The complete set of cookie writes: one the configuration does not name fails the row.
  const strays = getMockCookieNames().filter(
    (n) => n !== name && getMockCookieWrites(n).length > (setupWrites[n] ?? 0),
  );
  expect(strays, "a cookie the configuration does not name").toEqual([]);
  const writes = name ? getMockCookieWrites(name).slice(setupWrites[name] ?? 0) : [];
  const options = name ? getMockCookieOptions(name) : undefined;
  const written =
    name && options && writes.length > 0
      ? {
          name,
          value: writes[writes.length - 1],
          maxAge: options.maxAge,
          sameSite: options.sameSite,
          secure: options.secure,
          ...(options.domain === undefined ? {} : { domain: options.domain }),
        }
      : null;

  return {
    locale: (useNuxtApp().$i18n as { locale: string }).locale,
    // In the browser a redirect's choice is written when the redirected navigation lands:
    // it is this navigation's record all the same.
    written: written ?? (name && result && pending ? { value: pending.value } : null),
    result,
    calls,
    route,
    headers,
  };
};

/** `useTranslation(event)` on an event carrying the same request. */
const runHelper = async (comvi: RoutingData, request: PolicyRequest) => {
  setNitroRuntimeConfig({ public: { comvi } });
  const event = { path: `${request.path}${search(request.query)}`, request, context: {} };
  return useTranslation(event as never);
};

beforeEach(() => {
  // The contract is about requests, so the middleware runs as it does in SSR.
  vi.stubGlobal("__COMVI_TEST_SERVER__", true);
  setComviOptions({}, () => ({ loader: async () => ({}) }));
});

describe("routing-policy contract (nuxt): B6 detection precedence", () => {
  it.each(DETECTION_PRECEDENCE_CASES)("$why", async ({ settings, request, expected }) => {
    const comvi = runtimeComvi(settings);
    const { locale: middlewareLocale } = await runMiddleware(comvi, request);
    const { locale: helperLocale } = await runHelper(comvi, request);

    expect({ middleware: middlewareLocale, helper: helperLocale }).toEqual({
      middleware: expected,
      helper: expected,
    });
  });
});

describe("routing-policy contract (nuxt): B5 Accept-Language end to end", () => {
  it.each(ACCEPT_LANGUAGE_CASES)("$why — $header", async ({ header, locales, expected }) => {
    const comvi = runtimeComvi({}, locales);
    const request = { path: "/", headers: { "accept-language": header } };

    expect((await runMiddleware(comvi, request)).locale).toBe(expected ?? locales[0]);
    expect((await runHelper(comvi, request)).locale).toBe(expected ?? locales[0]);
  });
});

describe("routing-policy contract (nuxt): B8 cookie control", () => {
  it.each(COOKIE_CONTROL_CASES)("$why", async ({ settings, request, dev, expected, locale }) => {
    if (dev) vi.stubGlobal("__COMVI_TEST_DEV__", true);
    const comvi = runtimeComvi(settings);
    const { locale: middlewareLocale, written } = await runMiddleware(comvi, request);
    const { locale: helperLocale } = await runHelper(comvi, request);

    expect(written).toEqual(expected);
    expect({ middleware: middlewareLocale, helper: helperLocale }).toEqual({
      middleware: locale,
      helper: locale,
    });
  });
});

let ran = 0;
const named = RESPONSE_CASES.filter((row) => row.differs?.nuxt);

/** One request of a row, as the route middleware answers it (on the server or in the browser). */
async function respond(
  settings: ResponseSettings,
  request: PolicyRequest,
  kind: string,
  from: string | undefined,
  expected: PolicyResponse,
  real = false,
  switchTo?: string,
): Promise<PolicyResponse> {
  // A document load runs the middleware on the server; a client navigation runs it in
  // the browser, on an app that shows the locale of the page it comes from.
  vi.stubGlobal("__COMVI_TEST_SERVER__", !(kind === "client" || kind === "switch"));
  // A request the browser makes without navigating reaches the server with
  // `Sec-Fetch-Dest` other than `document`.
  if (kind === "fetch")
    request = { ...request, headers: { ...request.headers, "sec-fetch-dest": "empty" } };
  const comvi = runtimeComvi(settings);
  const start = from ? (from.split("/")[1] ?? "") : "";
  const startLocale = comvi.locales.includes(start) ? start : comvi.defaultLocale;
  // A switch row whose link has no URL (5.3): nothing is requested. The browser stays on
  // `from`: the switch is computed there and must be "" (an inert <NuxtLinkLocale>).
  if (switchTo !== undefined) {
    expect(request.path).toBe("");
    const stay = await respond(
      settings,
      { ...request, path: from! },
      "document",
      undefined,
      expected,
      real,
    );
    const config = runtimeComvi(settings);
    mockRuntimeConfig.public.comvi = config;
    useState("i18n-locale", () => stay.locale).value = stay.locale;
    const links = [useLocaleUrl()(from!, switchTo, true)];
    if (real) links.push(useSwitchLocalePath()(switchTo));
    expect(links).toEqual(links.map(() => ""));
    const link = mount(NuxtLinkLocale, { props: { to: from!, locale: switchTo } });
    expect(link.find("a").attributes("aria-disabled")).toBe("true");
    expect(link.find("a").attributes("href")).toBeUndefined();
    // `switchBy: "prefetch"`: only a NuxtLink prefetches; the inert link is a plain <a>.
    // `switchBy: "push"`: Nuxt has no router wrapper; the app's `navigateTo(url)` gets "" from
    // the same helpers (checked above) and the README says to skip it (`v-if`).
    expect(link.findComponent({ name: "NuxtLink" }).exists()).toBe(false);
    return { ...stay, cookie: null };
  }
  const run = await runMiddleware(
    comvi,
    request,
    startLocale,
    settings.pathnames,
    real,
    settings,
    kind === "client" ? from : undefined,
  );
  const { written, result } = run;
  let locale: string | null = run.locale;
  // 5.3: a request that bypasses i18n leaves the instance where it was, whatever locale it
  // starts in: run again from another locale; two different ends are no locale at all.
  if (!result?.aborted && run.calls.length === 0) {
    const other = comvi.locales.find((l) => l !== startLocale)!;
    const again = await runMiddleware(comvi, request, other, settings.pathnames, real, settings);
    if (again.calls.length === 0 && again.locale !== locale) locale = null;
  }
  if (real && run.route.name !== undefined)
    setMockRoute({
      name: run.route.name as string,
      path: request.path,
      fullPath: request.path,
      params: run.route.params as never,
      matched: run.route.matched as never,
    });
  // On the server the middleware asks Nuxt for an HTTP status (5.9: `redirectStatus`); in the
  // browser its answer is a navigation target, with no status on the wire: the row's 307 means
  // "redirected" (the browser follows any redirect status alike).
  const server = !(kind === "client" || kind === "switch");
  if (result?.aborted) expect(result.aborted.statusCode).toBe(404);
  else if (result && !server) expect(result.path).toMatch(/^\//);
  const answer: PolicyResponse = {
    // The middleware's own redirect code in both modes (in the browser nothing reads it, but it
    // is what the module decided: a row's status is the module's answer, never a constant).
    status: result?.aborted
      ? 404
      : result
        ? (result.redirectCode as PolicyResponse["status"])
        : 200,
    location: result && !result.aborted ? result.path : null,
    locale,
    cookie: written ? (written.value ?? null) : null,
    // 5.9: asserted where the row names it
    ...("link" in expected ? { link: run.headers.Link ?? null } : {}),
  };
  // 5.4: an absolute Location is another domain's, PARSED: its origin is a configured domain's,
  // on the scheme of production (`https:`), never a request header's.
  const absolute = !!result && !result.aborted && /^[a-z][a-z\d+.-]*:/i.test(result.path);
  if (absolute) {
    const url = new URL(result!.path);
    expect(url.protocol).toBe("https:");
    expect((settings.domains ?? []).map((d) => d.domain.toLowerCase())).toContain(url.host);
    expect(result).toMatchObject({ external: true });
    // Nothing switches before another domain: the redirect's locale is the one the destination
    // renders, the module's own answer for that request on that host (its own cookie jar).
    answer.locale = (
      await runMiddleware(
        comvi,
        { ...request, host: url.host, path: url.pathname, cookies: {} },
        startLocale,
        settings.pathnames,
        real,
        settings,
      )
    ).locale;
  }
  if (expected.then && result && !result.aborted) {
    const target = new URL(result.path, "https://example.com");
    const name = comvi.localeCookie ? comvi.localeCookie.name : undefined;
    answer.then = await respond(
      settings,
      {
        ...request,
        ...(absolute ? { host: target.host } : {}),
        path: target.pathname,
        query: Object.fromEntries(target.searchParams),
        // another domain has its own cookie jar: none of the source's (fix round N8)
        cookies: {
          ...(absolute ? {} : request.cookies),
          ...(name && answer.cookie ? { [name]: answer.cookie } : {}),
        },
      },
      kind === "switch" ? "client" : kind,
      request.path,
      expected.then,
      real,
    );
  }
  return answer;
}

describe("routing-policy contract (nuxt): 2.4 the response, the module's table in a real vue-router", () => {
  const rows = RESPONSE_CASES.filter((row) => !row.differs?.nuxt && row.settings.pathnames);
  it("runs every pathnames row", () => expect(rows.length).toBeGreaterThan(10));
  it.each(rows)("$kind: $why", async ({ settings, request, kind, from, expected, switchTo }) => {
    expect(await respond(settings, request, kind, from, expected, true, switchTo)).toEqual(
      expected,
    );
  });
});

describe("routing-policy contract (nuxt): 2.4 the response", () => {
  it.each(RESPONSE_CASES.filter((row) => !row.differs?.nuxt))(
    "$kind: $why",
    async ({ settings, request, kind, from, expected, switchTo }) => {
      // A client navigation's page identity (`from`, under a map) is the route vue-router
      // matched: such a row needs the module's table in a real router here too.
      const real = kind === "client" && !!from && !!settings.pathnames;
      expect(await respond(settings, request, kind, from, expected, real, switchTo)).toEqual(
        expected,
      );
      ran++;
    },
  );

  afterAll(() => {
    // Every row ran, but those that name a difference for nuxt (with a reason).
    expect(ran + named.length).toBe(RESPONSE_CASES.length);
    for (const row of named) expect(row.differs!.nuxt).toMatch(/\S/);
  });
});
