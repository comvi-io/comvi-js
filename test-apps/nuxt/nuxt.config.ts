import tailwindcss from "@tailwindcss/vite";
import type { NuxtConfig } from "nuxt/schema";
// Inline catalogs (`comvi.messages`): the default namespace of `es` is compiled into the
// app, the other locales come from the catalog route.
import es from "../locales/es.json";

type NuxtVitePlugin = NonNullable<NonNullable<NuxtConfig["vite"]>["plugins"]>[number];
const tailwindVitePlugin = tailwindcss() as unknown as NuxtVitePlugin;

/** comvi-e2e: the `never` variant (lot C1), as in test-apps/nuxt4 (`COMVI_E2E_NEVER=1`). */
const NEVER = process.env.COMVI_E2E_NEVER === "1";

/**
 * comvi-e2e: lot D2 (the `*-d2` stands of the smoke runner, `COMVI_E2E_D2=1`): the app extends
 * `./layer`, which gives the i18n factory (the stand removes `app/comvi.i18n.ts`), the page
 * `/layered` and the module options `trailingSlash: true`, `redirectStatusCode: 308` and a
 * `pathnames` key, merged into this config by Nuxt.
 */
const D2 = process.env.COMVI_E2E_D2 === "1";

/**
 * comvi-e2e: lot D1 (the `*-domains`, `nuxt4-pad` and `nuxt4-prefixes` stands of the smoke runner):
 * - `COMVI_E2E_DOMAINS=<port>`: `comvi.domains` on `a.localhost`, `b.localhost` and `c.localhost`
 *   at the stand's fixed port, `alternateLinks: true`, the small map of the `never` variant and no
 *   root catch-all (beside the domain defaults' unprefixed records it is a build error);
 *   `COMVI_E2E_TRUST=1` adds `trustForwardedHost`;
 * - `COMVI_E2E_PAD=1`: `localePrefix: "prefix-and-default"`, `alternateLinks: { origin }`;
 * - `COMVI_E2E_PREFIXES=1`: `localePrefixes` (a dotted one included).
 */
const DOMAINS = process.env.COMVI_E2E_DOMAINS;
/**
 * comvi-e2e (review R2d S3, the `*-base` stands, `COMVI_E2E_BASE=1`): `app.baseURL: "/shop/"`
 * with `localePrefix: "always"` and `redirectStatusCode: 301`: every redirect class, the links
 * and the head under a base path.
 */
const BASE = process.env.COMVI_E2E_BASE === "1";
/** comvi-e2e (review R5 F-NUXT-1, the `*-readme` stands): the README's loader, from `./readme-layer`. */
const README = process.env.COMVI_E2E_README === "1";
/**
 * comvi-e2e (review R2d stands, the `*-opts` stands, `COMVI_E2E_OPTS=1`): `localeCookie: false`;
 * detection by `?lang`, the `x-locale` header and a custom Accept-Language matcher; a page with
 * `definePageMeta` route fields (`./opts-layer`); an alias and a record redirect; `ssr: false` on
 * one route.
 */
const OPTS = process.env.COMVI_E2E_OPTS === "1";
const D1 = DOMAINS
  ? {
      domains: [
        {
          domain: `a.localhost:${DOMAINS}`,
          defaultLocale: "en",
          locales: ["en", "es", "uk", "ar"],
        },
        { domain: `b.localhost:${DOMAINS}`, defaultLocale: "de", locales: ["de", "de-AT"] },
        { domain: `c.localhost:${DOMAINS}`, defaultLocale: "fr", locales: ["fr"] },
      ],
      alternateLinks: true,
      ...(process.env.COMVI_E2E_TRUST === "1" ? { trustForwardedHost: true } : {}),
      // review R2d stands: prefix-and-default and custom prefixes beside the domains
      ...(process.env.COMVI_E2E_PAD === "1" ? { localePrefix: "prefix-and-default" as never } : {}),
      ...(process.env.COMVI_E2E_PREFIXES === "1"
        ? { localePrefixes: { "de-AT": "/at", uk: "/v1.ua" } }
        : {}),
    }
  : process.env.COMVI_E2E_PAD === "1"
    ? {
        localePrefix: "prefix-and-default" as const,
        alternateLinks: { origin: "https://example.com" },
      }
    : process.env.COMVI_E2E_PREFIXES === "1"
      ? { localePrefixes: { "de-AT": "/at", uk: "/v1.ua" } }
      : {};
/**
 * comvi-e2e: fix round B1/S6, a page rendered once for every host under domains, each form the
 * build must refuse (`COMVI_E2E_STATIC`, a mustFail build of the domains stands).
 */
const STATIC = process.env.COMVI_E2E_STATIC;
/** The small map of the `never` and the domains variants. */
const SMALL = !!(NEVER || DOMAINS);

type Hooks = { hook: (name: string, fn: (arg: never) => void) => void };
const lateRule = (_options: unknown, nuxt: Hooks) =>
  nuxt.hook("nitro:config", (config: { routeRules?: Record<string, unknown> }) => {
    config.routeRules = { ...config.routeRules, "/about": { swr: 60 } };
  });
const initRule = (_options: unknown, nuxt: Hooks) =>
  nuxt.hook("nitro:init", (nitro: { options: { routeRules: Record<string, unknown> } }) => {
    nitro.options.routeRules["/about"] = { swr: 60 };
  });

export default defineNuxtConfig({
  extends: [
    ...(D2 ? ["./layer"] : []),
    ...(STATIC === "inline" ? ["./static-layer"] : []),
    ...(README ? ["./readme-layer"] : []),
    ...(OPTS ? ["./opts-layer"] : []),
  ],
  modules: [
    "@comvi/nuxt",
    // comvi-e2e (review R2d S1): a later module that adds a cache rule in its own `nitro:config`,
    // and one that sets it on Nitro's options in `nitro:init` (domains builds that must fail).
    ...(STATIC === "late" ? [lateRule as never] : []),
    ...(STATIC === "init" ? [initRule as never] : []),
  ],
  srcDir: "app/",
  // Nuxt 3 looks for `server/` in `srcDir`; the source is shared with the Nuxt 4 app.
  serverDir: "server",
  css: ["~/assets/css/main.css"],
  sourcemap: false,
  // A page one render serves to everyone (the e2e checks that a request carrying the
  // catalog header cannot store its 404 there).
  // (cached pages cannot be used with domains: the domains variant has none, fix round S6)
  routeRules: DOMAINS
    ? {
        ...(STATIC === "rule" ? { "/about": { prerender: true } } : {}),
        ...(STATIC === "swr" ? { "/about": { swr: 60 } } : {}),
        // review R2d S1: a page whose path starts with "_", and Nitro's `static` rule
        ...(STATIC === "underscore" ? { "/_legal": { swr: 60 } } : {}),
        ...(STATIC === "static" ? { "/about": { static: true } } : {}),
      }
    : {
        "/cached": { swr: 60 },
        "/uk/cached": { isr: 60 },
        // comvi-e2e (19e): old URLs; the module alone would send the second to `/de/artikel/old-post`
        "/old-plurals": { redirect: "/plurals" },
        "/de/blog/old-post": { redirect: "/de/plurals" },
        // comvi-e2e (the `*-opts` stands): one route rendered in the browser only
        ...(OPTS
          ? {
              "/plurals": { ssr: false },
              "/de/plurals": { ssr: false },
              "/entry/world": { ssr: false },
            }
          : {}),
      },
  vite: {
    plugins: [tailwindVitePlugin],
  },

  // The catalog source and its credential: private, server only (`NUXT_COMVI_SOURCE`
  // points it at the e2e's catalog mock). The e2e checks neither reaches the client build.
  runtimeConfig: {
    comviSource: "http://127.0.0.1:45811",
    comviToken: "comvi-e2e-server-secret-5d1c9f",
  },

  comvi: {
    locales: [
      { code: "en", name: "English", language: "en-US" },
      { code: "de", name: "Deutsch", language: "de-DE" },
      { code: "de-AT", name: "Deutsch (Österreich)", language: "de-AT" },
      { code: "fr", name: "Francais", language: "fr-FR" },
      { code: "es", name: "Espanol", language: "es-ES" },
      { code: "uk", name: "Ukrainska", language: "uk-UA" },
      { code: "ar", name: "Arabic", language: "ar-SA", dir: "rtl" },
    ],
    defaultLocale: "en",
    // comvi-e2e (fix round S1): the app's own `order`, beside the layer's under the conflict build.
    ...(process.env.COMVI_E2E_LAYER_CONFLICT === "1"
      ? { localeDetection: { order: ["cookie" as const] } }
      : {}),
    localePrefix: NEVER ? "never" : BASE ? "always" : "as-needed",
    ...(BASE ? { redirectStatusCode: 301 as const } : {}),
    // comvi-e2e: lot D1 (above)
    ...D1,
    ...(OPTS
      ? {
          localeCookie: false as const,
          localeDetection: {
            order: ["query" as const, "header" as const, "accept-language" as const],
            queryParam: "lang",
            headerName: "x-locale",
            // a matcher of the app's own: every `uk-*` tag is `uk`
            resolveAcceptLanguage: (
              header: string,
              locales: readonly string[],
              fallback: string,
            ) => (/(^|,)\s*uk/i.test(header) && locales.includes("uk") ? "uk" : fallback),
          },
        }
      : {}),
    fallbackLocale: "en",
    // The server's zone; the e2e's browser runs in UTC.
    timeZone: "Pacific/Kiritimati",
    messages: { es },
    // Localized pathnames (lot B-Nuxt): the pages under `app/pages/{about,blog,docs,news,team}`
    // and a root catch-all outside the map (`[...slug].vue`), which the module lists.
    pathnames: SMALL
      ? {
          "/about": { de: "/ueber-uns", fr: "/a-propos" },
          "/blog/[slug]": { de: "/artikel/[slug]", fr: "/artikel/[slug]" },
          "/internal": false,
          "/post/[slug]": { de: "/beitrag/[slug]" },
          // COMVI-12: values from `definePageMeta({ localeParams })`.
          "/entry/[slug]": { de: "/eintrag/[slug]" },
          // A nested layout with its index page, translated (review R2d B1).
          "/ops": { de: "/betrieb" },
          "/ops/logs": { de: "/betrieb/protokolle" },
          // A layout inside a layout, renamed only at the leaf in German (review B1 of the second pass).
          "/deep/cart/pay": { de: "/deep/cart/zahlen" },
          // case 9 (a build that must fail): a page switched off in one locale under never
          ...(process.env.COMVI_E2E_NEVER_FALSE === "1" ? { "/plurals": { uk: false } } : {}),
        }
      : {
          "/about": { de: "/ueber-uns", uk: "/про-нас" },
          "/blog/[slug]": { de: "/artikel/[slug]" },
          "/blog/new": { de: "/artikel/neu" },
          "/docs/[...path]": { de: "/doku/[...path]" },
          "/news/[id]": { de: "/neu/[id]" },
          "/news/sale": { de: "/rabatt" },
          "/team": { de: "/mannschaft" },
          "/team/[member]": { de: "/mannschaft/[member]" },
          // Lot C1: a page outside i18n, a page switched off in German, translated values.
          "/internal": false,
          "/promo": { de: false, uk: "/akciya" },
          "/post/[slug]": { de: "/beitrag/[slug]" },
          // COMVI-12: values from `definePageMeta({ localeParams })`.
          "/entry/[slug]": { de: "/eintrag/[slug]" },
          // Fix S7: a section with a nested layout, out of i18n whole.
          "/ops": false,
          "/ops/logs": false,
          // Fix S1: a kept-alive child and a persistent parent with useLocaleParams.
          "/shop/[item]": { de: "/laden/[item]" },
          "/club/[member]": { de: "/verein/[member]" },
          // The client's cookie rule: a page without a German URL whose slug it translates.
          "/story/[slug]": { de: false },
        },
    // Explicit on purpose: the Nuxt 4 test app relies on the `./comvi.i18n.*` convention,
    // so this app keeps the `i18nModule` path exercised by a real build.
    // Under D2 the layer's factory is the one: looked up through the layers (5.10).
    i18nModule: D2 || README || OPTS ? undefined : "./comvi.i18n.ts",
  },

  // comvi-e2e: no root catch-all. This app (Nuxt 3, and the 3.7.0 floor) keeps a path that no
  // page matches a 404 through the route middleware (fix round E3); the Nuxt 4 app keeps the
  // fixture's root catch-all. Registered before the module's own hook, so it runs first.
  hooks: {
    "pages:extend"(pages) {
      const at = pages.findIndex((p) => p.file?.endsWith("[...slug].vue"));
      if (at >= 0) pages.splice(at, 1);
    },
    // fix round B1: a page added to the prerender after the config is known (the runtime refusal)
    ...(STATIC === "hook"
      ? {
          "prerender:routes"(ctx: { routes: Set<string> }) {
            ctx.routes.add("/about");
          },
        }
      : {}),
  },

  // comvi-e2e: pages `nuxt generate` writes besides the crawl (lot C1 probes of `false` and `never`).
  nitro: {
    prerender: {
      routes: [
        ...(process.env.COMVI_E2E_PRERENDER?.split(",") ?? []),
        ...(STATIC === "routes" ? ["/about"] : []),
      ],
      ...(STATIC === "crawl" ? { crawlLinks: true } : {}),
      // comvi-e2e (the served static output of the `*-opts` stands): only the listed routes
      ...(process.env.COMVI_E2E_NOCRAWL === "1" ? { crawlLinks: false } : {}),
    },
  },

  devtools: { enabled: false },
  telemetry: false,

  // This app proves the Nuxt 3 end of @comvi/nuxt's peer range, so its types
  // must come from Nuxt 3. @nuxt/devtools-kit (shared by both Nuxt test apps,
  // no dependency on nuxt) imports `nuxt/app` and `nuxt/schema`, which resolve
  // to whichever Nuxt the workspace root hoists: Nuxt 4, packages/nuxt's
  // devDependency. Pin both to this app's own Nuxt. The `@nuxt/schema`
  // devDependency does the same for Nuxt's generated `@nuxt/schema` path.
  // Paths are relative to .nuxt/tsconfig.json.
  typescript: {
    tsConfig: {
      compilerOptions: {
        paths: {
          "nuxt/app": ["../node_modules/nuxt/app"],
          "nuxt/schema": ["../node_modules/nuxt/schema"],
        },
      },
    },
  },

  ...(BASE ? { app: { baseURL: "/shop/" } } : {}),

  compatibilityDate: "2024-11-01",
});
