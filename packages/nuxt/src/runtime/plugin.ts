import {
  createError,
  defineNuxtPlugin,
  useRequestHeaders,
  useRouter,
  useRuntimeConfig,
} from "#app";
import { createI18n, useI18n, type VueI18n } from "@comvi/vue";
import { handover, type Handover } from "@comvi/core/ssr";
import { reporter } from "@comvi/core/internal";
import { config, options } from "#build/comvi.options";
import { resolveAcceptLanguage } from "#build/comvi.detection";
import { detectLocale } from "./utils/detect";
import { useLocaleCookie } from "./utils/cookie";
import { useHtmlAttrs } from "./utils/html-attrs";
import { fromInstance, track } from "./utils/instances";
import { splitPathAndSuffix } from "./utils/locale-path";
import { slugOf } from "#build/comvi.pathnames";
import { useRouting } from "./utils/routing";
import type { LocaleOnApp } from "./utils/locale";
import { hasPrefixes, type LocaleParams } from "./_vendor/locale-routing";
import type { RouteLocationNormalized } from "vue-router";
import { isExternalTarget } from "./utils/locale-path";
import { useSwitchPath } from "./composables/useSwitchLocalePath";
import { routing as baked } from "#build/comvi.routing";

// Reports name the package the app installed (loaded after `@comvi/vue`, so this name wins).
reporter("@comvi/nuxt", "@comvi/vue");

/**
 * The instance of the app: one per request on the server, one per page load in the
 * browser, created here before any component reads a translation.
 *
 * - Server: the locale is resolved from the request (URL, cookie, headers) BEFORE the
 *   instance exists, so it starts in it; the render waits for its startup catalogs here
 *   and for each `useI18n(ns)` in `onServerPrefetch` (`@comvi/vue`). `app:rendered`
 *   writes the one snapshot, `payload.comvi = handover(i18n)`. The request's end destroys
 *   the instance (the module's Nitro plugin).
 * - Browser: the instance starts from that snapshot, once per app life, so hydration
 *   asks the loader for nothing, a server `null` included. Nothing reads the payload again.
 */
export default defineNuxtPlugin({
  name: "@comvi/nuxt",
  enforce: "pre",

  async setup(nuxtApp) {
    const runtime = useRuntimeConfig();
    const routing = baked;
    // Development only: the build checks `router.options.strict` in nuxt.config; one set
    // in `app/router.options.ts` is seen here. A strict router matches no URL with a slash to a
    // page without one, so every URL `trailingSlash: true` makes would 404.
    if (import.meta.dev && routing.trailingSlash === true && useRouter().options?.strict)
      console.warn(
        "[@comvi/nuxt] `comvi.trailingSlash` is true and the router is strict (`router.options.strict`): it matches no URL that ends with a slash to a page without one. Turn `strict` off, or set `comvi.trailingSlash: false`.",
      );
    const cookie = useLocaleCookie();
    const payload = nuxtApp.payload.comvi as Handover | undefined;
    const event = import.meta.server ? nuxtApp.ssrContext?.event : undefined;
    // A catalog request of the recipe's loader (it sends `x-comvi-catalog`) that reached no
    // server route: Nuxt renders it as a page, whose loader would ask for the same URL again,
    // without end. It answers 404 instead, before any instance or load, so the loader that
    // asked fails (`load_failed`). Observed: an HTML request gets the 404 with an empty shell
    // (Nuxt's error render carries the header and stops here too); a JSON request gets Nitro's
    // JSON error, no error render. It ends there either way. Only a sub-request of a server
    // instance (the caller's context holds it) and Nuxt's error render (an in-process request
    // that forwards the headers, not the context) count: an outside request with the header
    // renders the page, so no shared cache can store a 404 for everyone.
    if (
      import.meta.server &&
      event?.headers?.get("x-comvi-catalog") &&
      (fromInstance(event) || nuxtApp.ssrContext?.error)
    )
      throw createError({ statusCode: 404, statusMessage: "No catalog route" });

    let locale = payload?.locale;
    if (!locale) {
      // No snapshot: a server render, or a browser with no server render (`ssr: false`, an
      // SPA fallback page). The same resolver as the route middleware's.
      const base = runtime.app?.baseURL?.replace(/\/$/, "") ?? "";
      const raw = import.meta.server
        ? String(nuxtApp.ssrContext?.url ?? "/")
        : location.pathname + location.search;
      const { pathname, suffix } = splitPathAndSuffix(raw);
      // By segment: under base `/app`, `/app` and `/app/…` are the app's, `/apple` is not.
      const path =
        base && (pathname === base || pathname.startsWith(`${base}/`))
          ? pathname.slice(base.length) || "/"
          : pathname;
      // A repeated parameter: its first value, as the route middleware reads `to.query`.
      const params = new URLSearchParams(suffix.split("#")[0]);
      const detected = detectLocale(
        routing,
        {
          pathname: path,
          query: Object.fromEntries([...params.keys()].map((key) => [key, params.get(key)])),
          cookie: cookie?.value,
          header: import.meta.server ? (name) => useRequestHeaders([name])[name] : undefined,
          // Under `never` with `comvi.pathnames`: the slug's locale, as the middleware reads it.
          slug: slugOf(path, routing),
          // the host's locales, as the middleware reads them.
          scope: useRouting().hosts.scope,
        },
        resolveAcceptLanguage,
      );
      // The cookie is the route middleware's to write, after it has resolved the page (an
      // effect only after resolution; the middleware runs for every page render).
      locale = detected.locale;
    }

    const i18n = createI18n({ ...config, locale, ...options(event), ...payload });

    if (import.meta.server && event) {
      track(event, i18n);
      nuxtApp.hook("app:rendered", () => {
        const snapshot = handover(i18n);
        // The inline `comvi.messages` are in the browser's bundle already (the same
        // `config`): a slot that is still that very catalog is left out, so no page carries
        // it again (an absent slot is untouched by the browser's instance, which starts with
        // it). A slot a server `add()` changed, or a nested inline catalog the core flattened
        // into a copy, is handed over as usual.
        const inline = snapshot.catalogs.default;
        const bundled = config.messages ?? {};
        if (inline)
          for (const locale in bundled)
            if (inline[locale] === bundled[locale]) delete inline[locale];
        nuxtApp.payload.comvi = snapshot;
      });
    }

    nuxtApp.vueApp.use(i18n);
    // The binding's own reactive slices of the instance (no hold outside a component).
    const { locale: current } = nuxtApp.vueApp.runWithContext(() => useI18n());
    // the routing helpers' locale (`useLocale()`): a component's `useI18n()` would hold `default`
    (nuxtApp as unknown as LocaleOnApp)._comviLocale = current;

    // Registered before the first `await`, while the plugin still runs inside the Nuxt
    // app context `useHead` needs.
    if (routing.head !== false) useHtmlAttrs(current, routing.localeObjects);

    // With prefixes the locale is the URL's: the app's `setLocale(code)` (`$i18n`, `useI18n()`,
    // a `v-model` on `locale`: the binding reads the method from the instance) navigates to
    // the page's URL in that locale, and the route middleware switches, as after a click on a
    // switch link. The instance's own method stays the middleware's (`_comviSet`). Under
    // `never`, and on the server, `setLocale()` is the instance's.
    if (!import.meta.server && hasPrefixes(routing.localePrefix)) {
      const app = nuxtApp as unknown as {
        _comviSet?: typeof i18n.setLocale;
        _comviNavigating?: number;
        _comviLatest?: unknown;
        _comviFailed?: Error;
        _processingMiddleware?: unknown;
        isHydrating?: boolean;
      };
      const own = (app._comviSet = i18n.setLocale);
      const switchPath = nuxtApp.vueApp.runWithContext(() => useSwitchPath());
      const router = useRouter() as unknown as {
        push(url: string): Promise<unknown>;
        currentRoute: { value: unknown };
      };
      (i18n as { setLocale: typeof own }).setLocale = async (code) => {
        // During hydration (the app awaits it before the first render ends) and inside a route
        // middleware with no switch of the module loading (a navigation would run that
        // middleware again): the instance's own switch, the text and the cookie.
        if (app.isHydrating || (app._processingMiddleware && !app._comviNavigating))
          return own(code);
        // The page of a navigation whose switch still loads (where it has a URL in `code`),
        // else the router's (`useRoute()` moves only once the new page has rendered); `""`
        // where it has no URL in `code` (not a locale, a page switched off or outside i18n).
        const pending = app._comviNavigating ? app._comviLatest : undefined;
        const url =
          routing.locales.includes(code) && (pending || code !== i18n.locale)
            ? (pending ? switchPath(code, pending as never) : "") ||
              switchPath(code, router.currentRoute.value as never)
            : "";
        // Nothing to go to: the instance's own switch (the locale on screen: nothing at all).
        if (!url) return own(code);
        delete app._comviFailed;
        // Another domain's URL is a document load.
        if (isExternalTarget(url)) {
          location.assign(url);
          return;
        }
        // As the instance's: resolves, also with what ended the navigation as an error; a
        // navigation a newer one cancelled (8) with nothing, whatever that one met.
        const ended = (await router.push(url).catch((error: unknown) => error)) as
          { type?: number } | undefined;
        return i18n.locale === code || ended?.type === 8
          ? undefined
          : (app._comviFailed ??
              (ended instanceof Error && !("type" in ended) ? ended : undefined));
      };
    }

    if (!import.meta.server && cookie) {
      // A locale change outside a navigation (`setLocale()`, a `v-model` on `locale`) is
      // recorded here; a navigation's own change is recorded by the route middleware,
      // which knows whether the cookie keeps a stored preference.
      let last = i18n.locale;
      i18n.on(() => {
        if (i18n.locale === last) return;
        last = i18n.locale;
        if (!(nuxtApp as unknown as { _comviNavigating?: number })._comviNavigating)
          cookie.value = last;
      });
    }

    await i18n.ready;

    return { provide: { i18n } };
  },
});

declare module "#app" {
  interface NuxtApp {
    /** The app's i18n instance (`@comvi/vue`'s); outside a component, it holds nothing. */
    $i18n: VueI18n;
  }
  interface PageMeta {
    /**
     * The page's parameter values per locale, decoded (`{ de: { slug: "hallo" } }`), or a promise
     * of them: `useSwitchLocalePath()`, `<NuxtLinkLocale locale>` and `useLocaleHead()` use them
     * on this page, wherever they are rendered. It runs before the page renders (as `validate`,
     * before the page's own middleware), so the server HTML has them; a composable works in it.
     * With `null` or `undefined` the values of an active `useLocaleParams()` apply, and without
     * one the values on screen stay. A nested page without its own inherits its parent's.
     *
     * @example
     * ```ts
     * definePageMeta({
     *   localeParams: async (route) => (await usePost(String(route.params.slug))).data.value?.slugs,
     * })
     * ```
     */
    localeParams?: (
      route: RouteLocationNormalized,
    ) => LocaleParams | null | undefined | Promise<LocaleParams | null | undefined>;
  }
}
