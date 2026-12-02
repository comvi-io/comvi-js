import { useHead, useRuntimeConfig, useRoute, useRouter } from "#app";
import { useLocale } from "../utils/locale";
// The core's direction of a tag (the one the instance derives `dir` from), applied to
// the tag `lang` uses.
import { dir as textDirection } from "@comvi/core/internal";
import type { ComputedRef } from "vue";
import { computed, watch } from "vue";
import { alternates as alternatesOf, isMapped, routeNameIn } from "#build/comvi.pathnames";
import { offMapPath, useCurrentParams } from "./useLocaleParams";
import { finishUrl, hasPrefixes, isSiteOrigin, splitLocalePrefix } from "../_vendor/locale-routing";
import { useRouting } from "../utils/routing";
import { routing as baked } from "#build/comvi.routing";

export interface LocaleHeadOptions {
  /**
   * The site's origin (`https://example.com`) for the canonical and hreflang URLs; the app's
   * `app.baseURL` is appended (an origin that already ends with it gets it once). Unset: the
   * `comvi.alternateLinks.origin`; neither: no canonical and no hreflang. Never the request's
   * host (a reflected `Host` behind a shared cache would set the URLs others get). Not read with
   * `comvi.domains`: each URL is on its locale's domain.
   * @example 'https://example.com'
   */
  origin?: string;

  /**
   * Add OpenGraph locale meta tags
   * @default true
   */
  addOgLocale?: boolean;

  /**
   * Add hreflang alternate links
   * @default true
   */
  addAlternateLinks?: boolean;

  /**
   * Add canonical link
   * @default true
   */
  addCanonical?: boolean;

  /**
   * Add dir attribute to html.
   *
   * The value is the locale object's own `dir` when it declares one, and
   * otherwise the text direction of the same tag `lang` uses (`language`, or the
   * locale code) — so `locales: ["en", "ar"]`, with no locale objects at all,
   * still ships `<html dir="rtl">` on Arabic.
   *
   * @default true
   */
  addDir?: boolean;

  /**
   * Add lang attribute to html
   * @default true
   */
  addLang?: boolean;
}

/**
 * Composable for SEO-related head tags: html lang/dir, canonical URL, hreflang
 * alternates and OpenGraph locale tags.
 *
 * @example
 * ```vue
 * <script setup>
 * useLocaleHead({ origin: "https://example.com" })
 * </script>
 * ```
 */
export function useLocaleHead(options: LocaleHeadOptions = {}) {
  const config = useRuntimeConfig();
  const { locales, localeObjects, defaultLocale, localePrefix } = baked;
  const settings = useRouting().routing;
  const current = useLocale();
  const route = useRoute();
  const currentParams = useCurrentParams();
  const router = useRouter();

  const {
    addOgLocale = true,
    addAlternateLinks = true,
    addCanonical = true,
    addDir = true,
    addLang = true,
  } = options;

  // The app's base path sits between the origin and every route path: a route's
  // `path` never carries it.
  const basePath = (config.app?.baseURL ?? "/").replace(/\/+$/, "");
  if ((options as { baseUrl?: unknown }).baseUrl !== undefined)
    throw new Error("[@comvi/nuxt] useLocaleHead({ baseUrl }) is not an option: use `origin`.");
  // With `comvi.domains` the origins are the configured domains: `origin` is not read.
  if (import.meta.dev && options.origin && settings.destOf)
    console.warn(
      "[@comvi/nuxt] useLocaleHead({ origin }) is not read with `comvi.domains`: canonical and hreflang are on each locale's domain.",
    );
  // Read only without domains; then a site origin (the build check's rule, `isSiteOrigin`):
  // scheme, host and port, no user, no path (the base path is `app.baseURL`'s). The value is
  // never printed: a rejected origin may carry a password.
  const origin = settings.destOf ? "" : (options.origin ?? baked.origin ?? "").replace(/\/+$/, "");
  if (origin && !isSiteOrigin(origin))
    throw new Error(
      '[@comvi/nuxt] useLocaleHead({ origin }) must be an http(s) origin without a user, a path or the scheme\'s own port ("https://example.com"): the base path comes from `app.baseURL`.',
    );
  // The base path exactly once, after the origin.
  const siteUrl = origin && origin + basePath;
  if (import.meta.dev && !origin && !settings.destOf && (options.addCanonical ?? true))
    console.warn(
      "[@comvi/nuxt] useLocaleHead() writes no canonical and no hreflang without an origin: pass useLocaleHead({ origin }) or set `comvi.alternateLinks: { origin }`.",
    );

  const headConfig = computed(() => {
    const currentLocale = current.value || defaultLocale;
    const localeObj = localeObjects[currentLocale];
    const baseUrl = settings.destOf ? "" : siteUrl;

    const head: Record<string, unknown> = {};

    // The tag that names this locale to the outside world: `language` when the
    // locale object carries one, the key otherwise. `lang` and `dir` are two
    // statements about the SAME locale, so they are derived from the same
    // string — a locale keyed `foo` with `language: "ar"` must not ship
    // `lang="ar" dir="ltr"`.
    const languageTag = localeObj?.language || currentLocale;

    const htmlAttrs: Record<string, string> = {};
    if (addLang) {
      htmlAttrs.lang = languageTag;
    }
    if (addDir) {
      // A DECLARED direction wins: an author who wrote `dir` meant it, even
      // when it disagrees with the language. Otherwise fall back to the
      // locale's own direction rather than omitting the attribute — `dir` is
      // documented as defaulting to "ltr" and `addDir` as on by default, and
      // omitting it honoured neither: an app configured the way the docs open
      // (`locales: ["en", "de"]`) shipped <html> with no direction at all.
      htmlAttrs.dir = localeObj?.dir ?? textDirection(languageTag);
    }
    if (Object.keys(htmlAttrs).length > 0) {
      head.htmlAttrs = htmlAttrs;
    }

    const meta: Array<Record<string, string>> = [];

    if (addOgLocale) {
      meta.push({
        property: "og:locale",
        content: (localeObj?.language || currentLocale).replace(/-/g, "_"),
      });

      for (const locale of locales) {
        if (locale !== currentLocale) {
          meta.push({
            property: "og:locale:alternate",
            content: (localeObjects[locale]?.language || locale).replace(/-/g, "_"),
          });
        }
      }
    }

    if (meta.length > 0) {
      head.meta = meta;
    }

    const link: Array<Record<string, string>> = [];

    if ((baseUrl || settings.destOf) && (addCanonical || addAlternateLinks)) {
      // The page's SEO URL in each locale: a page of `comvi.pathnames` by its
      // identity through the core's `alternatesOf` (a locale where it has no URL left out, a
      // page outside i18n none at all), any other by its path; one URL serves every locale
      // under `never`, so there are no alternates there.
      const values = currentParams(route);
      const alternates = {
        ...alternatesOf(
          route,
          route.path,
          currentLocale,
          settings,
          // one URL serves every locale under `never`, unless domains spread them
          hasPrefixes(localePrefix) || !!settings.destOf,
          values,
        ),
      };
      // A page off the map: each locale's values through the router; a locale whose
      // values cannot be used is left out.
      if (values && !isMapped(route)) {
        // The router's path in the locale, its prefix dropped, then the core's SEO URL (op 2): on
        // the locale's home with domains, as every other alternate.
        const urlOf = (l: string) => {
          const path = offMapPath(router, route, l, values, settings, (n, to) =>
            routeNameIn(n, to, settings),
          );
          if (!path) return path;
          const rest = splitLocalePrefix(path, locales, settings.localePrefixes).rest;
          return finishUrl(settings, rest, l, {
            op: 2,
            dest: settings.destOf && settings.destOf(l, 2),
          });
        };
        const own = urlOf(currentLocale);
        if (own !== undefined) alternates.canonical = own || undefined;
        if (alternates.languages) {
          const languages = { ...alternates.languages };
          for (const l of locales) {
            const url = urlOf(l);
            if (url) languages[l] = url;
            else if (url === "") delete languages[l];
          }
          if (languages[defaultLocale]) languages["x-default"] = languages[defaultLocale];
          else delete languages["x-default"];
          alternates.languages = languages;
          if (settings.oneUrl) Object.assign(alternates, settings.oneUrl(alternates));
        }
      }
      // With `comvi.domains` every URL is absolute on its locale's home, and no head URL takes its
      // origin from the request (or `origin`): one that is not absolute is left out.
      const at = (href: string) =>
        /^[a-z][a-z\d+.-]*:/i.test(href) ? href : settings.destOf ? undefined : baseUrl + href;
      const canonical = alternates.canonical && at(alternates.canonical);
      if (addCanonical && canonical) {
        link.push({ rel: "canonical", href: canonical });
      }
      if (addAlternateLinks) {
        for (const [locale, href] of Object.entries(alternates.languages ?? {})) {
          const url = at(href);
          if (url)
            link.push({
              rel: "alternate",
              // the code, as the `Link` header and `@comvi/next` write it (one vocabulary)
              hreflang: locale,
              href: url,
            });
        }
      }
    }

    if (link.length > 0) {
      head.link = link;
    }

    return head;
  });

  useHead(headConfig as ComputedRef<Record<string, unknown>>);

  if (!import.meta.server) {
    // The head renderer patches the DOM a task after Vue's render: unhead
    // debounces it to `setTimeout(0)`, and Nuxt pauses it from `page:start`
    // to `page:finish`. The text `t()` renders switches in Vue's flush, so a
    // browser could paint the new language under the old `<html lang/dir>`.
    // A post-flush watcher writes both in the same flush as that render: the
    // locale state and the wrapper's `locale` ref change in one synchronous
    // `localeChanged` emit. Not immediate, so hydration keeps the server's
    // attributes; the head renderer later writes the same values.
    //
    // Only an attribute this composable owns is written: one whose value in
    // the DOM is still the one it produced last. An app's own higher-priority
    // `useHead({ htmlAttrs: { lang } })` puts a different value there, and is
    // left alone. (Unhead would restore it on its next render anyway, since it
    // compares against the live DOM, but not before a frame could paint.)
    const root = document.documentElement;
    watch(
      () => {
        const attrs = headConfig.value.htmlAttrs as Record<string, string> | undefined;
        return [attrs?.lang, attrs?.dir] as const;
      },
      ([lang, dir], [prevLang, prevDir]) => {
        if (lang !== undefined && lang !== prevLang && root.getAttribute("lang") === prevLang) {
          root.setAttribute("lang", lang);
        }
        if (dir !== undefined && dir !== prevDir && root.getAttribute("dir") === prevDir) {
          root.setAttribute("dir", dir);
        }
      },
      { flush: "post" },
    );
  }

  return headConfig;
}
