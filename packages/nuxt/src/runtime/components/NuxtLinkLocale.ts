import { defineComponent, h, computed, type PropType } from "vue";
import { NuxtLink } from "#components";
import { useRuntimeConfig } from "#app";
import { useLocalePath } from "../composables/useLocalePath";
import { switchPath } from "../utils/locale-path";
import { useLocale } from "../utils/locale";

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
    const localePath = useLocalePath();
    const { locales, defaultLocale, localePrefix } = useRuntimeConfig().public.comvi;
    const current = useLocale();

    // A link to ANOTHER locale is a named switch: its URL names the locale by its prefix
    // in every mode (routing contract 2.4), so it works in a new tab and from a copied URL;
    // the route middleware records the choice and redirects to the public path.
    const localizedTo = computed(() => {
      const path = localePath(props.to, props.locale);
      // A locale outside `locales` is the default one (as `useSwitchLocalePath`), never a raw
      // prefix (fix round B3).
      const locale = props.locale && !locales.includes(props.locale) ? defaultLocale : props.locale;
      return locale && locale !== current.value
        ? switchPath(path, locale, defaultLocale, localePrefix)
        : path;
    });

    // No URL in that locale (the page's path there is another page's): an inert link, never
    // a link to another page (design note D.6, the part this needs: a plain `<a>` without
    // `href`, its handlers dropped, marked disabled).
    return () =>
      localizedTo.value === ""
        ? h(
            "a",
            {
              ...Object.fromEntries(
                Object.entries(attrs).filter(
                  ([k]) =>
                    !/^on[A-Z]/.test(k) && !["href", "target", "rel", "download"].includes(k),
                ),
              ),
              role: "link",
              "aria-disabled": "true",
              "data-comvi-disabled": "",
            },
            slots.default?.(),
          )
        : h(NuxtLink, { ...attrs, to: localizedTo.value }, slots);
  },
});
