import { defineComponent, h, computed, type PropType } from "vue";
import type { RouteLocationRaw } from "vue-router";
import { NuxtLink } from "#components";
import { appendQueryAndHash, useLocaleUrl } from "../composables/useLocalePath";
import { allowedUrl, isExternalTarget } from "../utils/locale-path";
import { useLocale } from "../utils/locale";

/**
 * Prefixes the `to` prop (or `href`, NuxtLink's alias of it) with the current or specified
 * locale, following the localePrefix configuration. With `external` and no `locale` a path is
 * passed on as written.
 * All other NuxtLink props are forwarded via $attrs.
 *
 * @example
 * ```vue
 * <NuxtLinkLocale to="/about">About</NuxtLinkLocale>
 * <NuxtLinkLocale to="/about" locale="de">Über uns</NuxtLinkLocale>
 * ```
 */
/** `Record`: a query of numbers and booleans, which the router takes and its type does not. */
type Target = RouteLocationRaw | Record<string, unknown>;

/** What never lands on the inert `<a>`: handlers, link targets and NuxtLink's own props. */
const NOT_ON_A =
  /^(on[A-Z].*|target|download|custom|replace|(no-?)?[rR]el|(exact-?)?[aA]ctive-?[cC]lass|(no-?)?[pP]refetch(-?[oO]n|ed-?[cC]lass)?)$/;

export default defineComponent({
  name: "NuxtLinkLocale",

  // Forwarded manually below, with `to` overridden.
  inheritAttrs: false,

  props: {
    /** Locale-prefixed before it reaches NuxtLink. */
    to: [String, Object] as PropType<Target>,

    /** NuxtLink's alias of `to`, which wins unless it is empty. */
    href: [String, Object] as PropType<Target>,

    /** A document load: without `locale`, a path is a file or another app's, never localized. */
    external: Boolean,

    /** Defaults to the current locale. */
    locale: String,
  },

  setup(props, { slots, attrs }) {
    const localeUrl = useLocaleUrl();
    const current = useLocale();

    // A link to ANOTHER locale is a named switch: its URL names the locale by its prefix
    // in every mode, so it works in a new tab and from a copied URL;
    // the route middleware records the choice and redirects to the public path.
    const localizedTo = computed(() => {
      // "" is no URL (a helper's answer for a locale the page has none in): the inert link,
      // never the current page or the locale's home. No target at all is none either.
      const to = props.to || props.href;
      if (import.meta.dev) {
        const warn = (text: string) => console.warn(`[@comvi/nuxt] <NuxtLinkLocale> ${text}`);
        if (props.to == null && props.href == null)
          warn("needs a `to` (or `href`): the link is inert.");
        if (props.to && props.href) warn("has both `to` and `href`: `href` is ignored.");
      }
      // a string, or the path of a route object; a named route is a page of the app
      const path = to && (((to as { path?: string }).path ?? to) as string | Target);
      if (!path) return "";
      if (props.external && !props.locale && typeof path === "string") {
        // One string, checked and then written: NuxtLink joins a route object by its own rules.
        const url = appendQueryAndHash(path, to as object);
        return allowedUrl(url) ? url : "";
      }
      // (A locale outside `locales` has no URL: `localeUrl` gives "", never a raw prefix.)
      return localeUrl(to, props.locale, !!props.locale && props.locale !== current.value);
    });

    // No URL in that locale (the page's path there is another page's): an inert link, never a
    // link to another page : a plain `<a>` without
    // `href`, its handlers and NuxtLink's own attributes dropped, marked disabled; a `custom`
    // slot gets NuxtLink's slot props, inert.
    return () => {
      const to = localizedTo.value;
      // a locale served on another domain is an absolute URL on its home: an external link
      // (a document load there, no client-side routing, no prefetch).
      if (to !== "")
        return h(
          NuxtLink,
          props.external || isExternalTarget(to as string)
            ? { ...attrs, to, external: true }
            : { ...attrs, to },
          slots,
        );
      if (attrs.custom !== undefined && attrs.custom !== false)
        return slots.default?.({
          href: undefined,
          navigate: () => {},
          route: undefined,
          rel: null,
          target: null,
          isExternal: false,
          isActive: false,
          isExactActive: false,
          prefetch: () => {},
          prefetched: false,
          shouldPrefetch: () => false,
        });
      return h(
        "a",
        {
          ...Object.fromEntries(Object.entries(attrs).filter(([k]) => !NOT_ON_A.test(k))),
          role: "link",
          "aria-disabled": "true",
          "data-comvi-disabled": "",
        },
        slots.default?.(),
      );
    };
  },
});
