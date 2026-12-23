#!/usr/bin/env node
/**
 * `pnpm test-apps:smoke`: build the Next and Nuxt test apps against the
 * workspace packages, serve each production build, and check what a reader
 * would get over plain HTTP.
 *
 * Why it exists: `packages/next` and `packages/nuxt` are unit-tested against
 * the UPPER major of their `next` / `nuxt` peer ranges (their devDependencies).
 * The lower majors are proven only here, by real apps on Next 15 and Nuxt 3,
 * next to Next 16 and Nuxt 4:
 *
 *   test-apps/next     Next 15, middleware.ts
 *   test-apps/next16   Next 16, proxy.ts
 *   test-apps/next16-cc  Next 16 shaped as create-next-app@16 writes it (`cacheComponents: true`),
 *                      set up as the @comvi/next README says: it must build and serve
 *   test-apps/nuxt     Nuxt 3
 *   test-apps/nuxt4    Nuxt 4 (test-apps/nuxt is the same app on Nuxt 3)
 *   nuxt-floor         test-apps/nuxt on exactly Nuxt 3.12.3, Node 22, outside the workspace
 *   nuxt4-floor        test-apps/nuxt4 on exactly Nuxt 4.0.0 with nitropack 2.12.9, Node 22
 *
 * The two floor stands are the floors of `@comvi/nuxt`'s peer range; `buildFloors` installs them
 * from packed tarballs, and the preflight fails one whose Node major, Nuxt or Nitro override is
 * not the exact one it names.
 *
 * Fails closed: a missing build, a server that does not come up, a status,
 * redirect, `<html lang>` or text that differs from the expectation, or an
 * installed framework of the wrong major, is a failure. Exit 1 on any.
 *
 * The Next apps then run `next.spec.ts` in Chromium (the lot 6a scenarios, owner brief
 * 2026-11-06 §8), the Nuxt apps `nuxt.spec.ts` (the lot 7 scenarios, owner brief 2026-11-11
 * §5). All read their catalogs from `catalog-mock.mjs` on a fixed port (`MOCK_PORT`, per checkout: `smokeSlot`): the
 * browser's loader URL is inlined at `next build`, so the build and the served app must see
 * the same mock; a Nuxt app reads it through its own catalog route (`NUXT_COMVI_SOURCE`).
 * `test-apps/next16/src` must equal `test-apps/next/src` but for `proxy.ts` in place of
 * `middleware.ts`, and `test-apps/nuxt/{app,server}` must equal `test-apps/nuxt4`'s
 * (preflight).
 *
 *   node scripts/test-apps-smoke/run.mjs [--only <app>[,<app>]] [--no-build]
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { workspacePackages } from "../docs-snippets/link-sdk.mjs";
import { scopeRegistryLine, startCandidateRegistry } from "../examples-e2e/candidate-registry.mjs";
import {
  PINNED_PNPM,
  assertLocalResolutions,
  copyTree,
  isolatedCache,
  tempInstallEnv,
} from "../examples-verify.mjs";
import { startCatalogMock } from "./catalog-mock.mjs";
import { NEXT_OPT_INS, nextOptInReferences } from "../examples-e2e/lib.mjs";
import { isMain } from "../../tooling/is-main.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const LOCALES = path.join(ROOT, "test-apps/locales");

/**
 * The fixed ports and the floors directory of one checkout, derived from its path: runs in two
 * worktrees at once (each executor has one) must not meet on a port or on the floor stands. A
 * port stays fixed per checkout because builds inline it (the mock's URL, the domains' hosts).
 * 20000 to 28999 is below the range an OS hands out by itself (Linux from 32768, macOS from
 * 49152): a port of that range can be taken by any other socket of the run (EADDRINUSE in CI).
 */
export function smokeSlot(root) {
  const slot = createHash("sha256").update(root).digest().readUInt32BE(0) % 3000;
  const base = 20000 + slot * 3;
  return {
    mock: base,
    domains: base + 1,
    d1: base + 2,
    floors: path.join(os.tmpdir(), `comvi-test-apps-floors-${slot}`),
  };
}
const SLOT = smokeSlot(ROOT);
const MOCK_PORT = SLOT.mock;
const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`;
const NEXT_ENV = {
  COMVI_E2E_CATALOGS: MOCK_URL,
  NEXT_PUBLIC_COMVI_E2E_CATALOGS: MOCK_URL,
  NEXT_TELEMETRY_DISABLED: "1",
};
/**
 * Lot D2: the variant build of each Next app (`.next-d2`): next.config `trailingSlash: true` and
 * `basePath: "/base"`, the routing's `trailingSlash: true`, `redirectStatusCode: 308`. Served
 * after the main scenarios and driven by `next-d2.spec.ts`.
 */
const D2_ENV = { COMVI_E2E_D2: "1", NEXT_PUBLIC_COMVI_E2E_D2: "1" };
/**
 * Lot D1: the domains variant (`.next-d1`, `next-d1.spec.ts`): two hosts, `a.localhost` and
 * `b.localhost`, on ONE fixed port (the configured domains carry it, inlined at build), a custom
 * prefix and the `Link` header; and the `prefix-and-default` variant (`.next-d1p`,
 * `next-d1p.spec.ts`) with `alternateLinks({ origin })`. A busy port is another run: wait.
 */
export const D1_PORT = SLOT.d1;
const D1_ENV = { NEXT_PUBLIC_COMVI_E2E_D1: "1", NEXT_PUBLIC_COMVI_E2E_D1_PORT: String(D1_PORT) };
const D1P_ENV = { NEXT_PUBLIC_COMVI_E2E_D1P: "1" };
const D1M_ENV = { NEXT_PUBLIC_COMVI_E2E_D1M: "1", NEXT_PUBLIC_COMVI_E2E_D1_PORT: String(D1_PORT) };

/**
 * The messages of the server `useI18n()` / `<T>` failures (`@comvi/next`'s `server/hooks.ts`),
 * as the server's log and `next build` print them.
 */
const NO_CALL_MESSAGE =
  "in a Server Component renders the locale bound by getI18n.bindServerHooks({ locale }), and nothing has bound one before this component";
const NOT_LOADED_MESSAGE =
  '`useI18n("account")` in a Server Component: no binding call of this request has loaded the namespace "account"';
const USE_CACHE_MESSAGE = 'In a "use cache" function, bind in that function';

/**
 * Lot D1 fix round 5: the prerendered routes of a build (`prerender-manifest.json`). The domains
 * variant whose every locale has one domain prerenders what the main build does: its provider
 * reads no request header.
 */
export function prerenderedRoutes(nextDir) {
  const file = path.join(nextDir, "prerender-manifest.json");
  return fs.existsSync(file)
    ? Object.keys(JSON.parse(fs.readFileSync(file, "utf8")).routes ?? {}).sort()
    : null;
}
/**
 * The routes of a Cache Components build that Next prerendered as fully static (`○`: in
 * `prerender-manifest.json` with `compute: "static"`; a `◐` partial one resumes per request).
 * `null` without a manifest.
 */
export function staticRoutes(nextDir) {
  const file = path.join(nextDir, "prerender-manifest.json");
  if (!fs.existsSync(file)) return null;
  const { routes = {} } = JSON.parse(fs.readFileSync(file, "utf8"));
  return Object.keys(routes)
    .filter((r) => routes[r].compute === "static" && routes[r].response === "complete")
    .sort();
}
/** `createRedirect` (5.1) in the main build: a Server Component and a Route Handler. */
function nextChecks() {
  return [
    {
      name: "createRedirect in a Server Component: 307 to the localized URL, no cookie of its own",
      path: "/de/r",
      headers: { cookie: "comvi_locale=de" },
      status: 307,
      redirect: "/de/p/ueber-uns",
      noSetCookie: true,
    },
    {
      name: "createGetI18n in a Route Handler (built under Turbopack on Next 16)",
      path: "/api/t",
      status: 200,
      json: { home: "Startseite" },
    },
    // Release review (x-comvi-locale): a client's own header is never the locale of a Server
    // Component as written: the middleware removes it where it continues without i18n, and the
    // server reader takes a configured locale only (a matcher-skipped path never meets the
    // middleware).
    {
      name: "a matcher-skipped path: a hostile x-comvi-locale is no locale (the default)",
      path: "/api/t?h",
      headers: { "x-comvi-locale": "<evil>" },
      status: 200,
      json: { locale: "en" },
    },
    {
      name: "a page outside i18n: the middleware drops a client's x-comvi-locale",
      path: "/outside",
      headers: { "x-comvi-locale": "<evil>" },
      status: 200,
      has: ['data-locale-header="none"'],
    },
    {
      name: "createRedirect in a Route Handler that also calls createGetI18n",
      path: "/api/t?go",
      status: 307,
      redirect: "/de/p/ueber-uns",
    },
    {
      name: "createGetI18n in robots.ts (a metadata route)",
      path: "/robots.txt",
      status: 200,
      has: ["home=Startseite"],
    },
    {
      name: "the root's server build with createRedirect in sitemap.ts",
      path: "/sitemap.xml",
      status: 200,
      has: ["https://example.com/de/p/ueber-uns", "https://example.com/p/about"],
    },
    {
      name: "createRedirect in a Route Handler: 307 to the localized URL",
      path: "/api/r",
      status: 307,
      redirect: "/de/p/ueber-uns",
      noSetCookie: true,
    },
    // The server useI18n() (app/[locale]/sc-async): an async Server Component that reads, before
    // its first await, a namespace no getI18n() call of the request loaded gets the Comvi message
    // (a 500, the message in the server's log), never React's own error or a response that does
    // not end.
    {
      name: "the server useI18n() in an async component, before its first await, for a namespace no binding loaded: the Comvi message",
      path: "/uk/sc-async",
      status: 500,
      logHas: [NOT_LOADED_MESSAGE],
    },
  ];
}
const NUXT_ENV = {
  NUXT_COMVI_SOURCE: MOCK_URL,
  // the `*-opts` stands' `cdn()` loader reads the mock directly, on the server and in the browser
  NUXT_PUBLIC_COMVI_E2E_MOCK: MOCK_URL,
  NUXT_TELEMETRY_DISABLED: "1",
};

const EN_TITLE = "Comvi i18n Example";
const UK_TITLE = "Приклад Comvi i18n";
const UK_HOME = "Головна";
const AR_TITLE = "مثال Comvi i18n";

/** What every app must do: the locale routing and SSR text, framework-neutral. */
function commonChecks({ lang }) {
  return [
    {
      name: "/ is English",
      path: "/",
      status: 200,
      lang: lang.en,
      has: [EN_TITLE],
      hasNot: [UK_TITLE],
    },
    {
      name: "/uk is Ukrainian in the SSR HTML",
      path: "/uk",
      status: 200,
      lang: lang.uk,
      has: [UK_TITLE, UK_HOME],
      hasNot: [EN_TITLE],
    },
    {
      name: "/ar is Arabic",
      path: "/ar",
      status: 200,
      lang: lang.ar,
      has: [AR_TITLE],
      ...(lang.arDir ? { dir: "rtl" } : {}),
    },
    { name: "/en redirects to the unprefixed default", path: "/en", redirect: "/" },
    { name: "/en/plurals redirects to /plurals", path: "/en/plurals", redirect: "/plurals" },
    {
      name: "Accept-Language: uk on / redirects to /uk",
      path: "/",
      headers: { "accept-language": "uk" },
      redirect: "/uk",
    },
    { name: "an unknown locale segment is a 404", path: "/xx", status: 404 },
  ];
}

const NEXT_LANG = { en: "en", uk: "uk", ar: "ar" };

/**
 * An empty segment after many segments (`/a/…/a//`), the request an unprefixed root catch-all
 * once matched in exponential work (review R2b, B1): answered, in any status, with a normal
 * request sent alongside answered too, at 20 and at 40 segments (40: 2^20 times the work of 20
 * under the old pattern). Linearity itself is counted at the regex level (the property gate,
 * `tests/pathnames-patterns.test.ts`); here, that the built app answers.
 */
function hostileChecks(extra = {}) {
  return [20, 40].map((n) => ({
    name: `an empty segment after ${n} segments is answered, and so is / alongside it`,
    path: "/a".repeat(n) + "//",
    alongside: "/",
    ...extra,
  }));
}

/** The Nuxt apps: the common checks, plus a Nitro route on `useTranslation(event)`. */
function nuxtChecks() {
  const translate = { locale: "uk", home: UK_HOME, adminTitle: "Панель адміністратора" };
  return [
    ...commonChecks({ lang: NUXT_LANG }),
    {
      name: "Nitro /api/translate follows Accept-Language: uk",
      path: "/api/translate",
      headers: { "accept-language": "uk" },
      status: 200,
      json: { ...translate, hasHome: true, sameInstance: true },
    },
    {
      name: "Nitro /api/translate follows the locale cookie (de)",
      path: "/api/translate",
      headers: { cookie: "comvi_locale=de" },
      status: 200,
      json: { locale: "de", home: "Startseite", adminTitle: "Admin-Dashboard" },
    },
    ...hostileChecks(),
  ];
}
const NUXT_LANG = { en: "en-US", uk: "uk-UA", ar: "ar-SA", arDir: true };

/** The `never` variant of the Nuxt 4 app (`COMVI_E2E_NEVER=1`, lot C1): one unprefixed table. */
function neverChecks() {
  return [
    { name: "/ is English", path: "/", status: 200, lang: "en-US" },
    {
      name: "a German path on a first visit is German (the slug's locale)",
      path: "/ueber-uns",
      headers: { "accept-language": "fr" },
      status: 200,
      lang: "de-DE",
    },
    {
      name: "a prefix selects the locale and is removed",
      path: "/de/about",
      redirect: "/ueber-uns",
    },
    {
      name: "a cookie wins over the slug",
      path: "/ueber-uns",
      headers: { cookie: "comvi_locale=en" },
      redirect: "/about",
    },
    { name: "a page outside i18n is served", path: "/internal", status: 200 },
    { name: "a page outside i18n with a prefix is a 404", path: "/de/internal", status: 404 },
    ...nestedIndexChecks(),
    ...hostileChecks(),
  ];
}

/**
 * Review R2d B1: a nested layout keeps its index page where locales share one unprefixed table
 * (`never`, domains): `/ops` (`ops.vue` + `ops/index.vue`) and its German path `/betrieb`.
 */
function nestedIndexChecks({ en = {}, de = {} } = {}) {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "R2d B1 a nested layout's index page in the default locale",
      path: "/ops",
      ...en,
      headers: DOC,
      status: 200,
      has: ['data-testid="ops-layout"', 'data-page="/ops"'],
    },
    {
      name: "R2d B1 the same index page at its translated path",
      path: "/betrieb",
      ...de,
      headers: { ...DOC, "accept-language": "de" },
      status: 200,
      lang: "de-DE",
      has: ['data-testid="ops-layout"', 'data-page="/ops"'],
    },
    {
      name: "R2d B1 the layout's other child at its translated path",
      path: "/betrieb/protokolle",
      ...de,
      headers: { ...DOC, "accept-language": "de" },
      status: 200,
      has: ['data-page="/ops/logs"'],
    },
  ];
}

/**
 * The D2 stands (`COMVI_E2E_D2=1`): the app extends `./layer`, whose module options are
 * `trailingSlash: true` and `redirectStatusCode: 308`, and whose factory is the app's. Over plain
 * HTTP, without a cookie unless named (a crawler, a first visit), each redirect class's status.
 */
function d2Checks() {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "the layer's factory renders the page (5.10)",
      path: "/",
      headers: DOC,
      status: 200,
      lang: "en-US",
      responseHeaders: { "x-comvi-factory": "layer" },
      has: ['href="/de/"'],
    },
    {
      name: "5.9 a path-locale redirect without a cookie: the configured 308, no Set-Cookie (5.7 slash)",
      path: "/de/about",
      headers: DOC,
      redirect: "/de/ueber-uns/",
      status: 308,
      noSetCookie: true,
    },
    {
      name: "5.7 the page's URL without the slash is answered where it stands",
      path: "/de/ueber-uns",
      headers: DOC,
      status: 200,
      lang: "de-DE",
    },
    {
      name: "5.7 canonical and hreflang carry the slash",
      path: "/de/ueber-uns/",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      has: [
        'rel="canonical" href="https://example.com/de/ueber-uns/"',
        'hreflang="en" href="https://example.com/about/"',
      ],
    },
    {
      name: "5.7 the dot rule on a dotted parameter value: no slash",
      path: "/de/artikel/node.js",
      headers: DOC,
      status: 200,
      has: [
        'rel="canonical" href="https://example.com/de/artikel/node.js"',
        'hreflang="en" href="https://example.com/blog/node.js"',
      ],
    },
    {
      name: "5.9 the default's prefix dropped (the named switch): 307",
      path: "/en/about",
      headers: { ...DOC, cookie: "comvi_locale=de" },
      redirect: "/about/",
      status: 307,
    },
    {
      name: "5.9 the locale from the cookie: 307",
      path: "/",
      headers: { ...DOC, cookie: "comvi_locale=de" },
      redirect: "/de/",
      status: 307,
    },
    {
      name: "5.10 a layer's page with the layer's pathnames key: 308 to its German path",
      path: "/de/layered",
      headers: DOC,
      redirect: "/de/geschichtet/",
      status: 308,
    },
    {
      name: "5.10 the layer's page in German",
      path: "/de/geschichtet/",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      has: ['data-page="/layered"'],
    },
  ];
}

/** Fix N9: the D2 stand under `trailingSlash: false`. */
function noSlashChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "5.7 false: links carry no slash; canonical and hreflang neither",
      path: "/de/ueber-uns",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      has: [
        'href="/de"',
        'rel="canonical" href="https://example.com/de/ueber-uns"',
        'hreflang="en" href="https://example.com/about"',
      ],
      hasNot: ['href="/de/"', 'href="https://example.com/de/ueber-uns/"'],
    },
    {
      name: "5.7 false: the URL with a slash is answered where it stands",
      path: "/de/ueber-uns/",
      headers: DOC,
      status: 200,
      lang: "de-DE",
    },
    {
      name: "5.9 + 5.7 false: the path-locale redirect is 308 to the URL without the slash",
      path: "/de/about/",
      headers: DOC,
      redirect: "/de/ueber-uns",
      status: 308,
      noSetCookie: true,
    },
  ];
}

/**
 * Lot D1 (5.4, 5.9): the domains stands serve `a.localhost`, `b.localhost` and `c.localhost` at
 * this fixed port, which their build names (`COMVI_E2E_DOMAINS`, test-apps/nuxt4/nuxt.config.ts):
 * a (en, es, uk, ar), b (de, de-AT), c (fr); `alternateLinks: true`. Over plain HTTP with a
 * `Host` header, without a cookie unless named.
 */
const DOMAINS_PORT = SLOT.domains;
const DOMAIN = (x) => `${x}.localhost:${DOMAINS_PORT}`;
const HOMES = ["a", "b", "c"].map((x) => `https://${DOMAIN(x)}`);
function domainChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  const [a, b, c] = HOMES;
  return [
    {
      name: "5.4 /fr/… on a foreign domain: ONE external 307 to fr's home, prefixed, no cookie, no Link",
      host: DOMAIN("b"),
      path: "/fr/about",
      headers: DOC,
      status: 307,
      redirectTo: `${c}/fr/a-propos`,
      noSetCookie: true,
      link: null,
      origins: HOMES,
    },
    {
      name: "5.4 the destination drops its default's prefix and writes the cookie (the second response)",
      host: DOMAIN("c"),
      path: "/fr/a-propos",
      headers: DOC,
      status: 307,
      redirectTo: "/a-propos",
      link: null,
    },
    {
      name: "5.4 detection on / chooses among the domain's locales (Accept-Language en on b is de)",
      host: DOMAIN("b"),
      path: "/",
      headers: DOC,
      status: 200,
      lang: "de-DE",
    },
    {
      name: "5.4 detection on / among a's locales: es",
      host: DOMAIN("a"),
      path: "/",
      headers: { ...DOC, "accept-language": "fr,es;q=0.5" },
      redirectTo: "/es",
      status: 307,
    },
    {
      name: "5.4 + 5.9 the home of c: canonical, hreflang and the Link header on each locale's home",
      host: DOMAIN("c"),
      path: "/a-propos",
      headers: DOC,
      status: 200,
      lang: "fr-FR",
      has: [
        `rel="canonical" href="${c}/a-propos"`,
        `hreflang="de" href="${b}/ueber-uns"`,
        `hreflang="x-default" href="${a}/about"`,
      ],
      linkHas: [
        `<${c}/a-propos>; rel="alternate"; hreflang="fr"`,
        `<${b}/ueber-uns>; rel="alternate"; hreflang="de"`,
        `<${a}/about>; rel="alternate"; hreflang="x-default"`,
      ],
      origins: HOMES,
    },
    {
      name: "5.4 + 5.9 the home of b, its root",
      host: DOMAIN("b"),
      path: "/",
      headers: { ...DOC, "accept-language": "de" },
      status: 200,
      has: [`rel="canonical" href="${b}/"`],
      linkHas: [
        `<${b}/>; rel="alternate"; hreflang="de"`,
        `<${a}/>; rel="alternate"; hreflang="en"`,
      ],
      origins: HOMES,
    },
    {
      // fix round S1: a page off the map with useLocaleParams (`/shop/[item]`): its canonical and
      // hreflang through the core, on each locale's home
      name: "5.4 + 5.2 a page off the map with translated values: head URLs on each home",
      host: DOMAIN("b"),
      path: "/shop/hammer",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      has: [`rel="canonical" href="${b}/shop/hammer-de"`, `hreflang="en" href="${a}/shop/hammer"`],
      origins: HOMES,
    },
    {
      name: "5.4 an unknown host is as without domains (no external redirect)",
      host: "x.localhost:1",
      path: "/fr/about",
      headers: DOC,
      status: 307,
      redirectTo: "/fr/a-propos",
      origins: HOMES,
    },
    {
      name: "5.4 X-Forwarded-Host is ignored without trustForwardedHost",
      host: DOMAIN("a"),
      path: "/",
      headers: { ...DOC, "x-forwarded-host": DOMAIN("b") },
      status: 200,
      lang: "en-US",
    },
    ...[
      ["evil.test", {}],
      [DOMAIN("a"), { "x-forwarded-host": `evil.test, ${DOMAIN("a")}` }],
      [`${DOMAIN("a")}@evil.test`, {}],
      [`${DOMAIN("a")}/evil.test`, {}],
    ].flatMap(([host, headers]) =>
      // Each answer's status: a host that is a.localhost's (the forwarded value ignored) sends the
      // locales it does not serve to their homes; any other is an unknown host, as without domains.
      Object.entries(
        host === DOMAIN("a")
          ? { "/fr/about": 307, "/de/ueber-uns": 307, "/about": 200, "/shop/hammer": 200 }
          : { "/fr/about": 307, "/de/ueber-uns": 200, "/about": 200, "/shop/hammer": 200 },
      ).map(([path, status]) => ({
        name: `5.4 a hostile Host (${host} ${JSON.stringify(headers)}) yields no URL outside the list`,
        host,
        path,
        headers: { ...DOC, ...headers },
        status,
        origins: HOMES,
        // release review: the payload carries the matched configured domain, never the raw
        // Host, so the hostile text appears nowhere in the response (body, payload, headers)
        bodyHasNot: ["evil.test"],
      })),
    ),
    ...nestedIndexChecks({ en: { host: DOMAIN("a") }, de: { host: DOMAIN("b") } }),
    ...hostileChecks({ host: DOMAIN("a") }),
  ];
}

/** Review R2d stands: `prefix-and-default` beside the domains (the `nuxt4-domains-pad` stand). */
function domainPadChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "pad × 5.4: a's default with its prefix is answered where it stands",
      host: DOMAIN("a"),
      path: "/en/about",
      headers: DOC,
      status: 200,
      lang: "en-US",
    },
    {
      name: "pad × 5.4: a's public URL of its default is unprefixed",
      host: DOMAIN("a"),
      path: "/about",
      headers: DOC,
      status: 200,
      lang: "en-US",
      noSetCookie: true,
    },
    {
      name: "pad × 5.4: b's default with its prefix on its own host",
      host: DOMAIN("b"),
      path: "/de/ueber-uns",
      headers: DOC,
      status: 200,
      lang: "de-DE",
    },
    {
      name: "pad × 5.4: another host's locale goes to its home, prefixed",
      host: DOMAIN("a"),
      path: "/de/ueber-uns",
      headers: DOC,
      status: 307,
      redirectTo: `${HOMES[1]}/de/ueber-uns`,
      origins: HOMES,
    },
  ];
}

/** Review R2d stands: custom prefixes beside the domains (the `nuxt4-domains-prefixes` stand). */
function domainPrefixesChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "prefixes × 5.4: /at on b is de-AT",
      host: DOMAIN("b"),
      path: "/at/about",
      headers: DOC,
      status: 200,
      lang: "de-AT",
    },
    {
      name: "prefixes × 5.4: /v1.ua on a is uk",
      host: DOMAIN("a"),
      path: "/v1.ua",
      headers: DOC,
      status: 200,
      lang: "uk-UA",
    },
    {
      name: "prefixes × 5.4: de-AT on a goes to b's home under its prefix",
      host: DOMAIN("a"),
      path: "/at/about",
      headers: DOC,
      status: 307,
      redirectTo: `${HOMES[1]}/at/about`,
      origins: HOMES,
    },
  ];
}

/** `trustForwardedHost: true` (the `nuxt4-domains-trust` stand). */
function trustChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "5.4 X-Forwarded-Host is the host with trustForwardedHost",
      host: DOMAIN("a"),
      path: "/",
      headers: { ...DOC, "x-forwarded-host": DOMAIN("b") },
      status: 200,
      lang: "de-DE",
    },
    {
      name: "5.4 a forwarded list: its first value",
      host: DOMAIN("a"),
      path: "/fr/about",
      headers: { ...DOC, "x-forwarded-host": `${DOMAIN("b")}, ${DOMAIN("a")}` },
      redirectTo: `${HOMES[2]}/fr/a-propos`,
      origins: HOMES,
    },
    {
      name: "5.4 a hostile forwarded host is an unknown host: no URL outside the list",
      host: DOMAIN("a"),
      path: "/fr/about",
      headers: { ...DOC, "x-forwarded-host": `evil.test, ${DOMAIN("a")}` },
      redirectTo: "/fr/a-propos",
      origins: HOMES,
    },
  ];
}

/** A domains stand (lot D1): the domains variant of `from`, installed like a floor, on the port. */
const domainStand = (
  from,
  major,
  pins,
  {
    overrides = {},
    trust = false,
    never = false,
    forms = false,
    env: more = {},
    checks,
    ...extra
  } = {},
) => ({
  kind: "nuxt",
  framework: "nuxt",
  major,
  sameSrcAs: from,
  spec: trust || never || checks ? "nuxt-domains-control.spec.ts" : "nuxt-domains.spec.ts",
  port: DOMAINS_PORT,
  https: true,
  ...extra,
  floor: {
    from,
    pins,
    overrides,
    env: {
      COMVI_E2E_DOMAINS: String(DOMAINS_PORT),
      ...(trust ? { COMVI_E2E_TRUST: "1" } : {}),
      ...(never ? { COMVI_E2E_NEVER: "1" } : {}),
      ...more,
    },
    // A page rendered once for every host is a static build to the domains (`domain_static`):
    // `nuxt generate`, and each prerender and cache form on both majors. The text without
    // backticks: Nitro's logger drops them.
    mustFail:
      trust || never || checks
        ? []
        : [
            { command: ["exec", "nuxi", "generate"], env: {}, text: STATIC_TEXT },
            ...(forms
              ? [
                  "routes",
                  "rule",
                  "crawl",
                  "swr",
                  "hook",
                  "inline",
                  "late",
                  "init",
                  "underscore",
                  "static",
                ].map((form) => ({
                  env: { COMVI_E2E_STATIC: form },
                  text: SHARED_TEXT,
                }))
              : []),
          ],
  },
  checks: checks ?? (trust ? trustChecks() : never ? neverDomainChecks() : domainChecks()),
});

/** `never` with domains (fix round S4c): one URL serves every locale of a domain. */
function neverDomainChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  const [a, b, c] = HOMES;
  return [
    {
      name: "never × 5.4: b's German path; the Link header has one hreflang per URL (N7)",
      host: DOMAIN("b"),
      path: "/ueber-uns",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      linkHas: [
        `<${a}/about>; rel="alternate"; hreflang="en"`,
        `<${b}/ueber-uns>; rel="alternate"; hreflang="de"`,
        `<${c}/a-propos>; rel="alternate"; hreflang="fr"`,
        `<${a}/about>; rel="alternate"; hreflang="x-default"`,
      ],
      // es, uk and ar share a's URL with its default en
      linkHasNot: ['hreflang="es"', 'hreflang="uk"', 'hreflang="ar"'],
      has: [`hreflang="fr" href="${c}/a-propos"`],
      hasNot: ['hreflang="es"'],
      origins: HOMES,
    },
    {
      name: "never × 5.4: a locale on another domain is a redirect there, prefixed",
      host: DOMAIN("a"),
      path: "/de/ueber-uns",
      headers: DOC,
      status: 307,
      redirectTo: `${b}/de/ueber-uns`,
      origins: HOMES,
    },
    ...nestedIndexChecks({ en: { host: DOMAIN("a") }, de: { host: DOMAIN("b") } }),
    ...hostileChecks({ host: DOMAIN("a") }),
  ];
}
const STATIC_TEXT = "cannot be used with a static build";
/** Every other form (review R2d S1/S2): the rule named, the reason given. */
const SHARED_TEXT = "renders a route of a page once for every host";

/** `prefix-and-default` with `alternateLinks: { origin }` (the `nuxt4-pad` stand). */
function padChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  const LINK = '<https://example.com/about>; rel="alternate"; hreflang="en"';
  return [
    {
      name: "5.11 /en/about (the default with its prefix) is 200, records the cookie, Link unprefixed",
      path: "/en/about",
      headers: DOC,
      status: 200,
      lang: "en-US",
      has: ['rel="canonical" href="https://example.com/about"'],
      linkHas: [LINK, '<https://example.com/about>; rel="alternate"; hreflang="x-default"'],
      origins: ["https://example.com"],
    },
    {
      name: "5.11 /about is the public URL, no cookie (step 4)",
      path: "/about",
      headers: DOC,
      status: 200,
      noSetCookie: true,
      linkHas: [LINK],
    },
    {
      name: "5.9 alternateLinks { origin }: the header's origin is the configured one, whatever the Host",
      host: "evil.test",
      path: "/about",
      headers: { ...DOC, "x-forwarded-host": "evil.test" },
      status: 200,
      linkHas: [LINK],
      origins: ["https://example.com"],
    },
    {
      name: "R2d B1 a nested layout's index page (a section outside i18n) under prefix-and-default",
      path: "/ops",
      headers: DOC,
      status: 200,
      has: ['data-testid="ops-layout"', 'data-page="/ops"'],
    },
    {
      name: "5.9 no Link header on a redirect",
      path: "/",
      headers: { ...DOC, cookie: "comvi_locale=de" },
      status: 307,
      redirect: "/de",
      link: null,
    },
    {
      name: "5.9 no Link header on the routing's own 404 (/promo is false in German)",
      path: "/de/promo",
      headers: DOC,
      status: 404,
      link: null,
    },
  ];
}

/**
 * Review R2d S3 (the `*-base` stands): `app.baseURL: "/shop/"`, `localePrefix: "always"`,
 * `redirectStatusCode: 301`. Every redirect class keeps the base; links and the head carry it.
 */
function baseChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "R2d S3 a re-spelled request: one redirect under the base (the configured 301)",
      path: "/shop/de/%75eber-uns",
      headers: DOC,
      status: 301,
      redirect: "/shop/de/ueber-uns",
      noSetCookie: true,
    },
    {
      name: "R2d S3 a path-locale redirect: under the base",
      path: "/shop/de/about",
      headers: DOC,
      status: 301,
      redirect: "/shop/de/ueber-uns",
    },
    {
      name: "R2d S3 always: a path without a prefix gets the detected one, under the base",
      path: "/shop/about",
      headers: DOC,
      status: 307,
      redirect: "/shop/en/about",
    },
    {
      name: "R2d S3 the locale from the cookie at the root, under the base",
      path: "/shop/",
      headers: { ...DOC, cookie: "comvi_locale=de" },
      status: 307,
      redirect: "/shop/de",
    },
    {
      name: "R2d S3 a client-style case redirect: under the base",
      path: "/shop/DE/ueber-uns",
      headers: DOC,
      redirectTo: "/shop/de/ueber-uns",
    },
    {
      name: "R2d S3 the page: links, canonical and hreflang carry the base",
      path: "/shop/de/ueber-uns",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      has: [
        'href="/shop/de"',
        'href="/shop/en/about"',
        'rel="canonical" href="https://example.com/shop/de/ueber-uns"',
        'hreflang="en" href="https://example.com/shop/en/about"',
      ],
    },
  ];
}

/**
 * Review R5 F-NUXT-1 (the `*-readme` stands): the README's Setup loader (a static import per
 * catalog, `readme-layer`) in a Nitro route through `useTranslation(event)`, and on a page.
 */
const readmeStand = (from, major, pins, { overrides = {}, ...extra } = {}) => ({
  kind: "nuxt",
  framework: "nuxt",
  major,
  sameSrcAs: from,
  spec: "nuxt-readme.spec.ts",
  ...extra,
  floor: {
    from,
    pins,
    overrides,
    env: { COMVI_E2E_README: "1" },
    dropFiles: ["app/comvi.i18n.ts"],
  },
  checks: [
    {
      name: "R5 F-NUXT-1 useTranslation in a Nitro route with the README's loader: translated",
      path: "/api/translate",
      headers: { cookie: "comvi_locale=de" },
      status: 200,
      json: { locale: "de", home: "Startseite", adminTitle: "Admin-Dashboard", hasHome: true },
    },
    {
      name: "R5 F-NUXT-1 a page with the README's loader",
      path: "/uk",
      status: 200,
      lang: "uk-UA",
      has: [UK_HOME],
    },
  ],
});

/**
 * Review R2d stands (the `*-opts` stands, `COMVI_E2E_OPTS=1`): `localeCookie: false`, detection
 * by `?lang`, the `x-locale` header and the app's own Accept-Language matcher; `definePageMeta`
 * route fields (`path`, `alias`, `name`) and a record redirect; `ssr: false` on `/plurals`.
 */
function optsChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "R2d opts: localeCookie false, a prefixed document load writes no cookie",
      path: "/de/ueber-uns",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      noSetCookie: true,
    },
    {
      name: "R2d opts: ?lang on / selects the locale",
      path: "/?lang=de",
      headers: DOC,
      status: 307,
      redirect: "/de",
      noSetCookie: true,
    },
    {
      name: "R2d opts: the configured header selects the locale",
      path: "/",
      headers: { ...DOC, "x-locale": "fr" },
      status: 307,
      redirect: "/fr",
    },
    {
      name: "R2d opts: the app's own Accept-Language matcher (uk-UA-x is uk)",
      path: "/",
      headers: { ...DOC, "accept-language": "uk-UA-x" },
      status: 307,
      redirect: "/uk",
    },
    {
      name: "R2d opts: a page with definePageMeta({ path }) answers at that path, prefixed per locale",
      path: "/de/meta-page",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      has: ['data-page="/meta-page"'],
    },
    {
      name: "R2d opts: its definePageMeta alias, prefixed per locale",
      path: "/de/meta-old",
      headers: DOC,
      status: 200,
      has: ['data-page="/meta-page"'],
    },
    {
      name: "R2d opts: a record redirect goes to the target in the request's locale",
      path: "/de/legacy",
      headers: DOC,
      redirectTo: "/de/ueber-uns",
    },
    {
      name: "R3: useLocaleRoute in a real app resolves the German route of /about",
      path: "/route-demo",
      headers: DOC,
      status: 200,
      has: ['data-testid="locale-route">/de/ueber-uns<'],
    },
    {
      name: "R3: cdn() is the loader: the German page renders its catalog's text on the server",
      path: "/de",
      headers: DOC,
      status: 200,
      lang: "de-DE",
      has: ["Startseite"],
    },
    {
      name: "R2d opts: ssr false on a route: the shell, no server-rendered text",
      path: "/de/plurals",
      headers: DOC,
      status: 200,
      hasNot: ['data-testid="plural-1"'],
    },
  ];
}

/** An opts stand: the `COMVI_E2E_OPTS` variant of `from`, installed like a floor. */
const optsStand = (from, major, pins, { overrides = {}, ...extra } = {}) => ({
  kind: "nuxt",
  framework: "nuxt",
  major,
  sameSrcAs: from,
  spec: "nuxt-opts.spec.ts",
  ...extra,
  floor: {
    from,
    pins,
    overrides,
    env: { COMVI_E2E_OPTS: "1" },
    // the layer's factory reads the catalogs with cdn()
    dropFiles: ["app/comvi.i18n.ts"],
    // a served `nuxt generate` output (no domains): every locale's pages are files; a redirect
    // is a meta refresh to the default locale's URL
    generate: [
      { path: "/", status: 200, has: ['lang="en-US"'] },
      { path: "/de/ueber-uns", status: 200, has: ['lang="de-DE"', 'data-page="/about"'] },
      { path: "/uk", status: 200, has: ['lang="uk-UA"'] },
      { path: "/de/about", status: 200, has: ['http-equiv="refresh"', "/de/ueber-uns"] },
      { path: "/de/meta-page", status: 200, has: ['data-page="/meta-page"'] },
      // `definePageMeta({ localeParams })`: the layout's switch in a prerendered page
      { path: "/de/eintrag/hallo", status: 200, has: ['href="/uk/entry/pryvit"'] },
      { path: "/xx/nope", status: 404 },
    ],
  },
  checks: optsChecks(),
});

/** A base-path stand: the `COMVI_E2E_BASE` variant of `from`, installed like a floor. */
const baseStand = (from, major, pins, { overrides = {}, ...extra } = {}) => ({
  kind: "nuxt",
  framework: "nuxt",
  major,
  sameSrcAs: from,
  spec: "nuxt-base.spec.ts",
  ...extra,
  floor: { from, pins, overrides, env: { COMVI_E2E_BASE: "1" } },
  checks: baseChecks(),
});

/** `localePrefixes` (the `nuxt4-prefixes` stand): de-AT → /at, uk → /v1.ua. */
function prefixesChecks() {
  const DOC = { "sec-fetch-dest": "document" };
  return [
    {
      name: "5.6 /at/about is de-AT and records the code",
      path: "/at/about",
      headers: DOC,
      status: 200,
      lang: "de-AT",
      has: [
        'hreflang="de-AT" href="https://example.com/at/about"',
        'hreflang="uk" href="https://example.com/v1.ua/%D0%BF%D1%80%D0%BE-%D0%BD%D0%B0%D1%81"',
      ],
    },
    {
      name: "5.6 a dotted prefix: /v1.ua is uk",
      path: "/v1.ua",
      headers: DOC,
      status: 200,
      lang: "uk-UA",
    },
    {
      // the app's root catch-all answers it: its own 404 (a code is no prefix once replaced)
      name: "5.6 /de-AT/about is no locale: it goes as written, no redirect, no cookie; the app decides its 404",
      path: "/de-AT/about",
      headers: DOC,
      status: 404,
      noSetCookie: true,
    },
    {
      name: "5.6 / with a de-AT cookie redirects to its prefix",
      path: "/",
      headers: { ...DOC, cookie: "comvi_locale=de-AT" },
      status: 307,
      redirect: "/at",
    },
  ];
}

/** A D2 stand: the D2 variant of `from`, installed like a floor. */
const d2Stand = (from, major, pins, { overrides = {}, ...extra } = {}) => ({
  kind: "nuxt",
  framework: "nuxt",
  major,
  sameSrcAs: from,
  spec: "nuxt-d2.spec.ts",
  ...extra,
  floor: {
    from,
    pins,
    overrides,
    env: { COMVI_E2E_D2: "1" },
    dropFiles: ["app/comvi.i18n.ts"],
    mustFail: [
      {
        env: { COMVI_E2E_LAYER_CONFLICT: "1" },
        text: "`comvi.localeDetection.order` is set in more than one layer",
      },
    ],
  },
  checks: d2Checks(),
});

/**
 * The loader's `revalidate` on the `cdn()` stands, in seconds: short, so that their browser
 * scenarios wait past it (each waits it out twice).
 */
const CDN_REVALIDATE = 3;
/** A `next16-cc` stand with its loader on `cdn()` (`COMVI_E2E_CDN`), built into `distDir`. */
const cdnStand = (distDir, { env = {}, ...extra } = {}) => ({
  kind: "next",
  framework: "next",
  major: 16,
  scaffold: true,
  dir: "next16-cc",
  distDir,
  cdnLocales: "test-apps/next16-cc/src/locales",
  env: { COMVI_E2E_CDN_REVALIDATE: String(CDN_REVALIDATE), ...env },
  requireFiles: ["src/proxy.ts", "next.config.ts"],
  // Next revalidates these prerendered pages after the loader's `revalidate`
  // (`initialRevalidateSeconds`; `false` keeps the build's text until the next deploy).
  revalidate: { seconds: CDN_REVALIDATE, routes: ["/uk", "/en", "/uk/items/1", "/en/items/1"] },
  spec: "next-cc-cdn.spec.ts",
  checks: [
    {
      name: "Cache Components with cdn() and next.revalidate: the prerendered page, server and client text",
      path: "/uk",
      status: 200,
      has: ['lang="uk"', "Привіт, Server!", "Привіт, Client!"],
    },
    {
      name: "Cache Components with cdn(): a dynamic segment streamed inside <Suspense>",
      path: "/uk/blog/hello",
      status: 200,
      has: ["Допис hello"],
    },
  ],
  ...extra,
});

const APPS = {
  next: {
    kind: "next",
    framework: "next",
    major: 15,
    // The server hooks' pages (app/[locale]/sc) stay static.
    prerendered: ["/en/sc", "/uk/sc"],
    // next.spec.ts 14c: the client navigation to a page that forgot getI18n() fails with the
    // Comvi message, under the digest its error page shows (`server-errors.json`).
    specErrors: true,
    checks: [...commonChecks({ lang: NEXT_LANG }), ...nextChecks()],
  },
  next16: {
    kind: "next",
    framework: "next",
    major: 16,
    // The server hooks' pages (app/[locale]/sc) stay static.
    prerendered: ["/en/sc", "/uk/sc"],
    // next.spec.ts 14c: the client navigation to a page that forgot getI18n() fails with the
    // Comvi message, under the digest its error page shows (`server-errors.json`).
    specErrors: true,
    // Next 16 runs `src/proxy.ts`; the redirects above come from it.
    requireFiles: ["src/proxy.ts"],
    forbidFiles: ["src/middleware.ts"],
    sameSrcAs: "next",
    checks: [...commonChecks({ lang: NEXT_LANG }), ...nextChecks()],
  },
  // Release review R: a fresh create-next-app@16 enables Cache Components, under which a
  // prerender that reads `Date.now()` (or request data outside `<Suspense>`) fails `next build`.
  // Built once, served, read over HTTP, then its not-found pages in Chromium (`next-cc.spec.ts`);
  // no variants.
  "next16-cc": {
    kind: "next",
    framework: "next",
    major: 16,
    scaffold: true,
    requireFiles: ["src/proxy.ts", "next.config.ts"],
    checks: [
      {
        name: "Cache Components: the prerendered page, server and client text",
        path: "/uk",
        status: 200,
        has: ['lang="uk"', "Привіт, Server!", "Привіт, Client!"],
      },
      {
        name: "Cache Components: a dynamic segment streamed inside <Suspense>",
        path: "/uk/blog/hello",
        status: 200,
        has: ["Допис hello"],
      },
      // `<LocaleParams>` around the header's switcher (a parallel route in the layout)
      {
        name: "Cache Components: a layout's switcher has the translated slug, of a prerendered page",
        path: "/guide/start",
        status: 200,
        has: ['href="/uk/guide/pochatok"'],
      },
      {
        name: "Cache Components: a layout's switcher has the translated slug, of a page not prerendered",
        path: "/uk/guide/vykladka",
        status: 200,
        has: ['href="/en/guide/deploy"'],
      },
      {
        name: 'Cache Components: the server useI18n(), useLocale() and <T>, a namespace on demand, a "use cache" function with its own getI18n(), one file on both sides',
        path: "/uk/sc",
        status: 200,
        has: [
          '<h1 data-testid="sync">Привіт, Server!</h1>',
          '<p data-testid="flags">ltr false false uk</p>',
          '<p data-testid="bound">3 товари</p>',
          '<p data-testid="rich">Прочитайте <a href="/terms">умови</a>.</p>',
          '<h2 data-testid="account">Обліковий запис true</h2>',
          '<p data-testid="async">Привіт, Async!</p>',
          '<p data-testid="cached">Привіт, Cached!</p>',
          '<p data-testid="plain-t">Прочитайте <a href="/x"><strong>умови</strong></a>.</p>',
          '<p data-testid="t-ns">Обліковий запис</p>',
        ],
        // the same markup from the Server and the Client Component
        same: ["shared-server", "shared-client"],
      },
      {
        name: "Cache Components: the server useI18n() and <T> in a page that is not async",
        path: "/uk/sc-sync",
        status: 200,
        has: ['<h1 data-testid="sync-page">Привіт, Sync page!</h1>', "Кошик порожній"],
      },
      // The root 404 (`app/global-not-found.tsx`, `experimental.globalNotFound`): its own
      // `<html lang dir>`, the text of its own getI18n().
      {
        name: "Cache Components: the root 404 under a locale, in that locale",
        path: "/uk/nope",
        status: 404,
        has: [
          '<html lang="uk" dir="ltr">',
          '<h1 data-testid="not-found">Сторінку не знайдено</h1>',
        ],
      },
      {
        name: "Cache Components: the root 404 outside every locale, in the default locale",
        path: "/nope",
        status: 404,
        has: ['<html lang="en" dir="ltr">', '<h1 data-testid="not-found">Page not found</h1>'],
      },
    ],
    // The server hooks' pages stay static under Cache Components.
    prerendered: ["/en/sc", "/uk/sc", "/en/sc-sync", "/uk/sc-sync"],
    // ...fully static (`○`), beside the segment's `[locale]/not-found.tsx` (a Client Component:
    // a server one's `getI18n()` reads the request and turns each of them partial).
    static: [
      "/en",
      "/uk",
      "/en/sc",
      "/uk/sc",
      "/en/sc-sync",
      "/uk/sc-sync",
      "/en/items/1",
      "/uk/items/1",
    ],
    // The not-found pages in Chromium (`next-cc.spec.ts`).
    spec: "next-cc.spec.ts",
    // The opt-ins of `@comvi/next/navigation/extras` ship as a group under webpack: a copy of
    // the app, whose layout imports `<MapCookieRule />` alone (`optInGroup`).
    optInGroup: true,
    // The server hooks' failures (app/[locale]/sc-failures, sc-cache): each fails `next build`
    // with the Comvi message, on the page it names.
    mustFail: [
      {
        env: { COMVI_E2E_SC_FAIL: "none" },
        text: [NO_CALL_MESSAGE, "Export encountered an error on /[locale]/sc-failures/page"],
      },
      // its own route, so this build fails in the "use cache" function and nowhere else
      {
        env: { COMVI_E2E_SC_FAIL: "cache" },
        text: [USE_CACHE_MESSAGE, "Export encountered an error on /[locale]/sc-cache/page"],
      },
      {
        env: { COMVI_E2E_SC_FAIL: "async" },
        text: [NOT_LOADED_MESSAGE, "Export encountered an error on /[locale]/sc-failures/page"],
      },
    ],
  },
  // The README's `cdn()` under Cache Components: test-apps/next16-cc with its loader on `cdn()`
  // (`COMVI_E2E_CDN`, the app's own catalogs served by a second `catalog-mock.mjs`) and
  // `next: { revalidate }` builds and serves; without `next` the build must fail. Then
  // `next-cc-cdn.spec.ts`: a translation edited on the CDN after the build reaches every kind of
  // page after `revalidate`, with no hydration error; a CDN answering 500 keeps the last text.
  "next16-cc-cdn": cdnStand(".next-cdn", {
    mustFail: [
      {
        env: { COMVI_E2E_CDN_BARE: "1" },
        text: "uncached or runtime data during prerendering",
      },
    ],
  }),
  // The same with a `createCatalogStore()` beside `next: { revalidate }`: the loader leaves the
  // store out, so Next's fetch cache revalidates the prerendered pages as without one.
  "next16-cc-cdn-store": cdnStand(".next-cdn-store", { env: { COMVI_E2E_CDN_STORE: "1" } }),
  nuxt: {
    kind: "nuxt",
    framework: "nuxt",
    major: 3,
    sameSrcAs: "nuxt4",
    checks: nuxtChecks(),
  },
  nuxt4: { kind: "nuxt", framework: "nuxt", major: 4, checks: nuxtChecks() },
  // The floors of `@comvi/nuxt`'s peer range `^3.12.3 || ^4.0.0`: the same apps as `nuxt` and
  // `nuxt4`, on exactly the lowest versions, on Node 22, installed OUTSIDE the pnpm workspace
  // from packed tarballs of the workspace packages (`FLOORS_ROOT`, see `buildFloors`). Neither
  // sets `comvi.types`, which needs Nuxt 3.21.11 / 4.6.0. `nuxt4-floor` is "Nuxt 4.0.0 with a
  // pinned Nitro override": Nuxt 4.0.0 as installed resolves nitropack 2.12.0, which answers
  // every `/_nuxt/` asset with a 500 (packages/nuxt/REFERENCE.md, Compatibility).
  "nuxt-floor": {
    kind: "nuxt",
    framework: "nuxt",
    major: 3,
    node: 22,
    sameSrcAs: "nuxt",
    floor: {
      from: "nuxt",
      pins: { nuxt: "3.12.3", "@nuxt/schema": "3.12.3" },
      overrides: {},
      // A build error the module raises inside Nuxt's routes template (case 9, the map under
      // never): on the floor it must stop the build with a non-zero exit, not only print.
      mustFail: [
        {
          env: { COMVI_E2E_NEVER: "1", COMVI_E2E_NEVER_FALSE: "1" },
          text: "where locales share one unprefixed route table",
        },
      ],
    },
    checks: nuxtChecks(),
  },
  // Fix round 2, S-4: the Nuxt 3 app WITH the pathnames fixture's root catch-all (test-apps/nuxt
  // drops it so scenario 18 keeps an app where no route matches), so the root-tail pattern, the
  // listing and the `/DE/…` rows run on Nuxt 3 and vue-router 4 too. Installed like a floor.
  "nuxt3-catchall": {
    kind: "nuxt",
    framework: "nuxt",
    major: 3,
    node: 22,
    sameSrcAs: "nuxt",
    floor: {
      from: "nuxt",
      pins: { nuxt: "3.21.11", "@nuxt/schema": "3.21.11" },
      overrides: {},
      keepCatchAll: true,
    },
    checks: nuxtChecks(),
  },
  // Lot C1: `localePrefix: "never"` with `comvi.pathnames`, the Nuxt 4 app built with
  // `COMVI_E2E_NEVER=1` (its nuxt.config's variant). Installed like a floor (its own build
  // output), on the Nuxt the workspace app has; its own spec, `nuxt-never.spec.ts`.
  "nuxt4-never": {
    kind: "nuxt",
    framework: "nuxt",
    major: 4,
    sameSrcAs: "nuxt4",
    spec: "nuxt-never.spec.ts",
    // vite as the workspace resolves it: a fresh install takes vite 8.4.0, whose build of
    // Nuxt 4.6.2 fails on unctx ("resolved as a module now, but it was an external module").
    floor: {
      from: "nuxt4",
      pins: { nuxt: "4.6.2" },
      overrides: { vite: "8.3.5" },
      env: { COMVI_E2E_NEVER: "1" },
      // case 9 (orchestrator 02.12): a page false in one locale under never stops the build
      mustFail: [
        {
          env: { COMVI_E2E_NEVER_FALSE: "1" },
          text: "where locales share one unprefixed route table",
        },
      ],
    },
    checks: neverChecks(),
  },
  // Lot C1 fix round: the same app with `redirectOn: "all"` (a reselection a real request
  // reaches) and without a map (`useLocaleParams` through the router).
  "nuxt4-all": {
    kind: "nuxt",
    framework: "nuxt",
    major: 4,
    sameSrcAs: "nuxt4",
    spec: "nuxt-all.spec.ts",
    floor: {
      from: "nuxt4",
      pins: { nuxt: "4.6.2" },
      overrides: { vite: "8.3.5" },
      env: { COMVI_E2E_ALL: "1" },
    },
    checks: [{ name: "/ is English", path: "/", status: 200, lang: "en-US" }],
  },
  "nuxt4-nomap": {
    kind: "nuxt",
    framework: "nuxt",
    major: 4,
    sameSrcAs: "nuxt4",
    spec: "nuxt-nomap.spec.ts",
    floor: {
      from: "nuxt4",
      pins: { nuxt: "4.6.2" },
      overrides: { vite: "8.3.5" },
      env: { COMVI_E2E_NOMAP: "1" },
    },
    checks: [{ name: "/ is English", path: "/", status: 200, lang: "en-US" }],
  },
  // Lot D2: trailingSlash + redirectStatusCode 308 + the layer (factory, page, options), on both
  // majors and both floors.
  "nuxt4-d2": d2Stand("nuxt4", 4, { nuxt: "4.6.2" }, { overrides: { vite: "8.3.5" } }),
  "nuxt3-d2": d2Stand("nuxt", 3, { nuxt: "3.21.11", "@nuxt/schema": "3.21.11" }, { node: 22 }),
  "nuxt-floor-d2": d2Stand("nuxt", 3, { nuxt: "3.12.3", "@nuxt/schema": "3.12.3" }, { node: 22 }),
  "nuxt4-floor-d2": d2Stand(
    "nuxt4",
    4,
    { nuxt: "4.0.0" },
    {
      node: 22,
      overrides: { nitropack: "2.12.9" },
    },
  ),
  // Fix N9: the same stand with `trailingSlash: false` (the layer reads COMVI_E2E_SLASH_FALSE).
  "nuxt4-d2-noslash": (() => {
    const stand = d2Stand("nuxt4", 4, { nuxt: "4.6.2" }, { overrides: { vite: "8.3.5" } });
    return {
      ...stand,
      spec: "nuxt-d2-noslash.spec.ts",
      floor: {
        ...stand.floor,
        env: { ...stand.floor.env, COMVI_E2E_SLASH_FALSE: "1" },
        mustFail: [],
      },
      checks: noSlashChecks(),
    };
  })(),
  // Lot D1: domains on `*.localhost` (5.4, 5.9), on both majors and both floors, and the trust
  // variant; prefix-and-default with the origin's Link header (5.11, 5.9); custom prefixes (5.6).
  "nuxt4-domains": domainStand(
    "nuxt4",
    4,
    { nuxt: "4.6.2" },
    { overrides: { vite: "8.3.5" }, forms: true },
  ),
  "nuxt4-domains-trust": domainStand(
    "nuxt4",
    4,
    { nuxt: "4.6.2" },
    { overrides: { vite: "8.3.5" }, trust: true },
  ),
  "nuxt4-domains-never": domainStand(
    "nuxt4",
    4,
    { nuxt: "4.6.2" },
    { overrides: { vite: "8.3.5" }, never: true },
  ),
  "nuxt4-domains-pad": domainStand(
    "nuxt4",
    4,
    { nuxt: "4.6.2" },
    { overrides: { vite: "8.3.5" }, env: { COMVI_E2E_PAD: "1" }, checks: domainPadChecks() },
  ),
  "nuxt4-domains-prefixes": domainStand(
    "nuxt4",
    4,
    { nuxt: "4.6.2" },
    {
      overrides: { vite: "8.3.5" },
      env: { COMVI_E2E_PREFIXES: "1" },
      checks: domainPrefixesChecks(),
    },
  ),
  "nuxt3-domains": domainStand(
    "nuxt",
    3,
    { nuxt: "3.21.11", "@nuxt/schema": "3.21.11" },
    { node: 22, forms: true },
  ),
  "nuxt-floor-domains": domainStand(
    "nuxt",
    3,
    { nuxt: "3.12.3", "@nuxt/schema": "3.12.3" },
    { node: 22 },
  ),
  "nuxt4-floor-domains": domainStand(
    "nuxt4",
    4,
    { nuxt: "4.0.0" },
    { node: 22, overrides: { nitropack: "2.12.9" } },
  ),
  "nuxt4-readme": readmeStand("nuxt4", 4, { nuxt: "4.6.2" }, { overrides: { vite: "8.3.5" } }),
  "nuxt3-readme": readmeStand(
    "nuxt",
    3,
    { nuxt: "3.21.11", "@nuxt/schema": "3.21.11" },
    { node: 22 },
  ),
  "nuxt4-opts": optsStand("nuxt4", 4, { nuxt: "4.6.2" }, { overrides: { vite: "8.3.5" } }),
  "nuxt4-base": baseStand("nuxt4", 4, { nuxt: "4.6.2" }, { overrides: { vite: "8.3.5" } }),
  "nuxt3-base": baseStand("nuxt", 3, { nuxt: "3.21.11", "@nuxt/schema": "3.21.11" }, { node: 22 }),
  "nuxt4-pad": {
    kind: "nuxt",
    framework: "nuxt",
    major: 4,
    sameSrcAs: "nuxt4",
    spec: "nuxt-pad.spec.ts",
    floor: {
      from: "nuxt4",
      pins: { nuxt: "4.6.2" },
      overrides: { vite: "8.3.5" },
      env: { COMVI_E2E_PAD: "1" },
    },
    checks: padChecks(),
  },
  "nuxt4-prefixes": {
    kind: "nuxt",
    framework: "nuxt",
    major: 4,
    sameSrcAs: "nuxt4",
    spec: "nuxt-prefixes.spec.ts",
    floor: {
      from: "nuxt4",
      pins: { nuxt: "4.6.2" },
      overrides: { vite: "8.3.5" },
      env: { COMVI_E2E_PREFIXES: "1" },
    },
    checks: prefixesChecks(),
  },
  "nuxt4-floor": {
    kind: "nuxt",
    framework: "nuxt",
    major: 4,
    node: 22,
    sameSrcAs: "nuxt4",
    floor: { from: "nuxt4", pins: { nuxt: "4.0.0" }, overrides: { nitropack: "2.12.9" } },
    checks: nuxtChecks(),
  },
};

// The floor of `@comvi/next`'s `react` peer (`^19.0.0`): both Next majors' stands on exactly
// React 19.0.0, installed outside the workspace from the packed `@comvi/next`, with every
// build, check and spec of the stand they copy.
for (const from of ["next", "next16"])
  APPS[`${from}-react-floor`] = {
    ...APPS[from],
    sameSrcAs: "next",
    floor: {
      from,
      pkg: "@comvi/next",
      pins: { react: "19.0.0", "react-dom": "19.0.0" },
      overrides: {},
    },
  };

/**
 * The stands a default run leaves out (`floor`: installed outside the workspace from packed
 * tarballs), split by the Node major each proves: `node22` must run on Node 22, `current` on
 * the Node of the run. The release gates run both groups (`scripts/release-gates.mjs`).
 */
export function floorStands() {
  const floors = Object.keys(APPS).filter((name) => APPS[name].floor);
  return {
    node22: floors.filter((name) => APPS[name].node === 22),
    current: floors.filter((name) => APPS[name].node !== 22),
  };
}

/** Every advertised Nuxt floor stand (its name says "floor"): its Nuxt major and pinned version. */
export function nuxtFloorPins() {
  return Object.entries(APPS)
    .filter(([name, app]) => app.framework === "nuxt" && name.includes("floor"))
    .map(([name, app]) => ({ name, major: app.major, nuxt: app.floor && app.floor.pins.nuxt }));
}

/** Where the floor stands are installed: outside the repo, so nothing resolves from its node_modules. */
const FLOORS_ROOT = SLOT.floors;

/**
 * A floor stand's `.npmrc`: pnpm's own peer defaults (auto-installed, not strict), as an app
 * created on those versions today gets them. The old Nuxt versions' own dependency trees have
 * unmet peers on today's registry (Nuxt 4.0.0: `@nuxt/cli` wants a newer `@nuxt/schema`, the
 * wasm bindings of oxc want `@emnapi/*`), which `EXAMPLE_NPMRC`'s strict peers would refuse.
 */
const FLOOR_NPMRC = ["ignore-workspace=true", "node-linker=hoisted", ""].join("\n");

/** The directory an app is built and served from. */
const appDir = (name) =>
  APPS[name].floor
    ? path.join(FLOORS_ROOT, name)
    : path.join(ROOT, "test-apps", APPS[name].dir ?? name);
/**
 * A stand with `cdnLocales` reads its catalogs through `cdn()` from a second catalog mock over
 * that directory (`COMVI_E2E_CDN`), started by `main` for the build and the server alike.
 */
let cdnMock;
const standEnv = (app) => ({
  ...(app.cdnLocales ? { COMVI_E2E_CDN: cdnMock.url } : {}),
  ...app.env,
});

function parseArgs(argv) {
  // The floor stands run only when named: they need Node 22 (their own CI job).
  const args = { only: Object.keys(APPS).filter((name) => !APPS[name].floor), build: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--no-build") args.build = false;
    else if (arg === "--only") {
      args.only = String(argv[(i += 1)] ?? "")
        .split(",")
        .filter(Boolean);
      const unknown = args.only.filter((name) => !APPS[name]);
      if (unknown.length > 0 || args.only.length === 0) {
        throw new Error(
          `--only takes ${Object.keys(APPS).join(", ")}; got ${unknown.join(", ") || "nothing"}`,
        );
      }
    } else throw new Error(`unknown argument: ${arg}`);
  }
  return args;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/**
 * Lot D1: a self-signed certificate for `localhost`, `*.localhost` and 127.0.0.1, made once per run
 * with `openssl` under `FLOORS_ROOT` (a test certificate: the browser and the checks trust it by
 * ignoring certificate errors), as Nitro's `NITRO_SSL_CERT` / `NITRO_SSL_KEY`.
 */
let certificate;
function standCertificate() {
  if (certificate) return certificate;
  const dir = path.join(FLOORS_ROOT, "tls");
  fs.mkdirSync(dir, { recursive: true });
  const [key, cert] = [path.join(dir, "key.pem"), path.join(dir, "cert.pem")];
  const made = spawnSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "2",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=DNS:localhost,DNS:*.localhost,IP:127.0.0.1",
      "-keyout",
      key,
      "-out",
      cert,
    ],
    { encoding: "utf8" },
  );
  if (made.status !== 0)
    throw new Error(`openssl could not make the stand's certificate: ${made.stderr}`);
  certificate = {
    NITRO_SSL_KEY: fs.readFileSync(key, "utf8"),
    NITRO_SSL_CERT: fs.readFileSync(cert, "utf8"),
  };
  return certificate;
}

function startServer(app, dir, port, extraEnv = {}) {
  const [command, args] =
    app.kind === "next"
      ? [
          process.execPath,
          // No `-H 127.0.0.1`: with that bind, both Next 15.5 and 16.4 answer
          // `/` with a 307 to `/` (the as-needed rewrite to `/en` comes back
          // through the middleware). Default bind and `-H localhost` do not.
          [path.join(dir, "node_modules/next/dist/bin/next"), "start", "-p", String(port)],
        ]
      : [process.execPath, [path.join(dir, ".output/server/index.mjs")]];
  const log = [];
  // Its own process group, so stopping it also stops anything it forked.
  const child = spawn(command, args, {
    cwd: dir,
    detached: true,
    env: {
      ...process.env,
      ...(app.kind === "next" ? NEXT_ENV : NUXT_ENV),
      ...extraEnv,
      // Lot D1: a domains stand answers HTTPS (Nitro's node server), the scheme its absolute URLs
      // carry in production.
      ...(app.https ? standCertificate() : {}),
      PORT: String(port),
      HOST: "127.0.0.1",
      NODE_ENV: "production",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => log.push(String(chunk)));
  child.stderr.on("data", (chunk) => log.push(String(chunk)));
  const server = {
    child,
    log,
    port,
    exitInfo: null,
    stop: () => stopGroup(child.pid),
  };
  child.once("exit", (code, signal) => (server.exitInfo = { code, signal }));
  return server;
}

/**
 * Whether the server WE spawned is the one answering on `port`.
 *
 * An HTTP answer alone proves nothing: the port is reserved by binding and
 * releasing it, so another process can take it before our child binds, and
 * would then answer for it. Ready therefore needs all three: our child is
 * alive, it printed its listener on this exact port (`next start`:
 * `http://localhost:<port>`, Nitro: `Listening on http://127.0.0.1:<port>`),
 * and the port answers. EADDRINUSE in its output is a collision.
 */
export function readiness({ exited, answered, log, port }) {
  const output = log.join("");
  if (/EADDRINUSE/.test(output)) {
    return { error: `port ${port} is already in use (EADDRINUSE)`, collision: true };
  }
  if (exited) {
    return {
      error: `server exited before it was ready (${JSON.stringify(exited)})`,
      collision: false,
    };
  }
  const announced = new RegExp(
    `https?://(?:localhost|127\\.0\\.0\\.1|\\[::1?\\]|0\\.0\\.0\\.0):${port}(?!\\d)`,
  ).test(output);
  return { ready: announced && answered };
}

/**
 * Whether anything is left in the group `pgid`. EPERM counts as "still there": macOS answers
 * the null signal with EPERM while a member of the group is exiting (not yet reaped), so the
 * caller keeps waiting, bounded by its deadline.
 */
function groupAlive(pgid, kill) {
  try {
    kill(-pgid, 0);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    if (error.code === "EPERM") return true;
    throw error;
  }
}

async function groupGoneWithin(pgid, ms, kill) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (!groupAlive(pgid, kill)) return true;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return !groupAlive(pgid, kill);
}

/**
 * Stops the process group `pgid` (the server and anything it forked), whether
 * or not its leader has already exited: SIGTERM, up to `graceMs` for the group
 * to go, then SIGKILL and up to `killMs` more. Never waits longer than that.
 * Only ESRCH (nothing left in the group) is swallowed; any other kill error
 * rejects. Resolves "gone" (nothing was running), "terminated" or "killed".
 */
export async function stopGroup(
  pgid,
  { graceMs = 5_000, killMs = 2_000, kill = process.kill.bind(process) } = {},
) {
  try {
    kill(-pgid, "SIGTERM");
  } catch (error) {
    if (error.code === "ESRCH") return "gone";
    throw error;
  }
  if (await groupGoneWithin(pgid, graceMs, kill)) return "terminated";
  try {
    kill(-pgid, "SIGKILL");
  } catch (error) {
    if (error.code === "ESRCH") return "terminated";
    throw error;
  }
  if (await groupGoneWithin(pgid, killMs, kill)) return "killed";
  throw new Error(`process group ${pgid} survived SIGKILL for ${killMs} ms`);
}

async function waitUntilUp(server, base, tls = false) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    let answered = false;
    try {
      if (tls) await hostGet(server.port, "/", `127.0.0.1:${server.port}`, {}, true);
      else await fetch(`${base}/`, { redirect: "manual", signal: AbortSignal.timeout(2_000) });
      answered = true;
    } catch {
      // not up yet
    }
    const state = readiness({
      exited: server.exitInfo,
      answered,
      log: server.log,
      port: server.port,
    });
    if (state.error) throw Object.assign(new Error(state.error), { collision: state.collision });
    if (state.ready) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`server did not announce and answer on port ${server.port} within 60 s`);
}

function htmlAttr(body, attr) {
  const tag = /<html\b[^>]*>/i.exec(body)?.[0];
  if (!tag) return undefined;
  return new RegExp(`\\s${attr}="([^"]*)"`, "i").exec(tag)?.[1];
}

/**
 * A GET to our server on 127.0.0.1 with `Host: host` (lot D1), answered as `evaluate` reads a
 * fetch response.
 */
export function hostGet(port, pathname, host, headers = {}, tls = false) {
  return new Promise((resolve, reject) => {
    const req = (tls ? https : http).request(
      {
        host: "127.0.0.1",
        port,
        path: pathname,
        method: "GET",
        headers: { ...headers, host },
        // the stand's own certificate (`standCertificate`), for every name it serves
        ...(tls ? { rejectUnauthorized: false, servername: "localhost" } : {}),
      },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          const one = (v) => (Array.isArray(v) ? v.join(", ") : (v ?? null));
          resolve({
            status: res.statusCode,
            location: one(res.headers.location),
            setCookie: [].concat(res.headers["set-cookie"] ?? []),
            headers: { get: (name) => one(res.headers[name.toLowerCase()]) },
            body,
          });
        });
      },
    );
    req.setTimeout(15_000, () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

/** Every way `response` differs from `check`; empty means it passed. */
export function evaluate(check, response) {
  const problems = [];
  const { status, location, body, setCookie = [] } = response;
  // Lot D1 (5.4, 5.9): the exact Location (an absolute one is another domain's), the `Link`
  // header (`null`: none; a string: exact), and every absolute URL of both PARSED: its origin is
  // one of `origins` (never a request header's).
  if (check.redirectTo !== undefined && location !== check.redirectTo)
    problems.push(
      `Location is ${JSON.stringify(location)}, expected ${JSON.stringify(check.redirectTo)}`,
    );
  const link = response.headers?.get("link") ?? null;
  if (check.link === null && link !== null) problems.push(`a Link header: ${link}`);
  if (typeof check.link === "string" && link !== check.link)
    problems.push(`Link is ${JSON.stringify(link)}, expected ${JSON.stringify(check.link)}`);
  for (const text of check.linkHas ?? [])
    if (!link?.includes(text)) problems.push(`Link ${JSON.stringify(link)} lacks ${text}`);
  for (const text of check.linkHasNot ?? [])
    if (link?.includes(text)) problems.push(`Link ${JSON.stringify(link)} has ${text}`);
  if (check.origins) {
    // Every URL the response names, resolved against the request's own origin (a stand-in that
    // only a path relative to it keeps): the Location (`//evil.test/x` is evil.test's), the Link
    // header, and every absolute or scheme-relative URL of the body (canonical, hreflang, each
    // href, the payload).
    const SELF = "https://request.invalid";
    // inline stylesheets aside: a CSS framework's license banner names its site
    const body_ = (typeof body === "string" ? body : "").replace(
      /<style\b[^>]*>[\s\S]*?<\/style>/gi,
      "",
    );
    const urls = [
      ...(location ? [location] : []),
      ...[...(link ?? "").matchAll(/<([^>]*)>/g)].map((m) => m[1]),
      ...[...body_.matchAll(/(?:https?:)?\/\/[^\s"'<>\\)]+/gi)].map((m) => m[0]),
    ];
    let parsed = 0;
    // the app's own content links (its home page links the docs): not the module's URLs
    const content = ["https://comvi.io"];
    for (const url of urls) {
      let origin;
      try {
        origin = new URL(url, SELF).origin;
      } catch {
        origin = `unparsable ${url}`;
      }
      if (origin === SELF || content.includes(origin)) continue;
      parsed += 1;
      if (!check.origins.includes(origin))
        problems.push(`${url}: origin ${origin} is not one of ${check.origins.join(", ")}`);
    }
    if (status === 200 && parsed === 0)
      problems.push("a 200 that names no absolute URL: nothing was checked");
  }
  if (check.noSetCookie && setCookie.length > 0)
    problems.push(`writes a cookie: ${setCookie.join("; ")}`);
  if (check.redirect !== undefined) {
    if (![301, 302, 303, 307, 308].includes(status))
      problems.push(`status ${status}, expected a redirect`);
    const target = location === null ? null : new URL(location, "http://x").pathname;
    if (target !== check.redirect)
      problems.push(
        `redirects to ${JSON.stringify(target)}, expected ${JSON.stringify(check.redirect)}`,
      );
  }
  if (check.status !== undefined && status !== check.status)
    problems.push(`status ${status}, expected ${check.status}`);
  for (const [name, value] of Object.entries(check.responseHeaders ?? {})) {
    const got = response.headers?.get(name) ?? null;
    if (got !== value)
      problems.push(`header ${name} is ${JSON.stringify(got)}, expected ${JSON.stringify(value)}`);
  }
  if (check.lang !== undefined) {
    const lang = htmlAttr(body, "lang");
    if (lang !== check.lang)
      problems.push(
        `<html lang> is ${JSON.stringify(lang)}, expected ${JSON.stringify(check.lang)}`,
      );
  }
  if (check.dir !== undefined) {
    const dir = htmlAttr(body, "dir");
    if (dir !== check.dir)
      problems.push(`<html dir> is ${JSON.stringify(dir)}, expected ${JSON.stringify(check.dir)}`);
  }
  // Text is matched in the markup only: hydration payloads carry the fallback
  // locale's catalog too, and text that exists only there is not on screen.
  const markup = body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  for (const text of check.has ?? [])
    if (!markup.includes(text)) problems.push(`missing text ${JSON.stringify(text)}`);
  for (const text of check.hasNot ?? [])
    if (markup.includes(text)) problems.push(`unexpected text ${JSON.stringify(text)}`);
  // `same`: elements (by data-testid) whose inner markup must be identical
  if (check.same) {
    const inner = (id) =>
      new RegExp(`data-testid="${id}"[^>]*>([\\s\\S]*?)</p>`).exec(markup)?.[1] ?? null;
    const [first, ...rest] = check.same.map(inner);
    if (first === null) problems.push(`no element ${check.same[0]}`);
    for (const [i, other] of rest.entries())
      if (other !== first)
        problems.push(
          `${check.same[i + 1]} is ${JSON.stringify(other)}, ${check.same[0]} ${JSON.stringify(first)}`,
        );
  }
  // the whole body, scripts and the payload included
  for (const text of check.bodyHasNot ?? [])
    if (body.includes(text)) problems.push(`the body holds ${JSON.stringify(text)}`);
  if (check.json !== undefined) {
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      problems.push("body is not JSON");
    }
    if (parsed !== undefined) {
      for (const [key, value] of Object.entries(check.json)) {
        if (JSON.stringify(parsed[key]) !== JSON.stringify(value)) {
          problems.push(
            `JSON ${key} is ${JSON.stringify(parsed[key])}, expected ${JSON.stringify(value)}`,
          );
        }
      }
    }
  }
  return problems;
}

export function preflight(name, app, dir, nodeVersion = process.versions.node) {
  const problems = [];
  const where = app.floor ? `the ${name} stand` : `test-apps/${name}`;
  // A floor stand proves the range on the Node it names, not on whichever Node ran this.
  if (app.node !== undefined && Number(nodeVersion.split(".")[0]) !== app.node)
    problems.push(`${where} runs on Node ${app.node}, this is Node ${nodeVersion}`);
  const manifest = path.join(dir, "node_modules", app.framework, "package.json");
  if (!fs.existsSync(manifest)) problems.push(`${app.framework} is not installed in ${where}`);
  else {
    const version = JSON.parse(fs.readFileSync(manifest, "utf8")).version;
    if (Number(version.split(".")[0]) !== app.major) {
      problems.push(`${where} has ${app.framework}@${version}; it exists to prove ${app.major}.x`);
    }
    // A stand that pins an exact version exists to prove exactly that one (the floor of the
    // peer range): a caret-resolved newer patch must not pass for it. Test apps keep their
    // dependencies dev-only, so the pin is read from either section.
    const own = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
    const pinned = own.devDependencies?.[app.framework] ?? own.dependencies?.[app.framework];
    if (/^\d+\.\d+\.\d+$/.test(pinned ?? "") && pinned !== version) {
      problems.push(`${where} pins ${app.framework}@${pinned} but ${version} is installed`);
    }
  }
  // A floor stand's other pins (React's floor) are what it proves too: installed exactly.
  for (const [dep, wanted] of Object.entries(app.floor?.pins ?? {})) {
    if (dep === app.framework || dep === "@nuxt/schema") continue;
    const installed = installedVersion(dir, dep);
    if (installed !== wanted)
      problems.push(`${where} pins ${dep}@${wanted} but ${installed ?? "none"} is installed`);
  }
  // An override is part of the configuration a floor stand proves: the one installed must be it.
  for (const [dep, wanted] of Object.entries(app.floor?.overrides ?? {})) {
    const installed = installedVersion(dir, dep);
    if (installed !== wanted)
      problems.push(`${where} overrides ${dep}@${wanted} but ${installed ?? "none"} is installed`);
  }
  const output =
    app.kind === "next" ? `${app.distDir ?? ".next"}/BUILD_ID` : ".output/server/index.mjs";
  if (!fs.existsSync(path.join(dir, output)))
    problems.push(`no production build (${output}); run without --no-build`);
  for (const file of app.requireFiles ?? [])
    if (!fs.existsSync(path.join(dir, file))) problems.push(`${file} is missing`);
  for (const file of app.forbidFiles ?? [])
    if (fs.existsSync(path.join(dir, file))) problems.push(`${file} must not exist`);
  if (app.sameSrcAs)
    for (const sub of app.kind === "next" ? ["src"] : ["app", "server", "layer"])
      problems.push(
        ...srcDrift(path.join(ROOT, "test-apps", app.sameSrcAs), dir, sub).filter(
          // A file the stand drops on purpose (lot D2: the app's own factory) is no drift.
          (p) =>
            !(app.floor?.dropFiles ?? []).some(
              (f) => p === `${f} differs from test-apps/${app.sameSrcAs}/${f}`,
            ),
        ),
      );
  return problems;
}

/**
 * What must not reach a Next app's middleware (or Node `proxy.ts`) chunk, by a text the
 * production build keeps (names are minified): the core's instance code and `next/headers`.
 * The documented wiring imports only `defineRouting` from the root there.
 */
export const MIDDLEWARE_FORBIDDEN = [
  // The core's instance check (`core()`), which `createGetI18n` reaches through `createI18n`.
  { what: "the core's instance code", text: /two copies of @comvi\/core/ },
  // `next/headers`' own label for `headers()` (`'\`headers()\`'`, Next 15 and 16), in either
  // quote. Not the template-literal form: Next's own `"use cache"` messages, which a Next 16
  // proxy runtime carries, have that.
  { what: "next/headers", text: /["']`headers\(\)`["']/ },
  // The `pathnames` validator (lot B-Next follow-up): the server `defineRouting` checks during
  // `next build`, which never evaluates the middleware, and only where `NEXT_RUNTIME` is not
  // "edge", which Next inlines in an Edge middleware build: there the check falls out. Next 16's
  // Node-runtime `proxy.ts` gets "nodejs" and keeps it (it never runs there): Edge only.
  { what: "the pathnames validator", text: /unprefixed_shadow|optional_shadow/, edgeOnly: true },
];

/**
 * The files of a built Next app's middleware, paths relative to `.next`, and what is wrong with
 * finding them. Two layouts are recognised:
 * - Edge (Next 15, webpack): the `files` of `.next/server/middleware-manifest.json`, one bundle;
 * - Node (`server/middleware.js`, Next 16's `proxy.ts`, Turbopack): a stub that `require`s the
 *   runtime and loads chunks with `R.c("…")`. Its whole chunk graph is followed — every chunk a
 *   loaded chunk loads too — and every app chunk of `server/middleware.js.nft.json` (the trace
 *   Next writes of what the middleware reads) is added. At least one chunk besides the stub and
 *   the runtime it requires must be found, or the layout is not one this scan understands.
 */
export function middlewareFiles(nextDir) {
  const files = new Set();
  const problems = [];
  const manifest = path.join(nextDir, "server/middleware-manifest.json");
  if (fs.existsSync(manifest))
    for (const m of Object.values(JSON.parse(fs.readFileSync(manifest, "utf8")).middleware ?? {}))
      for (const f of m.files ?? []) files.add(f);
  const stub = "server/middleware.js";
  if (fs.existsSync(path.join(nextDir, stub))) {
    const read = (f) => fs.readFileSync(path.join(nextDir, f), "utf8");
    const runtime = new Set(
      [...read(stub).matchAll(/require\("\.\/([^"]+)"\)/g)].map(([, f]) => `server/${f}`),
    );
    const nft = path.join(nextDir, `${stub}.nft.json`);
    if (fs.existsSync(nft))
      for (const f of JSON.parse(fs.readFileSync(nft, "utf8")).files ?? []) {
        const p = path.posix.normalize(`server/${f}`);
        if (!p.startsWith("..") && p.endsWith(".js") && fs.existsSync(path.join(nextDir, p)))
          files.add(p);
      }
    files.add(stub);
    // The whole chunk graph: from the stub and the traced chunks, every chunk a chunk loads.
    const todo = [...files];
    while (todo.length)
      for (const [, chunk] of read(todo.pop()).matchAll(/R\.c\("([^"]+)"\)/g))
        if (!files.has(chunk)) {
          if (!fs.existsSync(path.join(nextDir, chunk)))
            problems.push(`the middleware loads ${chunk}, which is not in the build`);
          else {
            todo.push(chunk);
            files.add(chunk);
          }
        }
    if (![...files].some((f) => f !== stub && !runtime.has(f)))
      problems.push(
        `unrecognised middleware layout under ${nextDir}: ${stub} loads no chunk besides its runtime`,
      );
  }
  return { files: [...files], problems };
}

/**
 * Problems with a built Next app's middleware chunk: a forbidden text in it, or no middleware
 * file found, or a layout the scan does not recognise. Control: each forbidden text is
 * somewhere in the server build (the app uses the server helper), so a text that stops
 * matching the build is a problem, not a pass.
 */
export function middlewareChunkProblems(nextDir) {
  const { files, problems } = middlewareFiles(nextDir);
  if (files.length === 0) return [`no middleware chunk under ${nextDir}`];
  const read = (f) => fs.readFileSync(path.join(nextDir, f), "utf8");
  const edge = fs.existsSync(path.join(nextDir, "server/middleware-manifest.json"))
    ? Object.values(
        JSON.parse(fs.readFileSync(path.join(nextDir, "server/middleware-manifest.json"), "utf8"))
          .middleware ?? {},
      ).length > 0
    : false;
  for (const { what, text, edgeOnly } of MIDDLEWARE_FORBIDDEN) {
    if (edgeOnly && !edge) continue;
    const hits = files.filter((f) => text.test(read(f)));
    if (hits.length) problems.push(`${what} is in the middleware chunk: ${hits.join(", ")}`);
    const server = fs
      .readdirSync(path.join(nextDir, "server"), { recursive: true })
      .map((f) => path.join("server", String(f)))
      .filter((f) => f.endsWith(".js") && !files.includes(f));
    if (!server.some((f) => text.test(read(f))))
      problems.push(`control: ${text} (${what}) is nowhere in the server build`);
  }
  return problems;
}

/**
 * What must not reach a Next app's production BROWSER bundle (`.next/static`), by a text the
 * build keeps: the `pathnames` validator, which checks in development and during `next
 * build` only (lot B-Next fix S3: Turbopack shipped it to the browser when the client
 * module that exported it was imported). Its rule codes are passed as string arguments.
 */
export const CLIENT_FORBIDDEN = [
  { what: "the pathnames validator", text: /unprefixed_shadow|optional_shadow/ },
];

/**
 * Problems with a built Next app's browser chunks: a forbidden text in `.next/static`.
 * Control: each text is somewhere in the server build (the server `defineRouting` checks
 * during `next build`), so a text that stops matching the build is a problem, not a pass.
 */
export function clientChunkProblems(nextDir) {
  const list = (dir) =>
    fs.existsSync(dir)
      ? fs
          .readdirSync(dir, { recursive: true })
          .map((f) => path.join(dir, String(f)))
          .filter((f) => f.endsWith(".js"))
      : [];
  const statics = list(path.join(nextDir, "static"));
  if (statics.length === 0) return [`no browser chunk under ${nextDir}/static`];
  const problems = [];
  for (const { what, text } of CLIENT_FORBIDDEN) {
    const hits = statics.filter((f) => text.test(fs.readFileSync(f, "utf8")));
    if (hits.length)
      problems.push(
        `${what} is in the browser bundle: ${hits.map((f) => path.relative(nextDir, f)).join(", ")}`,
      );
    if (!list(path.join(nextDir, "server")).some((f) => text.test(fs.readFileSync(f, "utf8"))))
      problems.push(`control: ${text} (${what}) is nowhere in the server build`);
  }
  return problems;
}

/**
 * Lot D1, zero bytes for the unused, on REAL bundles: texts only the plugins' code has (their
 * `name`, which no minifier renames). The main build (no `domains`, no `alternateLinks`) has
 * none in its middleware or browser chunks; the control, the domains variant, has both in its
 * middleware and still none in the browser (the browser gets the destinations as data).
 */
export const PLUGIN_MARKERS = [
  { what: "the domains plugin", text: /name:\s*["']domains["']/ },
  { what: "the Link header plugin (alternateLinks)", text: /name:\s*["']alternateLinks["']/ },
];

export function pluginChunkProblems(nextDir, controlDir) {
  const problems = [];
  const statics = (dir) =>
    fs.existsSync(path.join(dir, "static"))
      ? fs
          .readdirSync(path.join(dir, "static"), { recursive: true })
          .map((f) => path.join("static", String(f)))
          .filter((f) => f.endsWith(".js"))
      : [];
  const read = (dir, f) => fs.readFileSync(path.join(dir, f), "utf8");
  const main = middlewareFiles(nextDir);
  const control = middlewareFiles(controlDir);
  problems.push(...main.problems, ...control.problems.map((p) => `control: ${p}`));
  if (main.files.length === 0) problems.push(`no middleware chunk under ${nextDir}`);
  if (control.files.length === 0) problems.push(`control: no middleware chunk under ${controlDir}`);
  for (const { what, text } of PLUGIN_MARKERS) {
    const hits = [...main.files, ...statics(nextDir)].filter((f) => text.test(read(nextDir, f)));
    if (hits.length) problems.push(`${what} is in an app that does not use it: ${hits.join(", ")}`);
    if (!control.files.some((f) => text.test(read(controlDir, f))))
      problems.push(`control: ${what} is not in the middleware of the app that uses it`);
    const shipped = statics(controlDir).filter((f) => text.test(read(controlDir, f)));
    if (shipped.length) problems.push(`${what} reached the browser: ${shipped.join(", ")}`);
  }
  return problems;
}

/** The version of `dep` installed at the top of `dir`'s node_modules, or `undefined`. */
function installedVersion(dir, dep) {
  const manifest = path.join(dir, "node_modules", dep, "package.json");
  return fs.existsSync(manifest)
    ? JSON.parse(fs.readFileSync(manifest, "utf8")).version
    : undefined;
}

/**
 * What a run reports it ran on: the framework, and for a Nuxt app nitropack, `@nuxt/kit`
 * (the module's own when it has a nested one) and vue, where the app's node_modules has them.
 */
function installedLine(name) {
  const app = APPS[name];
  const dir = appDir(name);
  const parts = [`${app.framework} ${installedVersion(dir, app.framework)}`];
  if (app.kind === "nuxt") {
    const kit =
      installedVersion(dir, "@comvi/nuxt/node_modules/@nuxt/kit") ??
      installedVersion(dir, "@nuxt/kit");
    for (const [label, version] of [
      ["nitropack", installedVersion(dir, "nitropack")],
      ["@nuxt/kit (of @comvi/nuxt)", kit],
      ["vue", installedVersion(dir, "vue")],
    ])
      if (version) parts.push(`${label} ${version}`);
  }
  return `installed ${parts.join(", ")}; node ${process.version}`;
}

/**
 * The floor stands (`APPS[name].floor`), from what the turbo build left in `packages/*`: pack
 * `@comvi/nuxt` and the workspace packages it depends on, serve them from a candidate registry
 * (the whole `@comvi` scope, so nothing of it comes from npmjs.org), copy the source app and
 * the shared locales under `FLOORS_ROOT`, write a manifest with the exact pins and overrides,
 * install with `--ignore-workspace`, check every `@comvi` resolution is a packed tarball, and
 * `nuxi build`.
 */
async function buildFloors(names) {
  const all = workspacePackages(ROOT);
  const closure = [];
  const add = (pkgName) => {
    if (closure.some((p) => p.name === pkgName)) return;
    const pkg = all.find((p) => p.name === pkgName);
    if (!pkg) throw new Error(`${pkgName} is not a publishable workspace package`);
    closure.push(pkg);
    const manifest = JSON.parse(fs.readFileSync(path.join(pkg.dir, "package.json"), "utf8"));
    for (const [dep, spec] of Object.entries(manifest.dependencies ?? {}))
      if (spec.startsWith("workspace:")) add(dep);
  };
  const pkgOf = (name) => APPS[name].floor.pkg ?? "@comvi/nuxt";
  for (const name of names) add(pkgOf(name));
  const tarballs = path.join(FLOORS_ROOT, "tarballs");
  fs.rmSync(tarballs, { recursive: true, force: true });
  fs.mkdirSync(tarballs, { recursive: true });
  for (const pkg of closure) {
    const packed = await run("pnpm", ["pack", "--pack-destination", tarballs], { cwd: pkg.dir });
    if (packed.status !== 0) throw new Error(`pnpm pack of ${pkg.name} failed:\n${packed.stderr}`);
    pkg.tarball = path.join(tarballs, `${pkg.name.slice(1).replace("/", "-")}-${pkg.version}.tgz`);
    if (!fs.existsSync(pkg.tarball)) throw new Error(`pnpm pack left no ${pkg.tarball}`);
  }
  const registry = await startCandidateRegistry(closure.map((p) => p.tarball));
  try {
    fs.rmSync(path.join(FLOORS_ROOT, "locales"), { recursive: true, force: true });
    copyTree(LOCALES, path.join(FLOORS_ROOT, "locales"));
    for (const name of names) {
      const pkg = pkgOf(name);
      const pkgVersion = closure.find((p) => p.name === pkg).version;
      const { floor } = APPS[name];
      const dir = appDir(name);
      fs.rmSync(dir, { recursive: true, force: true });
      copyTree(path.join(ROOT, "test-apps", floor.from), dir);
      // Lot D2: the layer's i18n factory must be the first found, so the app's own goes.
      for (const file of floor.dropFiles ?? []) {
        if (!fs.existsSync(path.join(dir, file))) throw new Error(`${name}: no ${file} to drop`);
        fs.rmSync(path.join(dir, file));
      }
      if (floor.keepCatchAll) {
        // The nuxt.config hook that drops the root catch-all (and its marker comment) goes.
        const config = path.join(dir, "nuxt.config.ts");
        const text = fs.readFileSync(config, "utf8");
        const kept = text.replace(
          /\n {2}\/\/ comvi-e2e: no root catch-all[\s\S]*?\n {2}},\n/,
          "\n",
        );
        if (kept === text)
          throw new Error(`${name}: the catch-all hook of test-apps/nuxt was not found`);
        fs.writeFileSync(config, kept);
      }
      const source = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
      const pin = (deps) =>
        Object.fromEntries(Object.entries(deps ?? {}).map(([d, v]) => [d, floor.pins[d] ?? v]));
      const manifest = {
        name: `comvi-${name}`,
        private: true,
        type: "module",
        packageManager: PINNED_PNPM,
        scripts: source.scripts,
        dependencies: { ...pin(source.dependencies), [pkg]: pkgVersion },
        devDependencies: pin(source.devDependencies),
        pnpm: { overrides: floor.overrides },
      };
      fs.writeFileSync(path.join(dir, "package.json"), `${JSON.stringify(manifest, null, 2)}\n`);
      fs.writeFileSync(
        path.join(dir, ".npmrc"),
        FLOOR_NPMRC + isolatedCache(dir) + scopeRegistryLine(registry.url),
      );
      const env = tempInstallEnv(process.env, {
        CI: "1",
        ...(APPS[name].kind === "next" ? NEXT_ENV : NUXT_ENV),
        ...floor.env,
      });
      console.log(`test-apps-smoke: installing the ${name} stand in ${dir}`);
      const install = await run("pnpm", ["install", "--no-frozen-lockfile", "--ignore-workspace"], {
        cwd: dir,
        env,
        stdio: "inherit",
      });
      if (install.status !== 0) throw new Error(`install of the ${name} stand failed`);
      assertLocalResolutions(fs.readFileSync(path.join(dir, "pnpm-lock.yaml"), "utf8"), [pkg], {
        installDir: dir,
        packages: closure,
      });
      // A Next stand is built below with its variants, as the workspace's Next stands are.
      if (APPS[name].kind === "next") continue;
      // Builds that must fail with a code (fix round S1: an array option from two layers), before
      // the good build, which owns `.output`.
      for (const bad of floor.mustFail ?? []) {
        const failed = await run("pnpm", bad.command ?? ["run", "build"], {
          cwd: dir,
          env: { ...env, ...bad.env },
        });
        const text = failed.stdout + failed.stderr;
        // A failed build: the code in the output AND a non-zero exit (a printed message over a
        // build that exits 0 would ship).
        if (failed.status === 0 || !text.includes(bad.text))
          throw new Error(
            `${(bad.command ?? ["run", "build"]).join(" ")} of the ${name} stand with ${JSON.stringify(bad.env)} did not fail with ${JSON.stringify(bad.text)} (exit ${failed.status})\n${text.slice(-2000)}`,
          );
        console.log(
          `test-apps-smoke: ${(bad.command ?? ["run", "build"]).join(" ")} of ${name} with ${JSON.stringify(bad.env)} fails with ${bad.text}, as it must`,
        );
        fs.rmSync(path.join(dir, ".output"), { recursive: true, force: true });
        fs.rmSync(path.join(dir, "dist"), { recursive: true, force: true });
      }
      // A served static build (`nuxt generate`, no domains): its files answered by a plain static
      // server, as a static host would (`floor.generate`, a list of checks).
      if (floor.generate) {
        // the checks' pages are prerendered besides the crawl (the app's `COMVI_E2E_PRERENDER`)
        const routes = floor.generate.filter((c) => c.status === 200).map((c) => c.path);
        const gen = await run("pnpm", ["exec", "nuxi", "generate"], {
          cwd: dir,
          env: { ...env, COMVI_E2E_PRERENDER: routes.join(","), COMVI_E2E_NOCRAWL: "1" },
        });
        if (gen.status !== 0)
          throw new Error(
            `nuxi generate of the ${name} stand failed\n${(gen.stdout + gen.stderr).slice(-2000)}`,
          );
        const problems = await checkStaticOutput(path.join(dir, ".output/public"), floor.generate);
        if (problems.length)
          throw new Error(`the static output of ${name}:\n${problems.join("\n")}`);
        console.log(
          `test-apps-smoke: the static output of ${name} answers its ${floor.generate.length} checks`,
        );
        fs.rmSync(path.join(dir, ".output"), { recursive: true, force: true });
      }
      const build = await run("pnpm", ["run", "build"], { cwd: dir, env, stdio: "inherit" });
      if (build.status !== 0) throw new Error(`nuxi build of the ${name} stand failed`);
    }
  } finally {
    await registry.close();
  }
}

/**
 * A static host over `root`: `/x` answers `x`, `x.html` or `x/index.html`, else 404. Each check:
 * `{ path, status, has?, hasNot? }`; the problems found.
 */
export async function checkStaticOutput(root, checks) {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    const file = [p, `${p}.html`, path.join(p, "index.html")]
      .map((c) => path.join(root, c))
      .find((c) => c.startsWith(root) && fs.existsSync(c) && fs.statSync(c).isFile());
    if (!file) {
      res.writeHead(404);
      return res.end("not found");
    }
    res.writeHead(200, {
      "content-type": file.endsWith(".html") ? "text/html" : "application/octet-stream",
    });
    res.end(fs.readFileSync(file));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const problems = [];
  try {
    for (const check of checks) {
      const r = await fetch(base + check.path, { redirect: "manual" });
      const body = await r.text();
      if (r.status !== check.status)
        problems.push(`${check.path}: status ${r.status}, expected ${check.status}`);
      for (const t of check.has ?? [])
        if (!body.includes(t)) problems.push(`${check.path}: missing ${JSON.stringify(t)}`);
      for (const t of check.hasNot ?? [])
        if (body.includes(t)) problems.push(`${check.path}: has ${JSON.stringify(t)}`);
    }
  } finally {
    await new Promise((r) => server.close(r));
  }
  return problems;
}

/** Files of `a/<sub>` and `b/<sub>` that differ, but for the middleware/proxy file convention. */
export function srcDrift(a, b, sub = "src") {
  const list = (root, dir = "") =>
    fs
      .readdirSync(path.join(root, dir), { withFileTypes: true })
      .flatMap((e) =>
        e.isDirectory() ? list(root, path.join(dir, e.name)) : [path.join(dir, e.name)],
      );
  const skip = new Set(["middleware.ts", "proxy.ts"]);
  const files = new Set([...list(path.join(a, sub)), ...list(path.join(b, sub))]);
  const out = [];
  for (const f of files) {
    if (skip.has(f)) continue;
    const [x, y] = [a, b].map((r) => path.join(r, sub, f));
    if (!fs.existsSync(x) || !fs.existsSync(y) || !fs.readFileSync(x).equals(fs.readFileSync(y)))
      out.push(`${sub}/${f} differs from test-apps/${path.basename(a)}/${sub}/${f}`);
  }
  return out;
}

/**
 * `spawnSync` without blocking this process: the catalog mock answers from its event loop
 * while `next build` and Playwright run.
 */
function run(command, args, options) {
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      ...options,
      stdio: options.stdio === "inherit" ? "inherit" : ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (c) => (stdout += c));
    child.stderr?.on("data", (c) => (stderr += c));
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
}

/** Runs `next.spec.ts` / `nuxt.spec.ts` against the served app; its output on failure. */
async function browserScenarios(name, app, dir, base, spec = app.spec ?? `${app.kind}.spec.ts`) {
  const run_ = await run(
    path.join(ROOT, "node_modules/.bin/playwright"),
    ["test", "-c", path.join(HERE, "playwright.config.ts")],
    {
      cwd: ROOT,
      env: {
        ...process.env,
        E2E_BASE_URL: base,
        E2E_MOCK_URL: MOCK_URL,
        E2E_APP_DIR: dir,
        E2E_LOCALES_DIR: LOCALES,
        E2E_OUTPUT_DIR: path.join(ROOT, "test-results/test-apps-smoke", name),
        E2E_SPEC: spec,
        E2E_CDN_URL: cdnMock?.url ?? "",
        E2E_CDN_REVALIDATE: app.env?.COMVI_E2E_CDN_REVALIDATE ?? "",
      },
    },
  );
  process.stdout.write(run_.stdout);
  return run_.status === 0
    ? []
    : [`playwright exited ${run_.status}`, ...run_.stderr.split("\n").slice(-20)];
}

/** The texts the server's log lacks, after waiting up to 5 s for them (a log line is async). */
async function logProblems(server, texts) {
  const missing = () => texts.filter((t) => !server.log.join("").includes(t));
  for (let i = 0; i < 50 && missing().length > 0; i += 1)
    await new Promise((resolve) => setTimeout(resolve, 100));
  return missing().map((t) => `the server's log lacks ${JSON.stringify(t)}`);
}

/**
 * The errors a browser scenario saw (`[{ digest, message }]` in `file`, the digest Next's error
 * page shows) that the server's `log` does not hold: the message, then that digest in the same
 * error block (Next prints `digest: '<n>'` after the stack).
 */
export function digestProblems(log, file) {
  if (!fs.existsSync(file))
    return [`no ${path.basename(file)}: the scenario that writes it did not run`];
  const seen = JSON.parse(fs.readFileSync(file, "utf8"));
  if (seen.length === 0) return ["no error recorded"];
  const blocks = log.split(/\n(?=\s*⨯ )/);
  return seen
    .filter(
      ({ digest, message }) =>
        !blocks.some((b) => b.includes(message) && b.includes(`digest: '${digest}'`)),
    )
    .map(
      ({ digest, message }) =>
        `the server's log has no error ${JSON.stringify(message)} with digest ${digest}`,
    );
}

/** Starts the app's server on a free port; one retry if the port was taken in between. */
async function startReady(app, dir, extraEnv = {}) {
  for (let attempt = 1; ; attempt += 1) {
    // Lot D1: a domains stand serves the port its build names (`a.localhost:<port>`); a busy one is
    // another lot's run (wait for it, and rerun).
    const port = app.port ?? (await freePort());
    const server = startServer(app, dir, port, extraEnv);
    try {
      await waitUntilUp(server, `http://127.0.0.1:${port}`, !!app.https);
      return server;
    } catch (error) {
      await server.stop();
      if (error.collision && attempt === 1 && !app.port) continue;
      throw Object.assign(error, { log: server.log });
    }
  }
}

async function smoke(name) {
  const app = APPS[name];
  const dir = appDir(name);
  const results = [];
  const pre = preflight(name, app, dir);
  if (pre.length > 0) return [{ name: "preflight", problems: pre }];
  if (app.kind === "next")
    results.push({
      name: "the middleware chunk has no core instance code and no next/headers",
      problems: middlewareChunkProblems(path.join(dir, app.distDir ?? ".next")),
    });
  if (app.kind === "next")
    results.push({
      name: "the browser bundle has no pathnames validator",
      problems: clientChunkProblems(path.join(dir, app.distDir ?? ".next")),
    });
  if (app.prerendered) {
    const routes = prerenderedRoutes(path.join(dir, app.distDir ?? ".next")) ?? [];
    results.push({
      name: `prerendered at build: ${app.prerendered.join(", ")}`,
      problems: app.prerendered.filter((r) => !routes.includes(r)).map((r) => `${r} is not`),
    });
  }
  if (app.revalidate) {
    const file = path.join(dir, app.distDir ?? ".next", "prerender-manifest.json");
    const routes = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).routes : {};
    results.push({
      name: `revalidated after ${app.revalidate.seconds} s (initialRevalidateSeconds): ${app.revalidate.routes.join(", ")}`,
      problems: app.revalidate.routes
        .filter((r) => routes[r]?.initialRevalidateSeconds !== app.revalidate.seconds)
        .map(
          (r) =>
            `${r}: ${r in routes ? JSON.stringify(routes[r].initialRevalidateSeconds) : "not prerendered"}`,
        ),
    });
  }
  if (app.static) {
    const routes = staticRoutes(path.join(dir, app.distDir ?? ".next")) ?? [];
    results.push({
      name: `fully static at build (○): ${app.static.join(", ")}`,
      problems: app.static
        .filter((r) => !routes.includes(r))
        .map((r) => `${r} is not (static: ${routes.join(", ") || "none"})`),
    });
  }

  let server;
  try {
    server = await startReady(app, dir, standEnv(app));
  } catch (error) {
    return [{ name: "server start", problems: [error.message, ...(error.log ?? []).slice(-20)] }];
  }
  const base = `http://127.0.0.1:${server.port}`;
  const gone = () =>
    server.exitInfo
      ? [`our server exited (${JSON.stringify(server.exitInfo)}); the answer is not from it`]
      : [];
  try {
    for (const check of app.checks) {
      let problems = gone();
      if (problems.length === 0) {
        try {
          // Lot D1: a row naming a `host` sends it as `Host` (fetch cannot; node:http can, and
          // sends any text a client could, a hostile one included).
          const headers = { "accept-language": "en", ...check.headers };
          const send = async (path) => {
            if (check.host !== undefined)
              return hostGet(server.port, path, check.host, headers, !!app.https);
            const res = await fetch(`${base}${path}`, {
              redirect: "manual",
              // An explicit default: undici otherwise sends `accept-language: *`,
              // which the locale detection reads as a preference.
              headers,
              signal: AbortSignal.timeout(15_000),
            });
            return {
              status: res.status,
              location: res.headers.get("location"),
              setCookie: res.headers.getSetCookie(),
              headers: res.headers,
              body: await res.text(),
            };
          };
          // `alongside`: a second request sent at the same time, answered 200 (the server is
          // not held by the first)
          const [response, other] = await Promise.all([
            send(check.path),
            check.alongside === undefined ? undefined : send(check.alongside),
          ]);
          problems = evaluate(check, response);
          if (check.logHas) problems.push(...(await logProblems(server, check.logHas)));
          if (other && other.status !== 200)
            problems.push(`${check.alongside} sent alongside is ${other.status}, expected 200`);
        } catch (error) {
          problems = [`request failed: ${error.message}`];
        }
        problems.push(...gone());
      }
      results.push({ name: `${check.name} (${check.path})`, problems });
    }
    if (app.scaffold) {
      // a scaffold stand with a spec of its own runs it, and nothing after
      if (app.spec)
        results.push({
          name: `${app.spec} (Chromium)`,
          problems: await browserScenarios(name, app, dir, `http://localhost:${server.port}`),
        });
      return results;
    }
    results.push({
      name:
        app.kind === "next"
          ? "next.spec.ts (lot 6a scenarios, Chromium)"
          : `${app.spec ?? "nuxt.spec.ts"} (Chromium)`,
      problems: await browserScenarios(
        name,
        app,
        dir,
        `${app.https ? "https" : "http"}://${app.kind === "next" ? "localhost" : "127.0.0.1"}:${server.port}`,
      ),
    });
    if (app.specErrors)
      results.push({
        name: "the server's log holds each error the browser scenarios saw, under its digest",
        problems: digestProblems(
          server.log.join(""),
          path.join(ROOT, "test-results/test-apps-smoke", name, "server-errors.json"),
        ),
      });
  } finally {
    await server.stop();
  }
  if (app.kind === "next" && !app.scaffold) {
    // Lot D2: the variant build, its own server and spec.
    let variant;
    try {
      variant = await startReady(app, dir, D2_ENV);
    } catch (error) {
      results.push({
        name: "server start (D2 variant)",
        problems: [error.message, ...(error.log ?? []).slice(-20)],
      });
      return results;
    }
    try {
      results.push({
        name: "next-d2.spec.ts (lot D2: trailingSlash, redirectStatusCode, createRedirect; basePath)",
        problems: await browserScenarios(
          `${name}-d2`,
          app,
          dir,
          `http://localhost:${variant.port}`,
          "next-d2.spec.ts",
        ),
      });
    } finally {
      await variant.stop();
    }
    // Lot D1: the plugins' code only where they are used; the domains variant's middleware keeps
    // the existing middleware rules too.
    results.push({
      name: "zero bytes for the unused: no domains/Link-header code in the main build's middleware and browser chunks (control: the domains variant)",
      problems: pluginChunkProblems(path.join(dir, ".next"), path.join(dir, ".next-d1")),
    });
    results.push({
      name: "the domains variant's middleware chunk has no core instance code and no next/headers",
      problems: middlewareChunkProblems(path.join(dir, ".next-d1")),
    });
    {
      const main = prerenderedRoutes(path.join(dir, ".next"));
      const d1 = prerenderedRoutes(path.join(dir, ".next-d1"));
      results.push({
        name: "the domains variant (every locale on one domain) prerenders what the main build does",
        problems:
          main && d1 && main.length > 0 && JSON.stringify(main) === JSON.stringify(d1)
            ? []
            : [`main ${JSON.stringify(main)} vs the domains variant ${JSON.stringify(d1)}`],
      });
    }
    for (const [label, env, spec, host, fixed] of [
      ["D1 domains", D1_ENV, "next-d1.spec.ts", "a.localhost", true],
      ["D1 a locale on two domains", D1M_ENV, "next-d1m.spec.ts", "a.localhost", true],
      ["D1 prefix-and-default", D1P_ENV, "next-d1p.spec.ts", "localhost", false],
    ]) {
      let server;
      try {
        if (fixed) {
          server = startServer(app, dir, D1_PORT, env);
          await waitUntilUp(server, `http://127.0.0.1:${D1_PORT}`);
        } else server = await startReady(app, dir, env);
      } catch (error) {
        if (server) await server.stop();
        results.push({
          name: `server start (${label} variant)`,
          problems: [error.message, ...(error.log ?? server?.log ?? []).slice(-20)],
        });
        continue;
      }
      try {
        results.push({
          name: `${spec} (lot D1: ${label})`,
          problems: await browserScenarios(
            `${name}-${spec.replace(/\.spec\.ts$/, "")}`,
            app,
            dir,
            `http://${host}:${server.port}`,
            spec,
          ),
        });
      } finally {
        await server.stop();
      }
    }
  }
  return results;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let mock;
  try {
    mock = await startCatalogMock(LOCALES, MOCK_PORT);
  } catch (error) {
    throw new Error(`the catalog mock cannot listen on ${MOCK_URL}: ${error.message}`);
  }
  const cdnLocales = args.only.map((n) => APPS[n].cdnLocales).find(Boolean);
  if (cdnLocales) cdnMock = await startCatalogMock(path.join(ROOT, cdnLocales));
  if (args.build) {
    // The Next apps are built below, with the mock's address; turbo builds what they need.
    // A floor stand is built outside the workspace from the packed `@comvi/nuxt`.
    const filters = args.only.flatMap((name) => [
      "--filter",
      APPS[name].floor
        ? `${APPS[name].floor.pkg ?? "@comvi/nuxt"}...`
        : APPS[name].kind === "next"
          ? `@test-apps/${APPS[name].dir ?? name}^...`
          : `@test-apps/${name}`,
    ]);
    console.log(
      `test-apps-smoke: building ${args.only.join(", ")} (and the workspace packages they depend on)`,
    );
    const build = spawnSync("pnpm", ["exec", "turbo", "run", "build", ...filters], {
      cwd: ROOT,
      stdio: "inherit",
    });
    if (build.status !== 0) {
      console.error(`test-apps-smoke: build failed (exit ${build.status})`);
      process.exit(1);
    }
    const floors = args.only.filter((n) => APPS[n].floor);
    if (floors.length > 0) {
      try {
        await buildFloors(floors);
      } catch (error) {
        console.error(`test-apps-smoke: ${error.message}`);
        process.exit(1);
      }
    }
    for (const name of args.only.filter((n) => APPS[n].kind === "next")) {
      const dir = appDir(name);
      if (APPS[name].scaffold) {
        const out = path.join(dir, APPS[name].distDir ?? ".next");
        const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1", ...standEnv(APPS[name]) };
        // Builds that must fail with a text (a non-zero exit AND the text), before the good one.
        for (const bad of APPS[name].mustFail ?? []) {
          fs.rmSync(out, { recursive: true, force: true });
          const failed = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
            cwd: dir,
            env: { ...env, ...bad.env },
          });
          // `text`: one text, or several that must all be in the output
          const texts = [bad.text].flat();
          if (
            failed.status === 0 ||
            !texts.every((t) => (failed.stdout + failed.stderr).includes(t))
          ) {
            console.error(
              `test-apps-smoke: next build of ${name} with ${JSON.stringify(bad.env)} did not fail with ${JSON.stringify(bad.text)} (exit ${failed.status})\n${(failed.stdout + failed.stderr).slice(-2000)}`,
            );
            process.exit(1);
          }
          console.log(
            `test-apps-smoke: next build of ${name} with ${JSON.stringify(bad.env)} fails with ${bad.text}, as it must`,
          );
        }
        // The scaffold-shaped app: one build, as its user runs it.
        fs.rmSync(out, { recursive: true, force: true });
        const built = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
          cwd: dir,
          stdio: "inherit",
          env,
        });
        if (built.status !== 0) {
          console.error(`test-apps-smoke: next build of ${name} failed (exit ${built.status})`);
          process.exit(1);
        }
        if (APPS[name].optInGroup) await checkOptInGroup(name, dir, env);
        continue;
      }
      // `next build` fails on a bad `pathnames` map (the server `defineRouting` checks during
      // the build only, lot B-Next fix S2): the app's routing adds a `shape` error when
      // `COMVI_E2E_BAD_MAP` is set. Built first, so the good build below owns `.next`.
      fs.rmSync(path.join(dir, ".next"), { recursive: true, force: true });
      const bad = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
        cwd: dir,
        env: { ...process.env, ...NEXT_ENV, COMVI_E2E_BAD_MAP: "1" },
      });
      if (bad.status === 0 || !/\(shape\)/.test(bad.stdout + bad.stderr)) {
        console.error(
          `test-apps-smoke: next build of ${name} with a bad pathnames map did not fail with (shape) (exit ${bad.status})\n${(bad.stdout + bad.stderr).slice(-2000)}`,
        );
        process.exit(1);
      }
      console.log(
        `test-apps-smoke: next build of ${name} with a bad pathnames map fails with (shape), as it must`,
      );
      // Lot D2 (5.7): routing `trailingSlash: true` beside next.config's default fails the build.
      fs.rmSync(path.join(dir, ".next"), { recursive: true, force: true });
      const mismatch = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
        cwd: dir,
        env: { ...process.env, ...NEXT_ENV, COMVI_E2E_SLASH_MISMATCH: "1" },
      });
      if (mismatch.status === 0 || !/\(slash_mismatch\)/.test(mismatch.stdout + mismatch.stderr)) {
        console.error(
          `test-apps-smoke: next build of ${name} with a trailing-slash mismatch did not fail with (slash_mismatch) (exit ${mismatch.status})\n${(mismatch.stdout + mismatch.stderr).slice(-2000)}`,
        );
        process.exit(1);
      }
      console.log(
        `test-apps-smoke: next build of ${name} with a trailing-slash mismatch fails with (slash_mismatch), as it must`,
      );
      // N3: next.config `trailingSlash: true` with the routing's unset fails too.
      fs.rmSync(path.join(dir, ".next"), { recursive: true, force: true });
      const nextOnly = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
        cwd: dir,
        env: { ...process.env, ...NEXT_ENV, COMVI_E2E_SLASH_NEXT_ONLY: "1" },
      });
      if (nextOnly.status === 0 || !/\(slash_mismatch\)/.test(nextOnly.stdout + nextOnly.stderr)) {
        console.error(
          `test-apps-smoke: next build of ${name} with Next's trailing slash and the routing's unset did not fail with (slash_mismatch) (exit ${nextOnly.status})\n${(nextOnly.stdout + nextOnly.stderr).slice(-2000)}`,
        );
        process.exit(1);
      }
      // N2: with `skipTrailingSlashRedirect` Next redirects nothing, so the routing's `true`
      // beside Next's default builds.
      fs.rmSync(path.join(dir, ".next"), { recursive: true, force: true });
      const manual = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
        cwd: dir,
        env: {
          ...process.env,
          ...NEXT_ENV,
          COMVI_E2E_SLASH_MISMATCH: "1",
          COMVI_E2E_SLASH_MANUAL: "1",
        },
      });
      if (manual.status !== 0) {
        console.error(
          `test-apps-smoke: next build of ${name} with skipTrailingSlashRedirect and the routing's trailingSlash failed (exit ${manual.status})\n${(manual.stdout + manual.stderr).slice(-2000)}`,
        );
        process.exit(1);
      }
      console.log(
        `test-apps-smoke: next build of ${name}: Next's slash with the routing's unset fails with (slash_mismatch), skipTrailingSlashRedirect builds, as they must`,
      );
      fs.rmSync(path.join(dir, ".next"), { recursive: true, force: true });
      const next = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
        cwd: dir,
        stdio: "inherit",
        env: { ...process.env, ...NEXT_ENV },
      });
      if (next.status !== 0) {
        console.error(`test-apps-smoke: next build of ${name} failed (exit ${next.status})`);
        process.exit(1);
      }
      fs.rmSync(path.join(dir, ".next-d2"), { recursive: true, force: true });
      const variant = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
        cwd: dir,
        stdio: "inherit",
        env: { ...process.env, ...NEXT_ENV, ...D2_ENV },
      });
      if (variant.status !== 0) {
        console.error(
          `test-apps-smoke: next build of ${name} (D2 variant) failed (exit ${variant.status})`,
        );
        process.exit(1);
      }
      // Lot D1: the domains and prefix-and-default variants.
      for (const [label, env, out] of [
        ["D1 domains", D1_ENV, ".next-d1"],
        ["D1 prefix-and-default", D1P_ENV, ".next-d1p"],
        ["D1 a locale on two domains", D1M_ENV, ".next-d1m"],
      ]) {
        fs.rmSync(path.join(dir, out), { recursive: true, force: true });
        const built = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
          cwd: dir,
          stdio: "inherit",
          env: { ...process.env, ...NEXT_ENV, ...env },
        });
        if (built.status !== 0) {
          console.error(
            `test-apps-smoke: next build of ${name} (${label}) failed (exit ${built.status})`,
          );
          process.exit(1);
        }
      }
    }
  }

  let failed = 0;
  for (const name of args.only) {
    const results = await smoke(name);
    console.log(`\n${name} (${APPS[name].framework} ${APPS[name].major}; ${installedLine(name)})`);
    for (const result of results) {
      const ok = result.problems.length === 0;
      if (!ok) failed += 1;
      console.log(`  ${ok ? "ok  " : "FAIL"} ${result.name}`);
      for (const problem of result.problems) console.log(`         ${problem}`);
    }
  }
  await mock.close();
  await cdnMock?.close();
  if (failed > 0) {
    console.error(`\ntest-apps-smoke: ${failed} check(s) failed`);
    process.exit(1);
  }
  console.log(`\ntest-apps-smoke: all checks passed for ${args.only.join(", ")}`);
}

/**
 * What an app that imports ONE opt-in of `@comvi/next/navigation/extras` ships, on a real build
 * of both bundlers (the README's group rule): a copy of the app (`.opt-in-one`, inside it, so
 * it resolves the app's `node_modules`) whose layout imports and renders `<MapCookieRule />`
 * alone. webpack follows every re-export of the extras entry a Server Component imports: both
 * opt-ins are client references. Turbopack keeps the one imported. Exits on a mismatch.
 */
async function checkOptInGroup(name, dir, env) {
  const copy = path.join(dir, ".opt-in-one");
  fs.rmSync(copy, { recursive: true, force: true });
  try {
    for (const entry of ["src", "next.config.ts", "tsconfig.json", "next-env.d.ts", "package.json"])
      fs.cpSync(path.join(dir, entry), path.join(copy, entry), { recursive: true });
    // the pages that use `<LocaleParams>`, the other opt-in
    fs.rmSync(path.join(copy, "src", "app", "[locale]", "guide"), { recursive: true });
    const layout = path.join(copy, "src", "app", "[locale]", "layout.tsx");
    const text = fs.readFileSync(layout, "utf8");
    if (
      !text.includes('import { MapCookieRule } from "@comvi/next/navigation/extras";') ||
      text.includes("LocaleParams")
    )
      throw new Error(`the layout of ${name} no longer imports <MapCookieRule /> alone`);
    // one directory deeper: the repository root stays the tracing (and Turbopack) root
    const config = path.join(copy, "next.config.ts");
    const rooted = fs
      .readFileSync(config, "utf8")
      .replace('path.resolve(__dirname, "../../")', 'path.resolve(__dirname, "../../../")');
    if (!rooted.includes('"../../../"'))
      throw new Error(`the next.config of ${name} no longer sets the root this check moves`);
    fs.writeFileSync(config, rooted);
    const want = {
      webpack: [...NEXT_OPT_INS].sort(),
      turbopack: ["client/MapCookieRule"],
    };
    for (const [bundler, flags] of [
      ["webpack", ["--webpack"]],
      ["turbopack", []],
    ]) {
      fs.rmSync(path.join(copy, ".next"), { recursive: true, force: true });
      const built = await run(
        process.execPath,
        ["../node_modules/next/dist/bin/next", "build", ...flags],
        { cwd: copy, env },
      );
      if (built.status !== 0)
        throw new Error(
          `next build of ${name} with one opt-in (${bundler}) failed (exit ${built.status})\n${(built.stdout + built.stderr).slice(-2000)}`,
        );
      // webpack ignores `app/global-not-found.tsx` without `experimental.globalNotFound`
      // (Turbopack uses it anyway) and prerenders Next's default 404 as a static page instead
      if (bundler === "webpack") {
        const manifest = path.join(copy, ".next", "prerender-manifest.json");
        const nf = JSON.parse(fs.readFileSync(manifest, "utf8")).routes?.["/_not-found"];
        if (nf?.compute === "static")
          throw new Error(
            `${name}, webpack: /_not-found is prerendered static, so it is not app/global-not-found.tsx (is experimental.globalNotFound set?)`,
          );
        console.log(
          `test-apps-smoke: ${name}, webpack: /_not-found is app/global-not-found.tsx, rendered per request`,
        );
      }
      const shipped = nextOptInReferences(copy);
      if (JSON.stringify(shipped) !== JSON.stringify(want[bundler]))
        throw new Error(
          `${name} importing <MapCookieRule /> alone, ${bundler}: shipped ${JSON.stringify(shipped)}, the README says ${JSON.stringify(want[bundler])}`,
        );
      console.log(
        `test-apps-smoke: ${name} importing <MapCookieRule /> alone, ${bundler}: ships ${shipped.join(", ")}, as the README says`,
      );
    }
  } catch (error) {
    console.error(`test-apps-smoke: ${error.message}`);
    process.exitCode = 1;
  } finally {
    // removed before the exit: a copy left behind would join the app's type check
    fs.rmSync(copy, { recursive: true, force: true });
  }
  if (process.exitCode) process.exit(1);
}

if (isMain(import.meta.url)) {
  main().catch((error) => {
    console.error(`test-apps-smoke: ${error.stack ?? error}`);
    process.exit(1);
  });
}
