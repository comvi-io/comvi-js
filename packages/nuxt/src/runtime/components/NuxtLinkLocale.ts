import { defineComponent, h, computed, type PropType } from "vue";
import { NuxtLink } from "#components";
import { useLocaleUrl } from "../composables/useLocalePath";
import { useMadeLinks } from "../composables/useLocaleParams";
import { isExternalTarget } from "../utils/locale-path";
import { useLocale } from "../utils/locale";
import { routing as baked } from "#build/comvi.routing";

/**
 * Prefixes the `to` prop with the current or specified locale, following the
 * localePrefix configuration. All other NuxtLink props are forwarded via
 * $attrs.
 *
 * @example
 * ```vue
 * <NuxtLinkLocale to="/about">About</NuxtLinkLocale>
 * <NuxtLinkLocale to="/about" locale="de">Über uns</NuxtLinkLocale>
 * ```
 */
/** What never lands on the inert `<a>`: handlers, link targets and NuxtLink's own props. */
const NOT_ON_A =
  /^(on[A-Z].*|href|target|rel|download|custom|active-?[cC]lass|exact-?[aA]ctive-?[cC]lass|prefetch|no-?[pP]refetch|replace|external|no-?[rR]el|prefetch-?[oO]n|prefetched-?[cC]lass)$/;

export default defineComponent({
  name: "NuxtLinkLocale",

  // Forwarded manually below, with `to` overridden.
  inheritAttrs: false,

  props: {
    /** Locale-prefixed before it reaches NuxtLink. */
    to: {
      type: [String, Object] as PropType<string | Record<string, unknown>>,
      required: true,
    },

    /** Defaults to the current locale. */
    locale: {
      type: String,
      default: undefined,
    },
  },

  setup(props, { slots, attrs }) {
    const localeUrl = useLocaleUrl();
    const { locales, defaultLocale } = baked;
    const current = useLocale();
    const made = useMadeLinks();

    // A link to ANOTHER locale is a named switch: its URL names the locale by its prefix
    // in every mode, so it works in a new tab and from a copied URL;
    // the route middleware records the choice and redirects to the public path.
    const localizedTo = computed(() => {
      // A locale outside `locales` has no URL (`localeUrl` gives "", as `useSwitchLocalePath`):
      // the inert link, never a raw prefix.
      const locale = props.locale && !locales.includes(props.locale) ? defaultLocale : props.locale;
      // "" is no URL (a helper's answer for a locale the page has none in): the inert link,
      // never the current page or the locale's home.
      if (props.to === "" || (typeof props.to === "object" && props.to.path === "")) return [""];
      const sw = !!locale && locale !== current.value;
      const make = () => localeUrl(props.to, props.locale, sw);
      // A switch may be to the page on screen: made again from its final values on the server,
      // its anchor marked for that (`useMadeLinks`).
      return sw ? made(make(), make, true) : [make()];
    });

    // No URL in that locale (the page's path there is another page's): an inert link, never a
    // link to another page : a plain `<a>` without
    // `href`, its handlers and NuxtLink's own attributes dropped, marked disabled; a `custom`
    // slot gets NuxtLink's slot props, inert.
    return () => {
      const [to, marker] = localizedTo.value;
      // a locale served on another domain is an absolute URL on its home: an external link
      // (a document load there, no client-side routing, no prefetch).
      if (to !== "")
        return h(
          NuxtLink,
          {
            ...attrs,
            to,
            ...(isExternalTarget(to) && { external: true }),
            ...(marker && { "data-comvi-sw": marker }),
          },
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
          shouldPrefetch: false,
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
